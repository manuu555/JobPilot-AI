import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/database.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import { computeProfileCompletion } from '../services/profileService.js';
import { recomputeMatchesForUser } from '../services/ingestionService.js';
import {
  extractRecruitingEmail,
  getLastGlobalAutoRunAt,
  getLastRejectedForUser,
  getLastRunAtForUser,
  matchesTargetRole,
  runAutoPilotForUser,
} from '../services/autopilotService.js';
import {
  buildDefaultAutomationRule,
  DEFAULT_DAILY_LIMIT,
  DEFAULT_DISCOVERY_INTERVAL_MINUTES,
  DEFAULT_MIN_MATCH_SCORE,
  DEFAULT_TIMEZONE,
  getDailyQuotaSnapshot,
  getIstDateKey,
  SUCCESSFUL_STATUSES,
} from '../services/quotaService.js';
import { computeHybridMatch } from '../services/matchingService.js';
import {
  getSchedulerStatus,
  rescheduleDiscoveryInterval,
  runDiscoveryAndAutoApplyCycle,
} from '../queues/ingestionQueue.js';
import { getEffectiveGemini, getEffectiveSmtp } from '../services/integrationService.js';
import { recordAudit } from '../services/auditService.js';
import type {
  ApplicationDoc,
  AutomationRuleDoc,
  CandidateProfileDoc,
  InterviewDoc,
  JobDoc,
  JobMatchDoc,
  JobPreferenceDoc,
  NotificationDoc,
  SavedJobDoc,
  UserDoc,
} from '../models/types.js';

const router = Router();

const educationSchema = z.object({
  college: z.string().max(180).default(''),
  university: z.string().max(180).default(''),
  degree: z.string().max(100).default(''),
  branch: z.string().max(120).default(''),
  graduationYear: z.number().int().min(2015).max(2035),
  cgpa: z.number().min(0).max(10).optional().nullable(),
  percentage: z.number().min(0).max(100).optional().nullable(),
  backlogs: z.number().int().min(0).max(30).optional(),
});

const projectSchema = z.object({
  title: z.string().min(1).max(140),
  description: z.string().max(1200).default(''),
  techStack: z.array(z.string()).default([]),
  githubUrl: z.string().max(300).optional().or(z.literal('')),
  liveUrl: z.string().max(300).optional().or(z.literal('')),
});

const experienceSchema = z.object({
  company: z.string().min(1).max(140),
  role: z.string().min(1).max(140),
  type: z.enum(['internship', 'full-time', 'freelance', 'apprenticeship']).default('internship'),
  startDate: z.string().max(40).default(''),
  endDate: z.string().max(40).optional(),
  current: z.boolean().optional(),
  location: z.string().max(120).optional(),
  description: z.string().max(1200).default(''),
  skillsUsed: z.array(z.string()).optional(),
});

const profileUpdateSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  email: z.string().email().max(160).optional(),
  phone: z.string().max(30).optional(),
  city: z.string().max(80).optional(),
  state: z.string().max(80).optional(),
  country: z.string().max(80).optional(),
  homeAddress: z.string().max(300).optional().or(z.literal('')),
  headline: z.string().max(180).optional(),
  summary: z.string().max(1500).optional(),
  githubUrl: z.string().max(300).optional().or(z.literal('')),
  linkedinUrl: z.string().max(300).optional().or(z.literal('')),
  portfolioUrl: z.string().max(300).optional().or(z.literal('')),
  currentCompany: z.string().max(140).optional().or(z.literal('')),
  currentCtcLpa: z.number().min(0).max(500).optional().nullable(),
  expectedCtcLpa: z.number().min(0).max(500).optional().nullable(),
  noticePeriodDays: z.number().int().min(0).max(365).optional().nullable(),
  eeoPreferences: z
    .object({
      gender: z.string().max(80).optional(),
      hispanicLatino: z.string().max(80).optional(),
      veteranStatus: z.string().max(120).optional(),
      disabilityStatus: z.string().max(120).optional(),
      raceEthnicity: z.string().max(120).optional(),
    })
    .optional(),
  workDeclarations: z
    .object({
      hasEmploymentRestrictions: z.enum(['Yes', 'No', '']).optional(),
      authorizedToWorkInIndia: z.enum(['Yes', 'No', '']).optional(),
      requiresVisaSponsorship: z.enum(['Yes', 'No', '']).optional(),
      governmentProcurementHistory: z.enum(['Yes', 'No', '']).optional(),
    })
    .optional(),
  checkboxConsents: z
    .object({
      privacyPolicyConsent: z.boolean().optional(),
      confidentialInfoConsent: z.boolean().optional(),
      gdprDemographicConsent: z.boolean().optional(),
    })
    .optional(),
  codingProfiles: z
    .object({
      codeforcesRating: z.string().max(40).optional(),
      codechefRating: z.string().max(40).optional(),
      leetcodeRating: z.string().max(40).optional(),
    })
    .optional(),
  technicalSkills: z.array(z.string().max(60)).optional(),
  softSkills: z.array(z.string().max(60)).optional(),
  certifications: z.array(z.string().max(160)).optional(),
  languages: z.array(z.string().max(60)).optional(),
  education: educationSchema.optional(),
  projects: z.array(projectSchema).optional(),
  experience: z.array(experienceSchema).optional(),
  markOnboardingComplete: z.boolean().optional(),
});

