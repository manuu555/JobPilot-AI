import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { db } from '../db/database.js';
import { createApp } from '../app.js';
import { mapFormFieldsWithAi } from '../services/aiClient.js';
import { deterministicMapField } from '../services/formMappingService.js';
import { resolveDirectBrowserValue } from '../services/browserApplyService.js';
import { getIstDateKey } from '../services/quotaService.js';
import type { ApplicationDoc, CandidateProfileDoc, DailyQuotaDoc } from '../models/types.js';

const app = createApp();

async function makeCandidate(withComp = true) {
  const reg = await request(app).post('/api/auth/register').send({
    name: 'Priya Nair',
    email: `priya-${Math.random().toString(36).slice(2)}@test.in`,
    password: 'StrongPassword@123',
    graduationYear: 2027,
    consentAccepted: true,
  });
  const userId = reg.body.user.id as string;
  const token = reg.body.token as string;

  await db.updateOne<CandidateProfileDoc>('candidate_profiles', { userId }, {
    fullName: 'Priya Nair',
    phone: '+91 98400 12345',
    city: 'Bangalore',
    state: 'Karnataka',
    country: 'India',
    linkedinUrl: 'https://linkedin.com/in/priyanair',
    githubUrl: 'https://github.com/priyanair',
    portfolioUrl: 'https://priyanair.dev',
    ...(withComp
      ? {
          currentCompany: 'CloudIntern Labs',
          currentCtcLpa: 3.5,
          expectedCtcLpa: 7,
          noticePeriodDays: 15,
        }
      : {
          currentCompany: undefined,
          currentCtcLpa: undefined,
          expectedCtcLpa: undefined,
          noticePeriodDays: undefined,
        }),
    technicalSkills: ['React', 'TypeScript', 'Node.js', 'Python', 'SQL'],
    education: {
      college: 'RV College of Engineering',
      university: 'VTU',
      degree: 'B.Tech',
      branch: 'Computer Science',
      graduationYear: 2027,
      cgpa: 8.8,
      backlogs: 0,
    },
    experience: [
      {
        company: 'CloudIntern Labs',
        role: 'SDE Intern',
        type: 'internship',
        startDate: '2026-05',
        endDate: '2026-07',
        description: 'Built React dashboard components.',
      },
    ],
    projects: [
      {
        title: 'DevTracker',
        description: 'Issue tracker built with TypeScript and Node.js.',
        techStack: ['TypeScript', 'Node.js'],
      },
    ],
  });

  return { userId, token };
}

beforeAll(async () => {
  await db.connect({ forceLocalMemory: true });
});

beforeEach(() => {
  db.resetMemoryStore();
});

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.GEMINI_API_KEY;
});

