import { Router } from 'express';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { db } from '../db/database.js';
import { env } from '../config/env.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import {
  encryptSecret,
  getEffectiveGemini,
  getEffectiveSmtp,
  getUserIntegration,
} from '../services/integrationService.js';
import { recordAudit } from '../services/auditService.js';
import type { UserIntegrationDoc } from '../models/types.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/status',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const [smtp, gemini] = await Promise.all([
      getEffectiveSmtp(userId),
      getEffectiveGemini(userId),
    ]);
    res.json({
      mongodb: {
        configured: Boolean(env.mongoUri),
        activeMode: db.mode,
      },
      googleGemini: {
        configured: Boolean(gemini),
        source: gemini?.source || null,
        model: gemini?.model || 'gemini-3.5-flash-lite',
      },
      gmailSmtp: {
        configured: Boolean(smtp),
        source: smtp?.source || null,
        host: smtp?.host || 'smtp.gmail.com',
        port: smtp?.port || 465,
        user: smtp?.user || null,
        from: smtp?.from || null,
      },
      greenhouseApi: {
        configured: Boolean(process.env.GREENHOUSE_API_KEY?.trim()),
      },
    });
  })
);

router.put(
  '/config',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const body = z
      .object({
        smtpHost: z.string().max(160).optional(),
        smtpPort: z.number().int().min(1).max(65535).optional(),
        smtpUser: z.string().email().optional().or(z.literal('')),
        smtpPass: z.string().max(200).optional(),
        smtpFrom: z.string().max(200).optional(),
        geminiApiKey: z.string().max(300).optional(),
        geminiModel: z.string().max(80).optional(),
      })
      .parse(req.body || {});

    const existing = await getUserIntegration(userId);
    const update: Partial<UserIntegrationDoc> = { userId };

    if (body.smtpHost !== undefined) update.smtpHost = body.smtpHost.trim() || 'smtp.gmail.com';
    if (body.smtpPort !== undefined) update.smtpPort = body.smtpPort;
    if (body.smtpUser !== undefined) update.smtpUser = body.smtpUser.trim() || undefined;
    if (body.smtpFrom !== undefined) update.smtpFrom = body.smtpFrom.trim() || undefined;
    if (body.smtpPass !== undefined && body.smtpPass.trim()) {
      // Strip accidental spaces from 16-char Google App Passwords
      const cleanedPass = body.smtpPass.replace(/\s+/g, '');
      update.smtpPassEncrypted = encryptSecret(cleanedPass);
    } else if (existing?.smtpPassEncrypted) {
      update.smtpPassEncrypted = existing.smtpPassEncrypted;
    }

    if (body.geminiApiKey !== undefined && body.geminiApiKey.trim()) {
      update.geminiApiKeyEncrypted = encryptSecret(body.geminiApiKey.trim());
    } else if (existing?.geminiApiKeyEncrypted) {
      update.geminiApiKeyEncrypted = existing.geminiApiKeyEncrypted;
    }
    if (body.geminiModel !== undefined) {
      update.geminiModel = body.geminiModel.trim() || 'gemini-3.5-flash-lite';
    }

    await db.updateOne<UserIntegrationDoc>('user_integrations', { userId }, update, {
      upsert: true,
    });

    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: 'USER_INTEGRATIONS_UPDATED',
      resource: 'user_integrations',
      metadata: {
        hasSmtpUser: Boolean(update.smtpUser),
        hasSmtpPass: Boolean(update.smtpPassEncrypted),
        hasGeminiKey: Boolean(update.geminiApiKeyEncrypted),
      },
    });

    const [smtp, gemini] = await Promise.all([
      getEffectiveSmtp(userId),
      getEffectiveGemini(userId),
    ]);

    res.json({
      ok: true,
      message: 'Settings saved and encrypted securely — active immediately (no restart needed).',
      gmailSmtp: {
        configured: Boolean(smtp),
        source: smtp?.source || null,
        host: smtp?.host || 'smtp.gmail.com',
        port: smtp?.port || 465,
        user: smtp?.user || null,
      },
      googleGemini: {
        configured: Boolean(gemini),
        source: gemini?.source || null,
        model: gemini?.model || 'gemini-3.5-flash-lite',
      },
    });
  })
);

router.delete(
  '/config',
  asyncHandler(async (req: AuthRequest, res) => {
    await db.deleteOne('user_integrations', { userId: req.user!.id });
    res.json({ ok: true, message: 'Personal email & AI keys removed.' });
  })
);

router.post(
  '/test-email',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const { to } = z.object({ to: z.string().email().optional() }).parse(req.body || {});
    const target = to || req.user!.email;

    const smtp = await getEffectiveSmtp(userId);
    if (!smtp) {
      throw new AppError(
        400,
        'No Gmail / SMTP credentials saved yet. Fill in your Gmail address and 16-char Google App Password right here in Auto-Apply → Connect Your Email & AI.'
      );
    }

    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.port === 465,
        auth: { user: smtp.user, pass: smtp.pass },
      });
      await transporter.sendMail({
        from: smtp.from,
        to: target,
        subject: 'JobPilot AI — Your Gmail Direct Send is Connected',
        html: `<p>Hi ${req.user!.name},</p><p>Your personal Gmail SMTP connection in <strong>JobPilot AI</strong> is verified and active.</p><p>You can now send real applications with your uploaded resume attached directly from your account.</p>`,
      });
      res.json({
        ok: true,
        message: `Test email sent from ${smtp.user} to ${target}! Check your inbox.`,
      });
    } catch (err) {
      throw new AppError(
        400,
        `Gmail rejected the connection: ${err instanceof Error ? err.message : String(err)}. Double-check your 16-char Google App Password (no spaces) and 2-Step Verification.`
      );
    }
  })
);

router.post(
  '/test-gemini',
  asyncHandler(async (req: AuthRequest, res) => {
    const gemini = await getEffectiveGemini(req.user!.id);
    if (!gemini?.apiKey) {
      throw new AppError(400, 'No Gemini API key configured yet. Paste your key in backend/.env or Auto-Apply → Connect Gmail & Google Gemini.');
    }
    const start = Date.now();
    const candidates = Array.from(new Set([gemini.model, 'gemini-3.5-flash-lite', 'gemini-3.8-flash']));
    let lastStatus = 0;
    for (const model of candidates) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(gemini.apiKey)}`;
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Reply with strictly: READY' }] }],
          generationConfig: { temperature: 0 },
        }),
      });
      lastStatus = r.status;
      if (r.ok) {
        const data = (await r.json()) as any;
        const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || 'OK';
        return res.json({
          ok: true,
          model,
          source: gemini.source,
          latencyMs: Date.now() - start,
          reply,
          message: `Gemini Live verified (${model} · ${Date.now() - start} ms)!`,
        });
      }
      if (![404, 503, 429].includes(r.status)) break;
    }
    throw new AppError(400, `Gemini API check failed (HTTP ${lastStatus}). Verify your key in Google AI Studio.`);
  })
);

export default router;
