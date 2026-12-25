import type { JobSourceDoc } from '../models/types.js';
import type { JobSourceConnector, RawExternalJob } from './types.js';

/**
 * Arbeitnow Official Public Job Board API
 * Endpoint: https://www.arbeitnow.com/api/job-board-api
 * Free, open public JSON API returning real live tech listings.
 */
export class ArbeitnowConnector implements JobSourceConnector {
  readonly type = 'arbeitnow' as const;

  async fetchJobs(source: JobSourceDoc): Promise<RawExternalJob[]> {
    const url = source.endpointUrl?.trim() || 'https://www.arbeitnow.com/api/job-board-api';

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
        throw new Error(`Arbeitnow API responded with HTTP ${res.status}`);
      }
      const data = (await res.json()) as { data?: Array<any> };
      const rows = Array.isArray(data.data) ? data.data : [];

      // Filter optionally by boardIdentifier keyword if provided (e.g. "engineer")
      const filterKw =
        source.boardIdentifier && source.boardIdentifier !== 'all'
          ? source.boardIdentifier.toLowerCase().trim()
          : '';

      return rows
        .filter((j) => {
          if (!filterKw) return true;
          const hay = `${j.title || ''} ${j.description || ''} ${(j.tags || []).join(' ')}`.toLowerCase();
          return hay.includes(filterKw);
        })
        .slice(0, 40)
        .map((j) => ({
          sourceJobId: String(j.slug || j.url),
          title: String(j.title || 'Engineering Position'),
          company: String(j.company_name || 'Arbeitnow Employer'),
          description: String(j.description || ''),
          descriptionHtml: String(j.description || ''),
          location: String(j.location || (j.remote ? 'Remote' : 'Global')),
          workModeHint: j.remote ? 'remote' : undefined,
          postedDate: j.created_at
            ? new Date(Number(j.created_at) * 1000).toISOString()
            : new Date().toISOString(),
          originalUrl: String(j.url || ''),
          applyUrl: String(j.url || ''),
          requiredSkillsHint: Array.isArray(j.tags) ? j.tags.slice(0, 10) : undefined,
          supportsApiSubmission: false,
          isDemo: false,
        }));
    } finally {
      clearTimeout(timer);
    }
  }
}
