import type { JobSourceDoc } from '../models/types.js';
import type { JobSourceConnector, RawExternalJob } from './types.js';

/**
 * Lever Public Postings API Connector
 * Official public endpoint: https://api.lever.co/v0/postings/{company}?mode=json
 */
export class LeverConnector implements JobSourceConnector {
  readonly type = 'lever' as const;

  async fetchJobs(source: JobSourceDoc): Promise<RawExternalJob[]> {
    const company = encodeURIComponent(source.boardIdentifier.trim());
    const url =
      source.endpointUrl?.trim() ||
      `https://api.lever.co/v0/postings/${company}?mode=json`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'JobPilotAI/1.0 (+authorized-api)' },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Lever API responded with HTTP ${res.status} for company "${company}"`);
      }
      const data = await res.json();
      const postings = Array.isArray(data) ? data : [];

      return postings.map((p: any) => ({
        sourceJobId: String(p.id),
        title: String(p.text || 'Untitled Position'),
        company: source.name || source.boardIdentifier,
        description: [p.descriptionPlain || '', ...(p.lists || []).map((l: any) => `${l.text}: ${l.content}`)]
          .filter(Boolean)
          .join('\n\n'),
        descriptionHtml: p.description || undefined,
        location: String(p.categories?.location || 'India'),
        department: p.categories?.team || p.categories?.department,
        workModeHint:
          p.workplaceType === 'remote'
            ? 'remote'
            : p.workplaceType === 'hybrid'
            ? 'hybrid'
            : p.workplaceType === 'onsite'
            ? 'onsite'
            : undefined,
        postedDate: p.createdAt ? new Date(p.createdAt).toISOString() : new Date().toISOString(),
        originalUrl: String(p.hostedUrl || ''),
        applyUrl: String(p.applyUrl || p.hostedUrl || ''),
        supportsApiSubmission: false,
        isDemo: false,
      }));
    } finally {
      clearTimeout(timer);
    }
  }
}
