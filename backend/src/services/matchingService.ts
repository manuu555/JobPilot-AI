import type {
  CandidateProfileDoc,
  JobDoc,
  JobMatchDoc,
  JobPreferenceDoc,
  MatchBreakdown,
} from '../models/types.js';

const SKILL_ALIASES: Record<string, string[]> = {
  javascript: ['js', 'es6', 'ecmascript'],
  typescript: ['ts'],
  react: ['reactjs', 'react.js'],
  node: ['nodejs', 'node.js'],
  express: ['expressjs', 'express.js'],
  mongodb: ['mongo', 'mongoose'],
  postgresql: ['postgres', 'psql'],
  mysql: ['sql'],
  python: ['py'],
  java: ['core java', 'java 17', 'java 21'],
  'spring boot': ['springboot', 'spring'],
  'machine learning': ['ml', 'scikit-learn', 'sklearn'],
  'artificial intelligence': ['ai', 'llm', 'genai'],
  docker: ['containerization'],
  kubernetes: ['k8s'],
  aws: ['amazon web services'],
  git: ['github', 'gitlab'],
  rest: ['rest api', 'restful'],
  html: ['html5'],
  css: ['css3', 'tailwind', 'tailwindcss'],
  selenium: ['automation testing'],
  testing: ['qa', 'unit testing', 'jest', 'vitest', 'playwright'],
};

function norm(s: string): string {
  return s.toLowerCase().trim().replace(/\s+/g, ' ');
}

function skillMatches(candidateSkill: string, jobSkill: string): boolean {
  const c = norm(candidateSkill);
  const j = norm(jobSkill);
  if (!c || !j) return false;
  if (c === j || c.includes(j) || j.includes(c)) return true;
  for (const [canon, aliases] of Object.entries(SKILL_ALIASES)) {
    const group = [canon, ...aliases];
    if (group.includes(c) && group.includes(j)) return true;
  }
  return false;
}

