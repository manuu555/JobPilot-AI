import type { JobSourceDoc } from '../models/types.js';
import type { JobSourceConnector, RawExternalJob } from './types.js';

/**
 * Greenhouse Public Job Board API Connector
 * Official public endpoint: https://boards-api.greenhouse.io/v1/boards/{boardToken}/jobs?content=true
 * No authentication or scraping needed.
 */
export class GreenhouseConnector implements JobSourceConnector {
  readonly type = 'greenhouse' as const;

  async fetchJobs(source: JobSourceDoc): Promise<RawExternalJob[]> {
    const token = encodeURIComponent(source.boardIdentifier.trim());
    const url =
      source.endpointUrl?.trim() ||
      `https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'JobPilotAI/1.0 (+authorized-api)' },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Greenhouse API responded with HTTP ${res.status} for board "${token}"`);
      }
      const data = (await res.json()) as { jobs?: Array<any> };
      const jobs = Array.isArray(data.jobs) ? data.jobs : [];

      return jobs.map((j) => ({
        sourceJobId: String(j.id),
        title: String(j.title || 'Untitled Position'),
        company: source.name || source.boardIdentifier,
        description: String(j.content || ''),
        descriptionHtml: String(j.content || ''),
        location: String(j.location?.name || 'India'),
        department: Array.isArray(j.departments) ? j.departments[0]?.name : undefined,
        postedDate: j.updated_at || j.first_published || new Date().toISOString(),
        originalUrl: String(j.absolute_url || ''),
        applyUrl: String(j.absolute_url || ''),
        supportsApiSubmission: false,
        isDemo: false,
      }));
    } finally {
      clearTimeout(timer);
    }
  }
}
