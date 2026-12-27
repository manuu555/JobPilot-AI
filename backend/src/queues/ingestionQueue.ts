import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { db } from '../db/database.js';
import { env } from '../config/env.js';
import { ingestAllEnabledSources, ingestSource } from '../services/ingestionService.js';
import { runScheduledAutoPilotForAllUsers } from '../services/autopilotService.js';
import { DEFAULT_DISCOVERY_INTERVAL_MINUTES } from '../services/quotaService.js';
import type { SchedulerRunDoc } from '../models/types.js';
import { logger } from '../utils/logger.js';

let queueMode: 'bullmq-redis' | 'in-process-scheduler' = 'in-process-scheduler';
let ingestionQueue: Queue | null = null;
let ingestionWorker: Worker | null = null;
let localTimer: NodeJS.Timeout | null = null;
let isCycleRunning = false;
let lastRunAt: string | null = null;
let nextRunAt: string | null = null;
let intervalMinutes = Math.max(30, env.ingestionCronMinutes || DEFAULT_DISCOVERY_INTERVAL_MINUTES);

export function getQueueMode() {
  return queueMode;
}

/**
 * Dynamically updates the live discovery + Smart Auto-Apply timer (e.g., every 120 min / 2 hours)
 * so changes made in Auto-Apply settings immediately match the displayed status & next run.
 */
export async function rescheduleDiscoveryInterval(newMinutes: number) {
  const safeMinutes = Math.max(30, Math.min(1440, Math.round(Number(newMinutes) || DEFAULT_DISCOVERY_INTERVAL_MINUTES)));
  intervalMinutes = safeMinutes;
  const intervalMs = intervalMinutes * 60 * 1000;
  nextRunAt = new Date(Date.now() + intervalMs).toISOString();

  if (env.isTest) {
    return { intervalMinutes, nextRunAt, mode: queueMode };
  }

  if (ingestionQueue) {
    try {
      const repeatable = await ingestionQueue.getRepeatableJobs();
      for (const r of repeatable) {
        if (r.name === 'ingest-and-auto-apply') {
          await ingestionQueue.removeRepeatableByKey(r.key);
        }
      }
      await ingestionQueue.add(
        'ingest-and-auto-apply',
        {},
        {
          jobId: 'jobpilot-scheduled-cycle',
          repeat: { every: intervalMs },
          removeOnComplete: 20,
          removeOnFail: 20,
        }
      );
      logger.info('Rescheduled BullMQ discovery & Auto-Apply cycle', { intervalMinutes, nextRunAt });
      return { intervalMinutes, nextRunAt, mode: queueMode };
    } catch (err) {
      logger.warn('Failed to reschedule BullMQ job; updating local nextRunAt only', { err: String(err) });
    }
  }

  if (localTimer) clearInterval(localTimer);
  localTimer = setInterval(() => {
    runDiscoveryAndAutoApplyCycle('interval').catch((err) => {
      logger.error('Scheduled in-process discovery/auto-apply error', { err: String(err) });
    });
  }, intervalMs);
  localTimer.unref();
  logger.info('Rescheduled in-process discovery & Auto-Apply cycle', { intervalMinutes, nextRunAt });
  return { intervalMinutes, nextRunAt, mode: queueMode };
}

export async function getSchedulerStatus() {
  const recentRuns = await db.find<SchedulerRunDoc>(
    'scheduler_runs',
    {},
    { sort: { startedAt: -1 }, limit: 15 }
  );
  return {
    mode: queueMode,
    running: isCycleRunning,
    intervalMinutes,
    lastRunAt: lastRunAt || recentRuns[0]?.startedAt || null,
    nextRunAt,
    recentRuns,
  };
}

/**
 * Runs a single idempotent discovery + Smart Auto-Apply cycle with an overlap mutex.
 * Prevents competing scheduler cycles from overlapping on the same server instance.
 */
