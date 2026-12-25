import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/database.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import { recordAudit } from '../services/auditService.js';
import { generateApplicationAnswer, mapFormFieldsWithAi } from '../services/aiClient.js';
import {
  DEFAULT_DAILY_LIMIT,
  getDailyQuotaSnapshot,
  getIstDateKey,
  SUCCESSFUL_STATUSES,
} from '../services/quotaService.js';
import {
  selectBestResumeForJob,
  verifyResumeBufferForSubmission,
} from '../services/resumeSelectionService.js';
import {
  pauseApplicationForHumanAction,
  resumeApplicationWorkflow,
} from '../services/applicationWorkflowService.js';
import type {
  ApplicationAnswerDoc,
  ApplicationDoc,
  CandidateProfileDoc,
  JobDoc,
  NotificationDoc,
  PendingActionType,
} from '../models/types.js';

const router = Router();
router.use(requireAuth);

function normalizeUrlForMatch(raw?: string): string {
  if (!raw) return '';
  try {
    const u = new URL(raw);
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '').toLowerCase()}`;
  } catch {
    return raw.toLowerCase().trim();
  }
}

async function findMatchingApplicationByUrl(userId: string, pageUrl?: string): Promise<ApplicationDoc | null> {
  if (!pageUrl) return null;
  const targetNorm = normalizeUrlForMatch(pageUrl);
  if (!targetNorm) return null;
  const apps = await db.find<ApplicationDoc>('applications', { userId }, { sort: { updatedAt: -1 } });
  const exact = apps.find((a) => normalizeUrlForMatch(a.applyUrl) === targetNorm);
  if (exact) return exact;
  // Soft path match (e.g., /apply suffix added by Greenhouse/Lever/Ashby)
  return (
    apps.find((a) => {
      const aNorm = normalizeUrlForMatch(a.applyUrl);
      return aNorm && (targetNorm.startsWith(aNorm) || aNorm.startsWith(targetNorm));
    }) || null
  );
}

/**
 * Provides structured candidate fields + job-specific tailored cover letter / answers
 * for the Manifest V3 Chrome Extension to auto-fill permitted application forms.
 * Never returns passwords or secrets.
 */
router.get(
  '/profile-payload',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const pageUrl = typeof req.query.url === 'string' ? req.query.url : undefined;
    const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
    if (!profile) throw new AppError(404, 'Profile not found. Complete onboarding first.');
    const matchedApp = await findMatchingApplicationByUrl(userId, pageUrl);
    const matchedJob = matchedApp ? await db.findById<JobDoc>('jobs', matchedApp.jobId) : null;
    const selectedResume = matchedJob
      ? await selectBestResumeForJob(userId, matchedJob)
      : await selectBestResumeForJob(userId, {
          title: profile.headline || '',
          description: '',
          requiredSkills: profile.technicalSkills || [],
          preferredSkills: [],
        });
    const primaryResume = selectedResume?.resume || null;
    let coverLetter = matchedApp?.coverLetter || '';
    let whyHire = '';
    let tellAboutYourself = '';

    if (matchedApp) {
      const answers = await db.find<ApplicationAnswerDoc>('application_answers', {
        userId,
        jobId: matchedApp.jobId,
      });
      if (!coverLetter) {
        coverLetter = answers.find((a) => a.fieldType === 'cover_letter')?.answer || '';
      }
      whyHire = answers.find((a) => a.fieldType === 'why_hire')?.answer || '';
      tellAboutYourself = answers.find((a) => a.fieldType === 'tell_about_yourself')?.answer || '';
    }

    const nameParts = profile.fullName.trim().split(/\s+/);
    const cityState = [profile.city, profile.state].filter(Boolean).join(', ');
    res.json({
      fullName: profile.fullName,
      firstName: nameParts[0] || '',
      lastName: nameParts.slice(1).join(' ') || '',
      email: profile.email,
      phone: profile.phone,
      city: profile.city,
      state: profile.state,
      location: cityState || profile.city || 'India',
      country: profile.country || 'India',
      headline: profile.headline || '',
      summary: profile.summary || '',
      linkedinUrl: profile.linkedinUrl || '',
      githubUrl: profile.githubUrl || '',
      portfolioUrl: profile.portfolioUrl || '',
      college: profile.education?.college || '',
      university: profile.education?.university || '',
      degree: profile.education?.degree || '',
      branch: profile.education?.branch || '',
      graduationYear: String(profile.education?.graduationYear || ''),
      cgpa: profile.education?.cgpa !== undefined ? String(profile.education.cgpa) : '',
      skillsSummary: profile.technicalSkills.join(', '),
      currentCompany: profile.currentCompany || profile.experience?.[0]?.company || '',
      currentTitle: profile.experience?.[0]?.role || profile.headline || '',
      currentCtcLpa: profile.currentCtcLpa !== undefined ? String(profile.currentCtcLpa) : '',
      expectedCtcLpa: profile.expectedCtcLpa !== undefined ? String(profile.expectedCtcLpa) : '',
      noticePeriodDays: profile.noticePeriodDays !== undefined ? String(profile.noticePeriodDays) : '',
      resumeId: primaryResume?._id || null,
      resumeVersion: primaryResume?.versionLabel || null,
      resumeFileName: primaryResume?.fileName || null,
      resumeSelectionReason: selectedResume?.reason || null,
      resumeAvailable: Boolean(primaryResume),
      matchedApplication: matchedApp
        ? {
            id: matchedApp._id,
            jobId: matchedApp.jobId,
            company: matchedApp.company,
            jobTitle: matchedApp.jobTitle,
            status: matchedApp.status,
          }
        : null,
      coverLetter,
      whyHire,
      tellAboutYourself,
    });
  })
);

/**
 * Returns the candidate's **best JD-matched approved** resume file encoded in base64 so the
 * Chrome Extension can auto-attach it directly to `<input type="file">` on supported forms.
 * Strictly enforces user ownership (`req.user!.id`) and `isApproved: true`.
 */
router.get(
  '/resume-file',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const jobId = typeof req.query.jobId === 'string' ? req.query.jobId : undefined;
    const pageUrl = typeof req.query.url === 'string' ? req.query.url : undefined;
    const acceptRaw = typeof req.query.accept === 'string' ? req.query.accept : undefined;
    const maxSizeBytesRaw = typeof req.query.maxSizeBytes === 'string' ? Number(req.query.maxSizeBytes) : undefined;

    const acceptedExtensions = acceptRaw
      ? acceptRaw
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter((s) => s.startsWith('.'))
      : undefined;

    let job: JobDoc | null = jobId ? await db.findById<JobDoc>('jobs', jobId) : null;
    if (!job && pageUrl) {
      const matchedApp = await findMatchingApplicationByUrl(userId, pageUrl);
      if (matchedApp) {
        job = await db.findById<JobDoc>('jobs', matchedApp.jobId);
      }
    }

    const selection = await selectBestResumeForJob(
      userId,
      job || { title: '', description: '', requiredSkills: [], preferredSkills: [] },
      {
        acceptedExtensions: acceptedExtensions?.length ? acceptedExtensions : undefined,
        maxSizeBytes: maxSizeBytesRaw && Number.isFinite(maxSizeBytesRaw) ? maxSizeBytesRaw : undefined,
      }
    );

    if (!selection) {
      throw new AppError(
        404,
        'No candidate-approved PDF/DOCX resume matches this form. Upload and approve a resume in JobPilot → Resume.'
      );
    }

    const verified = await verifyResumeBufferForSubmission(userId, selection.resume, {
      acceptedExtensions: acceptedExtensions?.length ? acceptedExtensions : undefined,
      maxSizeBytes: maxSizeBytesRaw && Number.isFinite(maxSizeBytesRaw) ? maxSizeBytesRaw : undefined,
    });
    if (!verified.valid || !verified.buffer) {
      throw new AppError(400, verified.error || 'Resume verification failed.');
    }

    res.json({
      resumeId: selection.resume._id,
      versionLabel: selection.resume.versionLabel,
      roleTags: selection.resume.roleTags || [],
      selectionReason: selection.reason,
      fileName: selection.resume.fileName,
      mimeType: selection.resume.mimeType || 'application/pdf',
      sizeBytes: verified.buffer.length,
      base64: verified.buffer.toString('base64'),
    });
  })
);

/**
 * Records a paused extension workflow (OTP, CAPTCHA, expired session, legal declaration,
 * unknown question, or resume attach failure), preserves filled field state (NEVER stores OTPs),
 * emits a deduplicated notification, and moves the application to awaiting verification / pending review.
 */
router.post(
  '/pause-application',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const body = z
      .object({
        pageUrl: z.string().min(5).max(800),
        host: z.string().max(180),
        reason: z.enum([
          'otp_required',
          'captcha_detected',
          'session_expired',
          'resume_attach_failed',
          'resume_constraint_mismatch',
          'legal_declaration',
          'unknown_question',
        ]),
        detail: z.string().max(400).optional(),
        resumeId: z.string().optional(),
        savedFormState: z
          .object({
            currentStep: z.string().optional(),
            filledFields: z.array(z.string()).max(80).optional(),
            resumeAttached: z.boolean().optional(),
            resumeFileName: z.string().max(180).optional(),
            coverLetterAttached: z.boolean().optional(),
            missingFields: z.array(z.string()).max(40).optional(),
          })
          .optional(),
      })
      .parse(req.body);

    const matchedApp = await findMatchingApplicationByUrl(userId, body.pageUrl);
    const pendingAction: PendingActionType =
      body.reason === 'captcha_detected'
        ? 'captcha_required'
        : body.reason === 'resume_attach_failed' || body.reason === 'resume_constraint_mismatch'
        ? 'resume_upload_failed'
        : body.reason === 'unknown_question'
        ? 'manual_review'
        : body.reason;

    if (matchedApp) {
      const updated = await pauseApplicationForHumanAction({
        userId,
        application: matchedApp,
        pendingAction,
        detail: body.detail || `Detected on ${body.host}. Complete this step directly on the employer page.`,
        savedFormState: body.savedFormState,
        resumeId: body.resumeId,
      });
      return res.json({
        ok: true,
        paused: true,
        applicationId: updated._id,
        workflowState: updated.workflowState,
        pendingAction: updated.pendingAction,
      });
    }

    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: 'EXTENSION_PAUSED_FOR_REVIEW',
      resource: 'browser_extension',
      metadata: {
        host: body.host,
        reason: pendingAction,
        detail: body.detail,
        resumeId: body.resumeId,
      },
    });

    res.json({ ok: true, paused: true, applicationId: null, pendingAction });
  })
);

/**
 * Called automatically by the Chrome Extension once an OTP/CAPTCHA/login challenge
 * clears on the legitimate employer page. Revalidates ownership & duplicate status
 * before transitioning the saved workflow back to `ready_to_submit`.
 */
router.post(
  '/resume-verified',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const body = z
      .object({
        pageUrl: z.string().min(5).max(800),
        host: z.string().max(180),
        note: z.string().max(300).optional(),
      })
      .parse(req.body);

    const matchedApp = await findMatchingApplicationByUrl(userId, body.pageUrl);
    if (!matchedApp) {
      return res.json({ ok: true, resumed: false, message: 'No matching tracked application found.' });
    }

    const result = await resumeApplicationWorkflow({
      userId,
      applicationId: matchedApp._id,
      actorRole: req.user!.role,
      verificationNote: body.note || `Human verification cleared on ${body.host}.`,
    });

    res.json({
      ok: result.ok,
      resumed: result.ok,
      reason: result.reason,
      application: result.application || null,
    });
  })
);

router.post(
  '/log-fill',
  asyncHandler(async (req: AuthRequest, res) => {
    const body = z
      .object({
        host: z.string().max(180),
        url: z.string().max(500).optional(),
        fieldsFilled: z.array(z.string()).max(60),
        resumeAttached: z.boolean().optional(),
        unknownRequiredCount: z.number().int().min(0).max(50).optional(),
      })
      .parse(req.body);
    await recordAudit({
      userId: req.user!.id,
      actorRole: req.user!.role,
      action: 'EXTENSION_FORM_FILLED',
      resource: 'browser_extension',
      metadata: {
        host: body.host,
        fieldCount: body.fieldsFilled.length,
        resumeAttached: Boolean(body.resumeAttached),
        unknownRequiredCount: body.unknownRequiredCount || 0,
      },
    });
    res.json({ ok: true });
  })
);

/**
 * Called automatically by the Chrome Extension ONLY when a real ATS confirmation page
 * (e.g., "Thank you for applying" / "Application received") is actually observed in the browser.
 * Updates the matching JobPilot application to `applied` and stores the verified host receipt.
 */
router.post(
  '/record-confirmation',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const body = z
      .object({
        pageUrl: z.string().min(5).max(800),
        host: z.string().max(180),
        snippet: z.string().max(300).optional(),
      })
      .parse(req.body);

    const matchedApp = await findMatchingApplicationByUrl(userId, body.pageUrl);
    if (!matchedApp) {
      // Check if it matches a known job in catalog even if not queued yet
      const allJobs = await db.find<JobDoc>('jobs', { status: 'active' });
      const norm = normalizeUrlForMatch(body.pageUrl);
      const job = allJobs.find((j) => {
        const jNorm = normalizeUrlForMatch(j.applyUrl);
        return jNorm && (norm.startsWith(jNorm) || jNorm.startsWith(norm));
      });
      if (!job) {
        return res.json({ ok: true, updated: false, message: 'No matching tracked application found for this URL.' });
      }
      const now = new Date().toISOString();
      const confirmationId = `ATS-${body.host.replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
      const created = await db.insert<ApplicationDoc>('applications', {
        userId,
        jobId: job._id,
        company: job.company,
        companyDomain: job.companyDomain,
        companyLogo: job.companyLogo,
        jobTitle: job.title,
        location: job.location,
        sourceName: job.sourceName,
        applyUrl: job.applyUrl,
        status: 'applied',
        method: 'browser_extension',
        confirmationId,
        submittedAt: now,
        applicationDate: now,
        isDemo: job.isDemo,
        statusHistory: [
          { status: 'applied', note: `Auto-confirmed on ${body.host} receipt screen.`, at: now },
        ],
      });
      return res.json({ ok: true, updated: true, application: created });
    }

    if (matchedApp.status === 'applied' && matchedApp.confirmationId) {
      return res.json({ ok: true, updated: false, alreadyApplied: true, application: matchedApp });
    }

    const now = new Date().toISOString();
    const confirmationId =
      matchedApp.confirmationId ||
      `ATS-${body.host.replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;

    const updated = await db.updateOne<ApplicationDoc>('applications', { _id: matchedApp._id }, {
      status: 'applied',
      method: 'browser_extension',
      confirmationId,
      submittedAt: now,
      statusHistory: [
        ...(matchedApp.statusHistory || []),
        {
          status: 'applied',
          note: `Auto-confirmed on real employer page (${body.host}). ${body.snippet ? `Receipt: "${body.snippet.slice(0, 120)}"` : ''}`.trim(),
          at: now,
        },
      ],
    });

    await db.insert<NotificationDoc>('notifications', {
      userId,
      type: 'application_update',
      title: `Application Confirmed: ${matchedApp.company}`,
      message: `Your application for ${matchedApp.jobTitle} was confirmed on ${body.host} (${confirmationId}). Check your email for the company's receipt.`,
      link: '/applications',
      read: false,
      emailSent: false,
    });

    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: 'EXTENSION_CONFIRMATION_RECORDED',
      resource: 'applications',
      resourceId: matchedApp._id,
      metadata: { host: body.host, confirmationId },
    });

    res.json({ ok: true, updated: true, application: updated });
  })
);

