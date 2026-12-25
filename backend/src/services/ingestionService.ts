import { db } from '../db/database.js';
import { getConnector } from '../connectors/registry.js';
import { isIndiaEligibleLocation, normalizeExternalJob } from '../connectors/normalizer.js';
import { env } from '../config/env.js';
import type {
  CandidateProfileDoc,
  IngestionLogDoc,
  JobDoc,
  JobMatchDoc,
  JobPreferenceDoc,
  JobSourceDoc,
} from '../models/types.js';
import { computeHybridMatch } from './matchingService.js';
import { logger } from '../utils/logger.js';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(source: JobSourceDoc) {
  const connector = getConnector(source.type);
  let lastErr: unknown;
  const maxRetries = Math.max(1, env.ingestionMaxRetries);

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await connector.fetchJobs(source);
    } catch (err) {
      lastErr = err;
      logger.warn(`Ingestion fetch attempt ${attempt}/${maxRetries} failed`, {
        source: source.name,
        err: err instanceof Error ? err.message : String(err),
      });
      if (attempt < maxRetries) {
        await sleep(300 * Math.pow(2, attempt - 1));
      }
    }
  }
  throw lastErr;
}

export async function recomputeMatchesForUser(userId: string): Promise<number> {
  const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
  if (!profile) return 0;
  const prefs = await db.findOne<JobPreferenceDoc>('job_preferences', { userId });
  const activeJobs = await db.find<JobDoc>('jobs', { status: 'active' });

  let count = 0;
  for (const job of activeJobs) {
    const match = computeHybridMatch(profile, prefs, job);
    await db.updateOne<JobMatchDoc>(
      'job_matches',
      { userId, jobId: job._id },
      match,
      { upsert: true }
    );
    count += 1;
  }
  return count;
}

export async function recomputeMatchesForAllUsers(): Promise<number> {
  const profiles = await db.find<CandidateProfileDoc>('candidate_profiles', {});
  let total = 0;
  for (const p of profiles) {
    total += await recomputeMatchesForUser(p.userId);
  }
  return total;
}

export async function ingestSource(sourceId: string): Promise<IngestionLogDoc> {
  const source = await db.findById<JobSourceDoc>('job_sources', sourceId);
  if (!source) {
    throw new Error(`Job source not found: ${sourceId}`);
  }

  const startedAt = new Date().toISOString();
  const startMs = Date.now();
  const log = await db.insert<IngestionLogDoc>('ingestion_logs', {
    sourceId: source._id,
    sourceName: source.name,
    sourceType: source.type,
    status: 'running',
    fetchedCount: 0,
    insertedCount: 0,
    updatedCount: 0,
    duplicateCount: 0,
    expiredCount: 0,
    errorCount: 0,
    durationMs: 0,
    startedAt,
  });

  if (!source.enabled) {
    return (await db.updateOne<IngestionLogDoc>('ingestion_logs', { _id: log._id }, {
      status: 'failed',
      errorMessage: 'Source is disabled',
      durationMs: Date.now() - startMs,
      finishedAt: new Date().toISOString(),
    }))!;
  }

  try {
    if (source.rateLimitMs > 0) {
      await sleep(Math.min(source.rateLimitMs, 1000));
    }

    const rawJobs = await fetchWithRetry(source);
    let insertedCount = 0;
    let updatedCount = 0;
    let duplicateCount = 0;
    let errorCount = 0;
    const seenSourceJobIds = new Set<string>();

    for (const raw of rawJobs) {
      try {
        if (!raw.title || !raw.sourceJobId || !raw.originalUrl) {
          errorCount += 1;
          continue;
        }
        // Strictly enforce India-only jobs for all live sources
        if (!source.isDemoSource && !raw.isDemo && !isIndiaEligibleLocation(raw.location)) {
          continue;
        }
        const normalized = normalizeExternalJob(raw, source);
        seenSourceJobIds.add(normalized.sourceJobId);

        const existingByKey = await db.findOne<JobDoc>('jobs', {
          sourceName: source.name,
          sourceJobId: normalized.sourceJobId,
        });

        if (existingByKey) {
          await db.updateOne<JobDoc>('jobs', { _id: existingByKey._id }, {
            ...normalized,
            status: existingByKey.status === 'disabled' ? 'disabled' : 'active',
          });
          updatedCount += 1;
          continue;
        }

        // Cross-source duplicate check using canonical URL first, then company+title+city fingerprint
        if (normalized.canonicalUrl) {
          const existingByUrl = await db.findOne<JobDoc>('jobs', {
            canonicalUrl: normalized.canonicalUrl,
            status: 'active',
          });
          if (existingByUrl) {
            duplicateCount += 1;
            continue;
          }
        }

        const existingByFp = await db.findOne<JobDoc>('jobs', {
          fingerprint: normalized.fingerprint,
          status: 'active',
        });
        if (existingByFp) {
          duplicateCount += 1;
          continue;
        }

        await db.insert<JobDoc>('jobs', normalized);
        insertedCount += 1;
      } catch (err) {
        errorCount += 1;
        logger.debug('Skipped invalid job record during normalization', { err: String(err) });
      }
    }

    // Mark jobs from this source no longer returned as expired (only for live sources with >=1 fetched record)
    let expiredCount = 0;
    if (rawJobs.length > 0 && !source.isDemoSource) {
      const existingSourceJobs = await db.find<JobDoc>('jobs', {
        sourceId: source._id,
        status: 'active',
      });
      for (const ej of existingSourceJobs) {
        if (!seenSourceJobIds.has(ej.sourceJobId)) {
          await db.updateOne<JobDoc>('jobs', { _id: ej._id }, { status: 'expired' });
          expiredCount += 1;
        }
      }
    }

    const totalForSource = await db.count('jobs', { sourceId: source._id, status: 'active' });
    await db.updateOne<JobSourceDoc>('job_sources', { _id: source._id }, {
      status: errorCount > 0 && insertedCount === 0 && updatedCount === 0 ? 'warning' : 'healthy',
      lastSyncedAt: new Date().toISOString(),
      lastError: undefined,
      totalJobsSynced: totalForSource,
    });

    if (insertedCount > 0 || updatedCount > 0) {
      await recomputeMatchesForAllUsers();
    }

    const updatedLog = await db.updateOne<IngestionLogDoc>('ingestion_logs', { _id: log._id }, {
      status: errorCount > 0 ? 'partial' : 'success',
      fetchedCount: rawJobs.length,
      insertedCount,
      updatedCount,
      duplicateCount,
      expiredCount,
      errorCount,
      durationMs: Date.now() - startMs,
      finishedAt: new Date().toISOString(),
    });
    return updatedLog!;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.updateOne<JobSourceDoc>('job_sources', { _id: source._id }, {
      status: 'error',
      lastSyncedAt: new Date().toISOString(),
      lastError: message,
    });
    const failedLog = await db.updateOne<IngestionLogDoc>('ingestion_logs', { _id: log._id }, {
      status: 'failed',
      errorMessage: message,
      errorCount: 1,
      durationMs: Date.now() - startMs,
      finishedAt: new Date().toISOString(),
    });
    return failedLog!;
  }
}

export async function ingestAllEnabledSources(): Promise<IngestionLogDoc[]> {
  const sources = await db.find<JobSourceDoc>('job_sources', { enabled: true });
  const logs: IngestionLogDoc[] = [];
  for (const s of sources) {
    logs.push(await ingestSource(s._id));
  }
  return logs;
}
