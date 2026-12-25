import type {
  EmploymentType,
  JobSourceDoc,
  JobSourceType,
  WorkMode,
} from '../models/types.js';

export interface RawExternalJob {
  sourceJobId: string;
  title: string;
  company: string;
  companyLogo?: string;
  description: string;
  descriptionHtml?: string;
  location: string;
  workModeHint?: WorkMode;
  employmentTypeHint?: EmploymentType;
  department?: string;
  postedDate?: string;
  applicationDeadline?: string;
  originalUrl: string;
  applyUrl?: string;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  salaryLabel?: string;
  requiredSkillsHint?: string[];
  preferredSkillsHint?: string[];
  eligibleGraduationYearsHint?: number[];
  requiredDegreeHint?: string;
  minExperienceYearsHint?: number;
  supportsApiSubmission?: boolean;
  isDemo?: boolean;
}

export interface JobSourceConnector {
  readonly type: JobSourceType;
  fetchJobs(source: JobSourceDoc): Promise<RawExternalJob[]>;
}
