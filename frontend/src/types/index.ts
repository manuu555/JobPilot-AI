export interface User {
  id: string;
  name: string;
  email: string;
  role: 'candidate' | 'admin';
  emailVerified: boolean;
  onboardingCompleted: boolean;
  createdAt?: string;
}

export interface Education {
  college: string;
  university: string;
  degree: string;
  branch: string;
  graduationYear: number;
  cgpa?: number;
  percentage?: number;
  backlogs?: number;
}

export interface ProjectItem {
  title: string;
  description: string;
  techStack: string[];
  githubUrl?: string;
  liveUrl?: string;
}

export interface ExperienceItem {
  company: string;
  role: string;
  type: 'internship' | 'full-time' | 'freelance' | 'apprenticeship';
  startDate: string;
  endDate?: string;
  location?: string;
  description: string;
  skillsUsed?: string[];
}

export interface CandidateProfile {
  _id: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  country: string;
  homeAddress?: string;
  headline?: string;
  summary?: string;
  githubUrl?: string;
  linkedinUrl?: string;
  portfolioUrl?: string;
  currentCompany?: string;
  currentCtcLpa?: number;
  expectedCtcLpa?: number;
  noticePeriodDays?: number;
  eeoPreferences?: {
    gender?: string;
    hispanicLatino?: string;
    veteranStatus?: string;
    disabilityStatus?: string;
    raceEthnicity?: string;
  };
  workDeclarations?: {
    hasEmploymentRestrictions?: 'Yes' | 'No' | '';
    authorizedToWorkInIndia?: 'Yes' | 'No' | '';
    requiresVisaSponsorship?: 'Yes' | 'No' | '';
    governmentProcurementHistory?: 'Yes' | 'No' | '';
  };
  checkboxConsents?: {
    privacyPolicyConsent?: boolean;
    confidentialInfoConsent?: boolean;
    gdprDemographicConsent?: boolean;
    updatedAt?: string;
  };
  codingProfiles?: {
    codeforcesRating?: string;
    codechefRating?: string;
    leetcodeRating?: string;
  };
  technicalSkills: string[];
  softSkills: string[];
  certifications: string[];
  languages: string[];
  education: Education;
  projects: ProjectItem[];
  experience: ExperienceItem[];
  activeResumeId?: string;
  profileCompletion: number;
}

export interface JobPreferences {
  _id: string;
  userId: string;
  targetRoles: string[];
  preferredCities: string[];
  workModes: Array<'remote' | 'hybrid' | 'onsite'>;
  employmentTypes: Array<'full-time' | 'internship' | 'graduate-trainee' | 'entry-level' | 'apprenticeship'>;
  minSalaryLpa?: number;
  preferredIndustries: string[];
  openToRelocation: boolean;
  emailAlerts: boolean;
  deadlineReminders: boolean;
}

export interface MatchBreakdown {
  technicalSkills: number;
  education: number;
  fresherEligibility: number;
  roleRelevance: number;
  locationWorkMode: number;
  otherPreferences: number;
}

export interface JobMatch {
  _id: string;
  jobId: string;
  score: number;
  eligible: boolean;
  eligibilityReasons: string[];
  eligibilityFailures: string[];
  breakdown: MatchBreakdown;
  matchingSkills: string[];
  missingSkills: string[];
  explanation: string;
  suggestedImprovements: string[];
}

export interface Job {
  _id: string;
  title: string;
  company: string;
  companyDomain?: string;
  companyLogo?: string;
  verifiedSource?: boolean;
  description: string;
  requiredSkills: string[];
  preferredSkills: string[];
  location: string;
  city: string;
  state: string;
  country: string;
  workMode: 'remote' | 'hybrid' | 'onsite';
  employmentType: 'full-time' | 'internship' | 'graduate-trainee' | 'entry-level' | 'apprenticeship';
  experienceLevel: string;
  minExperienceYears: number;
  maxExperienceYears?: number;
  eligibleGraduationYears: number[];
  requiredDegree?: string;
  salaryMin?: number;
  salaryMax?: number;
  salaryLabel?: string;
  postedDate: string;
  applicationDeadline?: string;
  sourceName: string;
  sourceType: string;
  originalUrl: string;
  applyUrl: string;
  lastVerifiedAt: string;
  status: 'active' | 'expired' | 'disabled';
  supportsApiSubmission: boolean;
  isDemo: boolean;
  match?: JobMatch | null;
  isSaved?: boolean;
}

export interface ApplicationRecord {
  _id: string;
  jobId: string;
  company: string;
  companyDomain?: string;
  companyLogo?: string;
  jobTitle: string;
  location: string;
  sourceName: string;
  applyUrl: string;
  status:
    | 'saved'
    | 'ready_to_apply'
    | 'pending_review'
    | 'applied'
    | 'failed'
    | 'assessment'
    | 'interview'
    | 'selected'
    | 'rejected'
    | 'withdrawn';
  method: string;
  resumeId?: string;
  resumeVersion?: string;
  resumeFileName?: string;
  resumeAttachVerified?: boolean;
  confirmationId?: string;
  submittedAt?: string;
  failedAt?: string;
  applicationDate?: string;
  interviewDate?: string;
  notes?: string;
  submissionError?: string;
  needsReviewReason?: string;
  workflowState?:
    | 'discovered'
    | 'eligible'
    | 'rejected'
    | 'preparing'
    | 'filling'
    | 'awaiting_verification'
    | 'pending_review'
    | 'ready_to_submit'
    | 'submitting'
    | 'applied'
    | 'failed'
    | 'cancelled';
  pendingAction?:
    | 'none'
    | 'otp_required'
    | 'captcha_required'
    | 'manual_review'
    | 'legal_declaration'
    | 'resume_upload_failed'
    | 'session_expired'
    | 'profile_incomplete';
  actionDetectedAt?: string;
  savedFormState?: {
    currentStep?: string;
    filledFields?: string[];
    resumeAttached?: boolean;
    resumeFileName?: string;
    coverLetterAttached?: boolean;
    missingFields?: string[];
    savedAt?: string;
  };
  declarationApproved?: boolean;
  sessionExpired?: boolean;
  matchScore?: number;
  eligibleAtApply?: boolean;
  quotaDateIst?: string;
  isDemo: boolean;
  updatedAt: string;
}

export interface ResumeRecord {
  _id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  versionLabel: string;
  roleTags?: string[];
  targetCategory?: string;
  formatVerified?: boolean;
  isPrimary: boolean;
  isApproved: boolean;
  extractedText: string;
  createdAt: string;
  parsedData?: {
    name?: string;
    email?: string;
    phone?: string;
    education?: Partial<Education>;
    graduationYear?: number;
    skills: string[];
    projects: ProjectItem[];
    experience: ExperienceItem[];
    certifications: string[];
    githubUrl?: string;
    linkedinUrl?: string;
    qualityScore: number;
    recommendations: string[];
    parserMode: string;
    warnings: string[];
  };
}