const preferencesSchema = z.object({
  targetRoles: z.array(z.string().max(80)).optional(),
  preferredCities: z.array(z.string().max(80)).optional(),
  workModes: z.array(z.enum(['remote', 'hybrid', 'onsite'])).optional(),
  employmentTypes: z
    .array(z.enum(['full-time', 'internship', 'graduate-trainee', 'entry-level', 'apprenticeship']))
    .optional(),
  minSalaryLpa: z.number().min(0).max(200).optional().nullable(),
  preferredIndustries: z.array(z.string().max(80)).optional(),
  openToRelocation: z.boolean().optional(),
  emailAlerts: z.boolean().optional(),
  deadlineReminders: z.boolean().optional(),
});

router.get(
  '/profile',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    let profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
    if (!profile) {
      profile = await db.insert<CandidateProfileDoc>('candidate_profiles', {
        userId,
        fullName: req.user!.name,
        email: req.user!.email,
        phone: '',
        city: '',
        state: '',
        country: 'India',
        technicalSkills: [],
        softSkills: [],
        certifications: [],
        languages: ['English'],
        education: { college: '', university: '', degree: '', branch: '', graduationYear: 2026, backlogs: 0 },
        projects: [],
        experience: [],
        profileCompletion: 10,
      });
    }
    const prefs = await db.findOne<JobPreferenceDoc>('job_preferences', { userId });
    const resumeCount = await db.count('resumes', { userId });
    const completion = computeProfileCompletion(profile, prefs, resumeCount > 0);
    if (completion !== profile.profileCompletion) {
      profile = (await db.updateOne<CandidateProfileDoc>(
        'candidate_profiles',
        { _id: profile._id },
        { profileCompletion: completion }
      ))!;
    }
    res.json({ profile, preferences: prefs });
  })
);

router.put(
  '/profile',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const body = profileUpdateSchema.parse(req.body);
    const existing = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
    if (!existing) throw new AppError(404, 'Candidate profile not found');

    const { markOnboardingComplete, ...updates } = body;
    const merged: CandidateProfileDoc = {
      ...existing,
      ...updates,
      currentCtcLpa: updates.currentCtcLpa === null ? undefined : (updates.currentCtcLpa ?? existing.currentCtcLpa),
      expectedCtcLpa: updates.expectedCtcLpa === null ? undefined : (updates.expectedCtcLpa ?? existing.expectedCtcLpa),
      noticePeriodDays: updates.noticePeriodDays === null ? undefined : (updates.noticePeriodDays ?? existing.noticePeriodDays),
      checkboxConsents: updates.checkboxConsents
        ? { ...existing.checkboxConsents, ...updates.checkboxConsents, updatedAt: new Date().toISOString() }
        : existing.checkboxConsents,
      codingProfiles: updates.codingProfiles
        ? { ...existing.codingProfiles, ...updates.codingProfiles }
        : existing.codingProfiles,
      education: updates.education
        ? {
            ...existing.education,
            ...updates.education,
            cgpa: updates.education.cgpa ?? undefined,
            percentage: updates.education.percentage ?? undefined,
          }
        : existing.education,
    };

    const prefs = await db.findOne<JobPreferenceDoc>('job_preferences', { userId });
    const resumeCount = await db.count('resumes', { userId });
    const profileCompletion = computeProfileCompletion(merged, prefs, resumeCount > 0);

    const updated = await db.updateOne<CandidateProfileDoc>('candidate_profiles', { _id: existing._id }, {
      ...updates,
      currentCtcLpa: updates.currentCtcLpa === null ? undefined : updates.currentCtcLpa,
      expectedCtcLpa: updates.expectedCtcLpa === null ? undefined : updates.expectedCtcLpa,
      noticePeriodDays: updates.noticePeriodDays === null ? undefined : updates.noticePeriodDays,
      checkboxConsents: merged.checkboxConsents,
      codingProfiles: merged.codingProfiles,
      education: merged.education,
      profileCompletion,
    });

    if (markOnboardingComplete) {
      await db.updateOne<UserDoc>('users', { _id: userId }, { onboardingCompleted: true });
    }
    if (updates.fullName) {
      await db.updateOne<UserDoc>('users', { _id: userId }, { name: updates.fullName });
    }

    await recomputeMatchesForUser(userId);
    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: 'PROFILE_UPDATED',
      resource: 'candidate_profiles',
      resourceId: existing._id,
    });

    res.json({ profile: updated });
  })
);

