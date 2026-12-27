import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/database.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import { computeHybridMatch } from '../services/matchingService.js';
import {
  analyzeJobWithGemini,
  generateApplicationAnswer,
  generateFollowUpEmailWithGemini,
} from '../services/aiClient.js';
import {
  sendRealEmailApplication,
  submitToAuthorizedGreenhouseApi,
} from '../services/applicationSubmitter.js';
import {
  selectBestResumeForJob,
  verifyResumeBufferForSubmission,
} from '../services/resumeSelectionService.js';
import {
  commitDailySlot,
  DEFAULT_DAILY_LIMIT,
  getDailyQuotaSnapshot,
  getIstDateKey,
  reserveDailySlot,
  SUCCESSFUL_STATUSES,
  withSubmissionLock,
} from '../services/quotaService.js';
import {
  pauseApplicationForHumanAction,
  resumeApplicationWorkflow,
  emitSmartNotification,
} from '../services/applicationWorkflowService.js';
import { matchesTargetRole } from '../services/autopilotService.js';
import {
  getBrowserApplyStatus,
  skipCurrentBrowserJob,
  startBrowserApplyQueue,
  stopBrowserApply,
} from '../services/browserApplyService.js';
import { recordAudit } from '../services/auditService.js';
import { createId } from '../utils/crypto.js';
import type {
  ApplicationAnswerDoc,
  ApplicationDoc,
  ApplicationStatus,
  AutomationRuleDoc,
  CandidateProfileDoc,
  JobDoc,
  JobPreferenceDoc,
  NotificationDoc,
} from '../models/types.js';

const router = Router();
router.use(requireAuth);

const STATUS_VALUES: [ApplicationStatus, ...ApplicationStatus[]] = [
  'saved',
  'ready_to_apply',
  'pending_review',
  'applied',
  'failed',
  'assessment',
  'interview',
  'selected',
  'rejected',
  'withdrawn',
];

router.get(
  '/summary',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const [rule, apps] = await Promise.all([
      db.findOne<AutomationRuleDoc>('automation_rules', { userId }),
      db.find<ApplicationDoc>('applications', { userId }),
    ]);
    const limit = Math.min(DEFAULT_DAILY_LIMIT, rule?.dailyApplicationLimit ?? DEFAULT_DAILY_LIMIT);
    const quota = await getDailyQuotaSnapshot(userId, limit, getIstDateKey());
    res.json({
      quota,
      totals: {
        all: apps.length,
        awaitingReview: apps.filter((a) => a.status === 'pending_review' || a.status === 'ready_to_apply').length,
        awaitingOtp: apps.filter((a) => a.pendingAction === 'otp_required').length,
        awaitingCaptcha: apps.filter((a) => a.pendingAction === 'captcha_required').length,
        awaitingSession: apps.filter((a) => a.pendingAction === 'session_expired').length,
        applied: apps.filter((a) => SUCCESSFUL_STATUSES.has(a.status)).length,
        failed: apps.filter((a) => a.status === 'failed').length,
      },
    });
  })
);

/**
 * Live Pipeline Analytics & Skill-Gap Intelligence for the candidate's dashboard.
 */
