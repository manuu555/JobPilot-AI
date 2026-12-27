import type { CandidateProfileDoc, JobDoc } from '../models/types.js';

export interface FormFieldDescriptor {
  fieldId: string;
  label: string;
  kind: 'input' | 'textarea' | 'select' | 'radio' | 'checkbox' | 'file';
  inputType?: string;
  required?: boolean;
  options?: Array<{ value: string; label: string }>;
}

export interface ValidatedFieldMapping {
  fieldId: string;
  value: string;
  optionValue?: string;
  source: 'profile' | 'gemini_mapped' | 'template';
  confidence: 'high' | 'medium' | 'needs_review';
  skip?: boolean;
  reason?: string;
}

const SENSITIVE_LEGAL_RX =
  /\b(gender|race|ethnicity|veteran|disability|hispanic|latino|sexual\s*orientation|pronouns|citizenship|visa|sponsor|criminal|convicted|background\s*check|ssn|pan\s*card|aadhaar|passport|certify|declare|under\s*penalty|non-compete|bond|agree\s*to\s*terms|consent|nda|non-disclosure|arbitration|indicate\s+your\s+agreement|by\s+typing\s+your\s+(?:full\s+)?name|electronic\s+signature)\b/i;

function pickOptionFromList(
  desired: string,
  options?: Array<{ value: string; label: string }>
): { value: string; label: string } | null {
  if (!desired || !options?.length) return null;
  const d = desired.toLowerCase().trim();
  const exact = options.find(
    (o) => o.value.toLowerCase().trim() === d || o.label.toLowerCase().trim() === d
  );
  if (exact) return exact;
  const contains = options.find(
    (o) =>
      o.value &&
      (o.label.toLowerCase().includes(d) || d.includes(o.label.toLowerCase().trim()))
  );
  return contains || null;
}

/**
 * Deterministic verified-profile field mapper (used directly AND as safety fallback
 * + strict validator behind Gemini structured JSON responses).
 * NEVER invents missing CTC, notice period, experience, or sensitive declarations.
 */
