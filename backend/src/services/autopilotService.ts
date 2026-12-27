import { db } from '../db/database.js';
import { computeHybridMatch, isAutoApplyQualified } from './matchingService.js';
import { generateApplicationAnswer } from './aiClient.js';
import {
  sendRealEmailApplication,
  submitToAuthorizedGreenhouseApi,
  type RealDispatchResult,
  type SubmissionAdapter,
} from './applicationSubmitter.js';
import {
  buildDefaultAutomationRule,
  commitDailySlot,
  DEFAULT_DAILY_LIMIT,
  DEFAULT_MIN_MATCH_SCORE,
  DEFAULT_TIMEZONE,
  getDailyQuotaSnapshot,
  getIstDateKey,
  reserveDailySlot,
  SUCCESSFUL_STATUSES,
  withSubmissionLock,
} from './quotaService.js';
import {
  selectBestResumeForJob,
  verifyResumeBufferForSubmission,
  type ResumeFileConstraints,
} from './resumeSelectionService.js';
import {
  emitSmartNotification,
  pauseApplicationForHumanAction,
} from './applicationWorkflowService.js';
import { getEffectiveSmtp } from './integrationService.js';
import { recordAudit } from './auditService.js';
import type {
  ApplicationAnswerDoc,
  ApplicationDoc,
  AutomationRuleDoc,
  CandidateProfileDoc,
  JobDoc,
  JobPreferenceDoc,
  PendingActionType,
  WorkflowState,
} from '../models/types.js';

/**
 * Extracts ONLY a genuine direct-apply hiring/recruiting email explicitly listed in a job description.
 * Inspects surrounding context (±140 chars) and strictly rejects:
 *  - ADA / disability / reasonable accommodation assistance emails (e.g. "for accommodations contact hr@...")
 *  - privacy, legal, GDPR, DPO, security, ethics, fraud, press, media, support, billing, noreply emails
 */
export function extractRecruitingEmail(description: string): string | null {
  const text = description || '';
  const emailRx = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const blockedLocalOrDomain =
    /(noreply|no-reply|donotreply|privacy|legal|dpo|gdpr|accessibility|accommodat|ethics|security|abuse|press|media|support|billing|refund|helpdesk|example\.|test\.|sentry\.|wixpress)/i;
  const blockedContext =
    /(accommodat|disabilit|reasonable\s+adjust|assistive|equal\s+opportunity|\beeo\b|privacy|gdpr|data\s+protection|fraud|phishing|scam|suspicious|security\s+concern|report\s+an?\s+issue|whistleblow|ethics\s+hotline|press\s+inquir|media\s+inquir|customer\s+support|unsubscribe|technical\s+difficulty)/i;
  const preferredLocal =
    /^(careers?|jobs?|hiring|recruit(ing|ment|er)?|talent|apply|internships?)@/i;
  const applyContext =
    /(apply\s+(?:by|via)\s+e-?mail|send\s+(?:your\s+)?(?:resume|cv|application|portfolio)|e-?mail\s+(?:your\s+)?(?:resume|cv|application)|submit\s+(?:your\s+)?(?:resume|cv|application)\s+to|interested\s+candidates?\s+(?:can|may)\s+(?:send|email))/i;

  let m: RegExpExecArray | null;
  while ((m = emailRx.exec(text)) !== null) {
    const email = m[0];
    if (blockedLocalOrDomain.test(email)) continue;
    const ctxStart = Math.max(0, m.index - 140);
    const ctxEnd = Math.min(text.length, m.index + email.length + 140);
    const context = text.slice(ctxStart, ctxEnd);
    if (blockedContext.test(context)) continue;
    if (preferredLocal.test(email) || applyContext.test(context)) {
      return email;
    }
  }
  return null;
}

export function matchesTargetRole(jobTitle: string, targetRoles: string[]): boolean {
  if (!targetRoles || targetRoles.length === 0) return true;
  const title = jobTitle.toLowerCase();
  const nonCoreTechNiches = /\b(workday|salesforce|sap|oracle|netsuite|mulesoft|servicenow|dynamics|marketing|finance|payroll|hrbp|recruiter|counsel|legal|sales\s+engineer|account\s+executive|solutions\s+architect|communication\s+designer|graphic\s+designer)\b/i;

  for (const rawRole of targetRoles) {
    const role = rawRole.toLowerCase().trim();
    if (!role) continue;
    if (title.includes(role)) return true;
    const words = role.split(/\s+/).filter((w) => w.length >= 2);
    if (words.length >= 2 && words.every((w) => title.includes(w))) return true;
    if (nonCoreTechNiches.test(title) && !nonCoreTechNiches.test(role)) continue;
    if (role.includes('sde') && /\b(software\s+engineer|sde[\s-]?1|sde\s+intern|software\s+developer|full[\s-]?stack|backend\s+engineer|frontend\s+engineer)\b/.test(title)) return true;
    if (role.includes('full stack') && /full[\s-]?stack|software engineer/.test(title)) return true;
    if (role.includes('frontend') && /front[\s-]?end|react|ui engineer|web dev/.test(title)) return true;
    if (role.includes('backend') && /back[\s-]?end|node|java|python|api engineer/.test(title)) return true;
    if (role.includes('data analyst') && /data analyst|business analyst|analytics/.test(title)) return true;
    if (role.includes('qa') && /\bqa\b|quality|sdet|test/.test(title)) return true;
    if (role.includes('ai/ml') && /\bai\b|\bml\b|machine learning|data scientist/.test(title)) return true;
    if (role.includes('devops') && /devops|sre|cloud|platform engineer/.test(title)) return true;
  }
  return false;
}