router.get(
  '/analytics',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const [profile, prefs, activeJobs, apps] = await Promise.all([
      db.findOne<CandidateProfileDoc>('candidate_profiles', { userId }),
      db.findOne<JobPreferenceDoc>('job_preferences', { userId }),
      db.find<JobDoc>('jobs', { status: 'active', isDemo: false }),
      db.find<ApplicationDoc>('applications', { userId }),
    ]);

    const targetRoles = prefs?.targetRoles || [];
    const companyCounts = new Map<string, number>();
    const skillGaps = new Map<string, number>();
    let targetMatched = 0;
    let eligible80 = 0;

    if (profile) {
      for (const job of activeJobs) {
        const isTarget = matchesTargetRole(job.title, targetRoles);
        if (isTarget) targetMatched += 1;
        const m = computeHybridMatch(profile, prefs, job);
        if (m.eligible && m.score >= 80 && isTarget) {
          eligible80 += 1;
          companyCounts.set(job.company, (companyCounts.get(job.company) || 0) + 1);
          for (const sk of m.missingSkills || []) {
            skillGaps.set(sk, (skillGaps.get(sk) || 0) + 1);
          }
        }
      }
    }

    res.json({
      funnel: {
        discovered: activeJobs.length,
        targetMatched,
        eligible80,
        prepared: apps.filter((a) => a.status === 'pending_review' || a.status === 'ready_to_apply').length,
        applied: apps.filter((a) => SUCCESSFUL_STATUSES.has(a.status)).length,
        interviews: apps.filter((a) => a.status === 'interview' || a.status === 'assessment').length,
        failed: apps.filter((a) => a.status === 'failed').length,
      },
      topCompanies: Array.from(companyCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([company, count]) => ({ company, count })),
      topSkillGaps: Array.from(skillGaps.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([skill, count]) => ({ skill, count })),
    });
  })
);

/**
 * Safely removes ONLY unsubmitted `pending_review` drafts whose job is now ineligible
 * (senior / SDE II+ / Manager / Director / HR / Finance / Design / non-target).
 * NEVER deletes `applied`, `assessment`, `interview`, `selected`, or confirmed records!
 */
router.post(
  '/cleanup-ineligible',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const [profile, prefs, apps] = await Promise.all([
      db.findOne<CandidateProfileDoc>('candidate_profiles', { userId }),
      db.findOne<JobPreferenceDoc>('job_preferences', { userId }),
      db.find<ApplicationDoc>('applications', { userId, status: 'pending_review' }),
    ]);
    if (!profile) throw new AppError(400, 'Profile not found.');

    const targetRoles = prefs?.targetRoles || [];
    let removed = 0;
    for (const a of apps) {
      if (a.confirmationId || SUCCESSFUL_STATUSES.has(a.status)) continue;
      const job = await db.findById<JobDoc>('jobs', a.jobId);
      if (!job) continue;
      const m = computeHybridMatch(profile, prefs, job);
      const isTarget = matchesTargetRole(job.title, targetRoles);
      if (!m.eligible || (targetRoles.length > 0 && !isTarget)) {
        await db.deleteOne('applications', { _id: a._id });
        removed += 1;
      }
    }

    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: 'CLEANUP_INELIGIBLE_DRAFTS',
      resource: 'applications',
      metadata: { removed },
    });

    res.json({ ok: true, removed, message: `Removed ${removed} ineligible/senior draft(s). All confirmed & applied records preserved.` });
  })
);

router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const filter: Record<string, any> = { userId };
    if (status && status !== 'all') {
      if (status === 'otp_required' || status === 'captcha_required' || status === 'session_expired' || status === 'legal_declaration') {
        filter.pendingAction = status;
      } else {
        filter.status = status;
      }
    }

    const applications = await db.find<ApplicationDoc>('applications', filter, {
      sort: { updatedAt: -1 },
    });
    res.json({ applications });
  })
);

router.post(
  '/:id/resume',
  asyncHandler(async (req: AuthRequest, res) => {
    const { note } = z.object({ note: z.string().max(400).optional() }).parse(req.body || {});
    const result = await resumeApplicationWorkflow({
      userId: req.user!.id,
      applicationId: String(req.params.id),
      actorRole: req.user!.role,
      verificationNote: note,
    });
    if (!result.ok) {
      throw new AppError(result.application ? 409 : 404, result.reason || 'Unable to resume application.');
    }
    res.json({ application: result.application, message: 'Workflow resumed — ready to continue.' });
  })
);

