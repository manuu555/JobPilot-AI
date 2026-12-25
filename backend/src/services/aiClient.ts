import { env } from '../config/env.js';
import { getEffectiveGemini } from './integrationService.js';
import {
  deterministicMapField,
  type FormFieldDescriptor,
  type ValidatedFieldMapping,
} from './formMappingService.js';
import type {
  CandidateProfileDoc,
  ExperienceItem,
  JobDoc,
  ParsedResumeData,
  ProjectItem,
} from '../models/types.js';
import { logger } from '../utils/logger.js';

const KNOWN_SKILLS = [
  'JavaScript', 'TypeScript', 'Python', 'Java', 'C++', 'C', 'C#', 'Go', 'Rust', 'Kotlin', 'Swift', 'PHP', 'SQL',
  'React', 'React.js', 'Next.js', 'Vue.js', 'Angular', 'HTML', 'HTML5', 'CSS', 'CSS3', 'Tailwind CSS', 'Bootstrap',
  'Node.js', 'Express.js', 'Django', 'Flask', 'FastAPI', 'Spring Boot', 'GraphQL', 'REST API',
  'MongoDB', 'Mongoose', 'PostgreSQL', 'MySQL', 'SQLite', 'Redis', 'Firebase', 'Supabase',
  'Docker', 'Kubernetes', 'AWS', 'Azure', 'GCP', 'Git', 'GitHub', 'Linux', 'CI/CD', 'Jenkins', 'GitHub Actions',
  'Pandas', 'NumPy', 'Scikit-learn', 'TensorFlow', 'PyTorch', 'Machine Learning', 'Deep Learning', 'NLP', 'Power BI', 'Tableau', 'Excel',
  'Selenium', 'Playwright', 'Cypress', 'Jest', 'Vitest', 'JUnit', 'Postman', 'Jira', 'Figma', 'DSA', 'OOP', 'DBMS', 'OS',
];

function extractRegex(text: string, regex: RegExp): string | undefined {
  const m = text.match(regex);
  return m?.[0]?.trim();
}