router.get(
  '/preferences',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    let prefs = await db.findOne<JobPreferenceDoc>('job_preferences', { userId });
    if (!prefs) {
      prefs = await db.insert<JobPreferenceDoc>('job_preferences', {
        userId,
        targetRoles: [],
        preferredCities: [],
        workModes: ['remote', 'hybrid', 'onsite'],
        employmentTypes: ['full-time', 'internship'],
        preferredIndustries: [],
        openToRelocation: true,
        emailAlerts: true,
        deadlineReminders: true,
      });
    }
    res.json({ preferences: prefs });
  })
);

router.put(
  '/preferences',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const body = preferencesSchema.parse(req.body);
    const updated = await db.updateOne<JobPreferenceDoc>(
      'job_preferences',
      { userId },
      { ...body, minSalaryLpa: body.minSalaryLpa ?? undefined },
      { upsert: true }
    );
    const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
    if (profile) {
      const resumeCount = await db.count('resumes', { userId });
      await db.updateOne<CandidateProfileDoc>('candidate_profiles', { _id: profile._id }, {
        profileCompletion: computeProfileCompletion(profile, updated, resumeCount > 0),
      });
    }
    await recomputeMatchesForUser(userId);
    res.json({ preferences: updated });
  })
);

router.get(
  '/automation-rules',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    let rule = await db.findOne<AutomationRuleDoc>('automation_rules', { userId });
    if (!rule) {
      rule = await db.insert<AutomationRuleDoc>('automation_rules', buildDefaultAutomationRule(userId));
    }
    res.json({ rule });
  })
);

router.put(
  '/automation-rules',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const body = z
      .object({
        enabled: z.boolean().optional(),
        mode: z.enum(['smart_auto_apply', 'review_only']).optional(),
        timezone: z.string().min(3).max(60).optional(),
        discoveryIntervalMinutes: z.number().int().min(30).max(1440).optional(),
        minMatchScore: z.number().int().min(30).max(100).optional(),
        dailyApplicationLimit: z.number().int().min(1).max(DEFAULT_DAILY_LIMIT).optional(),
        requireEligible: z.boolean().optional(),
        strictLocationCheck: z.boolean().optional(),
        pauseOnUnknownQuestions: z.boolean().optional(),
        autoAttachResume: z.boolean().optional(),
        allowedSourceTypes: z
          .array(
            z.enum([
              'greenhouse',
              'lever',
              'ashby',
              'smartrecruiters',
              'remotive',
              'arbeitnow',
              'custom_feed',
              'demo_mock',
            ])
          )
          .optional(),
      })
      .parse(req.body);

    const existing = await db.findOne<AutomationRuleDoc>('automation_rules', { userId });
    const now = new Date().toISOString();
    const updated = await db.updateOne<AutomationRuleDoc>(
      'automation_rules',
      { userId },
      {
        ...(existing ? {} : buildDefaultAutomationRule(userId)),
        ...body,
        timezone: body.timezone || existing?.timezone || DEFAULT_TIMEZONE,
        autoSubmitAuthorizedOnly: true,
        ...(body.enabled === true ? { optInAcceptedAt: now, pausedAt: undefined, pauseReason: undefined } : {}),
        ...(body.enabled === false ? { pausedAt: now } : {}),
      },
      { upsert: true }
    );
    let schedulerUpdate: { intervalMinutes: number; nextRunAt: string | null; mode: string } | null = null;
    if (body.discoveryIntervalMinutes !== undefined) {
      schedulerUpdate = await rescheduleDiscoveryInterval(body.discoveryIntervalMinutes);
    }
    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: 'AUTOMATION_RULES_UPDATED',
      resource: 'automation_rules',
      resourceId: updated?._id,
      metadata: { discoveryIntervalMinutes: updated?.discoveryIntervalMinutes },
    });
    res.json({ rule: updated, scheduler: schedulerUpdate });
  })
);

