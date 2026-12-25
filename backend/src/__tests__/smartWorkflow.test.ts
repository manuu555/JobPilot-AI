import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { db } from '../db/database.js';
import { createApp } from '../app.js';
import { storageService } from '../services/storageService.js';
import { runAutoPilotForUser } from '../services/autopilotService.js';
import { generateApplicationAnswer } from '../services/aiClient.js';
import { canTransitionWorkflow, emitSmartNotification } from '../services/applicationWorkflowService.js';
import type { SubmissionAdapter } from '../services/applicationSubmitter.js';
import type {
  ApplicationDoc,
  AutomationRuleDoc,
  CandidateProfileDoc,
  JobDoc,
  JobPreferenceDoc,
  NotificationDoc,
  ResumeDoc,
} from '../models/types.js';

const app = createApp();
const FAKE_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n', 'ascii');

async function seedCandidate(email: string) {
  const reg = await request(app).post('/api/auth/register').send({
    name: 'Manoj Dev',
    email,
    password: 'StrongPassword@123',
    graduationYear: 2027,
    consentAccepted: true,
  });
  const userId = reg.body.user.id as string;
  const token = reg.body.token as string;

  await db.updateOne<CandidateProfileDoc>('candidate_profiles', { userId }, {
    fullName: 'Manoj Dev',
    phone: '+91 98400 77777',
    city: 'Chennai',
    state: 'Tamil Nadu',
    country: 'India',
    technicalSkills: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'Python', 'SQL'],
    education: {
      college: 'Anna University',
      university: 'Anna University',
      degree: 'B.Tech',
      branch: 'CSE',
      graduationYear: 2027,
      cgpa: 8.6,
      backlogs: 0,
    },
    projects: [
      {
        title: 'SmartHire Portal',
        description: 'Built full-stack tracker using React and Node.js.',
        techStack: ['React', 'Node.js', 'TypeScript'],
      },
    ],
  });

  await db.updateOne<JobPreferenceDoc>('job_preferences', { userId }, {
    targetRoles: ['Software Engineer', 'Full Stack Developer'],
    preferredCities: ['Chennai', 'Bangalore'],
    workModes: ['hybrid', 'remote', 'onsite'],
    employmentTypes: ['full-time', 'internship'],
    openToRelocation: true,
  });

  await db.updateOne<AutomationRuleDoc>('automation_rules', { userId }, {
    enabled: true,
    minMatchScore: 80,
    dailyApplicationLimit: 20,
    timezone: 'Asia/Kolkata',
    discoveryIntervalMinutes: 30,
    requireEligible: true,
    pauseOnUnknownQuestions: true,
    autoAttachResume: true,
  });

  const stored = await storageService.saveResume(userId, 'manoj-fs.pdf', FAKE_PDF);
  await db.insert<ResumeDoc>('resumes', {
    userId,
    fileName: 'manoj-fs.pdf',
    mimeType: 'application/pdf',
    sizeBytes: FAKE_PDF.length,
    storageProvider: stored.storageProvider,
    storageKey: stored.storageKey,
    extractedText: 'React Node.js TypeScript Python SQL',
    parsedData: {
      skills: ['React', 'Node.js', 'TypeScript', 'Python', 'SQL'],
      projects: [],
      experience: [],
      certifications: [],
      qualityScore: 88,
      recommendations: [],
      parserMode: 'deterministic-local',
      warnings: [],
    },
    roleTags: ['Full Stack Developer', 'Software Engineer'],
    formatVerified: true,
    isApproved: true,
    isPrimary: true,
    versionLabel: 'FS-2027',
  });

  return { userId, token };
}

async function seedJob(idx: number, applyUrl?: string) {
  const now = new Date().toISOString();
  return db.insert<JobDoc>('jobs', {
    title: 'Software Engineer',
    company: `TechCorp ${idx}`,
    description: '2027 batch fresher Software Engineer opening in Chennai.',
    requiredSkills: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'SQL'],
    preferredSkills: [],
    location: 'Chennai, India',
    city: 'Chennai',
    state: 'Tamil Nadu',
    country: 'India',
    workMode: 'hybrid',
    employmentType: 'full-time',
    experienceLevel: 'fresher',
    minExperienceYears: 0,
    eligibleGraduationYears: [2027],
    requiredDegree: 'B.Tech',
    postedDate: now,
    sourceId: 'src-wf',
    sourceName: 'TechCorp (Greenhouse)',
    sourceType: 'greenhouse',
    sourceJobId: `wf-${idx}`,
    originalUrl: applyUrl || `https://boards.greenhouse.io/techcorp/jobs/${idx}`,
    canonicalUrl: applyUrl || `https://boards.greenhouse.io/techcorp/jobs/${idx}`,
    applyUrl: applyUrl || `https://boards.greenhouse.io/techcorp/jobs/${idx}`,
    fingerprint: `wf-fp-${idx}`,
    lastVerifiedAt: now,
    status: 'active',
    supportsApiSubmission: true,
    isDemo: false,
  });
}