const SENSITIVE_OR_LEGAL_RX =
  /\b(gender|race|ethnicity|veteran|disability|hispanic|latino|sexual\s*orientation|pronouns|citizenship|visa|sponsor|criminal|convicted|background\s*check|ssn|pan\s*card|aadhaar|passport|legal\s*declaration|under\s*penalty|certify\s*that|authorize\s*background|salary\s*expectation|current\s*ctc|notice\s*period|willing\s*to\s*sign|non-compete|bond)\b/i;

export interface JobFormContext {
  questions?: Array<{ question: string; required?: boolean; answer?: string; sensitive?: boolean }>;
  captchaDetected?: boolean;
  otpRequired?: boolean;
  sessionExpired?: boolean;
  resumeRequired?: boolean;
  resumeConstraints?: ResumeFileConstraints;
}

export interface AutoPilotRunOptions {
  ignoreEnabledFlag?: boolean;
  adapter?: SubmissionAdapter;
  includeDemoJobs?: boolean;
  jobContextByJobId?: Record<string, JobFormContext>;
  now?: Date;
}

export interface RejectedJobSummary {
  jobId: string;
  title: string;
  company: string;
  matchScore: number;
  eligible: boolean;
  reasons: string[];
}

export interface AutoPilotRunResult {
  ranAt: string;
  dateIst: string;
  timezone: string;
  autoPilotEnabled: boolean;
  minMatchScore: number;
  dailyLimit: number;
  successfulToday: number;
  remainingToday: number;
  candidatesEvaluated: number;
  targetRoleMatchedCount: number;
  eligibleAboveThreshold: number;
  directEmailReadyCount: number;
  autoSubmittedCount: number;
  autoPreparedCount: number;
  failedCount: number;
  skippedDuplicateCount: number;
  rejectedCount: number;
  limitReached: boolean;
  rejectedJobs: RejectedJobSummary[];
  items: Array<{
    jobId: string;
    title: string;
    company: string;
    companyLogo?: string;
    companyDomain?: string;
    matchScore: number;
    outcome:
      | 'auto_submitted'
      | 'auto_prepared_portal'
      | 'paused_review'
      | 'failed'
      | 'skipped_duplicate'
      | 'limit_reached';
    confirmationId?: string;
    resumeVersion?: string;
    resumeFileName?: string;
    resumeAttachVerified?: boolean;
    applyUrl: string;
    reason: string;
  }>;
  summary: string;
}

const lastRejectedByUser = new Map<string, RejectedJobSummary[]>();
const lastRunAtByUser = new Map<string, string>();
let lastGlobalAutoRunAt: string | null = null;

export function getLastGlobalAutoRunAt() {
  return lastGlobalAutoRunAt;
}

export function getLastRejectedForUser(userId: string): RejectedJobSummary[] {
  return lastRejectedByUser.get(userId) || [];
}

export function getLastRunAtForUser(userId: string): string | null {
  return lastRunAtByUser.get(userId) || null;
}

/**
 * Smart Auto-Apply Engine (default: 80% min match, 20 successful apps/day in Asia/Kolkata).
 *
 * Guarantees:
 *  - Paused automation performs zero submissions.
 *  - Mandatory eligibility (degree, graduation year, experience, strict location) always overrides score.
 *  - Strictly atomic Asia/Kolkata daily quota reservation + per-(userId, jobId) concurrency lock.
 *  - Selects & verifies candidate-approved resume matching JD; never attaches another candidate's file.
 *  - Never bypasses CAPTCHA, OTP, anti-bot checks, or legal/unknown declarations.
 *  - Never marks an application `applied` without genuine confirmation ID/evidence.
 */
