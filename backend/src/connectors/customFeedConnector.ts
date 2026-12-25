import type { JobSourceDoc } from '../models/types.js';
import type { JobSourceConnector, RawExternalJob } from './types.js';

/**
 * Custom Authorized JSON Feed Connector
 * Expects a permitted career feed returning `{ jobs: [...] }` or an array of postings.
 */
export class CustomFeedConnector implements JobSourceConnector {
  readonly type = 'custom_feed' as const;

  async fetchJobs(source: JobSourceDoc): Promise<RawExternalJob[]> {
    if (!source.endpointUrl) {
      throw new Error(
        `Custom feed source "${source.name}" requires endpointUrl pointing to an authorized JSON feed.`
      );
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(source.endpointUrl, {
        headers: { Accept: 'application/json', 'User-Agent': 'JobPilotAI/1.0 (+authorized-feed)' },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Custom feed responded with HTTP ${res.status}`);
      }
      const data = await res.json();
      const rows = Array.isArray(data) ? data : Array.isArray(data.jobs) ? data.jobs : [];
      return rows
        .filter((r: any) => r && r.title && (r.url || r.originalUrl))
        .map((r: any, idx: number) => ({
          sourceJobId: String(r.id || r.sourceJobId || `${source.boardIdentifier}-${idx}`),
          title: String(r.title),
          company: String(r.company || source.name),
          description: String(r.description || ''),
          location: String(r.location || 'India'),
          postedDate: r.postedDate || new Date().toISOString(),
          originalUrl: String(r.originalUrl || r.url),
          applyUrl: String(r.applyUrl || r.originalUrl || r.url),
          requiredSkillsHint: Array.isArray(r.requiredSkills) ? r.requiredSkills : undefined,
          eligibleGraduationYearsHint: Array.isArray(r.eligibleGraduationYears)
            ? r.eligibleGraduationYears
            : undefined,
          requiredDegreeHint: r.requiredDegree,
          supportsApiSubmission: false,
          isDemo: false,
        }));
    } finally {
      clearTimeout(timer);
    }
  }
}