const okMockAdapter: SubmissionAdapter = {
  name: 'wf-mock-ok',
  async submit(input) {
    return {
      dispatched: true,
      channel: 'mock_adapter',
      confirmationId: `WF-${input.job._id.slice(0, 6).toUpperCase()}`,
      resumeAttachVerified: true,
      message: 'Confirmed mock ATS receipt.',
    };
  },
};

beforeAll(async () => {
  await db.connect({ forceLocalMemory: true });
});

beforeEach(() => {
  db.resetMemoryStore();
});

describe('Human-in-the-Loop Smart Workflow & Notification System', () => {
  it('validates allowed workflow state machine transitions & blocks leaving applied', () => {
    expect(canTransitionWorkflow('preparing', 'awaiting_verification')).toBe(true);
    expect(canTransitionWorkflow('awaiting_verification', 'ready_to_submit')).toBe(true);
    expect(canTransitionWorkflow('applied', 'pending_review')).toBe(false);
    expect(canTransitionWorkflow('applied', 'failed')).toBe(false);
  });

  it('12: OTP required pauses workflow, preserves state, emits deduplicated notification', async () => {
    const { userId } = await seedCandidate('otp@test.in');
    const job = await seedJob(12);

    const res = await runAutoPilotForUser(userId, {
      adapter: okMockAdapter,
      jobContextByJobId: { [job._id]: { otpRequired: true } },
    });
    expect(res.autoSubmittedCount).toBe(0);
    expect(res.items[0].outcome).toBe('paused_review');

    const stored = await db.findOne<ApplicationDoc>('applications', { userId, jobId: job._id });
    expect(stored?.workflowState).toBe('awaiting_verification');
    expect(stored?.pendingAction).toBe('otp_required');

    const otpNotifs = await db.find<NotificationDoc>('notifications', { userId, type: 'otp_required' });
    expect(otpNotifs.length).toBe(1);
    expect(otpNotifs[0].company).toBe('TechCorp 12');
    expect(otpNotifs[0].applicationUrl).toBe(job.applyUrl);
    expect(otpNotifs[0].requiredAction).toMatch(/OTP/i);

    // Calling emitSmartNotification again with same dedupeKey must NOT create duplicate alert
    await emitSmartNotification({
      userId,
      type: 'otp_required',
      title: 'OTP Required duplicate',
      message: 'Should be deduped',
      dedupeKey: `${stored!._id}::otp_required`,
    });
    const afterDup = await db.find<NotificationDoc>('notifications', { userId, type: 'otp_required' });
    expect(afterDup.length).toBe(1);
  });

  it('13 & 15: Extension pauses on CAPTCHA with savedFormState and resumes safely after verification clears', async () => {
    const { userId, token } = await seedCandidate('cap@test.in');
    const url = 'https://boards.greenhouse.io/techcorp/jobs/13';
    const job = await seedJob(13, url);
    const appDoc = await db.insert<ApplicationDoc>('applications', {
      userId,
      jobId: job._id,
      company: job.company,
      jobTitle: job.title,
      location: job.location,
      sourceName: job.sourceName,
      applyUrl: url,
      status: 'pending_review',
      workflowState: 'filling',
      pendingAction: 'none',
      method: 'browser_extension',
      isDemo: false,
      statusHistory: [],
    });

    const pauseRes = await request(app)
      .post('/api/extension/pause-application')
      .set('Authorization', `Bearer ${token}`)
      .send({
        pageUrl: url,
        host: 'boards.greenhouse.io',
        reason: 'captcha_detected',
        detail: 'reCAPTCHA visible before Submit',
        savedFormState: {
          currentStep: 'captcha_verification',
          filledFields: ['fullName', 'email', 'phone'],
          resumeAttached: true,
          resumeFileName: 'manoj-fs.pdf',
          coverLetterAttached: true,
        },
      });
    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.workflowState).toBe('awaiting_verification');
    expect(pauseRes.body.pendingAction).toBe('captcha_required');

    const pausedDoc = await db.findById<ApplicationDoc>('applications', appDoc._id);
    expect(pausedDoc?.savedFormState?.filledFields).toEqual(['fullName', 'email', 'phone']);
    expect(pausedDoc?.savedFormState?.resumeAttached).toBe(true);

    // Filter API returns only CAPTCHA-required items
    const filtered = await request(app)
      .get('/api/applications?status=captcha_required')
      .set('Authorization', `Bearer ${token}`);
    expect(filtered.body.applications.length).toBe(1);

    // Challenge clears → extension posts resume-verified
    const resumeRes = await request(app)
      .post('/api/extension/resume-verified')
      .set('Authorization', `Bearer ${token}`)
      .send({ pageUrl: url, host: 'boards.greenhouse.io' });
    expect(resumeRes.status).toBe(200);
    expect(resumeRes.body.resumed).toBe(true);
    expect(resumeRes.body.application.workflowState).toBe('ready_to_submit');
    expect(resumeRes.body.application.pendingAction).toBe('none');
  });

  it('14: Legal declaration pauses and requires explicit candidate approval', async () => {
    const { userId, token } = await seedCandidate('legal@test.in');
    const job = await seedJob(14);
    await runAutoPilotForUser(userId, {
      adapter: okMockAdapter,
      jobContextByJobId: {
        [job._id]: {
          questions: [{ question: 'I certify under penalty of perjury that all info is true', required: true, answer: 'Yes' }],
        },
      },
    });
    const stored = (await db.findOne<ApplicationDoc>('applications', { userId, jobId: job._id }))!;
    expect(stored.pendingAction).toBe('legal_declaration');

    const rejectUnapproved = await request(app)
      .post(`/api/applications/${stored._id}/approve-declaration`)
      .set('Authorization', `Bearer ${token}`)
      .send({ approved: false });
    expect(rejectUnapproved.status).toBe(400);

    const approve = await request(app)
      .post(`/api/applications/${stored._id}/approve-declaration`)
      .set('Authorization', `Bearer ${token}`)
      .send({ approved: true });
    expect(approve.status).toBe(200);
    expect(approve.body.application.declarationApproved).toBe(true);
    expect(approve.body.application.workflowState).toBe('ready_to_submit');
  });

  it('16: Session expiry pauses cleanly and requests sign-in without bypassing auth', async () => {
    const { userId } = await seedCandidate('sess@test.in');
    const job = await seedJob(16);
    await runAutoPilotForUser(userId, {
      adapter: okMockAdapter,
      jobContextByJobId: { [job._id]: { sessionExpired: true } },
    });
    const stored = await db.findOne<ApplicationDoc>('applications', { userId, jobId: job._id });
    expect(stored?.sessionExpired).toBe(true);
    expect(stored?.pendingAction).toBe('session_expired');
    expect(stored?.workflowState).toBe('awaiting_verification');
  });

  it('17 & 20: Blocks resuming already-applied apps; supports failed retry & cancel + cross-candidate isolation', async () => {
    const candA = await seedCandidate('owner@test.in');
    const candB = await seedCandidate('other@test.in');
    const job = await seedJob(20);

    const failAdapter: SubmissionAdapter = {
      name: 'fail-adapter',
      async submit() {
        return { dispatched: false, channel: 'mock_adapter', message: 'Timeout' };
      },
    };
    await runAutoPilotForUser(candA.userId, { adapter: failAdapter });
    const failedApp = (await db.findOne<ApplicationDoc>('applications', { userId: candA.userId, jobId: job._id }))!;
    expect(failedApp.status).toBe('failed');

    // Candidate B cannot retry/cancel Candidate A's application
    const crossRetry = await request(app)
      .post(`/api/applications/${failedApp._id}/retry`)
      .set('Authorization', `Bearer ${candB.token}`);
    expect(crossRetry.status).toBe(404);

    // Owner retries → ready_to_submit
    const retryRes = await request(app)
      .post(`/api/applications/${failedApp._id}/retry`)
      .set('Authorization', `Bearer ${candA.token}`);
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.application.workflowState).toBe('ready_to_submit');

    // Owner cancels → withdrawn / cancelled
    const cancelRes = await request(app)
      .post(`/api/applications/${failedApp._id}/cancel`)
      .set('Authorization', `Bearer ${candA.token}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.application.workflowState).toBe('cancelled');

    // Once applied, resume MUST refuse with 409
    const appliedApp = await db.insert<ApplicationDoc>('applications', {
      userId: candA.userId,
      jobId: 'applied-lock-job',
      company: 'Acme',
      jobTitle: 'SDE 1',
      location: 'Chennai',
      sourceName: 'Test',
      applyUrl: 'https://example.com',
      status: 'applied',
      workflowState: 'applied',
      pendingAction: 'none',
      method: 'authorised_auto',
      confirmationId: 'CONF-123',
      isDemo: false,
      statusHistory: [],
    });
    const resumeBlocked = await request(app)
      .post(`/api/applications/${appliedApp._id}/resume`)
      .set('Authorization', `Bearer ${candA.token}`);
    expect(resumeBlocked.status).toBe(409);
  });

  it('10: AI answer generator returns truthful profile-grounded answers without fabrication', async () => {
    const { userId } = await seedCandidate('ai@test.in');
    const profile = (await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId }))!;
    const job = await seedJob(10);
    const out = await generateApplicationAnswer({
      profile,
      job,
      fieldType: 'why_hire',
      question: 'Why should we hire you?',
    });
    expect(out.answer).toContain('SmartHire Portal');
    expect(out.answer).toContain('B.Tech');
    expect(out.answer.toLowerCase()).not.toContain('kubernetes');
  });
});