router.post(
  '/:id/approve-declaration',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const app = await db.findOne<ApplicationDoc>('applications', {
      _id: String(req.params.id),
      userId,
    });
    if (!app) throw new AppError(404, 'Application not found.');
    if (SUCCESSFUL_STATUSES.has(app.status)) {
      throw new AppError(409, 'Application already submitted.');
    }
    const { approved } = z.object({ approved: z.boolean() }).parse(req.body);
    if (!approved) {
      throw new AppError(400, 'Candidate must explicitly confirm the declaration before continuing.');
    }
    const now = new Date().toISOString();
    const updated = await db.updateOne<ApplicationDoc>('applications', { _id: app._id }, {
      declarationApproved: true,
      pendingAction: 'none',
      workflowState: 'ready_to_submit',
      status: 'ready_to_apply',
      needsReviewReason: undefined,
      statusHistory: [
        ...(app.statusHistory || []),
        { status: 'ready_to_apply', note: 'Candidate explicitly approved legal/accuracy declaration.', at: now },
      ],
    });
    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: 'DECLARATION_APPROVED',
      resource: 'applications',
      resourceId: app._id,
    });
    res.json({ application: updated });
  })
);

router.post(
  '/:id/retry',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const app = await db.findOne<ApplicationDoc>('applications', {
      _id: String(req.params.id),
      userId,
    });
    if (!app) throw new AppError(404, 'Application not found.');
    if (SUCCESSFUL_STATUSES.has(app.status)) {
      throw new AppError(409, 'Application already confirmed submitted — cannot retry.');
    }
    const now = new Date().toISOString();
    const updated = await db.updateOne<ApplicationDoc>('applications', { _id: app._id }, {
      status: 'ready_to_apply',
      workflowState: 'ready_to_submit',
      pendingAction: 'none',
      submissionError: undefined,
      needsReviewReason: undefined,
      statusHistory: [
        ...(app.statusHistory || []),
        { status: 'ready_to_apply', note: 'Queued for retry by candidate.', at: now },
      ],
    });
    await emitSmartNotification({
      userId,
      type: 'application_update',
      title: `Retry Queued: ${app.company}`,
      message: `${app.jobTitle} moved back to Ready to Apply.`,
      company: app.company,
      jobTitle: app.jobTitle,
      applicationId: app._id,
      applicationUrl: app.applyUrl,
      applicationStatus: 'ready_to_apply',
      requiredAction: 'Open & complete submission',
      dedupeKey: `${app._id}::retry::${now.slice(0, 16)}`,
    });
    res.json({ application: updated });
  })
);

router.post(
  '/:id/cancel',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const app = await db.findOne<ApplicationDoc>('applications', {
      _id: String(req.params.id),
      userId,
    });
    if (!app) throw new AppError(404, 'Application not found.');
    if (SUCCESSFUL_STATUSES.has(app.status)) {
      throw new AppError(409, 'Cannot cancel an already submitted application.');
    }
    const now = new Date().toISOString();
    const updated = await db.updateOne<ApplicationDoc>('applications', { _id: app._id }, {
      status: 'withdrawn',
      workflowState: 'cancelled',
      pendingAction: 'none',
      statusHistory: [
        ...(app.statusHistory || []),
        { status: 'withdrawn', note: 'Workflow cancelled by candidate.', at: now },
      ],
    });
    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: 'WORKFLOW_CANCELLED',
      resource: 'applications',
      resourceId: app._id,
    });
    res.json({ application: updated });
  })
);

router.post(
  '/:id/pause',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const body = z
      .object({
        pendingAction: z.enum([
          'otp_required',
          'captcha_required',
          'manual_review',
          'legal_declaration',
          'resume_upload_failed',
          'session_expired',
          'profile_incomplete',
        ]),
        detail: z.string().min(2).max(400),
        savedFormState: z
          .object({
            currentStep: z.string().optional(),
            filledFields: z.array(z.string()).optional(),
            resumeAttached: z.boolean().optional(),
            resumeFileName: z.string().optional(),
            coverLetterAttached: z.boolean().optional(),
            missingFields: z.array(z.string()).optional(),
          })
          .optional(),
      })
      .parse(req.body);
    const app = await db.findOne<ApplicationDoc>('applications', {
      _id: String(req.params.id),
      userId,
    });
    if (!app) throw new AppError(404, 'Application not found.');
    const updated = await pauseApplicationForHumanAction({
      userId,
      application: app,
      pendingAction: body.pendingAction,
      detail: body.detail,
      savedFormState: body.savedFormState,
    });
    res.json({ application: updated });
  })
);