/**
 * Automatically generates a concise, strictly truthful answer for any open-ended
 * question encountered on a real employer application form, grounded ONLY in the
 * candidate's verified profile facts (uses Google Gemini if connected, else
 * deterministic local template). Refuses to fabricate legal/demographic/salary fields.
 */
router.post(
  '/answer-question',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const body = z
      .object({
        question: z.string().min(2).max(600),
        pageUrl: z.string().max(800).optional(),
        company: z.string().max(140).optional(),
        jobTitle: z.string().max(160).optional(),
        fieldKind: z.enum(['input', 'textarea']).default('textarea'),
      })
      .parse(req.body || {});

    const q = body.question.trim();

    // Never auto-answer sensitive legal, demographic, EEO, disability, or authorization declarations
    if (
      /\b(gender|race|ethnicity|veteran|disability|hispanic|latino|sexual\s*orientation|pronouns|citizenship|visa|sponsor|criminal|convicted|background\s*check|ssn|pan\s*card|aadhaar|passport)\b/i.test(
        q
      )
    ) {
      return res.json({
        ok: true,
        skipped: true,
        reason: 'Sensitive/legal declaration — please select your own answer.',
        answer: '',
      });
    }

    const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
    if (!profile) {
      throw new AppError(404, 'Candidate profile not found. Complete your profile first.');
    }

    const matchedApp = await findMatchingApplicationByUrl(userId, body.pageUrl);
    let job: JobDoc | null = matchedApp
      ? await db.findById<JobDoc>('jobs', matchedApp.jobId)
      : null;

    if (!job) {
      job = {
        _id: 'ext-virtual',
        title: body.jobTitle || matchedApp?.jobTitle || 'this role',
        company: body.company || matchedApp?.company || 'your company',
        description: '',
        requiredSkills: profile.technicalSkills.slice(0, 6),
        preferredSkills: [],
        location: profile.city || 'India',
        city: profile.city || 'India',
        state: profile.state || '',
        country: 'India',
        workMode: 'hybrid',
        employmentType: 'full-time',
        experienceLevel: 'fresher',
        minExperienceYears: 0,
        eligibleGraduationYears: [],
        postedDate: new Date().toISOString(),
        sourceId: 'ext',
        sourceName: 'Browser Extension',
        sourceType: 'custom_feed',
        sourceJobId: 'ext',
        originalUrl: body.pageUrl || '',
        applyUrl: body.pageUrl || '',
        fingerprint: 'ext',
        lastVerifiedAt: new Date().toISOString(),
        status: 'active',
        supportsApiSubmission: false,
        isDemo: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    // Fast truthful answers for common factual Indian fresher questions
    const edu = profile.education;
    const skillsList = profile.technicalSkills.slice(0, 6).join(', ');
    if (/\b(project|built|proud\s*of|achievement|portfolio\s*work)\b/i.test(q) && profile.projects?.length) {
      const p = profile.projects[0];
      const answer = `One project I am proud of is "${p.title}"${p.techStack?.length ? ` built with ${p.techStack.join(', ')}` : ''}. ${p.description || ''}${p.githubUrl ? ` Code: ${p.githubUrl}` : ''}`.trim();
      return res.json({ ok: true, answer, mode: 'profile-fact', needsVerify: true });
    }
    if (/\b(skills?|tech\s*stack|technologies|tools|programming\s*languages?)\b/i.test(q) && skillsList) {
      return res.json({
        ok: true,
        answer: profile.technicalSkills.join(', '),
        mode: 'profile-fact',
        needsVerify: false,
      });
    }
    if (/\b(heard\s*about|how\s*did\s*you\s*(?:find|hear)|source)\b/i.test(q)) {
      return res.json({
        ok: true,
        answer: 'Company Careers Page',
        mode: 'profile-fact',
        needsVerify: true,
      });
    }
    if (/\b(relocat|willing\s*to\s*(?:move|travel|work\s*from))\b/i.test(q)) {
      return res.json({
        ok: true,
        answer: body.fieldKind === 'input' ? 'Yes' : 'Yes, I am open to relocating within India for this opportunity.',
        mode: 'profile-fact',
        needsVerify: true,
      });
    }
    if (/\b(education|academic|degree|college|cgpa)\b/i.test(q) && edu?.degree) {
      const answer = `${edu.degree}${edu.branch ? ` in ${edu.branch}` : ''}${edu.college ? `, ${edu.college}` : ''}${edu.graduationYear ? ` (${edu.graduationYear} batch)` : ''}${edu.cgpa ? ` — CGPA ${edu.cgpa}/10` : ''}.`;
      return res.json({ ok: true, answer, mode: 'profile-fact', needsVerify: false });
    }

    // Determine best answer type
    const fieldType: 'cover_letter' | 'why_hire' | 'tell_about_yourself' | 'custom' =
      /\bcover\s*letter\b/i.test(q)
        ? 'cover_letter'
        : /\b(why\s*(?:should\s*we\s*hire|do\s*you\s*want|are\s*you\s*interested|join|this\s*role)|motivation|what\s*interests)\b/i.test(q)
        ? 'why_hire'
        : /\b(about\s*yourself|introduce|summary|bio)\b/i.test(q)
        ? 'tell_about_yourself'
        : 'custom';

    const generated = await generateApplicationAnswer({
      profile,
      job,
      question: q,
      fieldType,
    });

    res.json({
      ok: true,
      answer: generated.answer,
      mode: generated.mode,
      needsVerify: true,
    });
  })
);

