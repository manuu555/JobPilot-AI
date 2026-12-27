import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/database.js';
import { env } from '../config/env.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import { generateRandomToken, hashPassword, signToken, verifyPassword } from '../utils/crypto.js';
import { recordAudit } from '../services/auditService.js';
import { computeProfileCompletion } from '../services/profileService.js';
import { recomputeMatchesForUser } from '../services/ingestionService.js';
import type {
  AutomationRuleDoc,
  CandidateProfileDoc,
  JobPreferenceDoc,
  UserDoc,
} from '../models/types.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  graduationYear: z.number().int().min(2020).max(2032).optional(),
  consentAccepted: z.boolean().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function sanitizeUser(u: UserDoc) {
  return {
    id: u._id,
    name: u.name,
    email: u.email,
    role: u.role,
    emailVerified: u.emailVerified,
    onboardingCompleted: u.onboardingCompleted,
    consentAcceptedAt: u.consentAcceptedAt,
    createdAt: u.createdAt,
  };
}

function setAuthCookie(res: any, token: string) {
  res.cookie('jobpilot_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const body = registerSchema.parse(req.body);
    const email = body.email.toLowerCase().trim();
    const existing = await db.findOne<UserDoc>('users', { email });
    if (existing) {
      throw new AppError(409, 'An account with this email already exists.');
    }

    const passwordHash = await hashPassword(body.password);
    const verificationToken = generateRandomToken(16);
    const user = await db.insert<UserDoc>('users', {
      name: body.name.trim(),
      email,
      passwordHash,
      role: 'candidate',
      emailVerified: false,
      verificationToken,
      consentAcceptedAt: body.consentAccepted !== false ? new Date().toISOString() : undefined,
      dataRetentionDays: 365,
      isActive: true,
      onboardingCompleted: false,
    });

    const prefs = await db.insert<JobPreferenceDoc>('job_preferences', {
      userId: user._id,
      targetRoles: [],
      preferredCities: [],
      workModes: ['remote', 'hybrid', 'onsite'],
      employmentTypes: ['full-time', 'internship'],
      preferredIndustries: [],
      openToRelocation: true,
      emailAlerts: true,
      deadlineReminders: true,
    });

    const profileDraft: Partial<CandidateProfileDoc> = {
      userId: user._id,
      fullName: user.name,
      email,
      phone: '',
      city: '',
      state: '',
      country: 'India',
      technicalSkills: [],
      softSkills: [],
      certifications: [],
      languages: ['English'],
      education: {
        college: '',
        university: '',
        degree: '',
        branch: '',
        graduationYear: body.graduationYear || 2026,
        backlogs: 0,
      },
      projects: [],
      experience: [],
    };
    profileDraft.profileCompletion = computeProfileCompletion(profileDraft, prefs, false);
    await db.insert<CandidateProfileDoc>('candidate_profiles', profileDraft);

    await db.insert<AutomationRuleDoc>('automation_rules', {
      userId: user._id,
      enabled: false,
      mode: 'smart_auto_apply',
      timezone: 'Asia/Kolkata',
      discoveryIntervalMinutes: 120,
      minMatchScore: 80,
      dailyApplicationLimit: 20,
      requireEligible: true,
      strictLocationCheck: false,
      pauseOnUnknownQuestions: true,
      autoAttachResume: true,
      allowedSourceTypes: ['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'remotive', 'arbeitnow', 'custom_feed'],
      autoSubmitAuthorizedOnly: true,
    });

    await recomputeMatchesForUser(user._id);

    const token = signToken({ sub: user._id, email: user.email, role: user.role, name: user.name });
    setAuthCookie(res, token);

    await recordAudit({
      userId: user._id,
      actorRole: user.role,
      action: 'AUTH_REGISTER',
      resource: 'users',
      resourceId: user._id,
      ip: req.ip,
    });

    res.status(201).json({
      token,
      user: sanitizeUser(user),
      ...(env.isProduction ? {} : { devVerificationToken: verificationToken }),
    });
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const email = body.email.toLowerCase().trim();
    const user = await db.findOne<UserDoc>('users', { email });
    if (!user || !user.isActive) {
      throw new AppError(401, 'Invalid email or password.');
    }
    const valid = await verifyPassword(body.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'Invalid email or password.');
    }

    await db.updateOne<UserDoc>('users', { _id: user._id }, {
      lastLoginAt: new Date().toISOString(),
    });

    const token = signToken({ sub: user._id, email: user.email, role: user.role, name: user.name });
    setAuthCookie(res, token);

    await recordAudit({
      userId: user._id,
      actorRole: user.role,
      action: 'AUTH_LOGIN',
      resource: 'users',
      resourceId: user._id,
      ip: req.ip,
    });

    res.json({ token, user: sanitizeUser(user) });
  })
);