router.post(
  '/prepare',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const { jobId } = z.object({ jobId: z.string().min(1) }).parse(req.body);
    const job = await db.findById<JobDoc>('jobs', jobId);
    if (!job) throw new AppError(404, 'Job not found.');

    const existing = await db.findOne<ApplicationDoc>('applications', { userId, jobId });
    if (existing && ['applied', 'assessment', 'interview', 'selected'].includes(existing.status)) {
      throw new AppError(409, 'You have already submitted an application to this vacancy.');
    }

    const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
    if (!profile) throw new AppError(400, 'Please complete your candidate profile first.');
    const prefs = await db.findOne<JobPreferenceDoc>('job_preferences', { userId });
    const selectedResume = await selectBestResumeForJob(userId, job);
    const resume = selectedResume?.resume || null;
    const match = computeHybridMatch(profile, prefs, job);

    // Prepare standard truthful answers (always marked needs_review until candidate approves)
    const coverRes = await generateApplicationAnswer({
      profile,
      job,
      question: `Cover letter for ${job.title} at ${job.company}`,
      fieldType: 'cover_letter',
    });
    const whyHireRes = await generateApplicationAnswer({
      profile,
      job,
      question: `Why should ${job.company} hire you for ${job.title}?`,
      fieldType: 'why_hire',
    });

    const application =
      existing ||
      (await db.insert<ApplicationDoc>('applications', {
        userId,
        jobId: job._id,
        company: job.company,
        companyDomain: job.companyDomain,
        companyLogo: job.companyLogo,
        jobTitle: job.title,
        location: job.location,
        sourceName: job.sourceName,
        applyUrl: job.applyUrl,
        status: 'pending_review',
        method: job.supportsApiSubmission ? 'review_and_apply' : 'external_redirect',
        resumeId: resume?._id,
        resumeVersion: resume?.versionLabel,
        resumeFileName: resume?.fileName,
        matchScore: match.score,
        eligibleAtApply: match.eligible,
        coverLetter: coverRes.answer,
        isDemo: job.isDemo,
        statusHistory: [
          {
            status: 'pending_review',
            note: 'Application package prepared for candidate review.',
            at: new Date().toISOString(),
          },
        ],
      }));

    // Upsert prepared answers
    await db.deleteMany('application_answers', { userId, jobId });
    const coverAns = await db.insert<ApplicationAnswerDoc>('application_answers', {
      userId,
      applicationId: application._id,
      jobId,
      question: `Cover letter for ${job.title} at ${job.company}`,
      answer: coverRes.answer,
      fieldType: 'cover_letter',
      source: 'ai_generated',
      approved: false,
      confidence: coverRes.confidence,
    });
    const whyAns = await db.insert<ApplicationAnswerDoc>('application_answers', {
      userId,
      applicationId: application._id,
      jobId,
      question: 'Why should we hire you?',
      answer: whyHireRes.answer,
      fieldType: 'why_hire',
      source: 'ai_generated',
      approved: false,
      confidence: whyHireRes.confidence,
    });

    const mappedFields = [
      { field: 'Full Name', value: profile.fullName, valid: Boolean(profile.fullName) },
      { field: 'Email', value: profile.email, valid: Boolean(profile.email) },
      { field: 'Phone', value: profile.phone, valid: Boolean(profile.phone) },
      { field: 'City', value: profile.city, valid: Boolean(profile.city) },
      { field: 'College / University', value: profile.education?.college || '', valid: Boolean(profile.education?.college) },
      { field: 'Degree & Branch', value: `${profile.education?.degree || ''} ${profile.education?.branch || ''}`.trim(), valid: Boolean(profile.education?.degree) },
      { field: 'Graduation Year', value: String(profile.education?.graduationYear || ''), valid: Boolean(profile.education?.graduationYear) },
      { field: 'LinkedIn', value: profile.linkedinUrl || '', valid: Boolean(profile.linkedinUrl) },
      { field: 'GitHub', value: profile.githubUrl || '', valid: Boolean(profile.githubUrl) },
      { field: 'Resume', value: resume ? `${resume.fileName} (${resume.versionLabel})` : 'Not uploaded', valid: Boolean(resume) },
    ];

    res.json({
      application,
      job,
      match,
      mappedFields,
      answers: [coverAns, whyAns],
      modeInfo: {
        supportsApiSubmission: job.supportsApiSubmission,
        isDemo: job.isDemo,
        note: job.supportsApiSubmission
          ? job.isDemo
            ? 'Sample sandbox workflow: simulates verified submission confirmation locally. Never contacts real employers.'
            : 'Authorised submission supported. Review every answer before confirming.'
          : 'This source requires submitting on the employer career page. Use the JobPilot Chrome Extension to autofill permitted fields, then confirm once submitted.',
      },
    });
  })
);

