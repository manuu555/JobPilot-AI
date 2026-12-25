import type { JobSourceDoc } from '../models/types.js';
import type { JobSourceConnector, RawExternalJob } from './types.js';

/**
 * SmartRecruiters Public Postings API Connector
 * Official endpoint: https://api.smartrecruiters.com/v1/companies/{company}/postings
 */
export class SmartRecruitersConnector implements JobSourceConnector {
  readonly type = 'smartrecruiters' as const;

  async fetchJobs(source: JobSourceDoc): Promise<RawExternalJob[]> {
    const company = encodeURIComponent(source.boardIdentifier.trim());
    const url =
      source.endpointUrl?.trim() ||
      `https://api.smartrecruiters.com/v1/companies/${company}/postings?limit=100`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'JobPilotAI/1.0 (+authorized-api)' },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`SmartRecruiters API responded with HTTP ${res.status} for "${company}"`);
      }
      const data = (await res.json()) as { content?: Array<any> };
      const postings = Array.isArray(data.content) ? data.content : [];

      return postings.map((p) => {
        const locParts = [p.location?.city, p.location?.region, p.location?.country].filter(Boolean);
        const origUrl = `https://jobs.smartrecruiters.com/${company}/${p.id}`;
        return {
          sourceJobId: String(p.id),
          title: String(p.name || 'Untitled Position'),
          company: p.company?.name || source.name || source.boardIdentifier,
          description: [
            p.jobAd?.sections?.jobDescription?.text,
            p.jobAd?.sections?.qualifications?.text,
            `${p.department?.label || ''} ${p.experienceLevel?.label || ''}`,
          ]
            .filter(Boolean)
            .join('\n\n'),
          location: locParts.join(', ') || 'India',
          department: p.department?.label,
          workModeHint: p.location?.remote ? 'remote' : undefined,
          postedDate: p.releasedDate || new Date().toISOString(),
          originalUrl: origUrl,
          applyUrl: origUrl,
          supportsApiSubmission: false,
          isDemo: false,
        };
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
