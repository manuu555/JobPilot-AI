import { describe, it, expect, beforeAll, beforeEach, vi, afterEach } from 'vitest';
import request from 'supertest';
import { db } from '../db/database.js';
import { createApp } from '../app.js';
import { storageService } from '../services/storageService.js';
import { extractRecruitingEmail, runAutoPilotForUser } from '../services/autopilotService.js';
import { computeHybridMatch, isAutoApplyQualified } from '../services/matchingService.js';
import { submitToAuthorizedGreenhouseApi, type SubmissionAdapter } from '../services/applicationSubmitter.js';
import {
  DEFAULT_DAILY_LIMIT,
  getDailyQuotaSnapshot,
  getIstDateKey,
  reserveDailySlot,
  commitDailySlot,
} from '../services/quotaService.js';
import {
  selectBestResumeForJob,
  validateResumeFile,
  verifyResumeBufferForSubmission,
} from '../services/resumeSelectionService.js';
import { canonicalizeUrl, normalizeExternalJob } from '../connectors/normalizer.js';
import { runDiscoveryAndAutoApplyCycle } from '../queues/ingestionQueue.js';
import type {
  ApplicationDoc,
  AutomationRuleDoc,
  CandidateProfileDoc,
  JobDoc,
  JobPreferenceDoc,
  JobSourceDoc,
  ResumeDoc,
} from '../models/types.js';

const app = createApp();

// Minimal genuine PDF & DOCX magic-byte buffers for safe mock testing
const FAKE_PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n', 'ascii');
const FAKE_DOCX_BYTES = Buffer.concat([
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from('mock-docx-content-for-testing', 'ascii'),
]);

async function createCandidateFixture(overrides?: {
  email?: string;
  enabled?: boolean;
  skills?: string[];
  degree?: string;
  graduationYear?: number;
  preferredCities?: string[];
  openToRelocation?: boolean;
  minMatchScore?: number;
  dailyApplicationLimit?: number;
  withApprovedResume?: boolean;
}) {
  const email = overrides?.email || `cand-${Math.random().toString(36).slice(2)}@test.in`;
  const reg = await request(app).post('/api/auth/register').send({
    name: 'Test Candidate',
    email,
    password: 'StrongPassword@123',
    graduationYear: overrides?.graduationYear ?? 2026,
    consentAccepted: true,
  });
  expect(reg.status).toBe(201);
  const userId = reg.body.user.id as string;
  const token = reg.body.token as string;

  await db.updateOne<CandidateProfileDoc>('candidate_profiles', { userId }, {
    fullName: 'Test Candidate',
    phone: '+91 98400 99999',
    city: 'Chennai',
    state: 'Tamil Nadu',
    country: 'India',
    technicalSkills: overrides?.skills || [
      'JavaScript',
      'TypeScript',
      'React',
      'Node.js',
      'SQL',
      'Python',
    ],
    education: {
      college: 'Anna University',
      university: 'Anna University',
      degree: overrides?.degree || 'B.Tech',
      branch: 'CSE',
      graduationYear: overrides?.graduationYear ?? 2026,
      cgpa: 8.5,
      backlogs: 0,
    },
    projects: [
      {
        title: 'TaskFlow API',
        description: 'Built REST API with TypeScript and Node.js.',
        techStack: ['TypeScript', 'Node.js', 'SQL'],
      },
    ],
  });

  await db.updateOne<JobPreferenceDoc>('job_preferences', { userId }, {
    targetRoles: ['Software Engineer', 'Full Stack Developer', 'React Developer'],
    preferredCities: overrides?.preferredCities || ['Chennai', 'Bangalore'],
    workModes: ['hybrid', 'remote', 'onsite'],
    employmentTypes: ['full-time', 'internship'],
    openToRelocation: overrides?.openToRelocation ?? true,
  });

  await db.updateOne<AutomationRuleDoc>('automation_rules', { userId }, {
    enabled: overrides?.enabled ?? true,
    minMatchScore: overrides?.minMatchScore ?? 80,
    dailyApplicationLimit: overrides?.dailyApplicationLimit ?? 20,
    timezone: 'Asia/Kolkata',
    discoveryIntervalMinutes: 30,
    requireEligible: true,
    pauseOnUnknownQuestions: true,
    autoAttachResume: true,
  });

  let resume: ResumeDoc | null = null;
  if (overrides?.withApprovedResume !== false) {
    const stored = await storageService.saveResume(userId, 'fullstack-resume.pdf', FAKE_PDF_BYTES);
    resume = await db.insert<ResumeDoc>('resumes', {
      userId,
      fileName: 'fullstack-resume.pdf',
      mimeType: 'application/pdf',
      sizeBytes: FAKE_PDF_BYTES.length,
      storageProvider: stored.storageProvider,
      storageKey: stored.storageKey,
      extractedText: 'TypeScript React Node.js SQL JavaScript Software Engineer Full Stack',
      parsedData: {
        skills: ['TypeScript', 'React', 'Node.js', 'SQL', 'JavaScript'],
        projects: [],
        experience: [],
        certifications: [],
        qualityScore: 85,
        recommendations: [],
        parserMode: 'deterministic-local',
        warnings: [],
      },
      roleTags: ['Full Stack Developer', 'Software Engineer', 'React Developer'],
      formatVerified: true,
      isApproved: true,
      isPrimary: true,
      versionLabel: 'FS-v1',
    });
  }

  return { userId, token, resume };
}