function deterministicParseResume(rawText: string): ParsedResumeData {
  const text = rawText.replace(/\u00a0/g, ' ');
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const email = extractRegex(text, /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  const phone = extractRegex(text, /(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/);
  const githubUrl = extractRegex(text, /(?:https?:\/\/)?(?:www\.)?github\.com\/[A-Za-z0-9_.-]+/i);
  const linkedinUrl = extractRegex(text, /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9_.-]+/i);

  const lower = text.toLowerCase();
  const skills: string[] = [];
  for (const s of KNOWN_SKILLS) {
    const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`(^|[^a-zA-Z0-9])${escaped}([^a-zA-Z0-9]|$)`, 'i');
    if (rx.test(text) && !skills.includes(s)) {
      skills.push(s);
    }
  }

  // Name guess: first short alphabetic line that isn't email/url/section heading
  const nameCandidate = lines.slice(0, 5).find((l) => {
    if (l.includes('@') || l.includes('http') || l.length > 48 || l.length < 3) return false;
    if (/resume|curriculum vitae|summary|education|skills|experience|projects/i.test(l)) return false;
    return /^[A-Za-z][A-Za-z .'-]+$/.test(l);
  });

  // Graduation year
  const gradMatch =
    text.match(/(?:batch|graduat\w*|class of|expected)?\s*(202[0-9]|2030)/i) ||
    text.match(/20\d{2}\s*[-–]\s*(202[0-9]|2030)/);
  const graduationYear = gradMatch ? Number(gradMatch[1]) : undefined;

  // Degree detection (strictly only from text)
  let degree: string | undefined;
  if (/\bb\.?\s?tech\b/i.test(text)) degree = 'B.Tech';
  else if (/\bb\.?\s?e\.?\b/i.test(text)) degree = 'B.E';
  else if (/\bm\.?\s?tech\b/i.test(text)) degree = 'M.Tech';
  else if (/\bmca\b/i.test(text)) degree = 'MCA';
  else if (/\bbca\b/i.test(text)) degree = 'BCA';
  else if (/\bb\.?\s?sc\b/i.test(text)) degree = 'B.Sc';
  else if (/\bm\.?\s?sc\b/i.test(text)) degree = 'M.Sc';
  else if (/\bmba\b/i.test(text)) degree = 'MBA';

  // CGPA
  const cgpaMatch = text.match(/cgpa[:\s-]*([0-9](?:\.\d{1,2})?)/i);
  const cgpa = cgpaMatch ? Number(cgpaMatch[1]) : undefined;

  // Branch
  let branch: string | undefined;
  if (/computer science|cse/i.test(text)) branch = 'Computer Science and Engineering';
  else if (/information technology|\bit\b/i.test(text)) branch = 'Information Technology';
  else if (/electronics and communication|\bece\b/i.test(text)) branch = 'Electronics and Communication';
  else if (/artificial intelligence|data science|ai\/ml/i.test(text)) branch = 'AI & Data Science';
  else if (/electrical|\beee\b/i.test(text)) branch = 'Electrical and Electronics';
  else if (/mechanical/i.test(text)) branch = 'Mechanical Engineering';

  // Certifications section lines
  const certifications: string[] = [];
  const certIdx = lines.findIndex((l) => /^certifications?\b/i.test(l));
  if (certIdx !== -1) {
    for (let i = certIdx + 1; i < Math.min(lines.length, certIdx + 8); i++) {
      if (/^(projects?|experience|education|skills|achievements?|languages?)\b/i.test(lines[i])) break;
      const cleaned = lines[i].replace(/^[•\-*]\s*/, '').trim();
      if (cleaned.length >= 4 && cleaned.length <= 120) certifications.push(cleaned);
    }
  }

  // Projects (light heuristic, never invents details)
  const projects: ProjectItem[] = [];
  const projIdx = lines.findIndex((l) => /^projects?\b/i.test(l));
  if (projIdx !== -1) {
    for (let i = projIdx + 1; i < Math.min(lines.length, projIdx + 14); i++) {
      const l = lines[i];
      if (/^(experience|internships?|education|skills|certifications?|achievements?)\b/i.test(l)) break;
      if (l.includes('|') || (l.length >= 5 && l.length <= 65 && !l.startsWith('•') && !l.startsWith('-'))) {
        const [title, stackStr] = l.split('|').map((s) => s.trim());
        const stack = stackStr
          ? stackStr.split(/[,/]/).map((s) => s.trim()).filter(Boolean)
          : skills.filter((sk) => l.toLowerCase().includes(sk.toLowerCase()));
        if (title && projects.length < 4) {
          projects.push({
            title,
            description: lines[i + 1]?.replace(/^[•\-*]\s*/, '').trim() || '',
            techStack: stack.slice(0, 8),
          });
        }
      }
    }
  }

  // Experience / Internships
  const experience: ExperienceItem[] = [];
  const expIdx = lines.findIndex((l) => /^(experience|internships?|work experience)\b/i.test(l));
  if (expIdx !== -1) {
    for (let i = expIdx + 1; i < Math.min(lines.length, expIdx + 10); i++) {
      const l = lines[i];
      if (/^(projects?|education|skills|certifications?|achievements?)\b/i.test(l)) break;
      if (/(intern|engineer|developer|analyst|tester|associate)/i.test(l) && l.length <= 90) {
        experience.push({
          company: 'Verify from resume',
          role: l.replace(/^[•\-*]\s*/, '').trim(),
          type: /intern/i.test(l) ? 'internship' : 'full-time',
          startDate: '',
          description: lines[i + 1]?.replace(/^[•\-*]\s*/, '').trim() || '',
        });
        if (experience.length >= 3) break;
      }
    }
  }

  // Quality scoring & recommendations
  let qualityScore = 25;
  const recommendations: string[] = [];
  if (email) qualityScore += 10;
  else recommendations.push('Add a professional email address at the top of your resume.');
  if (phone) qualityScore += 8;
  else recommendations.push('Include a reachable 10-digit Indian mobile number.');
  if (githubUrl) qualityScore += 10;
  else recommendations.push('Add your GitHub profile URL to showcase project code.');
  if (linkedinUrl) qualityScore += 8;
  else recommendations.push('Add your LinkedIn profile URL.');
  if (skills.length >= 6) qualityScore += 15;
  else {
    qualityScore += Math.min(12, skills.length * 2);
    recommendations.push('List at least 6–10 concrete technical skills matching your target role.');
  }
  if (projects.length >= 1) qualityScore += 12;
  else recommendations.push('Add a clear Projects section with title | tech stack and measurable outcomes.');
  if (/\d+%|\d+\+|\breduced\b|\bimproved\b|\bbuilt\b|\bdeployed\b/i.test(lower)) qualityScore += 12;
  else recommendations.push('Quantify project impact using metrics (latency reduced, users served, test coverage).');

  const warnings: string[] = [
    'Parsed using deterministic local extraction because the external FastAPI LLM service was not connected. Please review and edit all fields before saving.',
  ];
  if (text.length < 80) {
    warnings.push('Extracted text is very short. If this is a scanned PDF image, upload a text-selectable PDF or DOCX.');
  }

  return {
    name: nameCandidate,
    email,
    phone,
    education: degree || branch || graduationYear || cgpa ? { degree, branch, graduationYear, cgpa } : undefined,
    graduationYear,
    skills,
    projects,
    experience,
    certifications,
    githubUrl: githubUrl ? (githubUrl.startsWith('http') ? githubUrl : `https://${githubUrl}`) : undefined,
    linkedinUrl: linkedinUrl ? (linkedinUrl.startsWith('http') ? linkedinUrl : `https://${linkedinUrl}`) : undefined,
    qualityScore: Math.min(100, qualityScore),
    recommendations,
    parserMode: 'deterministic-local',
    warnings,
  };
}

async function callFastApi<T>(endpoint: string, body: unknown): Promise<T | null> {
  if (!env.aiServiceUrl) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(env.aiTimeoutMs, 6000));
  try {
    const res = await fetch(`${env.aiServiceUrl.replace(/\/$/, '')}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(env.aiServiceApiKey ? { 'X-API-Key': env.aiServiceApiKey } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiDirect(
  systemPrompt: string,
  userPrompt: string,
  userId?: string
): Promise<string | null> {
  const cfg = userId ? await getEffectiveGemini(userId) : null;
  const apiKey = cfg?.apiKey || process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = cfg?.model || process.env.GEMINI_MODEL?.trim() || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
        generationConfig: { temperature: 0.25 },
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      logger.warn('Google Gemini API returned error', { status: res.status });
      return null;
    }
    const data = (await res.json()) as any;
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return typeof text === 'string' && text.trim() ? text.trim() : null;
  } catch (err) {
    logger.warn('Google Gemini API call failed', { err: String(err) });
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkAiServiceHealth(): Promise<{ reachable: boolean; url: string; mode: string }> {
  if (process.env.GEMINI_API_KEY?.trim()) {
    return { reachable: true, url: 'generativelanguage.googleapis.com', mode: 'google-gemini-live' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`${env.aiServiceUrl.replace(/\/$/, '')}/health`, {
      signal: controller.signal,
    });
    if (res.ok) {
      return { reachable: true, url: env.aiServiceUrl, mode: 'fastapi-llm' };
    }
  } catch {
    // Fallback expected in dev when Python service is not running
  } finally {
    clearTimeout(timer);
  }
  return { reachable: false, url: env.aiServiceUrl, mode: 'deterministic-local' };
}

export async function parseResumeWithAi(rawText: string): Promise<ParsedResumeData> {
  const remote = await callFastApi<ParsedResumeData>('/resume-parser', { text: rawText });
  if (remote && Array.isArray(remote.skills)) {
    return { ...remote, parserMode: 'fastapi-llm' };
  }
  logger.debug('Falling back to deterministic local resume parser');
  return deterministicParseResume(rawText);
}

export async function generateApplicationAnswer(input: {
  profile: CandidateProfileDoc;
  job: JobDoc;
  question: string;
  fieldType: 'cover_letter' | 'why_hire' | 'tell_about_yourself' | 'custom';
}): Promise<{ answer: string; mode: 'google-gemini-live' | 'fastapi-llm' | 'deterministic-local'; confidence: 'medium' | 'needs_review' }> {
  // 1. Direct Google Gemini API (uses candidate's saved in-app key first, then server env — no Python needed!)
  const geminiCfg = await getEffectiveGemini(input.profile.userId);
  if (geminiCfg?.apiKey) {
    const geminiText = await callGeminiDirect(
      'You write crisp, natural, strictly truthful job application answers for Indian freshers. Use ONLY the verified candidate details supplied. Never invent experience, metrics, companies, or degrees. No clichés or buzzwords.',
      `Write a ${input.fieldType.replace(/_/g, ' ')} for the role "${input.job.title}" at "${input.job.company}" (${input.job.location}).\nRequired skills: ${input.job.requiredSkills.join(', ')}\nQuestion: ${input.question}\nCandidate profile:\n${JSON.stringify({
        name: input.profile.fullName,
        email: input.profile.email,
        phone: input.profile.phone,
        city: input.profile.city,
        education: input.profile.education,
        skills: input.profile.technicalSkills,
        projects: input.profile.projects,
        experience: input.profile.experience,
        github: input.profile.githubUrl,
        linkedin: input.profile.linkedinUrl,
      })}`,
      input.profile.userId
    );
    if (geminiText) {
      return { answer: geminiText, mode: 'google-gemini-live', confidence: 'medium' };
    }
  }

  const remote = await callFastApi<{ answer: string }>('/application-answer-generator', {
    profile: input.profile,
    job: {
      title: input.job.title,
      company: input.job.company,
      requiredSkills: input.job.requiredSkills,
      description: input.job.description.slice(0, 2000),
    },
    question: input.question,
    fieldType: input.fieldType,
  });
  if (remote?.answer) {
    return { answer: remote.answer, mode: 'fastapi-llm', confidence: 'medium' };
  }

  // Strictly truthful deterministic template grounded ONLY in candidate profile facts
  const { profile, job } = input;
  const topSkills = profile.technicalSkills.slice(0, 6).join(', ') || 'my technical coursework';
  const overlap = job.requiredSkills.filter((js) =>
    profile.technicalSkills.some((cs) => cs.toLowerCase() === js.toLowerCase())
  );
  const project = profile.projects[0];
  const edu = profile.education;
  const eduLine = edu.degree
    ? `${edu.degree}${edu.branch ? ` in ${edu.branch}` : ''}${edu.college ? ` at ${edu.college}` : ''}${edu.graduationYear ? ` (${edu.graduationYear} batch)` : ''}`
    : 'my degree program';

  if (input.fieldType === 'cover_letter') {
    const answer = [
      `Dear Hiring Team at ${job.company},`,
      '',
      `I am writing to express my interest in the ${job.title} role${job.city ? ` in ${job.city}` : ''}. I am pursuing ${eduLine}, and I have built hands-on skills across ${topSkills}.`,
      overlap.length
        ? `My profile directly aligns with your requirements in ${overlap.join(', ')}.`
        : `I am eager to apply my core fundamentals and ramp up quickly on your engineering stack.`,
      project
        ? `For example, I built "${project.title}"${project.techStack?.length ? ` using ${project.techStack.join(', ')}` : ''}${project.description ? `, where ${project.description}` : '.'}`
        : '',
      `Thank you for considering my application. I would welcome the opportunity to discuss how I can contribute to ${job.company}.`,
      '',
      `Sincerely,\n${profile.fullName}\n${profile.email}${profile.phone ? ` | ${profile.phone}` : ''}`,
    ]
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n');
    return { answer, mode: 'deterministic-local', confidence: 'needs_review' };
  }

  if (input.fieldType === 'why_hire') {
    const answer = `As a ${eduLine} candidate with practical experience in ${topSkills}${overlap.length ? ` (including ${overlap.join(', ')} required for ${job.title})` : ''}, I bring strong problem-solving fundamentals and a bias for building real projects.${project ? ` In my project "${project.title}", I worked with ${project.techStack.join(', ') || topSkills} to deliver a working solution.` : ''} I am ready to learn fast, follow engineering best practices, and contribute reliably to ${job.company}.`;
    return { answer, mode: 'deterministic-local', confidence: 'needs_review' };
  }

  if (input.fieldType === 'tell_about_yourself') {
    const answer = `I am ${profile.fullName}, pursuing ${eduLine}${profile.city ? ` based in ${profile.city}` : ''}. My core technical skills include ${topSkills}.${project ? ` Recently, I worked on "${project.title}"${project.techStack?.length ? ` using ${project.techStack.join(', ')}` : ''}.` : ''}${profile.experience[0] ? ` I also gained practical exposure as a ${profile.experience[0].role} at ${profile.experience[0].company}.` : ''} I am now looking for a ${job.title} opportunity where I can grow alongside an experienced team.`;
    return { answer, mode: 'deterministic-local', confidence: 'needs_review' };
  }

  const answer = `Based on my profile (${eduLine}; skills: ${topSkills}${project ? `; project: ${project.title}` : ''}), I am interested in the ${job.title} position at ${job.company}. [Please review and tailor this answer specifically for: "${input.question}"]`;
  return { answer, mode: 'deterministic-local', confidence: 'needs_review' };
}

export async function generateInterviewPrep(input: {
  company: string;
  role: string;
  skills: string[];
  description?: string;
}): Promise<{
  technicalQuestions: Array<{ question: string; sampleAnswer: string; topic: string }>;
  hrQuestions: Array<{ question: string; sampleAnswer: string }>;
  codingSuggestions: Array<{ title: string; difficulty: string; topic: string }>;
  checklist: Array<{ item: string; done: boolean }>;
  mode: 'fastapi-llm' | 'deterministic-local';
}> {
  const remote = await callFastApi<any>('/interview-generator', input);
  if (remote?.technicalQuestions?.length) {
    return { ...remote, mode: 'fastapi-llm' };
  }

  const focusSkills = input.skills.length ? input.skills.slice(0, 4) : ['JavaScript', 'SQL', 'DSA'];
  const technicalQuestions = focusSkills.map((sk) => ({
    topic: sk,
    question: `Explain a practical problem you solved using ${sk} and what trade-offs you considered.`,
    sampleAnswer: `Use the STAR structure: state the real problem from your project, describe specifically how you applied ${sk}, explain one alternative you considered, and share the verified outcome.`,
  }));
  technicalQuestions.push({
    topic: 'CS Fundamentals',
    question: 'Explain the difference between a process and a thread, and when multithreading helps.',
    sampleAnswer: 'A process owns an isolated address space, while threads share memory within a process. Multithreading helps for I/O-bound concurrency and parallel CPU tasks when synchronization overhead is carefully managed.',
  });

  return {
    technicalQuestions,
    hrQuestions: [
      {
        question: `Why do you want to join ${input.company} as a ${input.role}?`,
        sampleAnswer: `Connect ${input.company}'s product or engineering focus to your verified skills (${focusSkills.join(', ')}) and your desire to learn in a collaborative early-career environment.`,
      },
      {
        question: 'Tell me about a time you got stuck on a bug or deadline.',
        sampleAnswer: 'Describe how you isolated the root cause systematically, documented what you tried, asked targeted questions when blocked, and delivered a tested fix.',
      },
      {
        question: 'What are your expectations for your first 90 days?',
        sampleAnswer: 'Focus on understanding the codebase and deployment workflow, completing scoped tasks with clean tests, incorporating code review feedback, and owning a small feature end-to-end.',
      },
    ],
    codingSuggestions: [
      { title: 'Two Sum / Hash Map Lookup', difficulty: 'Easy', topic: 'Arrays & Hashing' },
      { title: 'Valid Parentheses', difficulty: 'Easy', topic: 'Stacks' },
      { title: 'Longest Substring Without Repeating Characters', difficulty: 'Medium', topic: 'Sliding Window' },
      { title: 'Merge Intervals', difficulty: 'Medium', topic: 'Sorting' },
      { title: 'SQL: Second Highest Salary / GROUP BY Aggregates', difficulty: 'Easy', topic: 'SQL' },
    ],
    checklist: [
      { item: `Re-read the ${input.role} job description and map 3 matching projects`, done: false },
      { item: 'Prepare a crisp 60-second introduction grounded in your resume', done: false },
      { item: 'Review time & space complexity for your top 2 project algorithms', done: false },
      { item: 'Test audio, webcam, stable internet, and quiet space 15 min before', done: false },
      { item: 'Prepare 2 thoughtful questions for the interviewer', done: false },
    ],
    mode: 'deterministic-local',
  };
}

