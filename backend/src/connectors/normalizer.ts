import type { EmploymentType, JobDoc, JobSourceDoc, WorkMode } from '../models/types.js';
import type { RawExternalJob } from './types.js';
import { sha256 } from '../utils/crypto.js';
import { buildVerifiedLogoUrl } from '../utils/companyLogos.js';

const INDIA_LOCATION_RX =
  /\b(india|\bind\b|bangalore|bengaluru|blr|chennai|madras|hyderabad|pune|mumbai|navi mumbai|thane|noida|gurugram|gurgaon|delhi|new delhi|ncr|faridabad|coimbatore|kochi|cochin|ernakulam|kolkata|ahmedabad|jaipur|trivandrum|thiruvananthapuram|indore|nagpur|chandigarh|bhubaneswar|visakhapatnam|vizag|mysore|mysuru|remote\s*[-–,]?\s*india|india\s*[-–,]?\s*remote)\b/i;

const NON_INDIA_EXCLUSIVE_RX =
  /\b(united states|usa only|us only|uk only|europe only|emea only|latam only|canada only|germany|berlin|munich|france|paris|spain|poland|brazil|mexico|australia only|japan|tokyo|singapore only|ireland|dublin|netherlands|amsterdam|switzerland|zurich|london|new york|san francisco|seattle|austin|boston|chicago|toronto|vancouver)\b/i;

/**
 * Strictly validates that a job posting is genuinely located in or open to India.
 */
export function isIndiaEligibleLocation(location: string): boolean {
  const loc = (location || '').trim();
  if (!loc) return false;
  if (INDIA_LOCATION_RX.test(loc)) return true;
  if (NON_INDIA_EXCLUSIVE_RX.test(loc)) return false;
  return false;
}

const INDIAN_CITY_STATE_MAP: Array<{ city: string; state: string; aliases: string[] }> = [
  { city: 'Chennai', state: 'Tamil Nadu', aliases: ['chennai', 'madras'] },
  { city: 'Bangalore', state: 'Karnataka', aliases: ['bangalore', 'bengaluru', 'blr'] },
  { city: 'Hyderabad', state: 'Telangana', aliases: ['hyderabad', 'hyd'] },
  { city: 'Pune', state: 'Maharashtra', aliases: ['pune'] },
  { city: 'Mumbai', state: 'Maharashtra', aliases: ['mumbai', 'navi mumbai', 'thane'] },
  { city: 'Delhi NCR', state: 'Delhi', aliases: ['delhi', 'new delhi', 'noida', 'gurugram', 'gurgaon', 'ncr', 'faridabad'] },
  { city: 'Coimbatore', state: 'Tamil Nadu', aliases: ['coimbatore'] },
  { city: 'Kochi', state: 'Kerala', aliases: ['kochi', 'cochin', 'ernakulam'] },
  { city: 'Kolkata', state: 'West Bengal', aliases: ['kolkata', 'calcutta'] },
  { city: 'Ahmedabad', state: 'Gujarat', aliases: ['ahmedabad'] },
  { city: 'Jaipur', state: 'Rajasthan', aliases: ['jaipur'] },
  { city: 'Trivandrum', state: 'Kerala', aliases: ['trivandrum', 'thiruvananthapuram'] },
];

const SKILL_DICTIONARY = [
  'JavaScript', 'TypeScript', 'Python', 'Java', 'C++', 'C#', 'Go', 'SQL', 'HTML', 'CSS',
  'React', 'Next.js', 'Angular', 'Vue.js', 'Node.js', 'Express.js', 'Tailwind CSS',
  'Django', 'Flask', 'FastAPI', 'Spring Boot', 'GraphQL', 'REST API',
  'MongoDB', 'PostgreSQL', 'MySQL', 'Redis', 'Firebase',
  'Docker', 'Kubernetes', 'AWS', 'Azure', 'GCP', 'Git', 'Linux', 'CI/CD',
  'Pandas', 'NumPy', 'Scikit-learn', 'TensorFlow', 'PyTorch', 'Machine Learning', 'Power BI', 'Tableau', 'Excel',
  'Selenium', 'Playwright', 'Cypress', 'Jest', 'Vitest', 'Postman', 'DSA', 'OOP', 'DBMS',
];

