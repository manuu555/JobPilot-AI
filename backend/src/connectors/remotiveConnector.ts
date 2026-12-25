import type { JobSourceDoc } from '../models/types.js';
import type { JobSourceConnector, RawExternalJob } from './types.js';

/**
 * Remotive Official Public Remote Jobs API
 * Endpoint: https://remotive.com/api/remote-jobs?category=software-dev&limit=50
 * Free, authorized public JSON API (no API key or scraping needed).
 */
export class RemotiveConnector implements JobSourceConnector {
  readonly type = 'remotive' as const;

  async fetchJobs(source: JobSourceDoc): Promise<RawExternalJob[]> {
    const category = encodeURIComponent(source.boardIdentifier.trim() || 'software-dev');
    const url =
      source.endpointUrl?.trim() ||
      `https://remotive.com/api/remote-jobs?category=${category}&limit=40`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'JobPilotAI/1.0 (+authorized-public-api)',
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Remotive API responded with HTTP ${res.status}`);
      }
      const data = (await res.json()) as { jobs?: Array<any> };
      const jobs = Array.isArray(data.jobs) ? data.jobs : [];

      return jobs.map((j) => {
        const jobType = String(j.job_type || '').toLowerCase();
        return {
          sourceJobId: String(j.id),
          title: String(j.title || 'Remote Software Role'),
          company: String(j.company_name || 'Remotive Employer'),
          companyLogo: j.company_logo || undefined,
          description: String(j.description || ''),
          descriptionHtml: String(j.description || ''),
          location: String(j.candidate_required_location || 'Remote'),
          workModeHint: 'remote',
          employmentTypeHint: jobType.includes('intern')
            ? 'internship'
            : jobType.includes('full_time')
            ? 'full-time'
            : undefined,
          department: j.category || undefined,
          salaryLabel: j.salary ? String(j.salary) : undefined,
          postedDate: j.publication_date
            ? new Date(j.publication_date).toISOString()
            : new Date().toISOString(),
          originalUrl: String(j.url || ''),
          applyUrl: String(j.url || ''),
          requiredSkillsHint: Array.isArray(j.tags) ? j.tags.slice(0, 10) : undefined,
          supportsApiSubmission: false,
          isDemo: false,
        };
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