export async function runDiscoveryAndAutoApplyCycle(
  trigger: 'interval' | 'bullmq' | 'manual',
  deps?: {
    ingestFn?: () => Promise<Array<{ insertedCount?: number; updatedCount?: number; duplicateCount?: number }>>;
    autoPilotFn?: () => Promise<{ autoApplied: number; autoPrepared: number; autoFailed: number }>;
  }
): Promise<SchedulerRunDoc> {
  const startedAt = new Date().toISOString();
  const startMs = Date.now();

  if (isCycleRunning) {
    logger.info('Skipping overlapping discovery/auto-apply cycle', { trigger });
    return db.insert<SchedulerRunDoc>('scheduler_runs', {
      trigger,
      status: 'skipped_overlap',
      startedAt,
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - startMs,
      sourcesSynced: 0,
      jobsInserted: 0,
      jobsUpdated: 0,
      duplicatesSkipped: 0,
      autoApplied: 0,
      autoPrepared: 0,
      autoFailed: 0,
      errorMessage: 'Previous cycle is still running; skipped to prevent overlap.',
    });
  }

  isCycleRunning = true;
  lastRunAt = startedAt;
  const runLog = await db.insert<SchedulerRunDoc>('scheduler_runs', {
    trigger,
    status: 'running',
    startedAt,
    durationMs: 0,
    sourcesSynced: 0,
    jobsInserted: 0,
    jobsUpdated: 0,
    duplicatesSkipped: 0,
    autoApplied: 0,
    autoPrepared: 0,
    autoFailed: 0,
  });

  try {
    const ingestLogs = deps?.ingestFn
      ? await deps.ingestFn()
      : await ingestAllEnabledSources();

    const jobsInserted = ingestLogs.reduce((acc, l) => acc + (l.insertedCount || 0), 0);
    const jobsUpdated = ingestLogs.reduce((acc, l) => acc + (l.updatedCount || 0), 0);
    const duplicatesSkipped = ingestLogs.reduce((acc, l) => acc + (l.duplicateCount || 0), 0);

    const autoStats = deps?.autoPilotFn
      ? await deps.autoPilotFn()
      : await runScheduledAutoPilotForAllUsers();

    nextRunAt = new Date(Date.now() + intervalMinutes * 60 * 1000).toISOString();

    const finished = (await db.updateOne<SchedulerRunDoc>('scheduler_runs', { _id: runLog._id }, {
      status: autoStats.autoFailed > 0 ? 'partial' : 'success',
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - startMs,
      sourcesSynced: ingestLogs.length,
      jobsInserted,
      jobsUpdated,
      duplicatesSkipped,
      autoApplied: autoStats.autoApplied,
      autoPrepared: autoStats.autoPrepared,
      autoFailed: autoStats.autoFailed,
    }))!;
    return finished;
  } catch (err) {
    nextRunAt = new Date(Date.now() + intervalMinutes * 60 * 1000).toISOString();
    const msg = err instanceof Error ? err.message : String(err);
    logger.error('Discovery/Auto-Apply cycle failed', { trigger, err: msg });
    return (await db.updateOne<SchedulerRunDoc>('scheduler_runs', { _id: runLog._id }, {
      status: 'failed',
      finishedAt: new Date().toISOString(),
      durationMs: Date.now() - startMs,
      errorMessage: msg,
    }))!;
  } finally {
    isCycleRunning = false;
  }
}

export async function startIngestionQueue() {
  if (env.isTest) return;

  intervalMinutes = Math.max(30, env.ingestionCronMinutes || DEFAULT_DISCOVERY_INTERVAL_MINUTES);
  const intervalMs = intervalMinutes * 60 * 1000;
  nextRunAt = new Date(Date.now() + intervalMs).toISOString();

  if (env.redisUrl) {
    try {
      const connection = new Redis(env.redisUrl, { maxRetriesPerRequest: null, lazyConnect: true });
      await connection.connect();

      ingestionQueue = new Queue('jobpilot-ingestion', { connection });
      ingestionWorker = new Worker(
        'jobpilot-ingestion',
        async (job) => {
          if (job.name === 'ingest-source' && job.data?.sourceId) {
            return ingestSource(job.data.sourceId);
          }
          return runDiscoveryAndAutoApplyCycle('bullmq');
        },
        { connection, concurrency: 1 }
      );

      ingestionWorker.on('failed', (job, err) => {
        logger.error('BullMQ ingestion job failed', { jobId: job?.id, err: err.message });
      });

      await ingestionQueue.add(
        'ingest-and-auto-apply',
        {},
        {
          jobId: 'jobpilot-scheduled-cycle',
          repeat: { every: intervalMs },
          removeOnComplete: 20,
          removeOnFail: 20,
        }
      );

      queueMode = 'bullmq-redis';
      logger.info('Unified discovery & Smart Auto-Apply queue running via BullMQ + Redis', {
        intervalMinutes,
      });
      return;
    } catch (err) {
      logger.warn('Redis unavailable; using single-flight in-process 30-min scheduler', {
        err: String(err),
      });
    }
  }

  queueMode = 'in-process-scheduler';
  if (localTimer) clearInterval(localTimer);
  localTimer = setInterval(() => {
    runDiscoveryAndAutoApplyCycle('interval').catch((err) => {
      logger.error('Scheduled in-process discovery/auto-apply error', { err: String(err) });
    });
  }, intervalMs);
  localTimer.unref();
  logger.info('Unified single-flight discovery & Smart Auto-Apply scheduler active', {
    intervalMinutes,
    nextRunAt,
  });
}

export async function enqueueSourceIngestion(sourceId: string) {
  if (ingestionQueue) {
    await ingestionQueue.add(
      'ingest-source',
      { sourceId },
      { attempts: env.ingestionMaxRetries, backoff: { type: 'exponential', delay: 2000 } }
    );
    return { queued: true, mode: queueMode };
  }
  const log = await ingestSource(sourceId);
  return { queued: false, mode: queueMode, log };
}

export async function stopIngestionQueue() {
  if (localTimer) {
    clearInterval(localTimer);
    localTimer = null;
  }
  if (ingestionWorker) {
    await ingestionWorker.close();
    ingestionWorker = null;
  }
  if (ingestionQueue) {
    await ingestionQueue.close();
    ingestionQueue = null;
  }
}