export function stripHtml(input: string): string {
  return (input || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>|<\/li>|<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function detectLocation(rawLoc: string, desc: string): { city: string; state: string; country: string; workMode: WorkMode } {
  const combined = `${rawLoc} ${desc.slice(0, 400)}`.toLowerCase();
  const isRemote = /\b(remote|work from home|wfh|anywhere in india)\b/i.test(rawLoc) || /\bfully remote\b/i.test(combined);
  const isHybrid = /\bhybrid\b/i.test(combined);

  let city = rawLoc.trim() || 'India';
  let state = '';
  for (const item of INDIAN_CITY_STATE_MAP) {
    if (item.aliases.some((a) => rawLoc.toLowerCase().includes(a))) {
      city = item.city;
      state = item.state;
      break;
    }
  }
  if (isRemote && !state) {
    city = 'Remote (India)';
    state = 'India';
  }
  const workMode: WorkMode = isRemote ? 'remote' : isHybrid ? 'hybrid' : 'onsite';
  return { city, state, country: 'India', workMode };
}

function detectEmploymentType(title: string, desc: string, hint?: EmploymentType): EmploymentType {
  if (hint) return hint;
  const t = title.toLowerCase();
  if (/\bintern(ship)?\b/.test(t)) return 'internship';
  if (/\bapprentice(ship)?\b/.test(t)) return 'apprenticeship';
  if (/\bgraduate\s+(engineer\s+)?trainee|\bget\b|\btrainee\b/.test(t)) return 'graduate-trainee';
  if (/\bentry[\s-]level|\bfresher|\bjunior\b|\bassociate\b/.test(t)) return 'entry-level';
  if (/\binternship\b/.test(desc.slice(0, 300).toLowerCase())) return 'internship';
  return 'full-time';
}

function detectExperience(title: string, desc: string, empType: EmploymentType, hint?: number): {
  level: JobDoc['experienceLevel'];
  minYears: number;
  maxYears?: number;
} {
  if (typeof hint === 'number') {
    const level =
      empType === 'internship'
        ? 'internship'
        : hint <= 0
          ? 'fresher'
          : hint <= 1
            ? 'entry-level'
            : 'experienced';
    return { level, minYears: hint, maxYears: hint <= 1 ? hint + 1 : undefined };
  }
  const t = `${title} ${desc.slice(0, 800)}`.toLowerCase();
  if (empType === 'internship') return { level: 'internship', minYears: 0, maxYears: 0 };
  if (/fresher|0\s*[-–to]+\s*1\s*year|0\s*years|new grad|campus hire|graduate trainee/.test(t)) {
    return { level: 'fresher', minYears: 0, maxYears: 1 };
  }
  const rangeMatch = t.match(/(\d+)\s*[-–to]+\s*(\d+)\s*\+?\s*years?/);
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    return {
      level: min === 0 ? 'fresher' : min === 1 ? 'entry-level' : 'experienced',
      minYears: min,
      maxYears: max,
    };
  }
  const minMatch = t.match(/(\d+)\s*\+\s*years?/);
  if (minMatch) {
    const min = Number(minMatch[1]);
    return {
      level: min <= 1 ? 'entry-level' : 'experienced',
      minYears: min,
    };
  }
  if (/\b(senior|sr\.?|staff|principal|lead|manager|director|vp|vice\s+president|head\s+of|architect|sde[\s-]*(ii|iii|iv|2|3|4)|swe[\s-]*(ii|iii|iv|2|3|4)|engineer[\s-]*(ii|iii|iv|2|3|4)|developer[\s-]*(ii|iii|iv|2|3|4)|scientist[\s-]*(ii|iii|iv|2|3|4)|analyst[\s-]*(ii|iii|iv|2|3|4))\b/i.test(title)) {
    return { level: 'experienced', minYears: 3 };
  }
  return { level: 'entry-level', minYears: 0, maxYears: 2 };
}

function extractSkillsFromText(text: string): string[] {
  const found: string[] = [];
  for (const s of SKILL_DICTIONARY) {
    const esc = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^a-zA-Z0-9])${esc}([^a-zA-Z0-9]|$)`, 'i').test(text)) {
      found.push(s);
    }
  }
  return found;
}

function detectEligibleBatches(text: string, hint?: number[]): number[] {
  if (hint && hint.length > 0) return hint;
  const batches = new Set<number>();
  const matches = text.matchAll(/\b(2024|2025|2026|2027|2028|2029)\b/g);
  for (const m of matches) {
    const ctx = text.slice(Math.max(0, (m.index || 0) - 35), (m.index || 0) + 45).toLowerCase();
    if (/batch|grad|passout|pass-out|class of|eligible|pursuing|final year/.test(ctx)) {
      batches.add(Number(m[1]));
    }
  }
  return Array.from(batches).sort();
}

/**
 * Canonicalizes an external job posting URL by stripping tracking query params,
 * fragments, `www.`, and trailing slashes so cross-source duplicate URLs collapse reliably.
 */
export function canonicalizeUrl(rawUrl: string): string {
  const input = (rawUrl || '').trim();
  if (!input) return '';
  try {
    const u = new URL(input);
    const trackingParams = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'gh_src', 'lever-source', 'source'];
    for (const p of trackingParams) u.searchParams.delete(p);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const pathname = u.pathname.replace(/\/+$/, '').toLowerCase();
    const qs = u.searchParams.toString();
    return `${u.protocol}//${host}${pathname}${qs ? `?${qs}` : ''}`;
  } catch {
    return input.toLowerCase().replace(/\/+$/, '');
  }
}

