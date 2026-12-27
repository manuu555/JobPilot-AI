import mongoose, { Schema } from 'mongoose';

const opts = { timestamps: true, versionKey: false as const };

const UserSchema = new Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['candidate', 'admin'], default: 'candidate', index: true },
    emailVerified: { type: Boolean, default: false },
    verificationToken: String,
    resetPasswordToken: String,
    resetPasswordExpiresAt: String,
    googleId: String,
    consentAcceptedAt: String,
    dataRetentionDays: { type: Number, default: 365 },
    isActive: { type: Boolean, default: true },
    onboardingCompleted: { type: Boolean, default: false },
    lastLoginAt: String,
  },
  { ...opts, collection: 'users' }
);

const CandidateProfileSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, unique: true, index: true },
    fullName: { type: String, required: true },
    email: { type: String, required: true },
    phone: { type: String, default: '' },
    city: { type: String, default: '' },
    state: { type: String, default: '' },
    country: { type: String, default: 'India' },
    homeAddress: String,
    headline: String,
    summary: String,
    githubUrl: String,
    linkedinUrl: String,
    portfolioUrl: String,
    currentCompany: String,
    currentCtcLpa: Number,
    expectedCtcLpa: Number,
    noticePeriodDays: Number,
    eeoPreferences: {
      gender: String,
      hispanicLatino: String,
      veteranStatus: String,
      disabilityStatus: String,
      raceEthnicity: String,
    },
    workDeclarations: {
      hasEmploymentRestrictions: { type: String, enum: ['Yes', 'No', ''] },
      authorizedToWorkInIndia: { type: String, enum: ['Yes', 'No', ''] },
      requiresVisaSponsorship: { type: String, enum: ['Yes', 'No', ''] },
      governmentProcurementHistory: { type: String, enum: ['Yes', 'No', ''] },
    },
    checkboxConsents: {
      privacyPolicyConsent: { type: Boolean, default: false },
      confidentialInfoConsent: { type: Boolean, default: false },
      gdprDemographicConsent: { type: Boolean, default: false },
      updatedAt: String,
    },
    codingProfiles: {
      codeforcesRating: String,
      codechefRating: String,
      leetcodeRating: String,
    },
    technicalSkills: { type: [String], default: [] },
    softSkills: { type: [String], default: [] },
    certifications: { type: [String], default: [] },
    languages: { type: [String], default: [] },
    education: {
      college: { type: String, default: '' },
      university: { type: String, default: '' },
      degree: { type: String, default: '' },
      branch: { type: String, default: '' },
      graduationYear: { type: Number, default: 2026 },
      cgpa: Number,
      percentage: Number,
      backlogs: { type: Number, default: 0 },
    },
    projects: { type: [Schema.Types.Mixed], default: [] },
    experience: { type: [Schema.Types.Mixed], default: [] },
    activeResumeId: String,
    profileCompletion: { type: Number, default: 0 },
  },
  { ...opts, collection: 'candidate_profiles' }
);

const ResumeSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    storageProvider: { type: String, enum: ['s3', 'local-encrypted'], required: true },
    storageKey: { type: String, required: true },
    extractedText: { type: String, default: '' },
    parsedData: { type: Schema.Types.Mixed },
    roleTags: { type: [String], default: [] },
    targetCategory: String,
    formatVerified: { type: Boolean, default: true },
    isApproved: { type: Boolean, default: false },
    isPrimary: { type: Boolean, default: false },
    versionLabel: { type: String, default: 'v1' },
  },
  { ...opts, collection: 'resumes' }
);

const JobPreferenceSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, unique: true, index: true },
    targetRoles: { type: [String], default: [] },
    preferredCities: { type: [String], default: [] },
    workModes: { type: [String], default: ['remote', 'hybrid', 'onsite'] },
    employmentTypes: { type: [String], default: ['full-time', 'internship'] },
    minSalaryLpa: Number,
    preferredIndustries: { type: [String], default: [] },
    openToRelocation: { type: Boolean, default: true },
    emailAlerts: { type: Boolean, default: true },
    deadlineReminders: { type: Boolean, default: true },
  },
  { ...opts, collection: 'job_preferences' }
);

