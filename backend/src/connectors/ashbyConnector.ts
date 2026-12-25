import type { JobSourceDoc } from '../models/types.js';
import type { JobSourceConnector, RawExternalJob } from './types.js';

/**
 * Ashby Public Posting API Connector
 * Official endpoint: https://api.ashbyhq.com/posting-api/job-board/{slug}
 */
export class AshbyConnector implements JobSourceConnector {
  readonly type = 'ashby' as const;

  async fetchJobs(source: JobSourceDoc): Promise<RawExternalJob[]> {
    const slug = encodeURIComponent(source.boardIdentifier.trim());
    const url =
      source.endpointUrl?.trim() ||
      `https://api.ashbyhq.com/posting-api/job-board/${slug}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'JobPilotAI/1.0 (+authorized-api)' },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Ashby API responded with HTTP ${res.status} for board "${slug}"`);
      }
      const data = (await res.json()) as { jobs?: Array<any> };
      const jobs = Array.isArray(data.jobs) ? data.jobs : [];

      return jobs.map((j) => ({
        sourceJobId: String(j.id),
        title: String(j.title || 'Untitled Position'),
        company: source.name || source.boardIdentifier,
        description: String(j.descriptionPlain || j.descriptionHtml || ''),
        descriptionHtml: j.descriptionHtml || undefined,
        location: String(j.location || 'India'),
        department: j.department || j.team,
        workModeHint: j.isRemote ? 'remote' : undefined,
        postedDate: j.publishedAt || new Date().toISOString(),
        originalUrl: String(j.jobUrl || ''),
        applyUrl: String(j.applyUrl || j.jobUrl || ''),
        supportsApiSubmission: false,
        isDemo: false,
      }));
    } finally {
      clearTimeout(timer);
    }
  }
}