export function normalizeExternalJob(
  raw: RawExternalJob,
  source: JobSourceDoc
): Omit<JobDoc, '_id' | 'createdAt' | 'updatedAt'> {
  const cleanDescription = stripHtml(raw.description || raw.descriptionHtml || '');
  const loc = detectLocation(raw.location || 'India', cleanDescription);
  const workMode = raw.workModeHint || loc.workMode;
  const employmentType = detectEmploymentType(raw.title, cleanDescription, raw.employmentTypeHint);
  const exp = detectExperience(raw.title, cleanDescription, employmentType, raw.minExperienceYearsHint);
  const requiredSkills =
    raw.requiredSkillsHint && raw.requiredSkillsHint.length > 0
      ? raw.requiredSkillsHint
      : extractSkillsFromText(`${raw.title}\n${cleanDescription}`);
  const eligibleGraduationYears = detectEligibleBatches(
    cleanDescription,
    raw.eligibleGraduationYearsHint
  );

  const now = new Date().toISOString();
  const fingerprint = sha256(
    `${raw.company.toLowerCase().trim()}|${raw.title.toLowerCase().trim()}|${loc.city.toLowerCase().trim()}`
  );
  const logoInfo = buildVerifiedLogoUrl(raw.company, raw.companyLogo, raw.originalUrl);

  return {
    title: raw.title.trim(),
    company: raw.company.trim(),
    companyDomain: logoInfo.companyDomain,
    companyLogo: logoInfo.companyLogo,
    verifiedSource: !raw.isDemo && !source.isDemoSource,
    description: cleanDescription || `${raw.title} at ${raw.company}`,
    descriptionHtml: raw.descriptionHtml,
    requiredSkills: requiredSkills.slice(0, 14),
    preferredSkills: (raw.preferredSkillsHint || []).slice(0, 8),
    location: raw.location || loc.city,
    city: loc.city,
    state: loc.state,
    country: loc.country,
    workMode,
    employmentType,
    experienceLevel: exp.level,
    minExperienceYears: exp.minYears,
    maxExperienceYears: exp.maxYears,
    eligibleGraduationYears,
    requiredDegree: raw.requiredDegreeHint,
    salaryMin: raw.salaryMin,
    salaryMax: raw.salaryMax,
    salaryCurrency: raw.salaryCurrency || 'INR',
    salaryLabel: raw.salaryLabel,
    postedDate: raw.postedDate || now,
    applicationDeadline: raw.applicationDeadline,
    sourceId: source._id,
    sourceName: source.name,
    sourceType: source.type,
    sourceJobId: String(raw.sourceJobId),
    originalUrl: raw.originalUrl,
    canonicalUrl: canonicalizeUrl(raw.applyUrl || raw.originalUrl),
    applyUrl: raw.applyUrl || raw.originalUrl,
    fingerprint,
    lastVerifiedAt: now,
    status: 'active',
    supportsApiSubmission: Boolean(raw.supportsApiSubmission && source.supportsApiSubmission),
    isDemo: Boolean(raw.isDemo || source.isDemoSource),
    department: raw.department,
  };
}