const JobSchema = new Schema(
  {
    _id: { type: String, required: true },
    title: { type: String, required: true, index: true },
    company: { type: String, required: true, index: true },
    companyDomain: String,
    companyLogo: String,
    verifiedSource: { type: Boolean, default: true },
    description: { type: String, required: true },
    descriptionHtml: String,
    requiredSkills: { type: [String], default: [] },
    preferredSkills: { type: [String], default: [] },
    location: { type: String, required: true },
    city: { type: String, default: 'India', index: true },
    state: { type: String, default: '' },
    country: { type: String, default: 'India' },
    workMode: { type: String, enum: ['remote', 'hybrid', 'onsite'], default: 'hybrid', index: true },
    employmentType: { type: String, default: 'full-time', index: true },
    experienceLevel: { type: String, default: 'fresher', index: true },
    minExperienceYears: { type: Number, default: 0 },
    maxExperienceYears: Number,
    eligibleGraduationYears: { type: [Number], default: [] },
    requiredDegree: String,
    salaryMin: Number,
    salaryMax: Number,
    salaryCurrency: { type: String, default: 'INR' },
    salaryLabel: String,
    postedDate: { type: String, required: true, index: true },
    applicationDeadline: String,
    sourceId: { type: String, required: true, index: true },
    sourceName: { type: String, required: true },
    sourceType: { type: String, required: true },
    sourceJobId: { type: String, required: true },
    originalUrl: { type: String, required: true },
    canonicalUrl: { type: String, index: true },
    applyUrl: { type: String, required: true },
    fingerprint: { type: String, required: true, index: true },
    lastVerifiedAt: { type: String, required: true },
    status: { type: String, enum: ['active', 'expired', 'disabled'], default: 'active', index: true },
    supportsApiSubmission: { type: Boolean, default: false },
    isDemo: { type: Boolean, default: false },
    department: String,
  },
  { ...opts, collection: 'jobs' }
);
JobSchema.index({ sourceName: 1, sourceJobId: 1 }, { unique: true });
JobSchema.index({ status: 1, postedDate: -1 });
JobSchema.index({ city: 1, workMode: 1, employmentType: 1 });

const JobSourceSchema = new Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    type: { type: String, required: true },
    boardIdentifier: { type: String, required: true },
    endpointUrl: String,
    enabled: { type: Boolean, default: true },
    isDemoSource: { type: Boolean, default: false },
    supportsApiSubmission: { type: Boolean, default: false },
    rateLimitMs: { type: Number, default: 500 },
    notes: String,
    status: { type: String, default: 'healthy' },
    lastSyncedAt: String,
    lastError: String,
    totalJobsSynced: { type: Number, default: 0 },
  },
  { ...opts, collection: 'job_sources' }
);

const JobMatchSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    jobId: { type: String, required: true, index: true },
    score: { type: Number, required: true, index: true },
    eligible: { type: Boolean, required: true },
    eligibilityReasons: { type: [String], default: [] },
    eligibilityFailures: { type: [String], default: [] },
    breakdown: { type: Schema.Types.Mixed, required: true },
    matchingSkills: { type: [String], default: [] },
    missingSkills: { type: [String], default: [] },
    explanation: { type: String, default: '' },
    suggestedImprovements: { type: [String], default: [] },
    computedAt: { type: String, required: true },
  },
  { ...opts, collection: 'job_matches' }
);
JobMatchSchema.index({ userId: 1, jobId: 1 }, { unique: true });
JobMatchSchema.index({ userId: 1, score: -1 });

const SavedJobSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    jobId: { type: String, required: true, index: true },
    notes: String,
  },
  { ...opts, collection: 'saved_jobs' }
);
SavedJobSchema.index({ userId: 1, jobId: 1 }, { unique: true });

const ApplicationSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    jobId: { type: String, required: true, index: true },
    company: { type: String, required: true },
    companyDomain: String,
    companyLogo: String,
    jobTitle: { type: String, required: true },
    location: { type: String, default: '' },
    sourceName: { type: String, default: '' },
    applyUrl: { type: String, default: '' },
    status: { type: String, required: true, default: 'ready_to_apply', index: true },
    method: { type: String, default: 'review_and_apply' },
    resumeId: String,
    resumeVersion: String,
    resumeFileName: String,
    resumeAttachVerified: { type: Boolean, default: false },
    confirmationId: String,
    submittedAt: String,
    failedAt: String,
    applicationDate: String,
    interviewDate: String,
    assessmentDeadline: String,
    notes: String,
    matchScore: Number,
    eligibleAtApply: Boolean,
    coverLetter: String,
    submissionError: String,
    attemptCount: { type: Number, default: 0 },
    evidence: { type: Schema.Types.Mixed },
    rejectionReasons: { type: [String], default: [] },
    needsReviewReason: String,
    workflowState: { type: String, index: true },
    pendingAction: { type: String, default: 'none', index: true },
    actionDetectedAt: String,
    savedFormState: { type: Schema.Types.Mixed },
    declarationApproved: { type: Boolean, default: false },
    sessionExpired: { type: Boolean, default: false },
    quotaDateIst: { type: String, index: true },
    isDemo: { type: Boolean, default: false },
    statusHistory: { type: [Schema.Types.Mixed], default: [] },
  },
  { ...opts, collection: 'applications' }
);
ApplicationSchema.index({ userId: 1, jobId: 1 }, { unique: true });

const ApplicationAnswerSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    applicationId: String,
    jobId: { type: String, required: true, index: true },
    question: { type: String, required: true },
    answer: { type: String, required: true },
    fieldType: { type: String, default: 'textarea' },
    source: { type: String, default: 'ai_generated' },
    approved: { type: Boolean, default: false },
    confidence: { type: String, default: 'needs_review' },
  },
  { ...opts, collection: 'application_answers' }
);

const AutomationRuleSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, unique: true, index: true },
    enabled: { type: Boolean, default: false },
    mode: { type: String, enum: ['smart_auto_apply', 'review_only'], default: 'smart_auto_apply' },
    timezone: { type: String, default: 'Asia/Kolkata' },
    discoveryIntervalMinutes: { type: Number, default: 120 },
    optInAcceptedAt: String,
    pausedAt: String,
    pauseReason: String,
    minMatchScore: { type: Number, default: 80 },
    dailyApplicationLimit: { type: Number, default: 20 },
    requireEligible: { type: Boolean, default: true },
    strictLocationCheck: { type: Boolean, default: false },
    pauseOnUnknownQuestions: { type: Boolean, default: true },
    autoAttachResume: { type: Boolean, default: true },
    allowedSourceTypes: {
      type: [String],
      default: ['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'remotive', 'arbeitnow', 'custom_feed'],
    },
    autoSubmitAuthorizedOnly: { type: Boolean, default: true },
  },
  { ...opts, collection: 'automation_rules' }
);

const DailyQuotaSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    dateIst: { type: String, required: true, index: true },
    reservedCount: { type: Number, default: 0 },
    succeededCount: { type: Number, default: 0 },
    failedCount: { type: Number, default: 0 },
  },
  { ...opts, collection: 'daily_quotas' }
);
DailyQuotaSchema.index({ userId: 1, dateIst: 1 }, { unique: true });

const SchedulerRunSchema = new Schema(
  {
    _id: { type: String, required: true },
    trigger: { type: String, enum: ['interval', 'bullmq', 'manual'], required: true },
    status: {
      type: String,
      enum: ['running', 'success', 'partial', 'failed', 'skipped_overlap'],
      required: true,
    },
    startedAt: { type: String, required: true, index: true },
    finishedAt: String,
    durationMs: { type: Number, default: 0 },
    sourcesSynced: { type: Number, default: 0 },
    jobsInserted: { type: Number, default: 0 },
    jobsUpdated: { type: Number, default: 0 },
    duplicatesSkipped: { type: Number, default: 0 },
    autoApplied: { type: Number, default: 0 },
    autoPrepared: { type: Number, default: 0 },
    autoFailed: { type: Number, default: 0 },
    errorMessage: String,
  },
  { ...opts, collection: 'scheduler_runs' }
);

const NotificationSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    link: String,
    company: String,
    jobTitle: String,
    applicationId: String,
    applicationUrl: String,
    applicationStatus: String,
    requiredAction: String,
    detectedAt: String,
    dedupeKey: { type: String, index: true },
    read: { type: Boolean, default: false, index: true },
    emailSent: { type: Boolean, default: false },
  },
  { ...opts, collection: 'notifications' }
);

const InterviewSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    applicationId: String,
    jobId: String,
    company: { type: String, required: true },
    role: { type: String, required: true },
    scheduledAt: String,
    roundType: { type: String, default: 'technical' },
    meetingLink: String,
    checklist: { type: [Schema.Types.Mixed], default: [] },
    technicalQuestions: { type: [Schema.Types.Mixed], default: [] },
    hrQuestions: { type: [Schema.Types.Mixed], default: [] },
    codingSuggestions: { type: [Schema.Types.Mixed], default: [] },
    notes: String,
  },
  { ...opts, collection: 'interviews' }
);

const AuditLogSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: String,
    actorRole: String,
    action: { type: String, required: true, index: true },
    resource: { type: String, required: true },
    resourceId: String,
    metadata: Schema.Types.Mixed,
    ip: String,
  },
  { ...opts, collection: 'audit_logs' }
);

const IngestionLogSchema = new Schema(
  {
    _id: { type: String, required: true },
    sourceId: { type: String, required: true, index: true },
    sourceName: { type: String, required: true },
    sourceType: { type: String, required: true },
    status: { type: String, required: true },
    fetchedCount: { type: Number, default: 0 },
    insertedCount: { type: Number, default: 0 },
    updatedCount: { type: Number, default: 0 },
    duplicateCount: { type: Number, default: 0 },
    expiredCount: { type: Number, default: 0 },
    errorCount: { type: Number, default: 0 },
    durationMs: { type: Number, default: 0 },
    errorMessage: String,
    startedAt: { type: String, required: true },
    finishedAt: String,
  },
  { ...opts, collection: 'ingestion_logs' }
);

const UserIntegrationSchema = new Schema(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, unique: true, index: true },
    smtpHost: String,
    smtpPort: Number,
    smtpUser: String,
    smtpPassEncrypted: String,
    smtpFrom: String,
    geminiApiKeyEncrypted: String,
    geminiModel: String,
  },
  { ...opts, collection: 'user_integrations' }
);

export const mongooseModels = {
  users: mongoose.models.User || mongoose.model('User', UserSchema),
  candidate_profiles:
    mongoose.models.CandidateProfile || mongoose.model('CandidateProfile', CandidateProfileSchema),
  resumes: mongoose.models.Resume || mongoose.model('Resume', ResumeSchema),
  job_preferences:
    mongoose.models.JobPreference || mongoose.model('JobPreference', JobPreferenceSchema),
  jobs: mongoose.models.Job || mongoose.model('Job', JobSchema),
  job_sources: mongoose.models.JobSource || mongoose.model('JobSource', JobSourceSchema),
  job_matches: mongoose.models.JobMatch || mongoose.model('JobMatch', JobMatchSchema),
  saved_jobs: mongoose.models.SavedJob || mongoose.model('SavedJob', SavedJobSchema),
  applications: mongoose.models.Application || mongoose.model('Application', ApplicationSchema),
  application_answers:
    mongoose.models.ApplicationAnswer ||
    mongoose.model('ApplicationAnswer', ApplicationAnswerSchema),
  automation_rules:
    mongoose.models.AutomationRule || mongoose.model('AutomationRule', AutomationRuleSchema),
  notifications: mongoose.models.Notification || mongoose.model('Notification', NotificationSchema),
  interviews: mongoose.models.Interview || mongoose.model('Interview', InterviewSchema),
  audit_logs: mongoose.models.AuditLog || mongoose.model('AuditLog', AuditLogSchema),
  ingestion_logs: mongoose.models.IngestionLog || mongoose.model('IngestionLog', IngestionLogSchema),
  user_integrations:
    mongoose.models.UserIntegration || mongoose.model('UserIntegration', UserIntegrationSchema),
  daily_quotas: mongoose.models.DailyQuota || mongoose.model('DailyQuota', DailyQuotaSchema),
  scheduler_runs: mongoose.models.SchedulerRun || mongoose.model('SchedulerRun', SchedulerRunSchema),
};

export type CollectionName = keyof typeof mongooseModels;