/**
 * Backend-only Gemini structured JSON form mapper.
 * 1. First applies strict verified-profile deterministic mapping (instant, zero hallucination).
 * 2. Sends remaining non-sensitive unresolved fields + dropdown options to Google Gemini
 *    (using the user's or backend's encrypted key — NEVER exposed to frontend/extension).
 * 3. Validates every Gemini mapping strictly:
 *    - Rejects hallucinated dropdown options not in the actual form's `options` array.
 *    - Never accepts fabricated CTC/notice period/company values when missing from profile.
 */
export async function mapFormFieldsWithAi(input: {
  profile: CandidateProfileDoc;
  job?: Pick<JobDoc, 'title' | 'company' | 'requiredSkills' | 'description'> | null;
  coverLetter?: string;
  fields: FormFieldDescriptor[];
}): Promise<{
  mappings: ValidatedFieldMapping[];
  mode: 'google-gemini-live' | 'deterministic-local';
}> {
  const results = new Map<string, ValidatedFieldMapping>();
  const unresolved: FormFieldDescriptor[] = [];

  for (const field of input.fields) {
    const det = deterministicMapField(field, input.profile, input.job || undefined, input.coverLetter);
    results.set(field.fieldId, det);
    // Only send non-sensitive unresolved fields to Gemini; never send CTC/notice when explicitly unconfigured
    const isCompField = /\b(ctc|salary|compensation|notice\s*period)\b/i.test(field.label || '');
    if (
      det.skip &&
      !isCompField &&
      field.kind !== 'file' &&
      field.kind !== 'checkbox' &&
      !/sensitive|legal|declaration/i.test(det.reason || '')
    ) {
      unresolved.push(field);
    }
  }

  let mode: 'google-gemini-live' | 'deterministic-local' = 'deterministic-local';

  if (unresolved.length > 0) {
    const geminiText = await callGeminiDirect(
      [
        'You map job application form fields to strictly verified candidate profile facts.',
        'Return ONLY a raw JSON array (no markdown fences) where each item is:',
        '{ "fieldId": string, "value": string, "optionValue"?: string, "skip": boolean, "reason"?: string }',
        'Rules:',
        '- NEVER invent work experience, degrees, CGPA, skills, salary, CTC, notice period, or legal/EEO answers.',
        '- For select/radio fields, optionValue MUST match one of the provided options exactly. If no valid option fits, set skip: true.',
        '- If information is missing from the candidate profile, set skip: true.',
      ].join('\n'),
      JSON.stringify({
        job: input.job ? { title: input.job.title, company: input.job.company } : null,
        profile: {
          fullName: input.profile.fullName,
          email: input.profile.email,
          phone: input.profile.phone,
          city: input.profile.city,
          state: input.profile.state,
          country: input.profile.country,
          linkedinUrl: input.profile.linkedinUrl,
          githubUrl: input.profile.githubUrl,
          portfolioUrl: input.profile.portfolioUrl,
          currentCompany: input.profile.currentCompany || null,
          currentCtcLpa: input.profile.currentCtcLpa ?? null,
          expectedCtcLpa: input.profile.expectedCtcLpa ?? null,
          noticePeriodDays: input.profile.noticePeriodDays ?? null,
          education: input.profile.education,
          technicalSkills: input.profile.technicalSkills,
          experience: input.profile.experience,
          projects: input.profile.projects,
        },
        fields: unresolved.slice(0, 20),
      }),
      input.profile.userId
    );

    if (geminiText) {
      try {
        const cleaned = geminiText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        const parsed = JSON.parse(cleaned);
        if (Array.isArray(parsed)) {
          mode = 'google-gemini-live';
          const unresolvedById = new Map(unresolved.map((f) => [f.fieldId, f]));
          for (const item of parsed) {
            if (!item || typeof item.fieldId !== 'string') continue;
            const field = unresolvedById.get(item.fieldId);
            if (!field || item.skip || !String(item.value || '').trim()) continue;

            // Strict dropdown/radio option validation — reject hallucinated options!
            if (field.kind === 'select' || field.kind === 'radio') {
              const targetVal = String(item.optionValue || item.value || '').toLowerCase().trim();
              const validOpt = (field.options || []).find(
                (o) =>
                  o.value.toLowerCase().trim() === targetVal ||
                  o.label.toLowerCase().trim() === targetVal
              );
              if (!validOpt) continue;
              results.set(field.fieldId, {
                fieldId: field.fieldId,
                value: validOpt.label,
                optionValue: validOpt.value,
                source: 'gemini_mapped',
                confidence: 'medium',
              });
            } else {
              results.set(field.fieldId, {
                fieldId: field.fieldId,
                value: String(item.value).trim().slice(0, 2000),
                source: 'gemini_mapped',
                confidence: 'medium',
              });
            }
          }
        }
      } catch (err) {
        logger.warn('Failed to parse Gemini structured form mapping JSON', { err: String(err) });
      }
    }
  }

  return {
    mappings: input.fields.map((f) => results.get(f.fieldId)!),
    mode,
  };
}
