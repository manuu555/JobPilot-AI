export type UserRole = 'candidate' | 'admin';

export interface UserDoc {
  _id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  emailVerified: boolean;
  verificationToken?: string;
  resetPasswordToken?: string;
  resetPasswordExpiresAt?: string;
  googleId?: string;
  consentAcceptedAt?: string;
  dataRetentionDays: number;
  isActive: boolean;
  onboardingCompleted: boolean;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectItem {
  title: string;
  description: string;
  techStack: string[];
  githubUrl?: string;
  liveUrl?: string;
  highlights?: string[];
}

export interface ExperienceItem {
  company: string;
  role: string;
  type: 'internship' | 'full-time' | 'freelance' | 'apprenticeship';
  startDate: string;
  endDate?: string;
  current?: boolean;
  location?: string;
  description: string;
  skillsUsed?: string[];
}

export interface EducationItem {
  college: string;
  university: string;
  degree: string;
  branch: string;
  graduationYear: number;
  cgpa?: number;
  percentage?: number;
  backlogs?: number;
}

export interface CandidateProfileDoc {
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
  /** Optional explicit candidate-configured voluntary EEO self-identification (never inferred/guessed). */
  eeoPreferences?: {
    gender?: string;
    hispanicLatino?: string;
    veteranStatus?: string;
    disabilityStatus?: string;
    raceEthnicity?: string;
  };
  /** Optional explicit candidate-declared answers for recurring legal/work-auth dropdowns (default empty; never guessed). */
  workDeclarations?: {
    hasEmploymentRestrictions?: 'Yes' | 'No' | '';
    authorizedToWorkInIndia?: 'Yes' | 'No' | '';
    requiresVisaSponsorship?: 'Yes' | 'No' | '';
    governmentProcurementHistory?: 'Yes' | 'No' | '';
  };
  /** Optional explicit, granular opt-in for recurring acknowledgement checkboxes (default false; never silently checked). */
  checkboxConsents?: {
    privacyPolicyConsent?: boolean;
    confidentialInfoConsent?: boolean;
    gdprDemographicConsent?: boolean;
    updatedAt?: string;
  };
  /** Optional explicit verified competitive programming ratings (never fabricated if blank). */
  codingProfiles?: {
    codeforcesRating?: string;
    codechefRating?: string;
    leetcodeRating?: string;
  };
  technicalSkills: string[];
  softSkills: string[];
  certifications: string[];
  languages: string[];
  education: EducationItem;
  projects: ProjectItem[];
  experience: ExperienceItem[];
  activeResumeId?: string;
  profileCompletion: number;
  createdAt: string;
  updatedAt: string;
}

export interface ParsedResumeData {
  name?: string;
  email?: string;
  phone?: string;
  education?: Partial<EducationItem>;
  graduationYear?: number;
  skills: string[];
  projects: ProjectItem[];
  experience: ExperienceItem[];
  certifications: string[];
  githubUrl?: string;
  linkedinUrl?: string;
  summary?: string;
  qualityScore: number;
  recommendations: string[];
  parserMode: 'google-gemini-live' | 'fastapi-llm' | 'deterministic-local';
  warnings: string[];
}

export interface ResumeDoc {
  _id: string;
  userId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storageProvider: 's3' | 'local-encrypted';
  storageKey: string;
  extractedText: string;
  parsedData?: ParsedResumeData;
  roleTags: string[];
  targetCategory?: string;
  formatVerified?: boolean;
  isApproved: boolean;
  isPrimary: boolean;
  versionLabel: string;
  createdAt: string;
  updatedAt: string;
}

export type WorkMode = 'remote' | 'hybrid' | 'onsite';
export type EmploymentType =
  | 'full-time'
  | 'internship'
  | 'graduate-trainee'
  | 'entry-level'
  | 'apprenticeship';

export interface JobPreferenceDoc {
  _id: string;
  userId: string;
  targetRoles: string[];
  preferredCities: string[];
  workModes: WorkMode[];
  employmentTypes: EmploymentType[];
  minSalaryLpa?: number;
  preferredIndustries: string[];
  openToRelocation: boolean;
  emailAlerts: boolean;
  deadlineReminders: boolean;
  createdAt: string;
  updatedAt: string;
}

export type JobSourceType =
  | 'greenhouse'
  | 'lever'
  | 'ashby'
  | 'smartrecruiters'
  | 'remotive'
  | 'arbeitnow'
  | 'custom_feed'
  | 'demo_mock';

export interface JobDoc {
  _id: string;
  title: string;
  company: string;
  companyDomain?: string;
  companyLogo?: string;
  verifiedSource?: boolean;
  description: string;
  descriptionHtml?: string;
  requiredSkills: string[];
  preferredSkills: string[];
  location: string;
  city: string;
  state: string;
  country: string;
  workMode: WorkMode;
  employmentType: EmploymentType;
  experienceLevel: 'fresher' | 'internship' | 'entry-level' | 'experienced';
  minExperienceYears: number;
  maxExperienceYears?: number;
  eligibleGraduationYears: number[];
  requiredDegree?: string;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  salaryLabel?: string;
  postedDate: string;
  applicationDeadline?: string;
  sourceId: string;
  sourceName: string;
  sourceType: JobSourceType;
  sourceJobId: string;
  originalUrl: string;
  canonicalUrl?: string;
  applyUrl: string;
  fingerprint: string;
  lastVerifiedAt: string;
  status: 'active' | 'expired' | 'disabled';
  supportsApiSubmission: boolean;
  isDemo: boolean;
  department?: string;
  createdAt: string;
  updatedAt: string;
}

export interface JobSourceDoc {
  _id: string;
  name: string;
  type: JobSourceType;
  boardIdentifier: string;
  endpointUrl?: string;
  enabled: boolean;
  isDemoSource: boolean;
  supportsApiSubmission: boolean;
  rateLimitMs: number;
  notes?: string;
  status: 'healthy' | 'warning' | 'error' | 'disabled';
  lastSyncedAt?: string;
  lastError?: string;
  totalJobsSynced: number;
  createdAt: string;
  updatedAt: string;
}

export interface MatchBreakdown {
  technicalSkills: number; // 0-30
  education: number; // 0-20
  fresherEligibility: number; // 0-20
  roleRelevance: number; // 0-15
  locationWorkMode: number; // 0-10
  otherPreferences: number; // 0-5
}

export interface JobMatchDoc {
  _id: string;
  userId: string;
  jobId: string;
  score: number; // 0-100
  eligible: boolean;
  eligibilityReasons: string[];
  eligibilityFailures: string[];
  breakdown: MatchBreakdown;
  matchingSkills: string[];
  missingSkills: string[];
  explanation: string;
  suggestedImprovements: string[];
  computedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedJobDoc {
  _id: string;
  userId: string;
  jobId: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type ApplicationStatus =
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

export type WorkflowState =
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

export type PendingActionType =
  | 'none'
  | 'otp_required'
  | 'captcha_required'
  | 'manual_review'
  | 'legal_declaration'
  | 'resume_upload_failed'
  | 'session_expired'
  | 'profile_incomplete';

export interface SavedFormState {
  currentStep?: string;
  filledFields?: string[];
  resumeAttached?: boolean;
  resumeFileName?: string;
  coverLetterAttached?: boolean;
  missingFields?: string[];
  savedAt?: string;
}

export type ApplicationMethod =
  | 'review_and_apply'
  | 'authorised_auto'
  | 'browser_extension'
  | 'direct_email'
  | 'external_redirect';

export interface ApplicationDoc {
  _id: string;
  userId: string;
  jobId: string;
  company: string;
  companyDomain?: string;
  companyLogo?: string;
  jobTitle: string;
  location: string;
  sourceName: string;
  applyUrl: string;
  status: ApplicationStatus;
  method: ApplicationMethod;
  resumeId?: string;
  resumeVersion?: string;
  resumeFileName?: string;
  resumeAttachVerified?: boolean;
  confirmationId?: string;
  submittedAt?: string;
  failedAt?: string;
  applicationDate?: string;
  interviewDate?: string;
  assessmentDeadline?: string;
  notes?: string;
  matchScore?: number;
  eligibleAtApply?: boolean;
  coverLetter?: string;
  submissionError?: string;
  attemptCount?: number;
  evidence?: Record<string, unknown>;
  rejectionReasons?: string[];
  needsReviewReason?: string;
  workflowState?: WorkflowState;
  pendingAction?: PendingActionType;
  actionDetectedAt?: string;
  savedFormState?: SavedFormState;
  declarationApproved?: boolean;
  sessionExpired?: boolean;
  quotaDateIst?: string;
  isDemo: boolean;
  statusHistory: Array<{
    status: ApplicationStatus;
    note?: string;
    at: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationAnswerDoc {
  _id: string;
  userId: string;
  applicationId?: string;
  jobId: string;
  question: string;
  answer: string;
  fieldType: 'text' | 'textarea' | 'cover_letter' | 'why_hire' | 'tell_about_yourself';
  source: 'profile' | 'ai_generated' | 'user_edited';
  approved: boolean;
  confidence: 'high' | 'medium' | 'needs_review';
  createdAt: string;
  updatedAt: string;
}

export interface AutomationRuleDoc {
  _id: string;
  userId: string;
  enabled: boolean;
  mode: 'smart_auto_apply' | 'review_only';
  timezone: string;
  discoveryIntervalMinutes: number;
  optInAcceptedAt?: string;
  pausedAt?: string;
  pauseReason?: string;
  minMatchScore: number;
  dailyApplicationLimit: number;
  requireEligible: boolean;
  strictLocationCheck?: boolean;
  pauseOnUnknownQuestions: boolean;
  autoAttachResume: boolean;
  allowedSourceTypes: JobSourceType[];
  autoSubmitAuthorizedOnly: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DailyQuotaDoc {
  _id: string;
  userId: string;
  dateIst: string;
  reservedCount: number;
  succeededCount: number;
  failedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SchedulerRunDoc {
  _id: string;
  trigger: 'interval' | 'bullmq' | 'manual';
  status: 'running' | 'success' | 'partial' | 'failed' | 'skipped_overlap';
  startedAt: string;
  finishedAt?: string;
  durationMs: number;
  sourcesSynced: number;
  jobsInserted: number;
  jobsUpdated: number;
  duplicatesSkipped: number;
  autoApplied: number;
  autoPrepared: number;
  autoFailed: number;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationDoc {
  _id: string;
  userId: string;
  type:
  | 'new_match'
  | 'deadline_reminder'
  | 'assessment_reminder'
  | 'interview_reminder'
  | 'application_update'
  | 'otp_required'
  | 'captcha_required'
  | 'manual_review'
  | 'resume_failed'
  | 'session_expired'
  | 'system';
  title: string;
  message: string;
  link?: string;
  company?: string;
  jobTitle?: string;
  applicationId?: string;
  applicationUrl?: string;
  applicationStatus?: string;
  requiredAction?: string;
  detectedAt?: string;
  dedupeKey?: string;
  read: boolean;
  emailSent: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InterviewDoc {
  _id: string;
  userId: string;
  applicationId?: string;
  jobId?: string;
  company: string;
  role: string;
  scheduledAt?: string;
  roundType: 'online_assessment' | 'technical' | 'hr' | 'managerial' | 'system_design';
  meetingLink?: string;
  checklist: Array<{ item: string; done: boolean }>;
  technicalQuestions: Array<{ question: string; sampleAnswer: string; topic: string }>;
  hrQuestions: Array<{ question: string; sampleAnswer: string }>;
  codingSuggestions: Array<{ title: string; difficulty: string; topic: string }>;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogDoc {
  _id: string;
  userId?: string;
  actorRole?: string;
  action: string;
  resource: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IngestionLogDoc {
  _id: string;
  sourceId: string;
  sourceName: string;
  sourceType: JobSourceType;
  status: 'running' | 'success' | 'partial' | 'failed';
  fetchedCount: number;
  insertedCount: number;
  updatedCount: number;
  duplicateCount: number;
  expiredCount: number;
  errorCount: number;
  durationMs: number;
  errorMessage?: string;
  startedAt: string;
  finishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserIntegrationDoc {
  _id: string;
  userId: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPassEncrypted?: string;
  smtpFrom?: string;
  geminiApiKeyEncrypted?: string;
  geminiModel?: string;
  createdAt: string;
  updatedAt: string;
}