function tokenize(text: string): Set<string> {
  return new Set(
    norm(text)
      .replace(/[^a-z0-9+#.\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2)
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  return inter / (a.size + b.size - inter);
}

const DEGREE_FAMILIES: Array<string[]> = [
  ['b.tech', 'btech', 'b.e', 'be', 'bachelor of technology', 'bachelor of engineering'],
  ['m.tech', 'mtech', 'm.e', 'me', 'master of technology'],
  ['bca', 'bachelor of computer applications'],
  ['mca', 'master of computer applications'],
  ['b.sc', 'bsc', 'bachelor of science'],
  ['m.sc', 'msc', 'master of science'],
  ['mba', 'master of business administration'],
];

function degreesCompatible(candidateDeg: string, requiredDeg?: string): boolean {
  if (!requiredDeg || !requiredDeg.trim()) return true;
  const r = norm(requiredDeg);
  if (r.includes('any') || r.includes('all')) return true;
  const c = norm(candidateDeg);
  if (!c) return false;
  if (c.includes(r) || r.includes(c)) return true;
  for (const fam of DEGREE_FAMILIES) {
    const cIn = fam.some((x) => c.includes(x));
    const rIn = fam.some((x) => r.includes(x));
    if (cIn && rIn) return true;
  }
  return false;
}

function estimateCandidateExperienceYears(profile: CandidateProfileDoc): number {
  let months = 0;
  for (const exp of profile.experience || []) {
    if (exp.type === 'full-time') months += 6;
    else if (exp.type === 'internship' || exp.type === 'apprenticeship') months += 3;
  }
  return Math.round((months / 12) * 10) / 10;
}

export const AUTO_APPLY_MIN_SCORE = 80;

/**
 * Checks whether a computed match qualifies for Smart Auto-Apply:
 * score MUST be >= threshold (default 80) AND every mandatory eligibility check MUST pass.
 */
export function isAutoApplyQualified(
  match: Pick<JobMatchDoc, 'score' | 'eligible'>,
  minScore = AUTO_APPLY_MIN_SCORE
): boolean {
  const effectiveMin = Math.max(0, Math.min(100, Number(minScore) || AUTO_APPLY_MIN_SCORE));
  return Boolean(match.eligible) && match.score >= effectiveMin;
}

/**
 * Hybrid Job Matching Engine
 * Weights:
 *  - Technical skills:       30%
 *  - Education:              20%
 *  - Fresher eligibility:    20%
 *  - Role relevance:         15%
 *  - Location & work mode:   10%
 *  - Other preferences:       5%
 *
 * CRITICAL RULE: Eligibility is strictly separated from relevance.
 * A high match score MUST NEVER override an explicit eligibility failure.
 */
export function computeHybridMatch(
  profile: CandidateProfileDoc,
  preferences: JobPreferenceDoc | null,
  job: JobDoc
): Omit<JobMatchDoc, '_id' | 'createdAt' | 'updatedAt'> {
  const eligibilityReasons: string[] = [];
  const eligibilityFailures: string[] = [];

  const candidateSkills = [
    ...(profile.technicalSkills || []),
    ...(profile.projects || []).flatMap((p) => p.techStack || []),
    ...(profile.experience || []).flatMap((e) => e.skillsUsed || []),
  ];
  const uniqueCandidateSkills = Array.from(new Set(candidateSkills.map((s) => s.trim()).filter(Boolean)));

  const jobSkills = Array.from(
    new Set([...(job.requiredSkills || []), ...(job.preferredSkills || [])].filter(Boolean))
  );

  // 1. Technical skills (0-30)
  const matchingSkills: string[] = [];
  const missingSkills: string[] = [];
  for (const js of job.requiredSkills || []) {
    if (uniqueCandidateSkills.some((cs) => skillMatches(cs, js))) {
      matchingSkills.push(js);
    } else {
      missingSkills.push(js);
    }
  }
  for (const ps of job.preferredSkills || []) {
    if (
      !matchingSkills.includes(ps) &&
      uniqueCandidateSkills.some((cs) => skillMatches(cs, ps))
    ) {
      matchingSkills.push(ps);
    }
  }

  let skillScore = 15;
  if ((job.requiredSkills?.length || 0) > 0) {
    const reqMatched = (job.requiredSkills || []).filter((js) =>
      uniqueCandidateSkills.some((cs) => skillMatches(cs, js))
    ).length;
    const reqRatio = reqMatched / job.requiredSkills.length;
    const prefRatio =
      (job.preferredSkills?.length || 0) > 0
        ? (job.preferredSkills || []).filter((ps) =>
            uniqueCandidateSkills.some((cs) => skillMatches(cs, ps))
          ).length / job.preferredSkills.length
        : reqRatio;
    skillScore = Math.round(reqRatio * 24 + prefRatio * 6);
  } else {
    // Fallback to semantic token overlap against job description
    const sim = jaccardSimilarity(
      tokenize(uniqueCandidateSkills.join(' ')),
      tokenize(`${job.title} ${job.description}`)
    );
    skillScore = Math.min(30, Math.round(10 + sim * 45));
  }

  // 2. Education (0-20) + mandatory degree check
  let educationScore = 16;
  const candDegree = profile.education?.degree || '';
  const candGrad = Number(profile.education?.graduationYear || 0);
  if (job.requiredDegree) {
    if (degreesCompatible(candDegree, job.requiredDegree)) {
      educationScore = 20;
      eligibilityReasons.push(`Degree matches requirement (${candDegree || job.requiredDegree}).`);
    } else {
      educationScore = 4;
      eligibilityFailures.push(
        `Degree mismatch: job specifies "${job.requiredDegree}", profile lists "${candDegree || 'not specified'}".`
      );
    }
  } else if (candDegree) {
    educationScore = 18;
    eligibilityReasons.push('No strict degree restriction listed.');
  } else {
    educationScore = 10;
  }

  // 3. Fresher eligibility (0-20) + mandatory graduation year & experience check
  let fresherScore = 16;
  const candExp = estimateCandidateExperienceYears(profile);

  const titleLower = (job.title || '').toLowerCase();
  const isSeniorTitle =
    /\b(senior|sr\.?|staff|principal|lead|manager|director|vp|vice\s+president|head\s+of|architect|sde[\s-]*(ii|iii|iv|2|3|4)|swe[\s-]*(ii|iii|iv|2|3|4)|engineer[\s-]*(ii|iii|iv|2|3|4)|developer[\s-]*(ii|iii|iv|2|3|4)|scientist[\s-]*(ii|iii|iv|2|3|4)|analyst[\s-]*(ii|iii|iv|2|3|4)|executive|hrbp|counsel|attorney|accountant|payroll)\b/i.test(
      titleLower
    );

  if (job.minExperienceYears > 1 && candExp < job.minExperienceYears) {
    fresherScore = 2;
    eligibilityFailures.push(
      `Minimum ${job.minExperienceYears} years experience required (estimated fresher experience: ${candExp} yrs).`
    );
  } else if (isSeniorTitle && candExp < 2) {
    fresherScore = 2;
    eligibilityFailures.push(
      `Senior / experienced role title detected ("${job.title}") — not suitable for freshers.`
    );
  } else if (job.minExperienceYears <= 1 || job.experienceLevel === 'fresher' || job.experienceLevel === 'internship') {
    fresherScore = 20;
    eligibilityReasons.push(`Open to freshers / early-career (${job.minExperienceYears}+ yrs).`);
  }

  if (job.eligibleGraduationYears && job.eligibleGraduationYears.length > 0 && candGrad > 0) {
    if (job.eligibleGraduationYears.includes(candGrad)) {
      eligibilityReasons.push(`Graduation batch ${candGrad} is eligible.`);
      fresherScore = Math.min(20, fresherScore);
    } else {
      fresherScore = Math.min(fresherScore, 5);
      eligibilityFailures.push(
        `Batch restriction: eligible batches are ${job.eligibleGraduationYears.join(', ')}; profile lists ${candGrad}.`
      );
    }
  } else if (job.eligibleGraduationYears?.length === 0) {
    eligibilityReasons.push('Open across graduation batches.');
  }

  // 4. Role relevance (0-15)
  let roleScore = 7;
  const targetRoles = preferences?.targetRoles || [];
  const jobTitleNorm = norm(job.title);
  if (targetRoles.length > 0) {
    const exactOrSub = targetRoles.some((r) => {
      const rn = norm(r);
      return jobTitleNorm.includes(rn) || rn.includes(jobTitleNorm);
    });
    if (exactOrSub) {
      roleScore = 15;
    } else {
      const bestSim = Math.max(
        ...targetRoles.map((r) => jaccardSimilarity(tokenize(r), tokenize(job.title)))
      );
      roleScore = Math.round(5 + bestSim * 10);
    }
  } else {
    roleScore = 10;
  }

  // 5. Location and work mode (0-10)
  let locScore = 6;
  const prefCities = (preferences?.preferredCities || []).map(norm);
  const prefModes = preferences?.workModes || [];
  const jobCity = norm(job.city || job.location);

  if (job.workMode === 'remote' && (prefModes.length === 0 || prefModes.includes('remote'))) {
    locScore = 10;
  } else {
    const cityMatch =
      prefCities.length === 0 ||
      prefCities.some((pc) => jobCity.includes(pc) || norm(job.location).includes(pc));
    const modeMatch = prefModes.length === 0 || prefModes.includes(job.workMode);
    if (cityMatch && modeMatch) locScore = 10;
    else if (cityMatch || modeMatch) locScore = 7;
    else if (preferences?.openToRelocation) locScore = 5;
    else locScore = 2;

    if (!cityMatch && preferences?.openToRelocation === false && prefCities.length > 0) {
      eligibilityFailures.push(
        `Location mismatch: job is in ${job.city || job.location}, outside preferred cities (${preferences.preferredCities.join(', ')}) and relocation is disabled.`
      );
    } else if (cityMatch) {
      eligibilityReasons.push(`Location matches preference (${job.city || job.location}).`);
    }
  }

  // 6. Other preferences (0-5): employment type + salary
  let otherScore = 3;
  const empTypes = preferences?.employmentTypes || [];
  const empMatch = empTypes.length === 0 || empTypes.includes(job.employmentType);
  let salaryOk = true;
  if (preferences?.minSalaryLpa && job.salaryMax) {
    const maxLpa = job.salaryMax > 1000 ? job.salaryMax / 100000 : job.salaryMax;
    salaryOk = maxLpa >= preferences.minSalaryLpa;
  }
  if (empMatch && salaryOk) otherScore = 5;
  else if (empMatch || salaryOk) otherScore = 3;
  else otherScore = 1;

  const breakdown: MatchBreakdown = {
    technicalSkills: Math.min(30, Math.max(0, skillScore)),
    education: Math.min(20, Math.max(0, educationScore)),
    fresherEligibility: Math.min(20, Math.max(0, fresherScore)),
    roleRelevance: Math.min(15, Math.max(0, roleScore)),
    locationWorkMode: Math.min(10, Math.max(0, locScore)),
    otherPreferences: Math.min(5, Math.max(0, otherScore)),
  };

  const score =
    breakdown.technicalSkills +
    breakdown.education +
    breakdown.fresherEligibility +
    breakdown.roleRelevance +
    breakdown.locationWorkMode +
    breakdown.otherPreferences;

  const eligible = eligibilityFailures.length === 0;

  const explanationParts: string[] = [];
  if (eligible) {
    explanationParts.push(`Eligible match (${score}%): meets mandatory graduation, degree, and experience checks.`);
  } else {
    explanationParts.push(
      `Not eligible despite ${score}% relevance score — mandatory check failed: ${eligibilityFailures[0]}`
    );
  }
  if (matchingSkills.length > 0) {
    explanationParts.push(`Strong overlap on ${matchingSkills.slice(0, 5).join(', ')}.`);
  }
  if (missingSkills.length > 0) {
    explanationParts.push(`Missing required skills: ${missingSkills.slice(0, 4).join(', ')}.`);
  }

  const suggestedImprovements: string[] = [];
  if (missingSkills.length > 0) {
    suggestedImprovements.push(
      `Highlight or build a project demonstrating ${missingSkills.slice(0, 3).join(', ')}.`
    );
  }
  if ((profile.projects?.length || 0) < 2) {
    suggestedImprovements.push('Add at least 2 concrete projects with tech stacks to strengthen fresher ranking.');
  }
  if (!profile.githubUrl && job.title.toLowerCase().match(/engineer|developer|intern|sde|data|ml|qa/)) {
    suggestedImprovements.push('Add your GitHub profile URL so recruiters can verify your code.');
  }
  if (!jobSkills.length) {
    suggestedImprovements.push('Review the full job description keywords and mirror matching terms truthfully in your resume.');
  }

  return {
    userId: profile.userId,
    jobId: job._id,
    score,
    eligible,
    eligibilityReasons,
    eligibilityFailures,
    breakdown,
    matchingSkills,
    missingSkills,
    explanation: explanationParts.join(' '),
    suggestedImprovements,
    computedAt: new Date().toISOString(),
  };
}