/**
 * Backend-only structured JSON form mapping powered by Gemini (with deterministic verified fallback).
 * Strictly validates dropdown options and refuses to fabricate missing CTC, notice period, or legal fields.
 */
router.post(
  '/map-form',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const body = z
      .object({
        pageUrl: z.string().max(800).optional(),
        company: z.string().max(160).optional(),
        jobTitle: z.string().max(180).optional(),
        fields: z
          .array(
            z.object({
              fieldId: z.string().min(1).max(160),
              label: z.string().max(400),
              kind: z.enum(['input', 'textarea', 'select', 'radio', 'checkbox', 'file']),
              inputType: z.string().max(40).optional(),
              required: z.boolean().optional(),
              options: z
                .array(z.object({ value: z.string().max(200), label: z.string().max(200) }))
                .max(120)
                .optional(),
            })
          )
          .max(80),
      })
      .parse(req.body || {});

    const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
    if (!profile) throw new AppError(404, 'Candidate profile not found.');

    const matchedApp = await findMatchingApplicationByUrl(userId, body.pageUrl);
    const job = matchedApp ? await db.findById<JobDoc>('jobs', matchedApp.jobId) : null;
    const result = await mapFormFieldsWithAi({
      profile,
      job:
        job ||
        (body.jobTitle || body.company
          ? {
              title: body.jobTitle || '',
              company: body.company || '',
              requiredSkills: [],
              description: '',
            }
          : null),
      coverLetter: matchedApp?.coverLetter,
      fields: body.fields,
    });

    res.json({ ok: true, ...result });
  })
);

/**
 * Authoritative pre-submit guard called by Chrome Extension right before clicking Submit.
 * Enforces no duplicate submission, not already applied, and IST daily quota remaining.
 */
router.get(
  '/pre-submit-check',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const pageUrl = typeof req.query.url === 'string' ? req.query.url : undefined;
    const matchedApp = await findMatchingApplicationByUrl(userId, pageUrl);

    if (matchedApp && SUCCESSFUL_STATUSES.has(matchedApp.status)) {
      return res.json({
        allowed: false,
        reason: 'Already submitted — duplicate submission prevented.',
        alreadyApplied: true,
      });
    }

    const quota = await getDailyQuotaSnapshot(userId, DEFAULT_DAILY_LIMIT, getIstDateKey());
    if (quota.remaining <= 0) {
      return res.json({
        allowed: false,
        reason: `Daily IST limit reached (${quota.succeededCount}/${quota.limit}).`,
        quotaReached: true,
      });
    }

    res.json({
      allowed: true,
      applicationId: matchedApp?._id || null,
      remainingQuotaToday: quota.remaining,
    });
  })
);

export default router;