router.post(
  '/submit',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const body = z
      .object({
        jobId: z.string().min(1),
        method: z
          .enum([
            'review_and_apply',
            'authorised_auto',
            'browser_extension',
            'direct_email',
            'external_redirect',
          ])
          .default('review_and_apply'),
        candidateConfirmed: z.boolean(),
        coverLetter: z.string().max(5000).optional(),
        recruiterEmail: z.string().email().optional().or(z.literal('')),
        externalConfirmationId: z.string().max(120).optional(),
        notes: z.string().max(1000).optional(),
      })
      .parse(req.body);

    const job = await db.findById<JobDoc>('jobs', body.jobId);
    if (!job) throw new AppError(404, 'Job not found.');

    // Duplicate prevention
    const existing = await db.findOne<ApplicationDoc>('applications', { userId, jobId: job._id });
    if (existing && ['applied', 'assessment', 'interview', 'selected'].includes(existing.status)) {
      throw new AppError(409, 'Duplicate application prevented: already applied to this vacancy.');
    }

    // Safety rule: never submit unverified answers or claim success without confirmation
    if (body.method === 'authorised_auto') {
      const rule = await db.findOne<AutomationRuleDoc>('automation_rules', { userId });
      if (!rule?.enabled || !rule.optInAcceptedAt) {
        throw new AppError(403, 'Authorised automatic submission requires explicit opt-in in Automation Rules.');
      }
      if (!job.supportsApiSubmission) {
        throw new AppError(
          400,
          'This job source does not permit automatic API submission. Use Review & Apply or Browser Extension.'
        );
      }
    } else if (!body.candidateConfirmed) {
      throw new AppError(400, 'Please review and confirm your application before submitting.');
    }

    const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
    const prefs = await db.findOne<JobPreferenceDoc>('job_preferences', { userId });
    const selectedResume = await selectBestResumeForJob(userId, job);
    const resume = selectedResume?.resume || null;
    const match = profile ? computeHybridMatch(profile, prefs, job) : null;

    if (body.method === 'authorised_auto' && match && !match.eligible) {
      throw new AppError(400, `Paused: mandatory eligibility failed (${match.eligibilityFailures[0]})`);
    }

    let verifiedResumeBuffer: Buffer | null = null;
    if (resume) {
      const check = await verifyResumeBufferForSubmission(userId, resume);
      if (check.valid && check.buffer) {
        verifiedResumeBuffer = check.buffer;
      } else if (body.method === 'authorised_auto' || body.method === 'direct_email') {
        throw new AppError(400, `Paused: ${check.error || 'Resume verification failed.'}`);
      }
    } else if (body.method === 'authorised_auto' && !job.isDemo) {
      throw new AppError(400, 'Upload and approve a PDF or DOCX resume before automatic submission.');
    }

    const ruleForQuota = await db.findOne<AutomationRuleDoc>('automation_rules', { userId });
    const dailyLimit = Math.min(
      DEFAULT_DAILY_LIMIT,
      ruleForQuota?.dailyApplicationLimit ?? DEFAULT_DAILY_LIMIT
    );
    const dateIst = getIstDateKey();

    const lockedResult = await withSubmissionLock(userId, job._id, async () => {
      const now = new Date().toISOString();
      let confirmationId: string | undefined;
      let status: ApplicationStatus = 'pending_review';
      let submittedAt: string | undefined;
      let failedAt: string | undefined;
      let submissionError: string | undefined;
      let resumeAttachVerified = false;
      let evidence: Record<string, unknown> | undefined;
      let dispatchNote = '';
      let slotReserved = false;

      if (body.method === 'direct_email' || body.method === 'authorised_auto' || job.isDemo) {
        const resv = await reserveDailySlot(userId, dailyLimit, dateIst);
        if (!resv.allowed) {
          throw new AppError(
            429,
            `Daily application limit reached (${resv.snapshot.succeededCount}/${resv.snapshot.limit} in Asia/Kolkata).`
          );
        }
        slotReserved = true;
      }

      try {
        if (body.method === 'direct_email' && body.recruiterEmail?.trim() && profile) {
          const dispatch = await sendRealEmailApplication({
            recruiterEmail: body.recruiterEmail.trim(),
            profile,
            job,
            coverLetter: body.coverLetter || '',
            resume,
            resumeBuffer: verifiedResumeBuffer,
          });
          dispatchNote = dispatch.message;
          if (!dispatch.dispatched) {
            if (slotReserved) await commitDailySlot(userId, 'failed', dateIst);
            throw new AppError(400, dispatch.message);
          }
          confirmationId = dispatch.confirmationId;
          resumeAttachVerified = Boolean(dispatch.resumeAttachVerified);
          evidence = dispatch.evidence;
          status = 'applied';
          submittedAt = now;
          if (slotReserved) await commitDailySlot(userId, 'succeeded', dateIst);
        } else if (job.isDemo) {
          // Sample sandbox confirmation (only for non-live mock tests)
          confirmationId = `DEMO-CONFIRM-${createId().slice(0, 8).toUpperCase()}`;
          status = 'applied';
          submittedAt = now;
          evidence = { channel: 'demo_sandbox', verifiedAt: now };
          dispatchNote = 'Sample sandbox test confirmation (no real employer contacted).';
          if (slotReserved) await commitDailySlot(userId, 'succeeded', dateIst);
        } else if (body.externalConfirmationId?.trim()) {
          confirmationId = body.externalConfirmationId.trim();
          status = 'applied';
          submittedAt = now;
          evidence = { channel: 'external_confirmation', confirmationId, verifiedAt: now };
          dispatchNote = 'Confirmed by candidate with real employer confirmation ID.';
          if (slotReserved) await commitDailySlot(userId, 'released', dateIst);
        } else if (job.sourceType === 'greenhouse' && body.method === 'authorised_auto' && profile) {
          const ghDispatch = await submitToAuthorizedGreenhouseApi({
            boardToken: job.sourceName.replace(/\s*\(Greenhouse\)$/i, '').trim(),
            jobId: job.sourceJobId,
            profile,
            coverLetter: body.coverLetter || '',
            resume,
            resumeBuffer: verifiedResumeBuffer,
          });
          dispatchNote = ghDispatch.message;
          if (ghDispatch.dispatched) {
            confirmationId = ghDispatch.confirmationId;
            resumeAttachVerified = Boolean(ghDispatch.resumeAttachVerified);
            evidence = ghDispatch.evidence;
            status = 'applied';
            submittedAt = now;
            if (slotReserved) await commitDailySlot(userId, 'succeeded', dateIst);
          } else {
            if (slotReserved) {
              await commitDailySlot(
                userId,
                ghDispatch.channel === 'portal_required' ? 'released' : 'failed',
                dateIst
              );
            }
            if (ghDispatch.channel === 'portal_required') {
              status = 'pending_review';
            } else {
              status = 'failed';
              failedAt = now;
              submissionError = ghDispatch.message;
            }
          }
        } else {
          if (slotReserved) await commitDailySlot(userId, 'released', dateIst);
          // Honest real mode: NEVER claim "Applied" until confirmed by API, SMTP, or candidate!
          status = 'ready_to_apply';
          dispatchNote =
            'Open the official employer application URL to finish submitting, then enter your real confirmation ID to mark Applied.';
        }
      } catch (err) {
        if (err instanceof AppError) throw err;
        if (slotReserved) await commitDailySlot(userId, 'failed', dateIst);
        throw err;
      }

      const historyEntry = {
        status,
        note: confirmationId
          ? `Confirmed (${confirmationId}) via ${body.method}. ${dispatchNote}`.trim()
          : dispatchNote,
        at: now,
      };

      const payload: Partial<ApplicationDoc> = {
        userId,
        jobId: job._id,
        company: job.company,
        companyDomain: job.companyDomain,
        companyLogo: job.companyLogo,
        jobTitle: job.title,
        location: job.location,
        sourceName: job.sourceName,
        applyUrl: job.applyUrl,
        status,
        method: body.method,
        resumeId: resume?._id,
        resumeVersion: resume?.versionLabel,
        resumeFileName: resume?.fileName,
        resumeAttachVerified,
        confirmationId,
        submittedAt,
        failedAt,
        submissionError,
        evidence,
        quotaDateIst: dateIst,
        applicationDate: submittedAt || now,
        notes: body.notes,
        matchScore: match?.score,
        eligibleAtApply: match?.eligible,
        coverLetter: body.coverLetter,
        attemptCount: (existing?.attemptCount || 0) + 1,
        isDemo: job.isDemo,
        statusHistory: existing ? [...(existing.statusHistory || []), historyEntry] : [historyEntry],
      };

      const application = existing
        ? await db.updateOne<ApplicationDoc>('applications', { _id: existing._id }, payload)
        : await db.insert<ApplicationDoc>('applications', payload);

      return { application, dispatchNote, confirmationId };
    });

    if (!lockedResult.acquired) {
      throw new AppError(409, 'Submission already in progress for this vacancy.');
    }

    const { application, dispatchNote, confirmationId } = lockedResult.value;

    await db.insert<NotificationDoc>('notifications', {
      userId,
      type: 'application_update',
      title: confirmationId ? `Application Confirmed: ${job.company}` : `Ready to Apply: ${job.company}`,
      message: confirmationId
        ? `Your application for ${job.title} has confirmation ID ${confirmationId}.${job.isDemo ? ' (Sample sandbox confirmation)' : ''}`
        : dispatchNote,
      link: '/applications',
      read: false,
      emailSent: false,
    });

    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: confirmationId ? 'APPLICATION_SUBMITTED' : 'APPLICATION_READY',
      resource: 'applications',
      resourceId: application?._id,
      metadata: { jobId: job._id, isDemo: job.isDemo, method: body.method, confirmationId },
    });

    res.status(existing ? 200 : 201).json({ application, dispatchNote });
  })
);