router.post(
  '/automation-rules/pause',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const { reason } = z.object({ reason: z.string().max(200).optional() }).parse(req.body || {});
    const existing = await db.findOne<AutomationRuleDoc>('automation_rules', { userId });
    const now = new Date().toISOString();
    const rule = await db.updateOne<AutomationRuleDoc>(
      'automation_rules',
      { userId },
      {
        ...(existing ? {} : buildDefaultAutomationRule(userId)),
        enabled: false,
        pausedAt: now,
        pauseReason: reason || 'Paused by candidate from dashboard.',
      },
      { upsert: true }
    );
    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: 'AUTOMATION_PAUSED',
      resource: 'automation_rules',
      resourceId: rule?._id,
      metadata: { reason: reason || 'manual_pause' },
    });
    res.json({ rule, message: 'Smart Auto-Apply paused. Zero automatic submissions will run.' });
  })
);

router.post(
  '/automation-rules/resume',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const existing = await db.findOne<AutomationRuleDoc>('automation_rules', { userId });
    const now = new Date().toISOString();
    const rule = await db.updateOne<AutomationRuleDoc>(
      'automation_rules',
      { userId },
      {
        ...(existing ? {} : buildDefaultAutomationRule(userId)),
        enabled: true,
        optInAcceptedAt: now,
        pausedAt: undefined,
        pauseReason: undefined,
      },
      { upsert: true }
    );
    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: 'AUTOMATION_RESUMED',
      resource: 'automation_rules',
      resourceId: rule?._id,
    });
    res.json({ rule, message: 'Smart Auto-Apply resumed (every 2 hrs by default · ≥80% · 20/day IST).' });
  })
);

router.post(
  '/autopilot/run',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const result = await runAutoPilotForUser(req.user!.id, { ignoreEnabledFlag: true });
    res.json(result);
  })
);

router.post(
  '/autopilot/run-cycle',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const cycle = await runDiscoveryAndAutoApplyCycle('manual');
    const result = await runAutoPilotForUser(req.user!.id, { ignoreEnabledFlag: true });
    res.json({
      cycle,
      ...result,
      summary: `Live sync (+${cycle.jobsInserted} new, ${cycle.jobsUpdated} updated) · ${result.summary}`,
    });
  })
);

