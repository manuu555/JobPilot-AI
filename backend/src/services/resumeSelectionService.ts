import path from 'node:path';
import { db } from '../db/database.js';
import { env } from '../config/env.js';
import { storageService } from './storageService.js';
import type { JobDoc, ResumeDoc } from '../models/types.js';

export const ALLOWED_RESUME_EXTENSIONS = new Set(['.pdf', '.docx']);
export const ALLOWED_RESUME_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/octet-stream', // some browsers send generic MIME; magic bytes still verified
]);

export interface ResumeFileConstraints {
  acceptedExtensions?: string[];
  maxSizeBytes?: number;
}

export interface ResumeSelectionResult {
  resume: ResumeDoc;
  score: number;
  matchedTags: string[];
  matchedSkills: string[];
  reason: string;
}

export interface ResumeVerificationResult {
  valid: boolean;
  buffer?: Buffer;
  error?: string;
}

function tokenize(text: string): Set<string> {
  return new Set(
    (text || '')
      .toLowerCase()
      .replace(/[^a-z0-9+#.\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2)
  );
}

export async function getPrimaryApprovedResumeText(userId: string): Promise<{
  resumeId: string;
  fileName: string;
  versionLabel: string;
  extractedText: string;
} | null> {
  const resumes = await db.find<ResumeDoc>('resumes', { userId }, { sort: { updatedAt: -1 } });
  const approved = resumes.filter((r) => r.isApproved && r.extractedText?.trim());
  const pick =
    approved.find((r) => r.isPrimary) ||
    approved[0] ||
    resumes.find((r) => r.isPrimary && r.extractedText?.trim()) ||
    resumes.find((r) => r.extractedText?.trim());
  if (!pick) return null;
  return {
    resumeId: pick._id,
    fileName: pick.fileName,
    versionLabel: pick.versionLabel,
    extractedText: pick.extractedText.slice(0, 12000),
  };
}

/**
 * Verifies real binary magic bytes so spoofed `.exe`/`.txt` files renamed to `.pdf`/`.docx` are rejected.
 */
export function verifyResumeMagicBytes(buffer: Buffer, ext: string): boolean {
  if (!buffer || buffer.length < 4) return false;
  if (ext === '.pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (ext === '.docx') {
    // ZIP local file header (`PK\x03\x04` or empty/spanned ZIP header)
    return buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05);
  }
  return false;
}

/**
 * Strict format, size, and signature check for resume uploads and ATS form constraints.
 */
export function validateResumeFile(
  fileName: string,
  mimeType: string,
  buffer: Buffer,
  constraints?: ResumeFileConstraints
): { valid: boolean; ext: string; error?: string } {
  const ext = path.extname(fileName || '').toLowerCase();
  if (!ALLOWED_RESUME_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      ext,
      error: `Unsupported resume format "${ext || 'unknown'}". Only PDF and DOCX resumes are allowed.`,
    };
  }

  if (constraints?.acceptedExtensions?.length) {
    const allowedNormalized = constraints.acceptedExtensions.map((e) =>
      e.startsWith('.') ? e.toLowerCase() : `.${e.toLowerCase()}`
    );
    if (!allowedNormalized.includes(ext)) {
      return {
        valid: false,
        ext,
        error: `Target application form accepts ${allowedNormalized.join(', ')}, not ${ext}.`,
      };
    }
  }

  const normalizedMime = (mimeType || '').toLowerCase().split(';')[0].trim();
  if (normalizedMime && !ALLOWED_RESUME_MIMES.has(normalizedMime)) {
    return {
      valid: false,
      ext,
      error: `Unsupported MIME type "${normalizedMime}". Upload a valid PDF or DOCX document.`,
    };
  }

  const maxBytes = constraints?.maxSizeBytes ?? env.maxResumeSizeMb * 1024 * 1024;
  if (!buffer || buffer.length === 0) {
    return { valid: false, ext, error: 'Resume file is empty.' };
  }
  if (buffer.length > maxBytes) {
    const mb = (maxBytes / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      ext,
      error: `Resume exceeds the maximum allowed size of ${mb} MB (${(buffer.length / (1024 * 1024)).toFixed(2)} MB).`,
    };
  }

  if (!verifyResumeMagicBytes(buffer, ext)) {
    return {
      valid: false,
      ext,
      error: `File signature does not match a genuine ${ext.toUpperCase().slice(1)} document.`,
    };
  }

  return { valid: true, ext };
}

/**
 * Selects the best **candidate-approved** resume owned strictly by `userId` for a given job description.
 * Never returns another candidate's resume or an unapproved draft resume.
 */