router.patch(
  '/:id/status',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const body = z
      .object({
        status: z.enum(STATUS_VALUES),
        note: z.string().max(600).optional(),
        interviewDate: z.string().optional(),
        assessmentDeadline: z.string().optional(),
        confirmationId: z.string().max(120).optional(),
        notes: z.string().max(1500).optional(),
      })
      .parse(req.body);

    const app = await db.findOne<ApplicationDoc>('applications', {
      _id: String(req.params.id),
      userId,
    });
    if (!app) throw new AppError(404, 'Application not found.');

    const updated = await db.updateOne<ApplicationDoc>('applications', { _id: app._id }, {
      status: body.status,
      ...(body.interviewDate !== undefined ? { interviewDate: body.interviewDate } : {}),
      ...(body.assessmentDeadline !== undefined ? { assessmentDeadline: body.assessmentDeadline } : {}),
      ...(body.confirmationId !== undefined ? { confirmationId: body.confirmationId } : {}),
      ...(body.notes !== undefined ? { notes: body.notes } : {}),
      statusHistory: [
        ...(app.statusHistory || []),
        { status: body.status, note: body.note, at: new Date().toISOString() },
      ],
    });
    res.json({ application: updated });
  })
);

router.post(
  '/assist',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const body = z
      .object({
        jobId: z.string().min(1),
        fieldType: z.enum(['cover_letter', 'why_hire', 'tell_about_yourself', 'custom']),
        question: z.string().max(500).default(''),
      })
      .parse(req.body);

    const job = await db.findById<JobDoc>('jobs', body.jobId);
    if (!job) throw new AppError(404, 'Job not found.');
    const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
    if (!profile) throw new AppError(400, 'Complete your profile first.');

    const generated = await generateApplicationAnswer({
      profile,
      job,
      fieldType: body.fieldType,
      question: body.question || body.fieldType.replace(/_/g, ' '),
    });

    res.json(generated);
  })
);