async function createLiveJobFixture(idx: number, overrides?: Partial<JobDoc>): Promise<JobDoc> {
  const now = new Date().toISOString();
  return db.insert<JobDoc>('jobs', {
    title: overrides?.title || 'Software Engineer',
    company: overrides?.company || `Acme India ${idx}`,
    description: overrides?.description || 'Hiring freshers for Software Engineer role in Chennai.',
    requiredSkills: overrides?.requiredSkills || ['JavaScript', 'TypeScript', 'React', 'Node.js', 'SQL'],
    preferredSkills: overrides?.preferredSkills || [],
    location: overrides?.location || 'Chennai, India',
    city: overrides?.city || 'Chennai',
    state: overrides?.state || 'Tamil Nadu',
    country: 'India',
    workMode: overrides?.workMode || 'hybrid',
    employmentType: overrides?.employmentType || 'full-time',
    experienceLevel: overrides?.experienceLevel || 'fresher',
    minExperienceYears: overrides?.minExperienceYears ?? 0,
    eligibleGraduationYears: overrides?.eligibleGraduationYears ?? [2026],
    requiredDegree: overrides?.requiredDegree || 'B.Tech',
    postedDate: now,
    sourceId: 'src-test',
    sourceName: overrides?.sourceName || 'TestBoard (Greenhouse)',
    sourceType: overrides?.sourceType || 'greenhouse',
    sourceJobId: `job-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    originalUrl: `https://boards.greenhouse.io/acme/jobs/${idx}`,
    canonicalUrl: `https://boards.greenhouse.io/acme/jobs/${idx}`,
    applyUrl: `https://boards.greenhouse.io/acme/jobs/${idx}`,
    fingerprint: `fp-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    lastVerifiedAt: now,
    status: 'active',
    supportsApiSubmission: true,
    isDemo: false,
    ...overrides,
  });
}

function makeMockAdapter(
  behavior?: (jobId: string) => {
    dispatched: boolean;
    confirmationId?: string;
    message?: string;
    resumeAttachVerified?: boolean;
  }
): { adapter: SubmissionAdapter; calls: string[] } {
  const calls: string[] = [];
  const adapter: SubmissionAdapter = {
    name: 'mock-ats-adapter',
    async submit(input) {
      calls.push(input.job._id);
      const res = behavior
        ? behavior(input.job._id)
        : {
            dispatched: true,
            confirmationId: `MOCK-${input.job._id.slice(0, 8).toUpperCase()}`,
            resumeAttachVerified: Boolean(input.resume && input.resumeBuffer?.length),
            message: 'Mock ATS confirmed submission.',
          };
      return {
        dispatched: res.dispatched,
        channel: 'mock_adapter',
        confirmationId: res.confirmationId,
        resumeAttachVerified: res.resumeAttachVerified,
        evidence: res.dispatched
          ? {
              channel: 'mock_adapter',
              resumeFileName: input.resume?.fileName,
              verifiedAt: new Date().toISOString(),
            }
          : undefined,
        message: res.message || (res.dispatched ? 'Submitted' : 'Mock submission failed'),
      };
    },
  };
  return { adapter, calls };
}

beforeAll(async () => {
  await db.connect({ forceLocalMemory: true });
});

beforeEach(() => {
  db.resetMemoryStore();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Smart Auto-Apply Engine — All 12 Core Guarantees', () => {
  it('1 & 2: blocks 79% match and qualifies 80% match when mandatory checks pass', () => {
    expect(isAutoApplyQualified({ score: 79, eligible: true }, 80)).toBe(false);
    expect(isAutoApplyQualified({ score: 80, eligible: true }, 80)).toBe(true);
    expect(isAutoApplyQualified({ score: 95, eligible: false }, 80)).toBe(false);
  });

  it('1 (integration): rejects job scoring below 80% during runAutoPilotForUser', async () => {
    const { userId } = await createCandidateFixture({
      skills: ['JavaScript'], // partial skill overlap → below 80%
      preferredCities: ['Pune'],
      openToRelocation: true,
    });
    await createLiveJobFixture(1, {
      title: 'Embedded Firmware Engineer',
      requiredSkills: ['C++', 'RTOS', 'Verilog', 'VHDL', 'Linux'],
      city: 'Delhi NCR',
      workMode: 'onsite',
      eligibleGraduationYears: [2026],
      requiredDegree: 'B.Tech',
      minExperienceYears: 0,
    });
    const { adapter, calls } = makeMockAdapter();
    const res = await runAutoPilotForUser(userId, { adapter });

    expect(calls.length).toBe(0);
    expect(res.autoSubmittedCount).toBe(0);
    expect(res.rejectedCount).toBe(1);
    expect(res.rejectedJobs[0].matchScore).toBeLessThan(80);
  });

  it('2 & 9: qualifies >=80% match and records verified ATS confirmation + resume metadata', async () => {
    const { userId, resume } = await createCandidateFixture();
    const job = await createLiveJobFixture(2);
    const { adapter, calls } = makeMockAdapter();

    const res = await runAutoPilotForUser(userId, { adapter });
    expect(calls).toEqual([job._id]);
    expect(res.autoSubmittedCount).toBe(1);
    expect(res.items[0].outcome).toBe('auto_submitted');
    expect(res.items[0].confirmationId).toMatch(/^MOCK-/);
    expect(res.items[0].resumeAttachVerified).toBe(true);
    expect(res.items[0].resumeVersion).toBe('FS-v1');

    const storedApp = await db.findOne<ApplicationDoc>('applications', { userId, jobId: job._id });
    expect(storedApp?.status).toBe('applied');
    expect(storedApp?.confirmationId).toBeTruthy();
    expect(storedApp?.resumeId).toBe(resume!._id);
    expect(storedApp?.resumeAttachVerified).toBe(true);
    expect(storedApp?.evidence).toBeTruthy();
  });

  it('3: rejects high-relevance (~95%) job when mandatory eligibility fails (degree/batch/location)', async () => {
    const { userId } = await createCandidateFixture({
      preferredCities: ['Chennai'],
      openToRelocation: false,
    });
    const profile = (await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId }))!;
    const prefs = (await db.findOne<JobPreferenceDoc>('job_preferences', { userId }))!;

    const ineligibleLocationJob = await createLiveJobFixture(3, {
      title: 'Software Engineer',
      requiredSkills: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'SQL'],
      city: 'Mumbai',
      location: 'Mumbai, India',
      workMode: 'onsite',
      eligibleGraduationYears: [2025], // wrong batch too
      minExperienceYears: 3, // experience too high
    });

    const match = computeHybridMatch(profile, prefs, ineligibleLocationJob);
    expect(match.eligible).toBe(false);
    expect(match.eligibilityFailures.length).toBeGreaterThanOrEqual(3); // experience + batch + strict location

    const { adapter, calls } = makeMockAdapter();
    const res = await runAutoPilotForUser(userId, { adapter });
    expect(calls.length).toBe(0);
    expect(res.rejectedCount).toBe(1);
    expect(res.rejectedJobs[0].eligible).toBe(false);
  });

  it('4: deduplicates canonical URLs and never submits duplicate applications', async () => {
    // Canonical URL check
    expect(canonicalizeUrl('https://www.boards.greenhouse.io/acme/jobs/123/?utm_source=linkedin&gh_src=abc')).toBe(
      canonicalizeUrl('https://boards.greenhouse.io/acme/jobs/123')
    );

    const src: JobSourceDoc = {
      _id: 's1',
      name: 'Acme',
      type: 'greenhouse',
      boardIdentifier: 'acme',
      enabled: true,
      isDemoSource: false,
      supportsApiSubmission: false,
      rateLimitMs: 0,
      status: 'healthy',
      totalJobsSynced: 0,
      createdAt: '',
      updatedAt: '',
    };
    const norm = normalizeExternalJob(
      {
        sourceJobId: '99',
        title: 'SDE 1',
        company: 'Acme',
        location: 'Bangalore, India',
        description: 'Hiring freshers',
        originalUrl: 'https://www.boards.greenhouse.io/acme/jobs/99?utm_medium=social',
      },
      src
    );
    expect(norm.canonicalUrl).toBe('https://boards.greenhouse.io/acme/jobs/99');

    // Duplicate application prevention
    const { userId } = await createCandidateFixture();
    await createLiveJobFixture(4);
    const { adapter, calls } = makeMockAdapter();

    const first = await runAutoPilotForUser(userId, { adapter });
    const second = await runAutoPilotForUser(userId, { adapter });
    expect(first.autoSubmittedCount).toBe(1);
    expect(second.autoSubmittedCount).toBe(0);
    expect(second.skippedDuplicateCount).toBe(1);
    expect(calls.length).toBe(1);
  });

  it('5: enforces daily quota of 20 successful applications in Asia/Kolkata (no 21st)', async () => {
    const { userId } = await createCandidateFixture({ dailyApplicationLimit: 20 });
    for (let i = 1; i <= 25; i++) {
      await createLiveJobFixture(100 + i);
    }
    const { adapter, calls } = makeMockAdapter();
    const res = await runAutoPilotForUser(userId, { adapter });

    expect(DEFAULT_DAILY_LIMIT).toBe(20);
    expect(calls.length).toBe(20);
    expect(res.autoSubmittedCount).toBe(20);
    expect(res.successfulToday).toBe(20);
    expect(res.remainingToday).toBe(0);
    expect(res.limitReached).toBe(true);

    // Next IST calendar day resets cleanly
    const nextDay = new Date(Date.now() + 26 * 60 * 60 * 1000);
    const nextDaySnapshot = await getDailyQuotaSnapshot(userId, 20, getIstDateKey(nextDay));
    expect(nextDaySnapshot.succeededCount).toBe(0);
    expect(nextDaySnapshot.remaining).toBe(20);
  });

  it('6: concurrent workers CANNOT exceed 20/day quota under Promise.all', async () => {
    const { userId } = await createCandidateFixture({ dailyApplicationLimit: 20 });
    const dateIst = getIstDateKey();

    // 30 concurrent atomic slot reservations competing for 20 slots
    const reservations = await Promise.all(
      Array.from({ length: 30 }, () => reserveDailySlot(userId, 20, dateIst))
    );
    const granted = reservations.filter((r) => r.allowed);
    const denied = reservations.filter((r) => !r.allowed);
    expect(granted.length).toBe(20);
    expect(denied.length).toBe(10);

    await Promise.all(granted.map(() => commitDailySlot(userId, 'succeeded', dateIst)));
    const snap = await getDailyQuotaSnapshot(userId, 20, dateIst);
    expect(snap.succeededCount).toBe(20);
    expect(snap.reservedCount).toBe(0);
    expect(snap.remaining).toBe(0);

    // Also test concurrent runAutoPilotForUser calls
    const { userId: u2 } = await createCandidateFixture({ email: 'conc2@test.in', dailyApplicationLimit: 20 });
    for (let i = 1; i <= 25; i++) await createLiveJobFixture(200 + i);
    const { adapter } = makeMockAdapter();
    await Promise.all([
      runAutoPilotForUser(u2, { adapter }),
      runAutoPilotForUser(u2, { adapter }),
      runAutoPilotForUser(u2, { adapter }),
    ]);
    const finalApplied = await db.count('applications', { userId: u2, status: 'applied' });
    expect(finalApplied).toBe(20);
  });

  it('7: pauses unknown or sensitive/legal questions for manual review', async () => {
    const { userId } = await createCandidateFixture();
    const j1 = await createLiveJobFixture(7);
    const j2 = await createLiveJobFixture(8);
    const { adapter, calls } = makeMockAdapter();

    const res = await runAutoPilotForUser(userId, {
      adapter,
      jobContextByJobId: {
        [j1._id]: {
          questions: [{ question: 'Describe your experience with proprietary ASIC timing closure', required: true }],
        },
        [j2._id]: {
          questions: [{ question: 'I certify that all statements are legally binding under penalty', required: true, answer: 'Yes' }],
        },
      },
    });

    expect(calls.length).toBe(0);
    expect(res.autoSubmittedCount).toBe(0);
    expect(res.autoPreparedCount).toBe(2);
    expect(res.items.every((i) => i.outcome === 'paused_review')).toBe(true);
    const app1 = await db.findOne<ApplicationDoc>('applications', { userId, jobId: j1._id });
    expect(app1?.status).toBe('pending_review');
    expect(app1?.needsReviewReason).toMatch(/Unknown required/i);
  });

  it('8: pauses when CAPTCHA is detected (never bypasses)', async () => {
    const { userId } = await createCandidateFixture();
    const job = await createLiveJobFixture(9);
    const { adapter, calls } = makeMockAdapter();

    const res = await runAutoPilotForUser(userId, {
      adapter,
      jobContextByJobId: { [job._id]: { captchaDetected: true } },
    });

    expect(calls.length).toBe(0);
    expect(res.autoSubmittedCount).toBe(0);
    expect(res.items[0].outcome).toBe('paused_review');
    expect(res.items[0].reason).toMatch(/CAPTCHA/i);
  });

  it('10: failed submission marks `failed`, never `applied`, and preserves daily quota', async () => {
    const { userId } = await createCandidateFixture();
    const job = await createLiveJobFixture(10);
    const { adapter } = makeMockAdapter(() => ({
      dispatched: false,
      message: 'ATS HTTP 500 internal error',
    }));

    const res = await runAutoPilotForUser(userId, { adapter });
    expect(res.autoSubmittedCount).toBe(0);
    expect(res.failedCount).toBe(1);
    expect(res.successfulToday).toBe(0);
    expect(res.remainingToday).toBe(20); // Failed attempt does NOT consume successful quota!

    const appDoc = await db.findOne<ApplicationDoc>('applications', { userId, jobId: job._id });
    expect(appDoc?.status).toBe('failed');
    expect(appDoc?.confirmationId).toBeUndefined();
    expect(appDoc?.submissionError).toContain('HTTP 500');
  });

  it('11: scheduler executes idempotently and blocks overlapping cycles', async () => {
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((r) => {
      releaseFirst = r;
    });

    const p1 = runDiscoveryAndAutoApplyCycle('interval', {
      ingestFn: async () => {
        await firstGate;
        return [{ insertedCount: 2, updatedCount: 1, duplicateCount: 0 }];
      },
      autoPilotFn: async () => ({ autoApplied: 1, autoPrepared: 0, autoFailed: 0 }),
    });

    // While p1 is still in flight, start p2 — MUST be skipped as overlap!
    const p2 = await runDiscoveryAndAutoApplyCycle('interval', {
      ingestFn: async () => [{ insertedCount: 99, updatedCount: 0, duplicateCount: 0 }],
      autoPilotFn: async () => ({ autoApplied: 99, autoPrepared: 0, autoFailed: 0 }),
    });
    expect(p2.status).toBe('skipped_overlap');

    releaseFirst();
    const finished1 = await p1;
    expect(finished1.status).toBe('success');
    expect(finished1.jobsInserted).toBe(2);
    expect(finished1.autoApplied).toBe(1);
  });

  it('12: automation paused performs zero submissions', async () => {
    const { userId } = await createCandidateFixture({ enabled: false });
    await createLiveJobFixture(12);
    const { adapter, calls } = makeMockAdapter();

    const res = await runAutoPilotForUser(userId, { adapter });
    expect(res.autoPilotEnabled).toBe(false);
    expect(res.autoSubmittedCount).toBe(0);
    expect(calls.length).toBe(0);
  });

  it('IST timezone rollover converts 18:29 UTC vs 18:30 UTC accurately', () => {
    expect(getIstDateKey(new Date('2026-12-19T18:29:59.000Z'))).toBe('2026-12-19');
    expect(getIstDateKey(new Date('2026-12-19T18:30:01.000Z'))).toBe('2026-12-20');
  });
});

describe('Intelligent Automatic Resume Upload & Security', () => {
  it('validates PDF/DOCX magic bytes, rejects unsupported formats & oversized files', () => {
    expect(validateResumeFile('ok.pdf', 'application/pdf', FAKE_PDF_BYTES).valid).toBe(true);
    expect(
      validateResumeFile(
        'ok.docx',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        FAKE_DOCX_BYTES
      ).valid
    ).toBe(true);

    // Unsupported extension
    expect(validateResumeFile('notes.txt', 'text/plain', Buffer.from('hello')).valid).toBe(false);

    // Spoofed PDF without %PDF header
    expect(validateResumeFile('evil.pdf', 'application/pdf', Buffer.from('MZ-fake-binary')).valid).toBe(false);

    // Oversized file against form constraint
    expect(
      validateResumeFile('big.pdf', 'application/pdf', FAKE_PDF_BYTES, { maxSizeBytes: 10 }).valid
    ).toBe(false);

    // Format constraint mismatch (form accepts only .pdf)
    expect(
      validateResumeFile(
        'cv.docx',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        FAKE_DOCX_BYTES,
        { acceptedExtensions: ['.pdf'] }
      ).valid
    ).toBe(false);
  });

  it('selects best role-tagged approved resume for JD & enforces cross-candidate isolation', async () => {
    const candA = await createCandidateFixture({ email: 'a@test.in', withApprovedResume: false });
    const candB = await createCandidateFixture({ email: 'b@test.in', withApprovedResume: false });

    const sA1 = await storageService.saveResume(candA.userId, 'react-fe.pdf', FAKE_PDF_BYTES);
    await db.insert<ResumeDoc>('resumes', {
      userId: candA.userId,
      fileName: 'react-fe.pdf',
      mimeType: 'application/pdf',
      sizeBytes: FAKE_PDF_BYTES.length,
      storageProvider: sA1.storageProvider,
      storageKey: sA1.storageKey,
      extractedText: 'React TypeScript Tailwind CSS Frontend Developer',
      parsedData: {
        skills: ['React', 'TypeScript', 'CSS'],
        projects: [],
        experience: [],
        certifications: [],
        qualityScore: 80,
        recommendations: [],
        parserMode: 'deterministic-local',
        warnings: [],
      },
      roleTags: ['React Developer', 'Frontend Developer'],
      isApproved: true,
      isPrimary: true,
      versionLabel: 'FE-v1',
    });

    const sA2 = await storageService.saveResume(candA.userId, 'python-data.docx', FAKE_DOCX_BYTES);
    const dataResume = await db.insert<ResumeDoc>('resumes', {
      userId: candA.userId,
      fileName: 'python-data.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      sizeBytes: FAKE_DOCX_BYTES.length,
      storageProvider: sA2.storageProvider,
      storageKey: sA2.storageKey,
      extractedText: 'Python Pandas SQL Data Analyst',
      parsedData: {
        skills: ['Python', 'SQL', 'Pandas'],
        projects: [],
        experience: [],
        certifications: [],
        qualityScore: 82,
        recommendations: [],
        parserMode: 'deterministic-local',
        warnings: [],
      },
      roleTags: ['Data Analyst', 'Python Developer'],
      isApproved: true,
      isPrimary: false,
      versionLabel: 'DATA-v1',
    });

    // Candidate B has NO approved resume — MUST NEVER receive Candidate A's resume!
    const dataJob = await createLiveJobFixture(50, {
      title: 'Python Data Analyst',
      requiredSkills: ['Python', 'SQL', 'Pandas'],
    });
    const pickA = await selectBestResumeForJob(candA.userId, dataJob);
    expect(pickA?.resume._id).toBe(dataResume._id);
    expect(pickA?.resume.versionLabel).toBe('DATA-v1');

    // Constraint forces .pdf only → skips python-data.docx and picks react-fe.pdf
    const pickAPdfOnly = await selectBestResumeForJob(candA.userId, dataJob, {
      acceptedExtensions: ['.pdf'],
    });
    expect(pickAPdfOnly?.resume.fileName).toBe('react-fe.pdf');

    // Cross-candidate isolation check
    const pickB = await selectBestResumeForJob(candB.userId, dataJob);
    expect(pickB).toBeNull();
    const leakCheck = await verifyResumeBufferForSubmission(candB.userId, dataResume);
    expect(leakCheck.valid).toBe(false);
    expect(leakCheck.error).toMatch(/Cross-candidate/i);
  });

  it('blocks submission & moves to pending_review when mandatory approved resume is missing', async () => {
    const { userId } = await createCandidateFixture({ withApprovedResume: false });
    const job = await createLiveJobFixture(60);
    const { adapter, calls } = makeMockAdapter();

    const res = await runAutoPilotForUser(userId, { adapter });
    expect(calls.length).toBe(0);
    expect(res.autoSubmittedCount).toBe(0);
    expect(res.items[0].outcome).toBe('paused_review');
    expect(res.items[0].reason).toMatch(/resume/i);
  });

  it('Greenhouse adapter attaches verified resume in FormData and retries transient 503 safely', async () => {
    process.env.GREENHOUSE_API_KEY = 'mock-test-key';
    const { userId, resume } = await createCandidateFixture();
    const profile = (await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId }))!;
    let attempts = 0;

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      attempts += 1;
      const body = init?.body as FormData;
      const attached = body?.get('resume') as File | null;
      expect(attached).toBeTruthy();
      expect(attached?.name).toBe('fullstack-resume.pdf');

      if (attempts === 1) {
        return new Response('temporary overload', { status: 503 });
      }
      return new Response(JSON.stringify({ id: 987654 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const out = await submitToAuthorizedGreenhouseApi({
      boardToken: 'mockboard',
      jobId: '42',
      profile,
      coverLetter: 'Test truthful cover letter',
      resume,
      resumeBuffer: FAKE_PDF_BYTES,
      requireResume: true,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(out.dispatched).toBe(true);
    expect(out.confirmationId).toBe('GH-987654');
    expect(out.resumeAttachVerified).toBe(true);
    delete process.env.GREENHOUSE_API_KEY;
  });

  it('extractRecruitingEmail rejects ADA/accommodation HR emails and accepts direct-apply emails', () => {
    const rubrikAda =
      'If you require assistance during the application process or to perform your job, please contact <a href="mailto:hr@rubrik.com">hr@rubrik.com</a>. Accommodations may include changes to the hiring process.';
    expect(extractRecruitingEmail(rubrikAda)).toBeNull();

    const fraudNotice =
      'Report any suspicious recruiting scam emails to hiring@examplecorp.com immediately.';
    expect(extractRecruitingEmail(fraudNotice)).toBeNull();

    const directApply =
      'Interested fresher candidates can send your resume directly to careers@indiastartup.in to apply for Software Engineer.';
    expect(extractRecruitingEmail(directApply)).toBe('careers@indiastartup.in');
  });
});
