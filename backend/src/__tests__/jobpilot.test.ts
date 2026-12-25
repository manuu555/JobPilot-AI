import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { db } from '../db/database.js';
import { bootstrapDatabase } from '../db/seed.js';
import { createApp } from '../app.js';
import { computeHybridMatch } from '../services/matchingService.js';
import { ingestSource } from '../services/ingestionService.js';
import { parseResumeWithAi } from '../services/aiClient.js';
import type { CandidateProfileDoc, JobDoc, JobPreferenceDoc, JobSourceDoc } from '../models/types.js';

const app = createApp();

beforeAll(async () => {
  await db.connect({ forceLocalMemory: true });
});

beforeEach(async () => {
  db.resetMemoryStore();
  await bootstrapDatabase();
  // Explicitly seed isolated mock connector ONLY inside automated tests
  const demoSource = await db.insert<JobSourceDoc>('job_sources', {
    name: 'Sample Dev Dataset (Test Only)',
    type: 'demo_mock',
    boardIdentifier: 'test-pack',
    enabled: true,
    isDemoSource: true,
    supportsApiSubmission: true,
    rateLimitMs: 0,
    status: 'healthy',
    totalJobsSynced: 0,
  });
  await ingestSource(demoSource._id);
});

describe('JobPilot AI Backend — End-to-End Verification', () => {
  it('registers, logs in, protects admin routes, and updates profile', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Priya Dharshini',
      email: 'priya@test.in',
      password: 'StrongPassword@123',
      graduationYear: 2026,
      consentAccepted: true,
    });
    expect(reg.status).toBe(201);
    const token = reg.body.token;
    expect(token).toBeTruthy();

    // Candidate cannot access admin dashboard
    const denied = await request(app)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${token}`);
    expect(denied.status).toBe(403);

    // Update profile
    const upd = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        phone: '+91 98400 11111',
        city: 'Chennai',
        state: 'Tamil Nadu',
        technicalSkills: ['React', 'TypeScript', 'Node.js', 'SQL', 'Python'],
        education: {
          college: 'CEG Anna University',
          university: 'Anna University',
          degree: 'B.Tech',
          branch: 'CSE',
          graduationYear: 2026,
          cgpa: 8.6,
        },
        markOnboardingComplete: true,
      });
    expect(upd.status).toBe(200);
    expect(upd.body.profile.profileCompletion).toBeGreaterThan(40);
  });

  it('strictly separates eligibility failures from high relevance match scores', () => {
    const profile: CandidateProfileDoc = {
      _id: 'p1',
      userId: 'u1',
      fullName: 'Fresher Dev',
      email: 'fresher@test.in',
      phone: '9999999999',
      city: 'Mumbai',
      state: 'Maharashtra',
      country: 'India',
      technicalSkills: ['Java', 'Spring Boot', 'MySQL', 'REST API', 'Docker'],
      softSkills: [],
      certifications: [],
      languages: ['English'],
      education: {
        college: 'Test College',
        university: 'Mumbai Univ',
        degree: 'B.Tech',
        branch: 'IT',
        graduationYear: 2026,
        cgpa: 8.0,
      },
      projects: [],
      experience: [],
      profileCompletion: 70,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const prefs: JobPreferenceDoc = {
      _id: 'pr1',
      userId: 'u1',
      targetRoles: ['Backend Developer'],
      preferredCities: ['Mumbai'],
      workModes: ['onsite'],
      employmentTypes: ['full-time'],
      preferredIndustries: [],
      openToRelocation: true,
      emailAlerts: true,
      deadlineReminders: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const seniorJob: JobDoc = {
      _id: 'j1',
      title: 'Backend Developer (Java / Spring Boot)',
      company: 'Test Corp',
      description: 'Requires 2+ years experience.',
      requiredSkills: ['Java', 'Spring Boot', 'MySQL', 'REST API', 'Docker'],
      preferredSkills: [],
      location: 'Mumbai',
      city: 'Mumbai',
      state: 'Maharashtra',
      country: 'India',
      workMode: 'onsite',
      employmentType: 'full-time',
      experienceLevel: 'experienced',
      minExperienceYears: 2,
      eligibleGraduationYears: [2024],
      requiredDegree: 'B.Tech',
      postedDate: new Date().toISOString(),
      sourceId: 's1',
      sourceName: 'Sample',
      sourceType: 'demo_mock',
      sourceJobId: 'job-1',
      originalUrl: 'https://example.com',
      applyUrl: 'https://example.com',
      fingerprint: 'fp1',
      lastVerifiedAt: new Date().toISOString(),
      status: 'active',
      supportsApiSubmission: false,
      isDemo: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const match = computeHybridMatch(profile, prefs, seniorJob);
    expect(match.matchingSkills.length).toBe(5); // High skill overlap
    expect(match.eligible).toBe(false); // MUST still fail eligibility!
    expect(match.eligibilityFailures.length).toBeGreaterThanOrEqual(1);
    expect(match.breakdown.technicalSkills).toBeLessThanOrEqual(30);
    expect(match.score).toBeLessThanOrEqual(100);
  });

  it('prevents duplicate job ingestion and duplicate applications', async () => {
    const source = await db.findOne<JobSourceDoc>('job_sources', { type: 'demo_mock' });
    expect(source).toBeTruthy();

    const beforeCount = await db.count('jobs', {});
    const secondRun = await ingestSource(source!._id);
    const afterCount = await db.count('jobs', {});
    expect(secondRun.status).toBe('success');
    expect(afterCount).toBe(beforeCount);
    expect(secondRun.updatedCount).toBeGreaterThan(0);

    // Register & apply once to a sample job
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Karthik V',
      email: 'karthik@test.in',
      password: 'Password@1234',
      graduationYear: 2026,
    });
    const token = reg.body.token;
    const jobsRes = await request(app).get('/api/jobs?fresherOnly=true');
    const demoJob = jobsRes.body.items[0];

    const submit1 = await request(app)
      .post('/api/applications/submit')
      .set('Authorization', `Bearer ${token}`)
      .send({ jobId: demoJob._id, method: 'review_and_apply', candidateConfirmed: true });
    expect(submit1.status).toBe(201);
    expect(submit1.body.application.confirmationId).toMatch(/^DEMO-CONFIRM-/);

    const submit2 = await request(app)
      .post('/api/applications/submit')
      .set('Authorization', `Bearer ${token}`)
      .send({ jobId: demoJob._id, method: 'review_and_apply', candidateConfirmed: true });
    expect(submit2.status).toBe(409); // Duplicate prevented!
  });

  it('parses resume text without inventing skills', async () => {
    const parsed = await parseResumeWithAi(
      'Ananya Rao\nananya@college.edu.in\n+91 98401 22222\nB.Tech Computer Science 2027\nSkills: Python, SQL, React\ngithub.com/ananyarao'
    );
    expect(parsed.skills).toContain('Python');
    expect(parsed.skills).toContain('React');
    expect(parsed.skills).not.toContain('Kubernetes');
    expect(parsed.graduationYear).toBe(2027);
    expect(parsed.qualityScore).toBeGreaterThan(40);
  });

  it('filters jobs by city, employment type, and graduation batch', async () => {
    const res = await request(app)
      .post('/api/jobs/search')
      .send({ city: 'Chennai', employmentType: 'internship', graduationYear: 2027 });
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThanOrEqual(1);
    expect(res.body.items.every((j: JobDoc) => j.city === 'Chennai' && j.employmentType === 'internship')).toBe(true);
  });
});