router.post(
  '/ai-analyze-job',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const { jobId } = z.object({ jobId: z.string().min(1) }).parse(req.body);
    const job = await db.findById<JobDoc>('jobs', jobId);
    if (!job) throw new AppError(404, 'Job not found.');
    const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
    if (!profile) throw new AppError(400, 'Complete your profile first.');
    const analysis = await analyzeJobWithGemini({ profile, job });
    res.json(analysis);
  })
);

router.post(
  '/browser-apply',
  asyncHandler(async (req: AuthRequest, res) => {
    const body = z
      .object({
        jobId: z.string().optional(),
        autoSubmit: z.boolean().default(true),
        maxJobs: z.number().int().min(1).max(20).optional(),
      })
      .parse(req.body || {});
    try {
      const session = await startBrowserApplyQueue(req.user!.id, body);
      res.status(202).json(session);
    } catch (err) {
      throw new AppError(400, err instanceof Error ? err.message : String(err));
    }
  })
);

router.get(
  '/browser-apply/status',
  asyncHandler(async (req: AuthRequest, res) => {
    res.json({ session: getBrowserApplyStatus(req.user!.id) });
  })
);

router.post(
  '/browser-apply/stop',
  asyncHandler(async (req: AuthRequest, res) => {
    res.json(stopBrowserApply(req.user!.id));
  })
);