describe('Gemini Structured Form Mapping & Multi-ATS Final Submit Guard', () => {
  it('maps Greenhouse, Lever, Ashby & SmartRecruiters fields + explicit CTC/notice period accurately', async () => {
    const { token } = await makeCandidate(true);

    const atsForms = [
      // Greenhouse-style form
      {
        company: 'Razorpay',
        jobTitle: 'Software Engineer',
        fields: [
          { fieldId: 'first_name', label: 'First Name *', kind: 'input', required: true },
          { fieldId: 'last_name', label: 'Last Name *', kind: 'input', required: true },
          { fieldId: 'email', label: 'Email *', kind: 'input', inputType: 'email', required: true },
          { fieldId: 'phone', label: 'Phone *', kind: 'input', inputType: 'tel', required: true },
          { fieldId: 'linkedin', label: 'LinkedIn Profile', kind: 'input', required: false },
          { fieldId: 'resume', label: 'Resume/CV *', kind: 'file', required: true },
          {
            fieldId: 'grad_batch',
            label: 'Graduation Year *',
            kind: 'select',
            required: true,
            options: [
              { value: '2026', label: '2026' },
              { value: '2027', label: '2027' },
              { value: '2028', label: '2028' },
            ],
          },
          { fieldId: 'cur_company', label: 'Current Company', kind: 'input' },
          { fieldId: 'cur_ctc', label: 'Current CTC', kind: 'input' },
          { fieldId: 'exp_ctc', label: 'Expected CTC', kind: 'input' },
          { fieldId: 'notice', label: 'Notice Period', kind: 'input' },
          { fieldId: 'eeo_gender', label: 'Gender (Voluntary Self-ID)', kind: 'select', options: [{ value: 'f', label: 'Female' }] },
        ],
      },
      // Lever / Ashby / SmartRecruiters style fields
      {
        company: 'Meesho',
        jobTitle: 'Full Stack Developer',
        fields: [
          { fieldId: 'name', label: 'Full Name *', kind: 'input', required: true },
          { fieldId: 'location', label: 'Current Location *', kind: 'input', required: true },
          { fieldId: 'skills', label: 'Technical Skills', kind: 'textarea' },
          { fieldId: 'intern', label: 'Internship Experience', kind: 'textarea' },
          { fieldId: 'proj', label: 'Key Projects', kind: 'textarea' },
        ],
      },
    ];

    const ghRes = await request(app)
      .post('/api/extension/map-form')
      .set('Authorization', `Bearer ${token}`)
      .send(atsForms[0]);
    expect(ghRes.status).toBe(200);
    const byId = new Map<string, any>(ghRes.body.mappings.map((m: any) => [m.fieldId, m]));

    expect(byId.get('first_name').value).toBe('Priya');
    expect(byId.get('last_name').value).toBe('Nair');
    expect(byId.get('grad_batch').optionValue).toBe('2027');
    expect(byId.get('cur_company').value).toBe('CloudIntern Labs');
    expect(byId.get('cur_ctc').value).toBe('3.5 LPA');
    expect(byId.get('exp_ctc').value).toBe('7 LPA');
    expect(byId.get('notice').value).toBe('15 days');
    expect(byId.get('resume').value).toBe('__ATTACH_RESUME__');
    expect(byId.get('eeo_gender').skip).toBe(true); // sensitive EEO MUST skip!

    const lvRes = await request(app)
      .post('/api/extension/map-form')
      .set('Authorization', `Bearer ${token}`)
      .send(atsForms[1]);
    expect(lvRes.status).toBe(200);
    const lvMap = new Map<string, any>(lvRes.body.mappings.map((m: any) => [m.fieldId, m]));
    expect(lvMap.get('location').value).toBe('Bangalore, Karnataka');
    expect(lvMap.get('skills').value).toContain('TypeScript');
    expect(lvMap.get('intern').value).toContain('CloudIntern Labs');
    expect(lvMap.get('proj').value).toContain('DevTracker');
  });

  it('never fabricates current company, CTC, or notice period when unconfigured', async () => {
    const { token } = await makeCandidate(false);
    const res = await request(app)
      .post('/api/extension/map-form')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fields: [
          { fieldId: 'c_comp', label: 'Current Company', kind: 'input' },
          { fieldId: 'c_ctc', label: 'Current CTC', kind: 'input' },
          { fieldId: 'e_ctc', label: 'Expected CTC', kind: 'input' },
          { fieldId: 'notice', label: 'Notice Period', kind: 'input' },
        ],
      });
    const byId = new Map<string, any>(res.body.mappings.map((m: any) => [m.fieldId, m]));
    expect(byId.get('c_ctc').skip).toBe(true);
    expect(byId.get('e_ctc').skip).toBe(true);
    expect(byId.get('notice').skip).toBe(true);
    // Note: currentCompany falls back ONLY to verified experience[0].company if listed
    expect(byId.get('c_comp').value).toBe('CloudIntern Labs');
  });

  it('calls backend Gemini API for unresolved fields & rejects hallucinated dropdown options', async () => {
    process.env.GEMINI_API_KEY = 'mock-server-key';
    const { userId } = await makeCandidate(true);
    const profile = (await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId }))!;

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify([
                      { fieldId: 'custom_summary', value: 'B.Tech CSE 2027 candidate with React & Node.js.', skip: false },
                      { fieldId: 'hallucinated_dd', value: 'Mars Office', optionValue: 'mars', skip: false },
                      { fieldId: 'valid_dd', value: 'Karnataka', optionValue: 'ka', skip: false },
                    ]),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const out = await mapFormFieldsWithAi({
      profile,
      job: { title: 'Frontend Engineer', company: 'Stripe', requiredSkills: ['React'], description: '' },
      fields: [
        { fieldId: 'custom_summary', label: 'Short Candidate Pitch', kind: 'textarea', required: true },
        {
          fieldId: 'hallucinated_dd',
          label: 'Office Hub',
          kind: 'select',
          options: [{ value: 'blr', label: 'Bangalore' }],
        },
        {
          fieldId: 'valid_dd',
          label: 'Home Region',
          kind: 'select',
          options: [
            { value: 'ka', label: 'Karnataka' },
            { value: 'mh', label: 'Maharashtra' },
          ],
        },
      ],
    });

    expect(out.mode).toBe('google-gemini-live');
    const byId = new Map(out.mappings.map((m) => [m.fieldId, m]));
    expect(byId.get('custom_summary')?.source).toBe('gemini_mapped');
    expect(byId.get('valid_dd')?.optionValue).toBe('ka');
    // Hallucinated option MUST be rejected (still skipped)!
    expect(byId.get('hallucinated_dd')?.skip).toBe(true);
  });

  it('pre-submit guard blocks duplicate already-applied jobs and full IST daily quota', async () => {
    const { userId, token } = await makeCandidate(true);
    const url = 'https://jobs.lever.co/meesho/12345';

    // Fresh job → allowed!
    const ok = await request(app)
      .get(`/api/extension/pre-submit-check?url=${encodeURIComponent(url)}`)
      .set('Authorization', `Bearer ${token}`);
    expect(ok.status).toBe(200);
    expect(ok.body.allowed).toBe(true);

    // Once marked applied → blocked!
    await db.insert<ApplicationDoc>('applications', {
      userId,
      jobId: 'j-dup',
      company: 'Meesho',
      jobTitle: 'SDE 1',
      location: 'Bangalore',
      sourceName: 'Meesho',
      applyUrl: url,
      status: 'applied',
      method: 'browser_extension',
      confirmationId: 'LEVER-99',
      isDemo: false,
      statusHistory: [],
    });
    const blockedDup = await request(app)
      .get(`/api/extension/pre-submit-check?url=${encodeURIComponent(url)}`)
      .set('Authorization', `Bearer ${token}`);
    expect(blockedDup.body.allowed).toBe(false);
    expect(blockedDup.body.alreadyApplied).toBe(true);

    // Full IST daily quota → blocked!
    await db.updateOne<DailyQuotaDoc>(
      'daily_quotas',
      { userId, dateIst: getIstDateKey() },
      { reservedCount: 0, succeededCount: 20, failedCount: 0 },
      { upsert: true }
    );
    const blockedQuota = await request(app)
      .get(`/api/extension/pre-submit-check?url=${encodeURIComponent('https://jobs.ashbyhq.com/notion/999')}`)
      .set('Authorization', `Bearer ${token}`);
    expect(blockedQuota.body.allowed).toBe(false);
    expect(blockedQuota.body.quotaReached).toBe(true);
  });

  it('resolves Stripe, Coinbase & Rubrik non-sensitive browser fields while refusing NDA signatures & arbitration waivers', async () => {
    const { userId } = await makeCandidate(true);
    await db.updateOne<CandidateProfileDoc>('candidate_profiles', { userId }, {
      homeAddress: '12 MG Road, Bangalore',
      eeoPreferences: {
        gender: 'Male',
      },
      workDeclarations: {
        governmentProcurementHistory: 'No',
        hasEmploymentRestrictions: 'No',
        authorizedToWorkInIndia: 'Yes',
        requiresVisaSponsorship: 'No',
      },
      checkboxConsents: {
        privacyPolicyConsent: true,
        confidentialInfoConsent: true,
        gdprDemographicConsent: false,
      },
    });
    const profile = (await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId }))!;

    // Stripe sponsorship wording ("require Stripe to sponsor you"), work authorization, degree/discipline & Rubrik EEO/graduation
    expect(
      resolveDirectBrowserValue(
        {
          label: 'Will you require Stripe to sponsor you for a work permit now or in the future for the location(s) you selected?*',
          kind: 'select',
          isCombobox: true,
          options: [
            { value: 'Yes', label: 'Yes' },
            { value: 'No', label: 'No' },
          ],
        },
        profile,
        'Stripe'
      )
    ).toBe('No');
    expect(
      resolveDirectBrowserValue(
        {
          label: 'Are you authorized to work in the location(s) you selected in your previous response?*',
          kind: 'select',
          isCombobox: true,
          options: [
            { value: 'Yes', label: 'Yes' },
            { value: 'No', label: 'No' },
          ],
        },
        profile,
        'Stripe'
      )
    ).toBe('Yes');
    expect(
      resolveDirectBrowserValue(
        { label: 'Year of graduation*', kind: 'input' },
        profile,
        'Rubrik'
      )
    ).toBe('2027');
    expect(
      resolveDirectBrowserValue(
        {
          label: 'What do you identify as?*',
          kind: 'select',
          isCombobox: true,
          options: [
            { value: 'Male', label: 'Male' },
            { value: 'Female', label: 'Female' },
          ],
        },
        profile,
        'Rubrik'
      )
    ).toBe('Male');
    expect(
      resolveDirectBrowserValue(
        {
          elId: 'degree--0',
          label: 'Degree*',
          kind: 'select',
          isCombobox: true,
          options: [
            { value: "Associate's Degree", label: "Associate's Degree" },
            { value: "Bachelor's Degree", label: "Bachelor's Degree" },
          ],
        },
        profile,
        'Stripe'
      )
    ).toBe("Bachelor's Degree");
    expect(
      resolveDirectBrowserValue(
        {
          elId: 'discipline--0',
          label: 'Discipline*',
          kind: 'select',
          isCombobox: true,
          options: [
            { value: 'Accounting', label: 'Accounting' },
            { value: 'Computer Science', label: 'Computer Science' },
          ],
        },
        profile,
        'Stripe'
      )
    ).toBe('Computer Science');

    // Stripe current/previous employer & job title + residence country
    expect(
      resolveDirectBrowserValue(
        { label: 'Who is your current or previous employer?*', kind: 'input' },
        profile,
        'Stripe'
      )
    ).toBe('CloudIntern Labs');
    expect(
      resolveDirectBrowserValue(
        { label: 'What is your current or previous job title?*', kind: 'input' },
        profile,
        'Stripe'
      )
    ).toBe('SDE Intern');
    expect(
      resolveDirectBrowserValue(
        { label: 'What is your current job title?*', kind: 'input' },
        profile,
        'Rubrik'
      )
    ).toBe('SDE Intern');
    expect(
      resolveDirectBrowserValue(
        { label: 'Please select the country where you currently reside. *', kind: 'select', isCombobox: true },
        profile,
        'Stripe'
      )
    ).toBe('India');

    // Never employed by Stripe
    expect(
      resolveDirectBrowserValue(
        {
          label: 'Have you ever been employed by Stripe or a Stripe affiliate?*',
          kind: 'select',
          isCombobox: true,
          options: [
            { value: 'Yes', label: 'Yes' },
            { value: 'No', label: 'No' },
          ],
        },
        profile,
        'Stripe'
      )
    ).toBe('No');

    // Coinbase past 5 years gov official maps to "No, I am not..."
    expect(
      resolveDirectBrowserValue(
        {
          label: 'Are you a current government official or were you a government official in the last five years?*',
          kind: 'select',
          isCombobox: true,
          options: [
            { value: 'No, I am not a current or former Government Official', label: 'No, I am not a current or former Government Official' },
            { value: 'Yes, I am a current Government Official', label: 'Yes, I am a current Government Official' },
          ],
        },
        profile,
        'Coinbase'
      )
    ).toBe('No, I am not a current or former Government Official');

    // Legal name text allowed; NDA agreement signature & US Arbitration Agreement MUST return null (never auto-signed!)
    expect(
      resolveDirectBrowserValue(
        { label: 'What is your Legal Name?*', kind: 'input' },
        profile,
        'Rubrik'
      )
    ).toBe('Priya Nair');
    expect(
      resolveDirectBrowserValue(
        {
          label: 'Please Review the NDA and indicate your agreement by typing your full name below*',
          kind: 'input',
        },
        profile,
        'Rubrik'
      )
    ).toBeNull();
    expect(
      deterministicMapField(
        {
          fieldId: 'nda_sig',
          label: 'Please Review the NDA and indicate your agreement by typing your full name below*',
          kind: 'input',
        },
        profile,
        { company: 'Rubrik', title: 'Software Engineer' }
      ).skip
    ).toBe(true);

    // Unconfigured competitive coding ratings stay blank; explicit configured ratings fill cleanly
    expect(
      resolveDirectBrowserValue({ label: 'Codeforces Rating*', kind: 'input' }, profile, 'Rubrik')
    ).toBeNull();
    const ratedProfile: CandidateProfileDoc = {
      ...profile,
      codingProfiles: {
        codeforcesRating: '1420',
        codechefRating: '1690 (3*)',
        leetcodeRating: '1810',
      },
    };
    expect(
      resolveDirectBrowserValue({ label: 'Codeforces Rating*', kind: 'input' }, ratedProfile, 'Rubrik')
    ).toBe('1420');
    expect(
      resolveDirectBrowserValue({ label: 'Codechef Rating*', kind: 'input' }, ratedProfile, 'Rubrik')
    ).toBe('1690 (3*)');
    expect(
      deterministicMapField(
        { fieldId: 'cf', label: 'Codeforces Rating*', kind: 'input' },
        ratedProfile,
        { company: 'Rubrik', title: 'Intern' }
      ).value
    ).toBe('1420');
    expect(
      resolveDirectBrowserValue(
        {
          label: 'Please confirm receipt of the above linked Global Data Privacy Notice and US Arbitration Agreement.*',
          kind: 'select',
          isCombobox: true,
          options: [{ value: 'Confirmed', label: 'Confirmed' }],
        },
        profile,
        'Coinbase'
      )
    ).toBeNull();
  });
});
