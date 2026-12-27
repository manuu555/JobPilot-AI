import { env } from '../config/env.js';
import { getEffectiveGemini } from './integrationService.js';
import { getPrimaryApprovedResumeText } from './resumeSelectionService.js';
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
  userId?: string,
  options?: { jsonMode?: boolean; temperature?: number }
): Promise<string | null> {
  const cfg = userId ? await getEffectiveGemini(userId) : null;
  const apiKey = cfg?.apiKey || process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const primaryModel = cfg?.model || process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const candidates = Array.from(new Set([primaryModel, 'gemini-3.5-flash-lite', 'gemini-3.8-flash']));

  for (const model of candidates) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    try {
      const generationConfig: Record<string, unknown> = {
        temperature: options?.temperature ?? (options?.jsonMode ? 0.1 : 0.25),
      };
      if (options?.jsonMode) {
        generationConfig.responseMimeType = 'application/json';
      }
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
          generationConfig,
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        logger.warn('Google Gemini API returned error', { model, status: res.status });
        if (res.status === 404 || res.status === 503 || res.status === 429) {
          continue;
        }
        return null;
      }
      const data = (await res.json()) as any;
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof text === 'string' && text.trim()) {
        return text.trim();
      }
    } catch (err) {
      logger.warn('Google Gemini API call failed', { model, err: String(err) });
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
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

export async function parseResumeWithAi(rawText: string, userId?: string): Promise<ParsedResumeData> {
  // 1. Live Google Gemini structured resume parsing (never invents facts!)
  const cfg = userId ? await getEffectiveGemini(userId) : null;
  if (cfg?.apiKey || process.env.GEMINI_API_KEY?.trim()) {
    const geminiText = await callGeminiDirect(
      [
        'You are a strict, accurate resume parser. Extract ONLY facts literally present in the resume text.',
        'NEVER invent companies, job titles, dates, degrees, CGPA, skills, certifications, or URLs.',
        'Fix line-wrapped project descriptions cleanly so each project has its real title and description (do NOT create fake projects from continuation lines like "admin panel.").',
        'For internships/experience, extract the exact company name (e.g. "UptoSkills"), exact role, type ("internship"|"full-time"|"freelance"|"apprenticeship"), startDate, and endDate.',
        'Return ONLY valid raw JSON (no markdown fences) matching:',
        '{ "name"?: string, "email"?: string, "phone"?: string, "education"?: { "college"?: string, "university"?: string, "degree"?: string, "branch"?: string, "graduationYear"?: number, "cgpa"?: number }, "graduationYear"?: number, "skills": string[], "projects": [{ "title": string, "description": string, "techStack": string[] }], "experience": [{ "company": string, "role": string, "type": "internship"|"full-time"|"freelance"|"apprenticeship", "startDate": string, "endDate"?: string, "location"?: string, "description": string }], "certifications": string[], "githubUrl"?: string, "linkedinUrl"?: string, "summary"?: string, "qualityScore": 0-100, "recommendations": string[], "warnings": string[] }',
      ].join('\n'),
      rawText.slice(0, 18000),
      userId
    );
    if (geminiText) {
      try {
        const cleaned = geminiText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        const parsed = JSON.parse(cleaned) as Partial<ParsedResumeData>;
        if (Array.isArray(parsed.skills)) {
          return {
            name: typeof parsed.name === 'string' ? parsed.name.trim() : undefined,
            email: typeof parsed.email === 'string' ? parsed.email.trim() : undefined,
            phone: typeof parsed.phone === 'string' ? parsed.phone.trim() : undefined,
            education: parsed.education,
            graduationYear:
              typeof parsed.graduationYear === 'number'
                ? parsed.graduationYear
                : parsed.education?.graduationYear,
            skills: Array.from(new Set(parsed.skills.map((s) => String(s).trim()).filter(Boolean))),
            projects: Array.isArray(parsed.projects) ? parsed.projects : [],
            experience: Array.isArray(parsed.experience) ? parsed.experience : [],
            certifications: Array.isArray(parsed.certifications)
              ? parsed.certifications.map((c) => String(c).trim()).filter(Boolean)
              : [],
            githubUrl: typeof parsed.githubUrl === 'string' ? parsed.githubUrl.trim() : undefined,
            linkedinUrl: typeof parsed.linkedinUrl === 'string' ? parsed.linkedinUrl.trim() : undefined,
            summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : undefined,
            qualityScore: Math.max(0, Math.min(100, Math.round(Number(parsed.qualityScore ?? 75)))),
            recommendations: Array.isArray(parsed.recommendations)
              ? parsed.recommendations.map(String)
              : [],
            warnings: Array.isArray(parsed.warnings) ? parsed.warnings.map(String) : [],
            parserMode: 'google-gemini-live',
          };
        }
      } catch (err) {
        logger.warn('Failed to parse Gemini resume parser JSON', { err: String(err) });
      }
    }
  }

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
  resumeText?: string;
}): Promise<{ answer: string; mode: 'google-gemini-live' | 'fastapi-llm' | 'deterministic-local'; confidence: 'medium' | 'needs_review' }> {
  // 1. Direct Google Gemini API grounded in verified profile + exact approved resume text (no Python needed!)
  const geminiCfg = await getEffectiveGemini(input.profile.userId);
  if (geminiCfg?.apiKey) {
    const resumeInfo = input.resumeText
      ? { extractedText: input.resumeText.slice(0, 8000) }
      : await getPrimaryApprovedResumeText(input.profile.userId);
    const geminiText = await callGeminiDirect(
      [
        'You write crisp, natural, strictly truthful job application answers for Indian freshers.',
        'Use ONLY exact, verified facts, metrics, dates, technologies, company names, and project titles from the supplied candidate profile and resume text.',
        'Cite exact metrics when relevant (e.g., exact counts, percentages, CGPA, batch year, internship duration) — NEVER invent, exaggerate, or guess any fact not present below.',
        'No clichés or filler buzzwords. Keep answers concise and directly focused on the question.',
      ].join('\n'),
      `Write a ${input.fieldType.replace(/_/g, ' ')} for the role "${input.job.title}" at "${input.job.company}" (${input.job.location}).\nRequired skills: ${input.job.requiredSkills.join(', ')}\nQuestion: ${input.question}\nCandidate profile:\n${JSON.stringify({
        name: input.profile.fullName,
        email: input.profile.email,
        phone: input.profile.phone,
        city: input.profile.city,
        education: input.profile.education,
        skills: input.profile.technicalSkills,
        projects: input.profile.projects,
        experience: input.profile.experience,
        certifications: input.profile.certifications,
        github: input.profile.githubUrl,
        linkedin: input.profile.linkedinUrl,
      })}${resumeInfo?.extractedText ? `\n\nExact verified resume text:\n${resumeInfo.extractedText.slice(0, 8000)}` : ''}`,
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

export async function generateInterviewPrep(
  input: {
    company: string;
    role: string;
    skills: string[];
    description?: string;
  },
  userId?: string
): Promise<{
  technicalQuestions: Array<{ question: string; sampleAnswer: string; topic: string }>;
  hrQuestions: Array<{ question: string; sampleAnswer: string }>;
  codingSuggestions: Array<{ title: string; difficulty: string; topic: string }>;
  checklist: Array<{ item: string; done: boolean }>;
  mode: 'google-gemini-live' | 'fastapi-llm' | 'deterministic-local';
}> {
  const geminiCfg = userId ? await getEffectiveGemini(userId) : null;
  if (geminiCfg?.apiKey || process.env.GEMINI_API_KEY?.trim()) {
    const geminiText = await callGeminiDirect(
      'You prepare realistic interview kits for Indian freshers. Return ONLY raw JSON (no markdown fences): { "technicalQuestions": [{ "topic": string, "question": string, "sampleAnswer": string }], "hrQuestions": [{ "question": string, "sampleAnswer": string }], "codingSuggestions": [{ "title": string, "difficulty": "Easy"|"Medium"|"Hard", "topic": string }], "checklist": [{ "item": string, "done": false }] }.',
      JSON.stringify({
        company: input.company,
        role: input.role,
        skills: input.skills.slice(0, 10),
        description: (input.description || '').slice(0, 1500),
      }),
      userId
    );
    if (geminiText) {
      try {
        const cleaned = geminiText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        const parsed = JSON.parse(cleaned);
        if (Array.isArray(parsed.technicalQuestions) && parsed.technicalQuestions.length) {
          return {
            technicalQuestions: parsed.technicalQuestions.slice(0, 8),
            hrQuestions: Array.isArray(parsed.hrQuestions) ? parsed.hrQuestions.slice(0, 5) : [],
            codingSuggestions: Array.isArray(parsed.codingSuggestions) ? parsed.codingSuggestions.slice(0, 6) : [],
            checklist: Array.isArray(parsed.checklist)
              ? parsed.checklist.slice(0, 6).map((c: any) => ({ item: String(c.item || c), done: false }))
              : [],
            mode: 'google-gemini-live',
          };
        }
      } catch (err) {
        logger.warn('Failed to parse Gemini interview prep JSON', { err: String(err) });
      }
    }
  }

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
  job?: (Pick<JobDoc, 'title' | 'company' | 'requiredSkills' | 'description'> & { location?: string }) | null;
  coverLetter?: string;
  resumeText?: string;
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
    const isEeoOrLegal =
      /\b(gender|sex\b|race|ethnicity|hispanic|latino|veteran|disability|sexual\s*orientation|pronouns|employment\s*agreement|post-?employment|non-compete|background\s*check|criminal|convicted|aadhaar|pan\s*card|ssn|passport|home\s*address|procurement|contract\s*award|legal\s*right\s*to\s*work|work\s*permit|visa|sponsor|nda|non-disclosure|arbitration|indicate\s+your\s+agreement|by\s+typing\s+your\s+(?:full\s+)?name|electronic\s+signature)\b/i.test(
        field.label || ''
      );
    const isSpecificQuestionTextarea =
      field.kind === 'textarea' &&
      /\b(have\s+you|how\s+did|describe|explain|tell\s+us|why|what|walk\s+through|specific|challenge|impact|metric|accuracy|example|built|release|deployment|ci\/cd)\b/i.test(
        field.label || ''
      ) &&
      !/\bcover\s*letter\b/i.test(field.label || '');
    const isNonSensitiveSelect = field.kind === 'select' && (field.options?.length || 0) > 0 && !isEeoOrLegal;
    if (
      (det.skip || isSpecificQuestionTextarea || isNonSensitiveSelect) &&
      !isCompField &&
      !isEeoOrLegal &&
      field.kind !== 'file' &&
      field.kind !== 'checkbox' &&
      !/sensitive|legal|declaration/i.test(det.reason || '')
    ) {
      unresolved.push(field);
    }
  }

  let mode: 'google-gemini-live' | 'deterministic-local' = 'deterministic-local';

  if (unresolved.length > 0) {
    const resumeInfo = input.resumeText
      ? { extractedText: input.resumeText.slice(0, 8000) }
      : await getPrimaryApprovedResumeText(input.profile.userId);
    const unresolvedById = new Map(unresolved.map((f) => [f.fieldId, f]));

    // Process ALL unresolved fields in clean batches of 18 (never drop fields on 30–60+ field forms like Coinbase!)
    for (let offset = 0; offset < unresolved.length; offset += 18) {
      const batch = unresolved.slice(offset, offset + 18);
      const geminiText = await callGeminiDirect(
        [
          'You map job application form fields and open-ended application questions to EXACT, verified candidate profile and resume facts.',
          'Return ONLY a raw JSON array (no markdown fences) where each item is:',
          '{ "fieldId": string, "value": string, "optionValue"?: string, "skip": boolean, "reason"?: string }',
          'Rules:',
          '- Answer open-ended questions (about projects, achievements, accomplishments, internship, CI/CD, tools, AI usage, tech stack, motivation, strengths, preferred name, residence, university, CGPA) with EXACT accurate facts and metrics directly from the verified resume text and profile.',
          '- If asked about "Achievements/Accomplishments you are proud of", summarize the candidate\'s real projects, internship delivery, certifications, or CGPA from the verified resume concisely in 1-2 sentences without exaggerating.',
          '- If asked about a tool/language NOT on the resume (e.g., Go or Ruby), answer honestly and briefly note the candidate\'s closest real experience from the resume (e.g., GitHub Actions CI/CD, AWS EC2/S3, Node.js). NEVER lie or claim experience they do not have.',
          '- For "years of experience" dropdowns: the candidate is a B.Tech fresher with one 4-month remote internship — select the lowest/honest option (e.g., "0", "Less than 1 year", "Intern / Fresher").',
          '- For Degree dropdowns: map B.Tech / B.E. to "Bachelor\'s Degree" (or matching bachelor option). For Discipline: map CSE / Computer Science and Engineering to "Computer Science" (or closest matching STEM option).',
          '- For "previously employed/worked for <company>?" dropdowns: check experience[]; if not listed, select "No".',
          '- For relocation/onsite/office location dropdowns: use candidate openToRelocation, graduationYear (2027), and city/state honestly.',
          '- NEVER invent work experience, degrees, CGPA, skills, competitive coding ratings (Codeforces/Codechef), salary, CTC, notice period, visa status, or legal/EEO answers.',
          '- For select/radio fields, optionValue MUST match one of the provided options (value OR label) exactly. If no valid option fits, set skip: true.',
          '- If information is genuinely absent from BOTH profile and resume (e.g., GitLab username, Codeforces rating), set skip: true.',
        ].join('\n'),
        JSON.stringify({
          job: input.job
            ? {
                title: input.job.title,
                company: input.job.company,
                location: input.job.location || '',
                requiredSkills: input.job.requiredSkills || [],
              }
            : null,
          profile: {
            fullName: input.profile.fullName,
            email: input.profile.email,
            phone: input.profile.phone,
            city: input.profile.city,
            state: input.profile.state,
            country: input.profile.country,
            homeAddress: input.profile.homeAddress || null,
            linkedinUrl: input.profile.linkedinUrl,
            githubUrl: input.profile.githubUrl,
            portfolioUrl: input.profile.portfolioUrl,
            currentCompany: input.profile.currentCompany || input.profile.experience?.[0]?.company || null,
            currentTitle: input.profile.experience?.[0]?.role || null,
            currentCtcLpa: input.profile.currentCtcLpa ?? null,
            expectedCtcLpa: input.profile.expectedCtcLpa ?? null,
            noticePeriodDays: input.profile.noticePeriodDays ?? null,
            education: input.profile.education,
            openToRelocation: true,
            technicalSkills: input.profile.technicalSkills,
            certifications: input.profile.certifications,
            experience: input.profile.experience,
            projects: input.profile.projects,
          },
          resumeExcerpt: resumeInfo?.extractedText?.slice(0, 8000) || null,
          fields: batch,
        }),
        input.profile.userId,
        { jsonMode: true, temperature: 0.1 }
      );

      if (geminiText) {
        try {
          const cleaned = geminiText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
          const parsed = JSON.parse(cleaned);
          if (Array.isArray(parsed)) {
            mode = 'google-gemini-live';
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
                    o.label.toLowerCase().trim() === targetVal ||
                    o.label.toLowerCase().includes(targetVal) ||
                    targetVal.includes(o.label.toLowerCase().trim())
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

    // PASS 2: Dedicated Exact-Index Dropdown Resolver (structured JSON, impossible to hallucinate options!)
    // Catches any non-sensitive dropdown that Pass 1 skipped, dropped, or returned a mismatched label for.
    const missedDropdowns = unresolved.filter((f) => {
      if ((f.kind !== 'select' && f.kind !== 'radio') || !f.options?.length) return false;
      const cur = results.get(f.fieldId);
      return !cur || cur.skip || !cur.optionValue;
    });

    if (missedDropdowns.length > 0) {
      const idxText = await callGeminiDirect(
        [
          'You are a strict dropdown-option classifier for Indian fresher job applications.',
          'For each dropdown field, choose the SINGLE best honest optionIndex (0-based integer) from its indexed options list.',
          'Return ONLY valid JSON array: [{ "fieldId": string, "optionIndex": number | null, "reason": string }]',
          'Rules:',
          '- Degree dropdowns: B.Tech / B.E. maps to "Bachelor\'s Degree" (or closest bachelor option).',
          '- Discipline / Major dropdowns: Computer Science and Engineering maps to "Computer Science" (or closest STEM match).',
          '- "How did you learn/hear about this job?": pick Careers Page / Company Website / Job Board / LinkedIn / Online.',
          '- "Years of experience" (backend/frontend/software): candidate is a B.Tech 2027 fresher with one 4-month remote internship → pick lowest honest option (Intern/Fresher, 0, None, Less than 1 year).',
          '- "Years of Go/Ruby/specific unlisted stack": pick "None" / "0" / lowest option (NEVER lie).',
          '- "Previously worked/employed for <company>?": check experience[]; if not listed, pick "No".',
          '- "Willing to relocate / onsite availability / work location": candidate is in Chennai, Tamil Nadu, 2027 batch, openToRelocation=true → pick honest matching option.',
          '- If NO option is truthfully applicable or it asks for missing CTC/notice/visa/EEO/legal agreement, return optionIndex: null.',
        ].join('\n'),
        JSON.stringify({
          job: input.job ? { title: input.job.title, company: input.job.company, location: input.job.location || '' } : null,
          candidate: {
            city: input.profile.city,
            state: input.profile.state,
            country: input.profile.country,
            degree: input.profile.education?.degree,
            branch: input.profile.education?.branch,
            graduationYear: input.profile.education?.graduationYear,
            experience: input.profile.experience,
            skills: input.profile.technicalSkills,
            openToRelocation: true,
          },
          dropdowns: missedDropdowns.map((d) => ({
            fieldId: d.fieldId,
            label: d.label,
            options: (d.options || []).map((o, idx) => ({ idx, label: o.label })),
          })),
        }),
        input.profile.userId,
        { jsonMode: true, temperature: 0 }
      );

      if (idxText) {
        try {
          const cleaned = idxText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
          const parsedIdx = JSON.parse(cleaned);
          if (Array.isArray(parsedIdx)) {
            mode = 'google-gemini-live';
            const dropMap = new Map(missedDropdowns.map((d) => [d.fieldId, d]));
            for (const item of parsedIdx) {
              if (!item || typeof item.fieldId !== 'string') continue;
              const field = dropMap.get(item.fieldId);
              if (!field || !field.options?.length) continue;
              const idx = Number(item.optionIndex);
              if (!Number.isInteger(idx) || idx < 0 || idx >= field.options.length) continue;
              const chosen = field.options[idx];
              results.set(field.fieldId, {
                fieldId: field.fieldId,
                value: chosen.label,
                optionValue: chosen.value,
                source: 'gemini_mapped',
                confidence: 'medium',
                reason: typeof item.reason === 'string' ? item.reason : 'Selected via Gemini index pass',
              });
            }
          }
        } catch (err) {
          logger.warn('Failed to parse Gemini dropdown index JSON', { err: String(err) });
        }
      }
    }
  }

  return {
    mappings: input.fields.map((f) => results.get(f.fieldId)!),
    mode,
  };
}

export interface GeminiJobAnalysis {
  fitScore: number;
  verdict: 'APPLY' | 'CONSIDER' | 'SKIP';
  summary: string;
  keyStrengths: string[];
  skillGaps: string[];
  tailoredResumeBullets: string[];
  interviewFocus: string[];
  mode: 'google-gemini-live' | 'deterministic-local';
}

/**
 * Uses Gemini structured JSON output to evaluate job fit, identify genuine strengths/gaps,
 * and suggest strictly truthful tailored resume bullets grounded ONLY in the candidate profile.
 */
export async function analyzeJobWithGemini(input: {
  profile: CandidateProfileDoc;
  job: JobDoc;
}): Promise<GeminiJobAnalysis> {
  const { profile, job } = input;
  const geminiText = await callGeminiDirect(
    [
      'You are a senior Indian tech career strategist.',
      'Analyze candidate-job fit using ONLY verified facts from the candidate profile.',
      'NEVER invent companies, skills, degrees, metrics, or work history.',
      'Return ONLY valid raw JSON (no markdown fences) with exact keys:',
      '{ "fitScore": 0-100, "verdict": "APPLY"|"CONSIDER"|"SKIP", "summary": string, "keyStrengths": string[], "skillGaps": string[], "tailoredResumeBullets": string[], "interviewFocus": string[] }',
    ].join('\n'),
    JSON.stringify({
      candidate: {
        name: profile.fullName,
        education: profile.education,
        technicalSkills: profile.technicalSkills,
        projects: profile.projects,
        experience: profile.experience,
        certifications: profile.certifications,
      },
      job: {
        title: job.title,
        company: job.company,
        location: job.location,
        requiredSkills: job.requiredSkills,
        description: job.description.slice(0, 2600),
      },
    }),
    profile.userId
  );

  if (geminiText) {
    try {
      const cleaned = geminiText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const parsed = JSON.parse(cleaned) as Partial<GeminiJobAnalysis>;
      if (typeof parsed.summary === 'string' && Array.isArray(parsed.keyStrengths)) {
        const score = Math.max(0, Math.min(100, Math.round(Number(parsed.fitScore ?? 70))));
        const verdict: GeminiJobAnalysis['verdict'] =
          parsed.verdict === 'APPLY' || parsed.verdict === 'CONSIDER' || parsed.verdict === 'SKIP'
            ? parsed.verdict
            : score >= 80
            ? 'APPLY'
            : score >= 60
            ? 'CONSIDER'
            : 'SKIP';
        return {
          fitScore: score,
          verdict,
          summary: parsed.summary,
          keyStrengths: (parsed.keyStrengths || []).slice(0, 5).map(String),
          skillGaps: (parsed.skillGaps || []).slice(0, 5).map(String),
          tailoredResumeBullets: (parsed.tailoredResumeBullets || []).slice(0, 5).map(String),
          interviewFocus: (parsed.interviewFocus || []).slice(0, 5).map(String),
          mode: 'google-gemini-live',
        };
      }
    } catch (err) {
      logger.warn('Failed to parse Gemini job analysis JSON', { err: String(err) });
    }
  }

  const candLower = new Set((profile.technicalSkills || []).map((s) => s.toLowerCase()));
  const matched = (job.requiredSkills || []).filter((s) => candLower.has(s.toLowerCase()));
  const missing = (job.requiredSkills || []).filter((s) => !candLower.has(s.toLowerCase()));
  const fitScore = job.requiredSkills?.length
    ? Math.round((matched.length / job.requiredSkills.length) * 100)
    : 65;

  return {
    fitScore,
    verdict: fitScore >= 80 ? 'APPLY' : fitScore >= 55 ? 'CONSIDER' : 'SKIP',
    summary: `Matched ${matched.length} of ${job.requiredSkills?.length || 0} listed required skills for ${job.title} at ${job.company}.`,
    keyStrengths: matched.length ? matched.slice(0, 5) : ['Core CS/engineering foundation'],
    skillGaps: missing.slice(0, 5),
    tailoredResumeBullets: (profile.projects || []).slice(0, 3).map((p) =>
      `Built ${p.title} (${(p.techStack || []).join(', ')}) — ${p.description || 'highlight measurable impact aligned to this role'}.`
    ),
    interviewFocus: (job.requiredSkills || []).slice(0, 4),
    mode: 'deterministic-local',
  };
}

export interface ResumeQuestionItem {
  question: string;
  answer: string;
  sourceFact: string;
  topic?: string;
}

export interface ResumeGeneratedQuestions {
  resumeFileName: string;
  targetJob?: { title: string; company: string } | null;
  applicationQuestions: ResumeQuestionItem[];
  technicalQuestions: ResumeQuestionItem[];
  hrQuestions: ResumeQuestionItem[];
  mode: 'google-gemini-live' | 'deterministic-local';
}

/**
 * Generates realistic application-form, technical deep-dive, and HR questions
 * strictly from the candidate's actual resume text (plus optional target job),
 * paired with EXACT, copy-ready truthful answers and a `sourceFact` citation.
 */
export async function generateResumeQuestionsWithGemini(input: {
  userId: string;
  resumeFileName: string;
  resumeText: string;
  profile?: CandidateProfileDoc | null;
  job?: Pick<JobDoc, 'title' | 'company' | 'requiredSkills' | 'description'> | null;
}): Promise<ResumeGeneratedQuestions> {
  const geminiText = await callGeminiDirect(
    [
      'You are an expert technical recruiter and career coach for Indian freshers.',
      'Generate EXACT, specific questions AND truthful copy-ready answers strictly from the supplied resume text and optional target job.',
      'Every single answer MUST be grounded verbatim in facts present in the resume (exact project names, internship company, dates, numbers/metrics, tech stack, degree, CGPA, certifications).',
      'For every item, include "sourceFact" quoting the exact resume fact/section that grounds the answer.',
      'NEVER invent experience, companies, metrics, salary, or skills not in the resume.',
      'Return ONLY valid raw JSON (no markdown fences) with exact shape:',
      '{',
      '  "applicationQuestions": [{ "question": string, "answer": string, "sourceFact": string }],',
      '  "technicalQuestions": [{ "topic": string, "question": string, "answer": string, "sourceFact": string }],',
      '  "hrQuestions": [{ "question": string, "answer": string, "sourceFact": string }]',
      '}',
      'Counts: 6 applicationQuestions (common ATS form questions tailored to this resume), 6 technicalQuestions (deep-dive into the candidate\'s actual projects/internship/skills), 4 hrQuestions (behavioral/fresher fit).',
    ].join('\n'),
    JSON.stringify({
      resumeText: input.resumeText.slice(0, 14000),
      targetJob: input.job
        ? {
            title: input.job.title,
            company: input.job.company,
            requiredSkills: (input.job.requiredSkills || []).slice(0, 12),
            description: (input.job.description || '').slice(0, 1800),
          }
        : null,
      profileHints: input.profile
        ? {
            city: input.profile.city,
            githubUrl: input.profile.githubUrl,
            linkedinUrl: input.profile.linkedinUrl,
          }
        : null,
    }),
    input.userId
  );

  if (geminiText) {
    try {
      const cleaned = geminiText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const parsed = JSON.parse(cleaned) as {
        applicationQuestions?: any[];
        technicalQuestions?: any[];
        hrQuestions?: any[];
      };
      const normList = (arr: any[] | undefined, withTopic = false): ResumeQuestionItem[] =>
        Array.isArray(arr)
          ? arr
              .filter((x) => x && typeof x.question === 'string' && typeof x.answer === 'string')
              .slice(0, 8)
              .map((x) => ({
                question: x.question.trim(),
                answer: x.answer.trim(),
                sourceFact: String(x.sourceFact || 'Verified resume').trim(),
                ...(withTopic && x.topic ? { topic: String(x.topic).trim() } : {}),
              }))
          : [];

      const applicationQuestions = normList(parsed.applicationQuestions);
      const technicalQuestions = normList(parsed.technicalQuestions, true);
      const hrQuestions = normList(parsed.hrQuestions);
      if (applicationQuestions.length || technicalQuestions.length) {
        return {
          resumeFileName: input.resumeFileName,
          targetJob: input.job ? { title: input.job.title, company: input.job.company } : null,
          applicationQuestions,
          technicalQuestions,
          hrQuestions,
          mode: 'google-gemini-live',
        };
      }
    } catch (err) {
      logger.warn('Failed to parse Gemini resume questions JSON', { err: String(err) });
    }
  }

  // Strictly truthful deterministic fallback when Gemini is offline/in unit tests
  const skills = (input.profile?.technicalSkills || []).slice(0, 6);
  const project = input.profile?.projects?.[0];
  const exp = input.profile?.experience?.[0];
  const edu = input.profile?.education;
  const eduLine = edu?.degree
    ? `${edu.degree}${edu.branch ? ` in ${edu.branch}` : ''}${edu.college ? ` at ${edu.college}` : ''}${edu.graduationYear ? ` (${edu.graduationYear})` : ''}`
    : 'my degree program';

  return {
    resumeFileName: input.resumeFileName,
    targetJob: input.job ? { title: input.job.title, company: input.job.company } : null,
    applicationQuestions: [
      {
        question: 'Tell us about yourself.',
        answer: `I am pursuing ${eduLine} with hands-on skills in ${skills.join(', ') || 'software development'}${exp ? ` and internship experience as a ${exp.role} at ${exp.company}` : ''}.`,
        sourceFact: 'Education, Skills & Experience sections',
      },
      {
        question: 'Describe your most impactful project.',
        answer: project
          ? `I built "${project.title}" using ${(project.techStack || []).join(', ')}. ${project.description}`
          : 'Review your Projects section to add a concise project summary.',
        sourceFact: project ? `Project: ${project.title}` : 'Projects section',
      },
    ],
    technicalQuestions: skills.slice(0, 3).map((sk) => ({
      topic: sk,
      question: `Where have you applied ${sk} in your projects or internship?`,
      answer: `Reference the concrete implementation from your resume where you used ${sk}, explaining the architecture and trade-offs.`,
      sourceFact: `Skill: ${sk}`,
    })),
    hrQuestions: [
      {
        question: 'Why are you applying for this role?',
        answer: input.job
          ? `My background in ${skills.slice(0, 4).join(', ')} aligns with the ${input.job.title} role at ${input.job.company}.`
          : `I am looking for an entry-level role where I can apply ${skills.slice(0, 4).join(', ')} and grow rapidly.`,
        sourceFact: 'Skills & Career Goal',
      },
    ],
    mode: 'deterministic-local',
  };
}

/**
 * Generates a concise, truthful cold outreach / follow-up email for a recruiter.
 */
export async function generateFollowUpEmailWithGemini(input: {
  profile: CandidateProfileDoc;
  job: JobDoc;
}): Promise<{ subject: string; body: string; mode: 'google-gemini-live' | 'deterministic-local' }> {
  const { profile, job } = input;
  const geminiText = await callGeminiDirect(
    'Write a short, respectful, natural recruiter outreach/follow-up email (under 130 words) for an Indian fresher. Return ONLY raw JSON: { "subject": string, "body": string }. Use ONLY verified candidate details. No clichés.',
    JSON.stringify({
      candidate: {
        name: profile.fullName,
        email: profile.email,
        phone: profile.phone,
        education: profile.education,
        skills: profile.technicalSkills.slice(0, 8),
        projects: profile.projects.slice(0, 2),
        experience: profile.experience.slice(0, 1),
        linkedin: profile.linkedinUrl,
        github: profile.githubUrl,
      },
      job: { title: job.title, company: job.company, location: job.location },
    }),
    profile.userId
  );

  if (geminiText) {
    try {
      const cleaned = geminiText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const parsed = JSON.parse(cleaned) as { subject?: string; body?: string };
      if (parsed.subject && parsed.body) {
        return {
          subject: parsed.subject,
          body: parsed.body,
          mode: 'google-gemini-live',
        };
      }
    } catch {
      // fall through to deterministic draft
    }
  }

  const skills = (profile.technicalSkills || []).slice(0, 5).join(', ');
  return {
    subject: `Application Follow-Up: ${job.title} — ${profile.fullName}`,
    body: `Hi Hiring Team at ${job.company},\n\nI recently applied for the ${job.title} role${job.city ? ` in ${job.city}` : ''}. With hands-on experience in ${skills}${profile.projects?.[0] ? ` and my project "${profile.projects[0].title}"` : ''}, I would love to be considered for the opportunity.\n\nBest regards,\n${profile.fullName}\n${profile.email}${profile.linkedinUrl ? `\n${profile.linkedinUrl}` : ''}`,
    mode: 'deterministic-local',
  };
}