router.post(
  '/browser-apply/skip',
  asyncHandler(async (req: AuthRequest, res) => {
    res.json(skipCurrentBrowserJob(req.user!.id));
  })
);

router.post(
  '/ai-followup-email',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const { jobId } = z.object({ jobId: z.string().min(1) }).parse(req.body);
    const job = await db.findById<JobDoc>('jobs', jobId);
    if (!job) throw new AppError(404, 'Job not found.');
    const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
    if (!profile) throw new AppError(400, 'Complete your profile first.');
    const draft = await generateFollowUpEmailWithGemini({ profile, job });
    res.json(draft);
  })
);

router.get(
  '/answers',
  asyncHandler(async (req: AuthRequest, res) => {
    const jobId = typeof req.query.jobId === 'string' ? req.query.jobId : undefined;
    const filter: Record<string, any> = { userId: req.user!.id };
    if (jobId) filter.jobId = jobId;
    const answers = await db.find<ApplicationAnswerDoc>('application_answers', filter, {
      sort: { updatedAt: -1 },
    });
    res.json({ answers });
  })
);

router.patch(
  '/answers/:id',
  asyncHandler(async (req: AuthRequest, res) => {
    const { answer, approved } = z
      .object({ answer: z.string().max(5000).optional(), approved: z.boolean().optional() })
      .parse(req.body);
    const updated = await db.updateOne<ApplicationAnswerDoc>(
      'application_answers',
      { _id: String(req.params.id), userId: req.user!.id },
      {
        ...(answer !== undefined ? { answer, source: 'user_edited' } : {}),
        ...(approved !== undefined ? { approved } : {}),
      }
    );
    if (!updated) throw new AppError(404, 'Answer not found.');
    res.json({ answer: updated });
  })
);

export default router;