router.post(
  '/logout',
  asyncHandler(async (_req, res) => {
    res.clearCookie('jobpilot_token');
    res.json({ ok: true });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const user = await db.findById<UserDoc>('users', req.user!.id);
    if (!user) throw new AppError(404, 'User not found');
    res.json({ user: sanitizeUser(user) });
  })
);

router.post(
  '/forgot-password',
  asyncHandler(async (req, res) => {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const user = await db.findOne<UserDoc>('users', { email: email.toLowerCase().trim() });
    let devResetToken: string | undefined;
    if (user) {
      const token = generateRandomToken(20);
      await db.updateOne<UserDoc>('users', { _id: user._id }, {
        resetPasswordToken: token,
        resetPasswordExpiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      });
      if (!env.isProduction) devResetToken = token;
    }
    res.json({
      message: 'If an account exists for this email, a password reset link has been prepared.',
      ...(devResetToken ? { devResetToken } : {}),
    });
  })
);

router.post(
  '/reset-password',
  asyncHandler(async (req, res) => {
    const { token, newPassword } = z
      .object({ token: z.string().min(10), newPassword: z.string().min(8).max(128) })
      .parse(req.body);
    const user = await db.findOne<UserDoc>('users', { resetPasswordToken: token });
    if (!user || !user.resetPasswordExpiresAt || new Date(user.resetPasswordExpiresAt) < new Date()) {
      throw new AppError(400, 'Reset token is invalid or expired.');
    }
    await db.updateOne<UserDoc>('users', { _id: user._id }, {
      passwordHash: await hashPassword(newPassword),
      resetPasswordToken: undefined,
      resetPasswordExpiresAt: undefined,
    });
    res.json({ message: 'Password updated successfully.' });
  })
);

router.post(
  '/verify-email',
  asyncHandler(async (req, res) => {
    const { token } = z.object({ token: z.string().min(6) }).parse(req.body);
    const user = await db.findOne<UserDoc>('users', { verificationToken: token });
    if (!user) throw new AppError(400, 'Invalid verification token.');
    await db.updateOne<UserDoc>('users', { _id: user._id }, {
      emailVerified: true,
      verificationToken: undefined,
    });
    res.json({ message: 'Email verified successfully.' });
  })
);

router.get('/oauth/status', (_req, res) => {
  res.json({
    googleEnabled: Boolean(env.googleClientId && env.googleClientSecret),
    note: env.googleClientId
      ? 'Google OAuth configured.'
      : 'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env to enable Google sign-in.',
  });
});

router.delete(
  '/account',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    await db.deleteMany('candidate_profiles', { userId });
    await db.deleteMany('job_preferences', { userId });
    await db.deleteMany('resumes', { userId });
    await db.deleteMany('job_matches', { userId });
    await db.deleteMany('saved_jobs', { userId });
    await db.deleteMany('applications', { userId });
    await db.deleteMany('application_answers', { userId });
    await db.deleteMany('automation_rules', { userId });
    await db.deleteMany('notifications', { userId });
    await db.deleteMany('interviews', { userId });
    await db.deleteMany('user_integrations', { userId });
    await db.deleteOne('users', { _id: userId });

    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: 'ACCOUNT_DELETED',
      resource: 'users',
      resourceId: userId,
    });

    res.clearCookie('jobpilot_token');
    res.json({ ok: true, message: 'Account and associated personal data permanently deleted.' });
  })
);

export default router;