router.get(
  '/autopilot/status',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const [rule, apps, activeJobs, prefs, profile, effectiveSmtp, effectiveGemini, approvedResumeCount, scheduler] = await Promise.all([
      db.findOne<AutomationRuleDoc>('automation_rules', { userId }),
      db.find<ApplicationDoc>('applications', { userId }),
      db.find<JobDoc>('jobs', { status: 'active', isDemo: false }),
      db.findOne<JobPreferenceDoc>('job_preferences', { userId }),
      db.findOne<CandidateProfileDoc>('candidate_profiles', { userId }),
      getEffectiveSmtp(userId),
      getEffectiveGemini(userId),
      db.count('resumes', { userId, isApproved: true }),
      getSchedulerStatus(),
    ]);

    const minMatchScore = rule?.minMatchScore ?? DEFAULT_MIN_MATCH_SCORE;
    const dailyApplicationLimit = Math.min(
      DEFAULT_DAILY_LIMIT,
      rule?.dailyApplicationLimit ?? DEFAULT_DAILY_LIMIT
    );
    const dateIst = getIstDateKey();
    const quota = await getDailyQuotaSnapshot(userId, dailyApplicationLimit, dateIst);

    const targetRoles = prefs?.targetRoles || [];
    const targetRoleMatchedCount = activeJobs.filter((j) =>
      matchesTargetRole(j.title, targetRoles)
    ).length;
    const directEmailReadyCount = activeJobs.filter((j) =>
      Boolean(extractRecruitingEmail(j.description))
    ).length;

    let eligibleJobsCount = 0;
    let rejectedJobsCount = 0;
    const liveRejectedReasons: Array<{
      jobId: string;
      title: string;
      company: string;
      matchScore: number;
      eligible: boolean;
      reasons: string[];
    }> = [];

    if (profile) {
      for (const job of activeJobs) {
        const m = computeHybridMatch(profile, prefs, job);
        if (m.eligible && m.score >= minMatchScore) {
          eligibleJobsCount += 1;
        } else {
          rejectedJobsCount += 1;
          if (liveRejectedReasons.length < 15) {
            const reasons: string[] = [];
            if (!m.eligible) reasons.push(...m.eligibilityFailures);
            if (m.score < minMatchScore) {
              reasons.push(`Match score ${m.score}% below ${minMatchScore}%`);
            }
            liveRejectedReasons.push({
              jobId: job._id,
              title: job.title,
              company: job.company,
              matchScore: m.score,
              eligible: m.eligible,
              reasons,
            });
          }
        }
      }
    }

    const lastRejected = getLastRejectedForUser(userId);
    const activeIntervalMinutes = scheduler.intervalMinutes || rule?.discoveryIntervalMinutes || DEFAULT_DISCOVERY_INTERVAL_MINUTES;
    const blockingReasons: string[] = [];
    if (!rule?.enabled) {
      blockingReasons.push('Smart Auto-Apply is currently Paused — click Resume Automation to activate scheduled 2-hour cycles.');
    }
    if (!effectiveGemini?.apiKey) {
      blockingReasons.push('Google Gemini API key is not connected — add your key below so AI writes custom application answers instead of basic templates.');
    }
    if (!effectiveSmtp) {
      blockingReasons.push('Gmail / SMTP App Password is not connected — email-direct jobs cannot be sent automatically yet.');
    }
    if (directEmailReadyCount === 0) {
      blockingReasons.push('None of the currently synced live India jobs list a direct-apply recruiting email (companies filter out accommodation/HR desks to avoid spam). All live jobs currently require web-portal submission via the JobPilot Chrome Extension.');
    }
    if (!process.env.GREENHOUSE_API_KEY) {
      blockingReasons.push('Company portals (Stripe, Coinbase, Rubrik, Databricks, GitLab, Razorpay, Meesho) do not grant candidates private server API keys — open prepared jobs in Chrome with the JobPilot Extension (Permitted Auto-Submit enabled) to auto-fill, attach your PDF resume, and submit.');
    }
    if (approvedResumeCount === 0) {
      blockingReasons.push('No candidate-approved PDF/DOCX resume found — upload and approve a resume in Resume Intelligence.');
    }

    res.json({
      enabled: Boolean(rule?.enabled),
      mode: rule?.mode || 'smart_auto_apply',
      timezone: rule?.timezone || DEFAULT_TIMEZONE,
      dateIst,
      discoveryIntervalMinutes: activeIntervalMinutes,
      configuredIntervalMinutes: rule?.discoveryIntervalMinutes || DEFAULT_DISCOVERY_INTERVAL_MINUTES,
      minMatchScore,
      dailyApplicationLimit,
      pausedAt: rule?.pausedAt || null,
      pauseReason: rule?.pauseReason || null,
      successfulToday: quota.succeededCount,
      reservedToday: quota.reservedCount,
      failedToday: quota.failedCount,
      processedToday: quota.succeededCount,
      remainingToday: quota.remaining,
      jobsDiscovered: activeJobs.length,
      eligibleJobsCount,
      rejectedJobsCount,
      recentRejected: lastRejected.length ? lastRejected.slice(0, 15) : liveRejectedReasons,
      targetRoleMatchedCount,
      directEmailReadyCount,
      autoSchedulerActive: true,
      schedulerMode: scheduler.mode,
      schedulerRunning: scheduler.running,
      lastDiscoveryAt: scheduler.lastRunAt,
      nextScheduledRunAt: scheduler.nextRunAt,
      lastUserRunAt: getLastRunAtForUser(userId),
      lastGlobalAutoRunAt: getLastGlobalAutoRunAt(),
      greenhouseAutoSubmitConfigured: Boolean(process.env.GREENHOUSE_API_KEY),
      smtpEmailConfigured: Boolean(effectiveSmtp),
      geminiConfigured: Boolean(effectiveGemini?.apiKey),
      geminiModel: effectiveGemini?.model || null,
      approvedResumeCount,
      blockingReasons,
      totalAutoPrepared: apps.filter((a) => a.status === 'pending_review').length,
      totalConfirmedApplied: apps.filter((a) => SUCCESSFUL_STATUSES.has(a.status)).length,
      totalFailedSubmissions: apps.filter((a) => a.status === 'failed').length,
      awaitingOtpCount: apps.filter((a) => a.pendingAction === 'otp_required').length,
      awaitingCaptchaCount: apps.filter((a) => a.pendingAction === 'captcha_required').length,
      awaitingManualReviewCount: apps.filter(
        (a) =>
          a.status === 'pending_review' &&
          a.pendingAction !== 'otp_required' &&
          a.pendingAction !== 'captcha_required'
      ).length,
      jobsDiscoveredToday: activeJobs.filter(
        (j) => getIstDateKey(new Date(j.createdAt || j.postedDate)) === dateIst
      ).length,
    });
  })
);