export async function selectBestResumeForJob(
  userId: string,
  job: Pick<JobDoc, 'title' | 'description' | 'requiredSkills' | 'preferredSkills'>,
  constraints?: ResumeFileConstraints
): Promise<ResumeSelectionResult | null> {
  if (!userId) return null;

  // Strictly scoped to userId AND isApproved: true (prevents cross-candidate leaks & unapproved sends)
  const approvedResumes = await db.find<ResumeDoc>(
    'resumes',
    { userId, isApproved: true },
    { sort: { updatedAt: -1 } }
  );

  if (!approvedResumes.length) return null;

  const jobText = `${job.title || ''} ${(job.requiredSkills || []).join(' ')} ${(job.preferredSkills || []).join(' ')} ${(job.description || '').slice(0, 2500)}`;
  const jobTitleLower = (job.title || '').toLowerCase();
  const jobTokens = tokenize(jobText);
  const jobSkills = Array.from(
    new Set([...(job.requiredSkills || []), ...(job.preferredSkills || [])].map((s) => s.toLowerCase()))
  );

  const scored: ResumeSelectionResult[] = [];

  for (const resume of approvedResumes) {
    // Double-check ownership defensively
    if (resume.userId !== userId || !resume.isApproved) continue;

    // Respect target form format/size constraints
    const ext = path.extname(resume.fileName).toLowerCase();
    if (constraints?.acceptedExtensions?.length) {
      const normalized = constraints.acceptedExtensions.map((e) =>
        e.startsWith('.') ? e.toLowerCase() : `.${e.toLowerCase()}`
      );
      if (!normalized.includes(ext)) continue;
    }
    if (constraints?.maxSizeBytes && resume.sizeBytes > constraints.maxSizeBytes) continue;

    const tags = Array.isArray(resume.roleTags) ? resume.roleTags : [];
    const matchedTags: string[] = [];
    let score = 0;

    for (const tag of tags) {
      const tLow = tag.toLowerCase().trim();
      if (!tLow) continue;
      if (jobTitleLower.includes(tLow) || tLow.includes(jobTitleLower)) {
        matchedTags.push(tag);
        score += 45;
      } else {
        const tagWords = tLow.split(/\s+/).filter((w) => w.length >= 2);
        const hits = tagWords.filter((w) => jobTitleLower.includes(w) || jobTokens.has(w)).length;
        if (tagWords.length > 0 && hits >= Math.ceil(tagWords.length * 0.6)) {
          matchedTags.push(tag);
          score += 25;
        }
      }
    }

    if (resume.targetCategory && jobTitleLower.includes(resume.targetCategory.toLowerCase())) {
      score += 20;
    }

    const resumeSkills = (resume.parsedData?.skills || []).map((s) => s.toLowerCase());
    const resumeTokens = tokenize(`${resume.fileName} ${resume.extractedText || ''} ${resumeSkills.join(' ')}`);
    const matchedSkills: string[] = [];
    for (const js of jobSkills) {
      if (resumeSkills.some((rs) => rs === js || rs.includes(js) || js.includes(rs)) || resumeTokens.has(js)) {
        matchedSkills.push(js);
      }
    }
    score += Math.min(35, matchedSkills.length * 7);

    // Lightweight JD keyword overlap tiebreaker
    let overlap = 0;
    for (const tok of jobTokens) {
      if (resumeTokens.has(tok)) overlap += 1;
    }
    score += Math.min(15, overlap);

    // Slight preference for candidate's primary approved resume on tie
    if (resume.isPrimary) score += 5;

    const reasonParts: string[] = [];
    if (matchedTags.length) reasonParts.push(`Role tags matched: ${matchedTags.join(', ')}`);
    if (matchedSkills.length) reasonParts.push(`Skills matched: ${matchedSkills.slice(0, 5).join(', ')}`);
    if (!reasonParts.length) {
      reasonParts.push(
        resume.isPrimary ? 'Selected primary approved resume.' : `Selected latest approved resume (${resume.versionLabel}).`
      );
    }

    scored.push({
      resume,
      score,
      matchedTags,
      matchedSkills,
      reason: reasonParts.join(' · '),
    });
  }

  if (!scored.length) return null;
  scored.sort((a, b) => b.score - a.score);
  return scored[0];
}

/**
 * Loads the decrypted resume buffer strictly verifying ownership, approval, non-empty payload,
 * format signature, and target form constraints before any submission attempt.
 */
export async function verifyResumeBufferForSubmission(
  userId: string,
  resume: ResumeDoc,
  constraints?: ResumeFileConstraints
): Promise<ResumeVerificationResult> {
  if (!resume || resume.userId !== userId) {
    return { valid: false, error: 'Cross-candidate resume access blocked.' };
  }
  if (!resume.isApproved) {
    return { valid: false, error: 'Selected resume is not yet approved by the candidate.' };
  }

  const buffer = await storageService.readResume(resume.storageKey);
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'Stored resume file is missing or unreadable.' };
  }

  const check = validateResumeFile(resume.fileName, resume.mimeType, buffer, constraints);
  if (!check.valid) {
    return { valid: false, error: check.error };
  }

  return { valid: true, buffer };
}
