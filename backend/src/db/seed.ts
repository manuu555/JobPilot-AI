import { db } from '../db/database.js';
import { env } from '../config/env.js';
import { hashPassword } from '../utils/crypto.js';
import { logger } from '../utils/logger.js';
import { ingestSource, recomputeMatchesForUser } from '../services/ingestionService.js';
import { computeProfileCompletion } from '../services/profileService.js';
import type {
  AutomationRuleDoc,
  CandidateProfileDoc,
  JobPreferenceDoc,
  JobSourceDoc,
  NotificationDoc,
  UserDoc,
} from '../models/types.js';

/**
 * Ensures bootstrap admin account and REAL authorized public job sources exist.
 * By default (`ALLOW_DEMO_SEED` unset/false), NO fake/sample jobs are seeded.
 */
export async function bootstrapDatabase(options?: { forceDemoCandidate?: boolean }) {
  // 1. Admin account
  const adminEmail = env.adminEmail.toLowerCase();
  const existingAdmin = await db.findOne<UserDoc>('users', { email: adminEmail });
  if (!existingAdmin) {
    await db.insert<UserDoc>('users', {
      name: 'JobPilot Admin',
      email: adminEmail,
      passwordHash: await hashPassword(env.adminPassword),
      role: 'admin',
      emailVerified: true,
      consentAcceptedAt: new Date().toISOString(),
      dataRetentionDays: 365,
      isActive: true,
      onboardingCompleted: true,
    });
    logger.info('Bootstrapped admin account', { email: adminEmail });
  }

  // 2. Verified OFFICIAL India-hiring company job boards (all tested live HTTP 200, real logos, direct employer URLs)
  const defaultLiveSources: Array<{
    name: string;
    type: JobSourceDoc['type'];
    boardIdentifier: string;
    notes: string;
  }> = [
    { name: 'Razorpay', type: 'greenhouse', boardIdentifier: 'razorpaysoftwareprivatelimited', notes: 'Official Greenhouse board (India).' },
    { name: 'Meesho', type: 'lever', boardIdentifier: 'meesho', notes: 'Official Lever board (India).' },
    { name: 'CRED', type: 'lever', boardIdentifier: 'cred', notes: 'Official Lever board (India).' },
    { name: 'Hevo Data', type: 'lever', boardIdentifier: 'hevodata', notes: 'Official Lever board (India).' },
    { name: 'Zeta', type: 'lever', boardIdentifier: 'zeta', notes: 'Official Lever board (India).' },
    { name: 'MongoDB', type: 'greenhouse', boardIdentifier: 'mongodb', notes: 'Official Greenhouse board (India filtered).' },
    { name: 'Stripe', type: 'greenhouse', boardIdentifier: 'stripe', notes: 'Official Greenhouse board (India filtered).' },
    { name: 'Okta', type: 'greenhouse', boardIdentifier: 'okta', notes: 'Official Greenhouse board (India filtered).' },
    { name: 'Zscaler', type: 'greenhouse', boardIdentifier: 'zscaler', notes: 'Official Greenhouse board (India filtered).' },
    { name: 'Databricks', type: 'greenhouse', boardIdentifier: 'databricks', notes: 'Official Greenhouse board (India filtered).' },
    { name: 'Rubrik', type: 'greenhouse', boardIdentifier: 'rubrik', notes: 'Official Greenhouse board (India filtered).' },
    { name: 'GitLab', type: 'greenhouse', boardIdentifier: 'gitlab', notes: 'Official Greenhouse board (India filtered).' },
    { name: 'Elastic', type: 'greenhouse', boardIdentifier: 'elastic', notes: 'Official Greenhouse board (India filtered).' },
    { name: 'Twilio', type: 'greenhouse', boardIdentifier: 'twilio', notes: 'Official Greenhouse board (India filtered).' },
    { name: 'Datadog', type: 'greenhouse', boardIdentifier: 'datadog', notes: 'Official Greenhouse board (India filtered).' },
    { name: 'Airbnb', type: 'greenhouse', boardIdentifier: 'airbnb', notes: 'Official Greenhouse board (India filtered).' },
    { name: 'Coinbase', type: 'greenhouse', boardIdentifier: 'coinbase', notes: 'Official Greenhouse board (India filtered).' },
    { name: 'Figma', type: 'greenhouse', boardIdentifier: 'figma', notes: 'Official Greenhouse board (India filtered).' },
    { name: 'OpenAI', type: 'ashby', boardIdentifier: 'openai', notes: 'Official Ashby board (India filtered).' },
    { name: 'Notion', type: 'ashby', boardIdentifier: 'notion', notes: 'Official Ashby board (India filtered).' },
  ];

  for (const s of defaultLiveSources) {
    const existing = await db.findOne<JobSourceDoc>('job_sources', {
      type: s.type,
      boardIdentifier: s.boardIdentifier,
    });
    if (!existing) {
      await db.insert<JobSourceDoc>('job_sources', {
        name: s.name,
        type: s.type,
        boardIdentifier: s.boardIdentifier,
        enabled: true,
        isDemoSource: false,
        supportsApiSubmission: false,
        rateLimitMs: 120,
        status: 'healthy',
        totalJobsSynced: 0,
        notes: s.notes,
      });
    }
  }

  // 3. Env-configured live company job boards (Greenhouse, Lever, Ashby, SmartRecruiters)
  const envSources: Array<{ type: JobSourceDoc['type']; items: string[]; label: string }> = [
    { type: 'greenhouse', items: env.greenhouseBoards, label: 'Greenhouse' },
    { type: 'lever', items: env.leverCompanies, label: 'Lever' },
    { type: 'ashby', items: env.ashbyBoards, label: 'Ashby' },
    { type: 'smartrecruiters', items: env.smartRecruitersCompanies, label: 'SmartRecruiters' },
  ];

  for (const group of envSources) {
    for (const board of group.items) {
      const existing = await db.findOne<JobSourceDoc>('job_sources', {
        type: group.type,
        boardIdentifier: board,
      });
      if (!existing) {
        await db.insert<JobSourceDoc>('job_sources', {
          name: `${board} (${group.label})`,
          type: group.type,
          boardIdentifier: board,
          enabled: true,
          isDemoSource: false,
          supportsApiSubmission: false,
          rateLimitMs: env.ingestionRateLimitMs,
          status: 'healthy',
          totalJobsSynced: 0,
          notes: `Configured via ${group.label.toUpperCase()} environment variable.`,
        });
      }
    }
  }

  // 4. Demo mock dataset ONLY when explicitly enabled (e.g., automated tests or ALLOW_DEMO_SEED=true)
  if (env.allowDemoSeed && !env.isProduction) {
    const existingDemoSource = await db.findOne<JobSourceDoc>('job_sources', {
      type: 'demo_mock',
      boardIdentifier: 'sample-indian-fresher-pack',
    });
    let demoSource = existingDemoSource;
    if (!demoSource) {
      demoSource = await db.insert<JobSourceDoc>('job_sources', {
        name: 'Sample Dev Dataset (Non-Live)',
        type: 'demo_mock',
        boardIdentifier: 'sample-indian-fresher-pack',
        enabled: true,
        isDemoSource: true,
        supportsApiSubmission: true,
        rateLimitMs: 0,
        status: 'healthy',
        totalJobsSynced: 0,
        notes: 'Fictional sample records for automated testing only (ALLOW_DEMO_SEED=true).',
      });
    }
    const existingJobs = await db.count('jobs', {});
    if (existingJobs === 0 && demoSource.enabled) {
      await ingestSource(demoSource._id);
    }
  }

  // 5. Optional demo candidate account (explicitly requested via seed script or non-test local dev)
  if (options?.forceDemoCandidate || (!env.isProduction && !env.isTest)) {
    const demoEmail = 'candidate.demo@jobpilot.ai';
    let demoUser = await db.findOne<UserDoc>('users', { email: demoEmail });
    if (!demoUser) {
      demoUser = await db.insert<UserDoc>('users', {
        name: 'Arjun Karthik',
        email: demoEmail,
        passwordHash: await hashPassword('DemoPass@2026'),
        role: 'candidate',
        emailVerified: true,
        consentAcceptedAt: new Date().toISOString(),
        dataRetentionDays: 365,
        isActive: true,
        onboardingCompleted: true,
      });

      const prefs = await db.insert<JobPreferenceDoc>('job_preferences', {
        userId: demoUser._id,
        targetRoles: ['Software Engineer', 'Full Stack Developer', 'React Developer', 'SDE 1'],
        preferredCities: ['Chennai', 'Bangalore', 'Hyderabad', 'Remote'],
        workModes: ['remote', 'hybrid'],
        employmentTypes: ['full-time', 'internship', 'graduate-trainee'],
        minSalaryLpa: 4,
        preferredIndustries: ['SaaS', 'Product Engineering', 'Fintech', 'AI'],
        openToRelocation: true,
        emailAlerts: true,
        deadlineReminders: true,
      });

      const profileData: Partial<CandidateProfileDoc> = {
        userId: demoUser._id,
        fullName: 'Arjun Karthik',
        email: demoEmail,
        phone: '+91 98400 12345',
        city: 'Chennai',
        state: 'Tamil Nadu',
        country: 'India',
        headline: 'Final-year B.Tech CSE Student | Full-Stack TypeScript & Python',
        summary:
          'Candidate profile ready for live job matching, resume parsing, and real employer applications.',
        githubUrl: 'https://github.com/demo-arjun-karthik',
        linkedinUrl: 'https://linkedin.com/in/demo-arjun-karthik',
        technicalSkills: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'Express.js', 'MongoDB', 'Python', 'SQL', 'Git', 'HTML', 'CSS', 'Tailwind CSS', 'REST API'],
        softSkills: ['Problem Solving', 'Team Collaboration', 'Communication'],
        certifications: [],
        languages: ['English', 'Tamil'],
        education: {
          college: 'College of Engineering',
          university: 'Anna University',
          degree: 'B.Tech',
          branch: 'Computer Science and Engineering',
          graduationYear: 2026,
          cgpa: 8.4,
          backlogs: 0,
        },
        projects: [],
        experience: [],
      };
      profileData.profileCompletion = computeProfileCompletion(profileData, prefs, false);
      await db.insert<CandidateProfileDoc>('candidate_profiles', profileData);

      await db.insert<AutomationRuleDoc>('automation_rules', {
        userId: demoUser._id,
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

      await db.insert<NotificationDoc>('notifications', {
        userId: demoUser._id,
        type: 'system',
        title: 'Live Mode Ready — Sync Real Jobs',
        message:
          'Click "Sync Live Jobs" on the Discover Jobs page (or in Admin → Sources) to pull fresh listings directly from Remotive, Arbeitnow, and any Greenhouse/Lever/Ashby boards you add.',
        link: '/jobs',
        read: false,
        emailSent: false,
      });

      await recomputeMatchesForUser(demoUser._id);
    }
  }
}
