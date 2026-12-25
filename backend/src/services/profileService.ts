import type { CandidateProfileDoc, JobPreferenceDoc } from '../models/types.js';

export function computeProfileCompletion(
  profile: Partial<CandidateProfileDoc> | null,
  preferences?: Partial<JobPreferenceDoc> | null,
  hasResume = false
): number {
  if (!profile) return 0;
  let score = 0;

  // Personal (20)
  if (profile.fullName?.trim()) score += 5;
  if (profile.email?.trim()) score += 5;
  if (profile.phone?.trim()) score += 5;
  if (profile.city?.trim() && profile.state?.trim()) score += 5;

  // Education (20)
  if (profile.education?.college?.trim()) score += 5;
  if (profile.education?.degree?.trim()) score += 5;
  if (profile.education?.branch?.trim()) score += 5;
  if (profile.education?.graduationYear) score += 5;

  // Skills & links (20)
  if ((profile.technicalSkills?.length || 0) >= 3) score += 10;
  else if ((profile.technicalSkills?.length || 0) >= 1) score += 5;
  if (profile.githubUrl?.trim() || profile.linkedinUrl?.trim() || profile.portfolioUrl?.trim()) {
    score += 10;
  }

  // Projects / Experience (15)
  if ((profile.projects?.length || 0) >= 1) score += 10;
  if ((profile.experience?.length || 0) >= 1) score += 5;

  // Preferences (15)
  if ((preferences?.targetRoles?.length || 0) >= 1) score += 5;
  if ((preferences?.preferredCities?.length || 0) >= 1) score += 5;
  if ((preferences?.employmentTypes?.length || 0) >= 1) score += 5;

  // Resume (10)
  if (hasResume || profile.activeResumeId) score += 10;

  return Math.min(100, score);
}