router.get(
  '/dashboard',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const [activeJobs, matches, savedJobs, applications, interviews, notifications, profile, prefs] =
      await Promise.all([
        db.find<JobDoc>('jobs', { status: 'active' }, { sort: { postedDate: -1 } }),
        db.find<JobMatchDoc>('job_matches', { userId }, { sort: { score: -1 } }),
        db.find<SavedJobDoc>('saved_jobs', { userId }),
        db.find<ApplicationDoc>('applications', { userId }, { sort: { updatedAt: -1 } }),
        db.find<InterviewDoc>('interviews', { userId }, { sort: { scheduledAt: 1 } }),
        db.find<NotificationDoc>('notifications', { userId }, { sort: { createdAt: -1 }, limit: 8 }),
        db.findOne<CandidateProfileDoc>('candidate_profiles', { userId }),
        db.findOne<JobPreferenceDoc>('job_preferences', { userId }),
      ]);

    const jobMap = new Map(activeJobs.map((j) => [j._id, j]));
    const matchingEligible = matches.filter((m) => m.eligible && m.score >= 60 && jobMap.has(m.jobId));
    const recommendedJobs = matchingEligible.slice(0, 6).map((m) => ({
      job: jobMap.get(m.jobId)!,
      match: m,
    }));

    const recentJobs = activeJobs.slice(0, 5).map((j) => ({
      job: j,
      match: matches.find((m) => m.jobId === j._id) || null,
    }));

    const statusCounts: Record<string, number> = {};
    for (const app of applications) {
      statusCounts[app.status] = (statusCounts[app.status] || 0) + 1;
    }

    const demoJobCount = activeJobs.filter((j) => j.isDemo).length;
    const resumeCount = await db.count('resumes', { userId });
    const profileCompletion = computeProfileCompletion(profile, prefs, resumeCount > 0);

    const aiRecommendations: string[] = [];
    if (resumeCount === 0) aiRecommendations.push('Upload your PDF/DOCX resume so JobPilot AI can extract skills and verify match accuracy.');
    if (!profile?.githubUrl) aiRecommendations.push('Add your GitHub profile URL to boost relevance for developer and intern roles.');
    if ((profile?.technicalSkills?.length || 0) < 6) aiRecommendations.push('Add more technical skills (frameworks, databases, tools) to unlock better matching.');
    if (!prefs?.targetRoles?.length) aiRecommendations.push('Select your target roles and preferred Indian cities in My Profile → Preferences.');
    const topMissing = new Map<string, number>();
    for (const m of matches.slice(0, 10)) {
      for (const s of m.missingSkills || []) {
        topMissing.set(s, (topMissing.get(s) || 0) + 1);
      }
    }
    const frequentGap = Array.from(topMissing.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]);
    if (frequentGap.length) {
      aiRecommendations.push(`Top skill gaps across matching openings: ${frequentGap.join(', ')}.`);
    }

    res.json({
      stats: {
        totalDiscoveredJobs: activeJobs.length,
        matchingJobs: matchingEligible.length,
        savedJobs: savedJobs.length,
        applicationsSubmitted: applications.filter((a) =>
          ['applied', 'assessment', 'interview', 'selected', 'rejected'].includes(a.status)
        ).length,
        assessments: statusCounts.assessment || 0,
        interviews: statusCounts.interview || 0,
        profileCompletion,
        hasOnlyDemoData: activeJobs.length > 0 && demoJobCount === activeJobs.length,
        demoJobCount,
      },
      statusCounts,
      recommendedJobs,
      recentJobs,
      upcomingInterviews: interviews.slice(0, 4),
      notifications,
      aiRecommendations,
    });
  })
);

export default router;