export async function runAutoPilotForUser(
  userId: string,
  options?: AutoPilotRunOptions
): Promise<AutoPilotRunResult> {
  const nowDate = options?.now || new Date();
  const ranAt = nowDate.toISOString();
  const dateIst = getIstDateKey(nowDate);

  let rule = await db.findOne<AutomationRuleDoc>('automation_rules', { userId });
  if (!rule) {
    rule = await db.insert<AutomationRuleDoc>('automation_rules', buildDefaultAutomationRule(userId));
  }

  const effectiveMinScore = Math.max(
    0,
    Math.min(100, Number(rule.minMatchScore ?? DEFAULT_MIN_MATCH_SCORE))
  );
  const effectiveLimit = Math.max(
    1,
    Math.min(DEFAULT_DAILY_LIMIT, Number(rule.dailyApplicationLimit ?? DEFAULT_DAILY_LIMIT))
  );

  const initialQuota = await getDailyQuotaSnapshot(userId, effectiveLimit, dateIst);

  if (!rule.enabled && !options?.ignoreEnabledFlag) {
    return {
      ranAt,
      dateIst,
      timezone: DEFAULT_TIMEZONE,
      autoPilotEnabled: false,
      minMatchScore: effectiveMinScore,
      dailyLimit: effectiveLimit,
      successfulToday: initialQuota.succeededCount,
      remainingToday: initialQuota.remaining,
      candidatesEvaluated: 0,
      targetRoleMatchedCount: 0,
      eligibleAboveThreshold: 0,
      directEmailReadyCount: 0,
      autoSubmittedCount: 0,
      autoPreparedCount: 0,
      failedCount: 0,
      skippedDuplicateCount: 0,
      rejectedCount: 0,
      limitReached: initialQuota.remaining === 0,
      rejectedJobs: [],
      items: [],
      summary:
        'Smart Auto-Apply is currently paused. Click Resume Automation to enable automatic discovery and applications.',
    };
  }

  const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
  if (!profile) {
    return {
      ranAt,
      dateIst,
      timezone: DEFAULT_TIMEZONE,
      autoPilotEnabled: rule.enabled,
      minMatchScore: effectiveMinScore,
      dailyLimit: effectiveLimit,
      successfulToday: initialQuota.succeededCount,
      remainingToday: initialQuota.remaining,
      candidatesEvaluated: 0,
      targetRoleMatchedCount: 0,
      eligibleAboveThreshold: 0,
      directEmailReadyCount: 0,
      autoSubmittedCount: 0,
      autoPreparedCount: 0,
      failedCount: 0,
      skippedDuplicateCount: 0,
      rejectedCount: 0,
      limitReached: initialQuota.remaining === 0,
      rejectedJobs: [],
      items: [],
      summary: 'Complete your candidate profile before running Smart Auto-Apply.',
    };
  }

  const prefs = await db.findOne<JobPreferenceDoc>('job_preferences', { userId });
  const jobFilter: Record<string, any> = options?.includeDemoJobs
    ? { status: 'active' }
    : { status: 'active', isDemo: false };
  const activeJobs = await db.find<JobDoc>('jobs', jobFilter);
  const existingApps = await db.find<ApplicationDoc>('applications', { userId });
  const appliedJobIds = new Set(
    existingApps.filter((a) => SUCCESSFUL_STATUSES.has(a.status)).map((a) => a.jobId)
  );
  const existingAppByJobId = new Map(existingApps.map((a) => [a.jobId, a]));
  const smtpCfg = await getEffectiveSmtp(userId);

  const targetRoles = prefs?.targetRoles || [];
  const rejectedJobs: RejectedJobSummary[] = [];

  const scoredAll = activeJobs.map((job) => {
    const match = computeHybridMatch(profile, prefs, job);
    const isTargetRole = matchesTargetRole(job.title, targetRoles);
    const hasHiringEmail = Boolean(extractRecruitingEmail(job.description));
    return { job, match, isTargetRole, hasHiringEmail };
  });

  const targetRoleMatchedCount = scoredAll.filter((x) => x.isTargetRole).length;
  const directEmailReadyCount = scoredAll.filter(
    (x) => x.hasHiringEmail && (!rule!.requireEligible || x.match.eligible)
  ).length;

  const qualified = [];
  for (const entry of scoredAll) {
    const reasons: string[] = [];
    if (rule.requireEligible !== false && !entry.match.eligible) {
      reasons.push(...entry.match.eligibilityFailures);
    }
    if (targetRoles.length > 0 && !entry.isTargetRole) {
      reasons.push(`Role "${entry.job.title}" does not match your configured target roles.`);
    }
    if (entry.match.score < effectiveMinScore) {
      reasons.push(`Match score ${entry.match.score}% is below minimum threshold ${effectiveMinScore}%.`);
    }
    if (
      reasons.length > 0 ||
      (rule.requireEligible !== false && !isAutoApplyQualified(entry.match, effectiveMinScore))
    ) {
      rejectedJobs.push({
        jobId: entry.job._id,
        title: entry.job.title,
        company: entry.job.company,
        matchScore: entry.match.score,
        eligible: entry.match.eligible,
        reasons: reasons.length ? reasons : ['Did not meet Smart Auto-Apply criteria.'],
      });
      continue;
    }
    qualified.push(entry);
  }

  qualified.sort((a, b) => {
    if (a.isTargetRole !== b.isTargetRole) return a.isTargetRole ? -1 : 1;
    if (a.hasHiringEmail !== b.hasHiringEmail) return a.hasHiringEmail ? -1 : 1;
    return b.match.score - a.match.score;
  });

  let autoSubmittedCount = 0;
  let autoPreparedCount = 0;
  let failedCount = 0;
  let skippedDuplicateCount = 0;
  let limitReached = initialQuota.remaining === 0;
  const items: AutoPilotRunResult['items'] = [];

  for (const { job, match } of qualified) {
    const existingApp = existingAppByJobId.get(job._id);
    const hasLiveChannelNow = Boolean(
      options?.adapter ||
        (job.sourceType === 'greenhouse' && process.env.GREENHOUSE_API_KEY) ||
        (extractRecruitingEmail(job.description) && smtpCfg)
    );
    const hasHumanBlocker = Boolean(
      existingApp?.pendingAction &&
        ['otp_required', 'captcha_required', 'legal_declaration', 'session_expired'].includes(
          existingApp.pendingAction
        )
    );
    if (
      appliedJobIds.has(job._id) ||
      (existingApp &&
        (['withdrawn', 'rejected'].includes(existingApp.status) ||
          (['pending_review', 'ready_to_apply'].includes(existingApp.status) &&
            !hasLiveChannelNow &&
            !options?.jobContextByJobId?.[job._id]) ||
          hasHumanBlocker))
    ) {
      skippedDuplicateCount += 1;
      continue;
    }

    const lockResult = await withSubmissionLock(userId, job._id, async () => {
      // Double-check DB state inside lock to defeat races
      const latestApp = await db.findOne<ApplicationDoc>('applications', { userId, jobId: job._id });
      if (latestApp && SUCCESSFUL_STATUSES.has(latestApp.status)) {
        return { kind: 'duplicate' as const };
      }

      const ctx = options?.jobContextByJobId?.[job._id];

      // 1. Check session expiry (request login again; never bypass auth)
      if (ctx?.sessionExpired) {
        const reason = 'Employer portal session expired — please sign in again to resume.';
        await upsertPausedApplication(userId, job, match, latestApp, reason, ranAt, dateIst, 'session_expired');
        return { kind: 'paused' as const, reason };
      }

      // 2. Check OTP verification challenge (NEVER intercept, store, or bypass OTP)
      if (ctx?.otpRequired) {
        const reason = 'OTP verification required — complete directly on the legitimate employer page.';
        await upsertPausedApplication(userId, job, match, latestApp, reason, ranAt, dateIst, 'otp_required');
        return { kind: 'paused' as const, reason };
      }

      // 3. Check CAPTCHA or human verification (NEVER bypass)
      if (ctx?.captchaDetected) {
        const reason = 'CAPTCHA / human verification detected — paused for candidate to complete manually.';
        await upsertPausedApplication(userId, job, match, latestApp, reason, ranAt, dateIst, 'captcha_required');
        return { kind: 'paused' as const, reason };
      }

      // 4. Check unknown, sensitive, or legal declarations
      const questionList = ctx?.questions || [];
      const blockingQuestion = questionList.find(
        (q) =>
          q.sensitive ||
          (q.required !== false &&
            (!q.answer?.trim() || SENSITIVE_OR_LEGAL_RX.test(q.question)))
      );
      if (blockingQuestion && rule!.pauseOnUnknownQuestions !== false) {
        const isSensitive = Boolean(
          blockingQuestion.sensitive || SENSITIVE_OR_LEGAL_RX.test(blockingQuestion.question)
        );
        const reason = isSensitive
          ? `Sensitive or legal declaration requires candidate confirmation: "${blockingQuestion.question.slice(0, 120)}"`
          : `Unknown required application question requires candidate review: "${blockingQuestion.question.slice(0, 120)}"`;
        await upsertPausedApplication(
          userId,
          job,
          match,
          latestApp,
          reason,
          ranAt,
          dateIst,
          isSensitive ? 'legal_declaration' : 'manual_review'
        );
        return { kind: 'paused' as const, reason };
      }

      // 3. Intelligent JD-to-resume selection & strict ownership/format verification
      const resumeRequired = ctx?.resumeRequired !== false && rule!.autoAttachResume !== false;
      const resumeSelection = await selectBestResumeForJob(userId, job, ctx?.resumeConstraints);
      let resumeBuffer: Buffer | null = null;
      let resumeVerified = false;
      let resumeError: string | undefined;

      if (resumeSelection) {
        const verification = await verifyResumeBufferForSubmission(
          userId,
          resumeSelection.resume,
          ctx?.resumeConstraints
        );
        if (verification.valid && verification.buffer) {
          resumeBuffer = verification.buffer;
          resumeVerified = true;
        } else {
          resumeError = verification.error;
        }
      } else if (resumeRequired) {
        resumeError =
          'No candidate-approved PDF/DOCX resume matched this job and form constraints. Approve a valid resume in Resume Intelligence.';
      }

      const canAttemptAutoSubmit = Boolean(
        options?.adapter ||
          (job.sourceType === 'greenhouse' && process.env.GREENHOUSE_API_KEY) ||
          (extractRecruitingEmail(job.description) && smtpCfg)
      );

      // NEVER submit an application with missing/unverified mandatory resume
      if (canAttemptAutoSubmit && resumeRequired && (!resumeSelection || !resumeVerified)) {
        const reason = resumeError || 'Mandatory approved resume missing or failed verification.';
        await upsertPausedApplication(
          userId,
          job,
          match,
          latestApp,
          reason,
          ranAt,
          dateIst,
          'resume_upload_failed',
          resumeSelection?.resume._id,
          resumeSelection?.resume.versionLabel,
          resumeSelection?.resume.fileName,
          false
        );
        return { kind: 'paused' as const, reason };
      }

      // 4. Generate strictly truthful cover letter & answers in parallel (2x faster!)
      const [cover, whyHire] = await Promise.all([
        generateApplicationAnswer({
          profile,
          job,
          fieldType: 'cover_letter',
          question: `Cover letter for ${job.title} at ${job.company}`,
        }),
        generateApplicationAnswer({
          profile,
          job,
          fieldType: 'why_hire',
          question: `Why should ${job.company} hire you?`,
        }),
      ]);

      const recruitingEmail = extractRecruitingEmail(job.description);

      // If no authorized automated submission channel is available, prepare without consuming daily quota
      if (!canAttemptAutoSubmit) {
        const reason =
          'Tailored cover letter & answers prepared. Open on the employer portal with JobPilot Chrome Extension to auto-fill fields & attach your verified resume.';
        const saved = await saveApplicationRecord({
          userId,
          job,
          match,
          existing: latestApp,
          status: 'pending_review',
          method: 'review_and_apply',
          resumeId: resumeSelection?.resume._id,
          resumeVersion: resumeSelection?.resume.versionLabel,
          resumeFileName: resumeSelection?.resume.fileName,
          resumeAttachVerified: false,
          coverLetter: cover.answer,
          note: `[Smart Auto-Apply] ${reason}`,
          needsReviewReason: reason,
          ranAt,
          dateIst,
        });
        await savePreparedAnswers(userId, saved._id, job, cover, whyHire, false);
        return {
          kind: 'prepared' as const,
          reason,
          resumeVersion: resumeSelection?.resume.versionLabel,
          resumeFileName: resumeSelection?.resume.fileName,
        };
      }

      // 5. Atomically reserve 1 daily quota slot in Asia/Kolkata BEFORE dispatching
      const reservation = await reserveDailySlot(userId, effectiveLimit, dateIst);
      if (!reservation.allowed) {
        return { kind: 'limit_reached' as const };
      }

      let dispatch: RealDispatchResult;
      try {
        if (options?.adapter) {
          dispatch = await options.adapter.submit({
            profile,
            job,
            coverLetter: cover.answer,
            resume: resumeSelection?.resume || null,
            resumeBuffer,
            recruiterEmail: recruitingEmail,
            applicationQuestions: questionList,
            captchaDetected: ctx?.captchaDetected,
          });
        } else if (job.sourceType === 'greenhouse' && process.env.GREENHOUSE_API_KEY) {
          dispatch = await submitToAuthorizedGreenhouseApi({
            boardToken: job.sourceName.replace(/\s*\(Greenhouse\)$/i, '').trim(),
            jobId: job.sourceJobId,
            profile,
            coverLetter: cover.answer,
            resume: resumeSelection?.resume || null,
            resumeBuffer,
            requireResume: resumeRequired,
          });
        } else if (recruitingEmail && smtpCfg) {
          dispatch = await sendRealEmailApplication({
            recruiterEmail: recruitingEmail,
            profile,
            job,
            coverLetter: cover.answer,
            resume: resumeSelection?.resume || null,
            resumeBuffer,
            requireResume: resumeRequired,
          });
        } else {
          dispatch = {
            dispatched: false,
            channel: 'portal_required',
            message: 'Portal submission required.',
          };
        }
      } catch (err) {
        dispatch = {
          dispatched: false,
          channel: options?.adapter ? 'mock_adapter' : 'greenhouse_api',
          retryable: false,
          message: err instanceof Error ? err.message : String(err),
        };
      }

      // 6. Finalize slot strictly based on genuine confirmation outcome
      if (dispatch.dispatched && dispatch.confirmationId) {
        await commitDailySlot(userId, 'succeeded', dateIst);
        const method: ApplicationDoc['method'] =
          dispatch.channel === 'smtp_email' ? 'direct_email' : 'authorised_auto';
        const saved = await saveApplicationRecord({
          userId,
          job,
          match,
          existing: latestApp,
          status: 'applied',
          method,
          resumeId: resumeSelection?.resume._id,
          resumeVersion: resumeSelection?.resume.versionLabel,
          resumeFileName: resumeSelection?.resume.fileName,
          resumeAttachVerified: Boolean(dispatch.resumeAttachVerified ?? resumeVerified),
          confirmationId: dispatch.confirmationId,
          evidence: dispatch.evidence || {
            channel: dispatch.channel,
            confirmationId: dispatch.confirmationId,
            verifiedAt: ranAt,
          },
          coverLetter: cover.answer,
          note: `[Smart Auto-Apply] ${dispatch.message}`,
          ranAt,
          dateIst,
        });
        await savePreparedAnswers(userId, saved._id, job, cover, whyHire, true);
        return {
          kind: 'submitted' as const,
          confirmationId: dispatch.confirmationId,
          reason: dispatch.message,
          resumeVersion: resumeSelection?.resume.versionLabel,
          resumeFileName: resumeSelection?.resume.fileName,
          resumeAttachVerified: Boolean(dispatch.resumeAttachVerified ?? resumeVerified),
        };
      }

      if (dispatch.channel === 'portal_required') {
        await commitDailySlot(userId, 'released', dateIst);
        const saved = await saveApplicationRecord({
          userId,
          job,
          match,
          existing: latestApp,
          status: 'pending_review',
          method: 'review_and_apply',
          resumeId: resumeSelection?.resume._id,
          resumeVersion: resumeSelection?.resume.versionLabel,
          resumeFileName: resumeSelection?.resume.fileName,
          resumeAttachVerified: false,
          coverLetter: cover.answer,
          note: `[Smart Auto-Apply] ${dispatch.message}`,
          needsReviewReason: dispatch.message,
          ranAt,
          dateIst,
        });
        await savePreparedAnswers(userId, saved._id, job, cover, whyHire, false);
        return {
          kind: 'prepared' as const,
          reason: dispatch.message,
          resumeVersion: resumeSelection?.resume.versionLabel,
          resumeFileName: resumeSelection?.resume.fileName,
        };
      }

      // Genuine failure — release daily quota slot and mark `failed` (NEVER `applied`!)
      await commitDailySlot(userId, 'failed', dateIst);
      await saveApplicationRecord({
        userId,
        job,
        match,
        existing: latestApp,
        status: 'failed',
        method: dispatch.channel === 'smtp_email' ? 'direct_email' : 'authorised_auto',
        resumeId: resumeSelection?.resume._id,
        resumeVersion: resumeSelection?.resume.versionLabel,
        resumeFileName: resumeSelection?.resume.fileName,
        resumeAttachVerified: Boolean(dispatch.resumeAttachVerified),
        submissionError: dispatch.message,
        coverLetter: cover.answer,
        note: `[Smart Auto-Apply] Submission failed: ${dispatch.message}`,
        ranAt,
        dateIst,
      });
      return {
        kind: 'failed' as const,
        reason: dispatch.message,
        resumeVersion: resumeSelection?.resume.versionLabel,
        resumeFileName: resumeSelection?.resume.fileName,
      };
    });

    if (!lockResult.acquired || lockResult.value.kind === 'duplicate') {
      skippedDuplicateCount += 1;
      continue;
    }

    if (lockResult.value.kind === 'limit_reached') {
      limitReached = true;
      break;
    }

    if (lockResult.value.kind === 'submitted') {
      autoSubmittedCount += 1;
      appliedJobIds.add(job._id);
      items.push({
        jobId: job._id,
        title: job.title,
        company: job.company,
        companyLogo: job.companyLogo,
        companyDomain: job.companyDomain,
        matchScore: match.score,
        outcome: 'auto_submitted',
        confirmationId: lockResult.value.confirmationId,
        resumeVersion: lockResult.value.resumeVersion,
        resumeFileName: lockResult.value.resumeFileName,
        resumeAttachVerified: lockResult.value.resumeAttachVerified,
        applyUrl: job.applyUrl,
        reason: lockResult.value.reason,
      });
    } else if (lockResult.value.kind === 'paused') {
      autoPreparedCount += 1;
      items.push({
        jobId: job._id,
        title: job.title,
        company: job.company,
        companyLogo: job.companyLogo,
        companyDomain: job.companyDomain,
        matchScore: match.score,
        outcome: 'paused_review',
        applyUrl: job.applyUrl,
        reason: lockResult.value.reason,
      });
    } else if (lockResult.value.kind === 'failed') {
      failedCount += 1;
      items.push({
        jobId: job._id,
        title: job.title,
        company: job.company,
        companyLogo: job.companyLogo,
        companyDomain: job.companyDomain,
        matchScore: match.score,
        outcome: 'failed',
        resumeVersion: lockResult.value.resumeVersion,
        resumeFileName: lockResult.value.resumeFileName,
        applyUrl: job.applyUrl,
        reason: lockResult.value.reason,
      });
    } else {
      autoPreparedCount += 1;
      items.push({
        jobId: job._id,
        title: job.title,
        company: job.company,
        companyLogo: job.companyLogo,
        companyDomain: job.companyDomain,
        matchScore: match.score,
        outcome: 'auto_prepared_portal',
        resumeVersion: lockResult.value.resumeVersion,
        resumeFileName: lockResult.value.resumeFileName,
        applyUrl: job.applyUrl,
        reason: lockResult.value.reason,
      });
    }
  }

  lastRejectedByUser.set(userId, rejectedJobs.slice(0, 50));
  lastRunAtByUser.set(userId, ranAt);

  const finalQuota = await getDailyQuotaSnapshot(userId, effectiveLimit, dateIst);

  if (autoSubmittedCount > 0 || autoPreparedCount > 0 || failedCount > 0) {
    await emitSmartNotification({
      userId,
      type: 'application_update',
      title: `Smart Auto-Apply: ${autoSubmittedCount} sent · ${autoPreparedCount} review · ${failedCount} failed`,
      message: `IST quota today: ${finalQuota.succeededCount}/${finalQuota.limit} successful (${finalQuota.remaining} remaining).`,
      link: '/applications',
      applicationStatus: autoSubmittedCount > 0 ? 'applied' : failedCount > 0 ? 'failed' : 'pending_review',
      dedupeKey: `autopilot-summary::${dateIst}::${autoSubmittedCount}-${autoPreparedCount}-${failedCount}`,
    });
  }

  await recordAudit({
    userId,
    actorRole: 'candidate',
    action: 'AUTOPILOT_RUN',
    resource: 'automation_rules',
    metadata: {
      dateIst,
      minMatchScore: effectiveMinScore,
      dailyLimit: effectiveLimit,
      evaluated: activeJobs.length,
      qualified: qualified.length,
      rejected: rejectedJobs.length,
      autoSubmittedCount,
      autoPreparedCount,
      failedCount,
      skippedDuplicateCount,
      succeededToday: finalQuota.succeededCount,
    },
  });

  return {
    ranAt,
    dateIst,
    timezone: DEFAULT_TIMEZONE,
    autoPilotEnabled: rule.enabled,
    minMatchScore: effectiveMinScore,
    dailyLimit: effectiveLimit,
    successfulToday: finalQuota.succeededCount,
    remainingToday: finalQuota.remaining,
    candidatesEvaluated: activeJobs.length,
    targetRoleMatchedCount,
    eligibleAboveThreshold: qualified.length,
    directEmailReadyCount,
    autoSubmittedCount,
    autoPreparedCount,
    failedCount,
    skippedDuplicateCount,
    rejectedCount: rejectedJobs.length,
    limitReached,
    rejectedJobs: rejectedJobs.slice(0, 30),
    items,
    summary:
      items.length === 0
        ? limitReached
          ? `Daily Smart Auto-Apply quota (${finalQuota.succeededCount}/${effectiveLimit} in Asia/Kolkata) reached for ${dateIst}.`
          : `Evaluated ${activeJobs.length} job(s): ${qualified.length} qualified (≥${effectiveMinScore}% & eligible), ${rejectedJobs.length} rejected, ${skippedDuplicateCount} already handled.`
        : `Processed ${items.length} job(s): ${autoSubmittedCount} confirmed sent, ${autoPreparedCount} awaiting review, ${failedCount} failed (${finalQuota.succeededCount}/${effectiveLimit} IST quota used).`,
  };
}