export function deterministicMapField(
  field: FormFieldDescriptor,
  profile: CandidateProfileDoc,
  job?: Pick<JobDoc, 'title' | 'company'>,
  coverLetter?: string
): ValidatedFieldMapping {
  const lbl = (field.label || '').toLowerCase();

  if (field.kind === 'file') {
    if (/cover\s*letter/i.test(lbl)) {
      return {
        fieldId: field.fieldId,
        value: coverLetter ? '__ATTACH_COVER_LETTER__' : '',
        source: 'profile',
        confidence: coverLetter ? 'high' : 'needs_review',
        skip: !coverLetter,
        reason: coverLetter ? 'Attach generated cover letter.' : 'No cover letter available.',
      };
    }
    return {
      fieldId: field.fieldId,
      value: '__ATTACH_RESUME__',
      source: 'profile',
      confidence: 'high',
      reason: 'Attach JD-matched approved resume.',
    };
  }

  // Strictly refuse sensitive, legal, EEO, and declaration fields
  if (SENSITIVE_LEGAL_RX.test(lbl)) {
    return {
      fieldId: field.fieldId,
      value: '',
      source: 'profile',
      confidence: 'needs_review',
      skip: true,
      reason: 'Sensitive/legal declaration requires explicit candidate action.',
    };
  }

  const nameParts = (profile.fullName || '').trim().split(/\s+/);
  const firstName = nameParts[0] || '';
  const lastName = nameParts.slice(1).join(' ') || '';
  const cityState = [profile.city, profile.state].filter(Boolean).join(', ');
  const expSummary = (profile.experience || [])
    .map((e) => `${e.role} at ${e.company} (${e.startDate || ''}${e.endDate ? ` - ${e.endDate}` : ''}): ${e.description || ''}`)
    .join('\n')
    .trim();
  const projectSummary = (profile.projects || [])
    .map((p) => `${p.title}${p.techStack?.length ? ` [${p.techStack.join(', ')}]` : ''}: ${p.description || ''}`)
    .join('\n')
    .trim();

  let raw = '';
  let missingReason = '';

  if (/\b(first\s*name|given\s*name|fname)\b/i.test(lbl)) raw = firstName;
  else if (/\b(last\s*name|surname|family\s*name|lname)\b/i.test(lbl)) raw = lastName;
  else if (/\b(full\s*name|your\s*name|candidate\s*name|^name\*?$)\b/i.test(lbl)) raw = profile.fullName || '';
  else if (/\b(e-?mail|email\s*address)\b/i.test(lbl)) raw = profile.email || '';
  else if (/\b(phone|mobile|contact\s*number|tel|cell)\b/i.test(lbl)) raw = profile.phone || '';
  else if (/\blinkedin\b/i.test(lbl)) raw = profile.linkedinUrl || '';
  else if (/\bgithub\b/i.test(lbl)) raw = profile.githubUrl || '';
  else if (/\b(portfolio|personal\s*site|personal\s*url|website|blog)\b/i.test(lbl)) raw = profile.portfolioUrl || profile.githubUrl || '';
  else if (/\b(current\s*ctc|current\s*salary|present\s*ctc|current\s*compensation)\b/i.test(lbl)) {
    if (profile.currentCtcLpa !== undefined && profile.currentCtcLpa !== null) {
      raw = field.inputType === 'number' ? String(profile.currentCtcLpa) : `${profile.currentCtcLpa} LPA`;
    } else missingReason = 'Current CTC not configured in Profile.';
  } else if (/\b(expected\s*ctc|expected\s*salary|desired\s*salary|expected\s*compensation)\b/i.test(lbl)) {
    if (profile.expectedCtcLpa !== undefined && profile.expectedCtcLpa !== null) {
      raw = field.inputType === 'number' ? String(profile.expectedCtcLpa) : `${profile.expectedCtcLpa} LPA`;
    } else missingReason = 'Expected CTC not configured in Profile.';
  } else if (/\b(notice\s*period|how\s*soon\s*can\s*you\s*(?:join|start)|availability\s*to\s*join)\b/i.test(lbl)) {
    if (profile.noticePeriodDays !== undefined && profile.noticePeriodDays !== null) {
      raw =
        profile.noticePeriodDays === 0
          ? field.inputType === 'number'
            ? '0'
            : 'Immediate'
          : field.inputType === 'number'
          ? String(profile.noticePeriodDays)
          : `${profile.noticePeriodDays} days`;
    } else missingReason = 'Notice period not configured in Profile.';
  } else if (/\b(current\s*company|current\s*employer|most\s*recent\s*company|employer)\b/i.test(lbl)) {
    raw = profile.currentCompany || profile.experience?.[0]?.company || '';
    if (!raw) missingReason = 'Current company not configured in Profile.';
  } else if (/\b(current\s*title|current\s*role|job\s*title)\b/i.test(lbl)) {
    raw = profile.experience?.[0]?.role || profile.headline || '';
  } else if (/\bhome\s*address|mailing\s*address|street\s*address\b/i.test(lbl)) raw = profile.homeAddress || '';
  else if (/\b(current\s*location|location|where\s*are\s*you\s*located|city\/state)\b/i.test(lbl)) {
    raw = cityState || profile.city || '';
  } else if (/\b(city|town)\b/i.test(lbl)) raw = profile.city || '';
  else if (/\bstate\b/i.test(lbl)) raw = profile.state || '';
  else if (/\bcountry\b/i.test(lbl)) raw = profile.country || 'India';
  else if (/\buniversity\b/i.test(lbl)) raw = profile.education?.university || profile.education?.college || '';
  else if (/\b(college|school|institution)\b/i.test(lbl)) raw = profile.education?.college || profile.education?.university || '';
  else if (/\b(degree|qualification)\b/i.test(lbl)) raw = profile.education?.degree || '';
  else if (/\b(discipline|major|branch|field\s*of\s*study|specialization)\b/i.test(lbl)) raw = profile.education?.branch || '';
  else if (/\b(year\s+of\s+graduation|graduation\s*year|grad\s*year|passing\s*year|batch)\b/i.test(lbl)) {
    raw = profile.education?.graduationYear ? String(profile.education.graduationYear) : '';
  } else if (/\b(cgpa|gpa|grade)\b/i.test(lbl)) {
    raw = profile.education?.cgpa !== undefined ? String(profile.education.cgpa) : '';
  } else if (/\b(achievements?|accomplishments?)\b/i.test(lbl)) {
    const achParts = [
      ...(profile.projects || []).slice(0, 2).map((p) => `${p.title}: ${p.description || ''}`.trim()),
      ...(profile.certifications || []).slice(0, 2),
      profile.education?.cgpa ? `CGPA ${profile.education.cgpa}` : '',
    ].filter(Boolean);
    raw = achParts.join(' | ');
  } else if (/\bcodeforces\b/i.test(lbl)) {
    raw = profile.codingProfiles?.codeforcesRating?.trim() || '';
  } else if (/\bcodechef\b/i.test(lbl)) {
    raw = profile.codingProfiles?.codechefRating?.trim() || '';
  } else if (/\bleetcode\b/i.test(lbl)) {
    raw = profile.codingProfiles?.leetcodeRating?.trim() || '';
  } else if (/\b(skills?|tech\s*stack|technologies|programming\s*languages?)\b/i.test(lbl)) {
    raw = (profile.technicalSkills || []).join(', ');
  } else if (/\b(internship|experience\s*summary|work\s*experience|describe\s*your\s*experience)\b/i.test(lbl)) {
    raw = expSummary;
    if (!raw && field.required) missingReason = 'No internship/work experience listed in Profile.';
  } else if (/\b(projects?|built|portfolio\s*work)\b/i.test(lbl)) {
    raw = projectSummary;
    if (!raw && field.required) missingReason = 'No projects listed in Profile.';
  } else if (/\b(cover\s*letter|letter\s*of\s*interest|additional\s*information|note\s*to\s*hiring)\b/i.test(lbl)) {
    raw = coverLetter || profile.summary || '';
  } else if (/\b(heard\s*about|how\s*did\s*you\s*(?:hear|find))\b/i.test(lbl)) {
    raw = 'Company Careers Page';
  } else if (/\b(relocat|willing\s*to\s*move)\b/i.test(lbl)) {
    raw = 'Yes';
  }

  if (field.kind === 'select' || field.kind === 'radio') {
    if (!raw) {
      return {
        fieldId: field.fieldId,
        value: '',
        source: 'profile',
        confidence: 'needs_review',
        skip: true,
        reason: missingReason || (job ? `No verified option found for "${field.label}" (${job.company}).` : 'No verified option match.'),
      };
    }
    const matchedOpt =
      pickOptionFromList(raw, field.options) ||
      (/\b(degree|qualification)\b/i.test(lbl) && /\b(b\.?tech|b\.?e\.?|bachelor)\b/i.test(raw)
        ? field.options?.find((o) => /\bbachelor/i.test(o.label)) || null
        : null) ||
      (/\b(discipline|major|branch|field\s*of\s*study|specialization)\b/i.test(lbl) && /\b(cse|computer\s*science|computer\s*eng)\b/i.test(raw)
        ? field.options?.find((o) => /^computer\s*science$/i.test(o.label.trim())) ||
          field.options?.find((o) => /\bcomputer\s*science\b/i.test(o.label)) ||
          null
        : null) ||
      (/\b(heard\s*about|how\s*did\s*you\s*(?:hear|find))\b/i.test(lbl)
        ? pickOptionFromList('Career Page', field.options) ||
          pickOptionFromList('Job Board', field.options) ||
          pickOptionFromList('Other', field.options)
        : null);
    if (!matchedOpt) {
      return {
        fieldId: field.fieldId,
        value: '',
        source: 'profile',
        confidence: 'needs_review',
        skip: true,
        reason: `Profile value "${raw}" does not match any valid dropdown option.`,
      };
    }
    return {
      fieldId: field.fieldId,
      value: matchedOpt.label,
      optionValue: matchedOpt.value,
      source: 'profile',
      confidence: 'high',
    };
  }

  if (!raw) {
    return {
      fieldId: field.fieldId,
      value: '',
      source: 'profile',
      confidence: 'needs_review',
      skip: true,
      reason: missingReason || 'No verified candidate fact available for this field.',
    };
  }

  return {
    fieldId: field.fieldId,
    value: raw,
    source: 'profile',
    confidence: /\b(heard\s*about|relocat)\b/i.test(lbl) ? 'medium' : 'high',
  };
}