async function upsertPausedApplication(
  userId: string,
  job: JobDoc,
  match: { score: number; eligible: boolean },
  existing: ApplicationDoc | null,
  reason: string,
  ranAt: string,
  dateIst: string,
  pendingAction: PendingActionType = 'manual_review',
  resumeId?: string,
  resumeVersion?: string,
  resumeFileName?: string,
  resumeAttachVerified?: boolean
) {
  const saved = await saveApplicationRecord({
    userId,
    job,
    match,
    existing,
    status: 'pending_review',
    method: 'review_and_apply',
    resumeId,
    resumeVersion,
    resumeFileName,
    resumeAttachVerified,
    needsReviewReason: reason,
    note: `[Paused for Review] ${reason}`,
    ranAt,
    dateIst,
  });
  return pauseApplicationForHumanAction({
    userId,
    application: saved,
    pendingAction,
    detail: reason,
    resumeId,
    savedFormState: {
      currentStep: pendingAction,
      resumeAttached: Boolean(resumeAttachVerified),
      resumeFileName,
      savedAt: ranAt,
    },
  });
}

async function saveApplicationRecord(params: {
  userId: string;
  job: JobDoc;
  match: { score: number; eligible: boolean };
  existing: ApplicationDoc | null;
  status: ApplicationDoc['status'];
  method: ApplicationDoc['method'];
  resumeId?: string;
  resumeVersion?: string;
  resumeFileName?: string;
  resumeAttachVerified?: boolean;
  confirmationId?: string;
  evidence?: Record<string, unknown>;
  submissionError?: string;
  needsReviewReason?: string;
  coverLetter?: string;
  note: string;
  ranAt: string;
  dateIst: string;
}): Promise<ApplicationDoc> {
  const { existing, job, status, ranAt } = params;
  const history = [
    ...(existing?.statusHistory || []),
    { status, note: params.note, at: ranAt },
  ];
  const patch: Partial<ApplicationDoc> = {
    userId: params.userId,
    jobId: job._id,
    company: job.company,
    companyDomain: job.companyDomain,
    companyLogo: job.companyLogo,
    jobTitle: job.title,
    location: job.location,
    sourceName: job.sourceName,
    applyUrl: job.applyUrl,
    status,
    method: params.method,
    ...(params.resumeId !== undefined ? { resumeId: params.resumeId } : {}),
    ...(params.resumeVersion !== undefined ? { resumeVersion: params.resumeVersion } : {}),
    ...(params.resumeFileName !== undefined ? { resumeFileName: params.resumeFileName } : {}),
    ...(params.resumeAttachVerified !== undefined
      ? { resumeAttachVerified: params.resumeAttachVerified }
      : {}),
    ...(params.confirmationId ? { confirmationId: params.confirmationId, submittedAt: ranAt } : {}),
    ...(status === 'failed' ? { failedAt: ranAt, submissionError: params.submissionError } : {}),
    ...(params.evidence ? { evidence: params.evidence } : {}),
    ...(params.needsReviewReason ? { needsReviewReason: params.needsReviewReason } : {}),
    ...(params.coverLetter !== undefined ? { coverLetter: params.coverLetter } : {}),
    workflowState: (
      status === 'applied'
        ? 'applied'
        : status === 'failed'
        ? 'failed'
        : status === 'pending_review'
        ? 'pending_review'
        : 'ready_to_submit'
    ) as WorkflowState,
    ...(status === 'applied' || status === 'failed' ? { pendingAction: 'none' as PendingActionType } : {}),
    applicationDate: existing?.applicationDate || ranAt,
    matchScore: params.match.score,
    eligibleAtApply: params.match.eligible,
    quotaDateIst: params.dateIst,
    attemptCount: (existing?.attemptCount || 0) + (status === 'applied' || status === 'failed' ? 1 : 0),
    isDemo: job.isDemo,
    statusHistory: history,
  };

  if (existing) {
    return (await db.updateOne<ApplicationDoc>('applications', { _id: existing._id }, patch))!;
  }
  return db.insert<ApplicationDoc>('applications', patch);
}

async function savePreparedAnswers(
  userId: string,
  applicationId: string,
  job: JobDoc,
  cover: { answer: string; confidence: 'medium' | 'needs_review' },
  whyHire: { answer: string; confidence: 'medium' | 'needs_review' },
  approved: boolean
) {
  await db.deleteMany('application_answers', { userId, jobId: job._id });
  await db.insert<ApplicationAnswerDoc>('application_answers', {
    userId,
    applicationId,
    jobId: job._id,
    question: `Cover letter for ${job.title} at ${job.company}`,
    answer: cover.answer,
    fieldType: 'cover_letter',
    source: 'ai_generated',
    approved,
    confidence: cover.confidence,
  });
  await db.insert<ApplicationAnswerDoc>('application_answers', {
    userId,
    applicationId,
    jobId: job._id,
    question: 'Why should we hire you?',
    answer: whyHire.answer,
    fieldType: 'why_hire',
    source: 'ai_generated',
    approved,
    confidence: whyHire.confidence,
  });
}

/**
 * Scheduled background runner executed every 30 min by the single-flight scheduler
 * for every user who opted into Smart Auto-Apply (`enabled: true`).
 */
export async function runScheduledAutoPilotForAllUsers(options?: {
  adapter?: SubmissionAdapter;
}): Promise<{ autoApplied: number; autoPrepared: number; autoFailed: number; usersProcessed: number }> {
  const activeRules = await db.find<AutomationRuleDoc>('automation_rules', { enabled: true });
  let autoApplied = 0;
  let autoPrepared = 0;
  let autoFailed = 0;
  let usersProcessed = 0;

  for (const rule of activeRules) {
    try {
      const res = await runAutoPilotForUser(rule.userId, { adapter: options?.adapter });
      autoApplied += res.autoSubmittedCount;
      autoPrepared += res.autoPreparedCount;
      autoFailed += res.failedCount;
      usersProcessed += 1;
    } catch {
      // isolate per-candidate failures
    }
  }
  lastGlobalAutoRunAt = new Date().toISOString();
  return { autoApplied, autoPrepared, autoFailed, usersProcessed };
}
