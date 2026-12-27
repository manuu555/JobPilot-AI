import { db } from '../db/database.js';
import { mongooseModels } from '../models/mongooseModels.js';
import { createId } from '../utils/crypto.js';
import type { ApplicationDoc, DailyQuotaDoc } from '../models/types.js';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const DEFAULT_MIN_MATCH_SCORE = 80;
export const DEFAULT_DAILY_LIMIT = 20;
export const DEFAULT_DISCOVERY_INTERVAL_MINUTES = 120;
export const SUCCESSFUL_STATUSES = new Set([
  'applied',
  'assessment',
  'interview',
  'selected',
]);

const userMutexes = new Map<string, Promise<void>>();
const submissionLocks = new Set<string>();

/**
 * Returns the calendar date key (`YYYY-MM-DD`) in `Asia/Kolkata` (or supplied IANA timezone).
 */
export function getCalendarDateKey(date: Date = new Date(), timeZone = DEFAULT_TIMEZONE): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: DEFAULT_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  }
}

export function getIstDateKey(date: Date = new Date()): string {
  return getCalendarDateKey(date, DEFAULT_TIMEZONE);
}

/**
 * Serializes critical sections per candidate within a Node process.
 * Combined with MongoDB conditional atomic updates, this prevents concurrent workers
 * from exceeding the 20/day successful application quota.
 */
async function withUserMutex<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = userMutexes.get(key) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  userMutexes.set(key, prev.then(() => current));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (userMutexes.get(key) === current) {
      userMutexes.delete(key);
    }
  }
}

/**
 * Prevents duplicate concurrent submission attempts for the exact same (userId, jobId).
 */
export async function withSubmissionLock<T>(
  userId: string,
  jobId: string,
  fn: () => Promise<T>
): Promise<{ acquired: false } | { acquired: true; value: T }> {
  const lockKey = `${userId}::${jobId}`;
  if (submissionLocks.has(lockKey)) {
    return { acquired: false };
  }
  submissionLocks.add(lockKey);
  try {
    const value = await fn();
    return { acquired: true, value };
  } finally {
    submissionLocks.delete(lockKey);
  }
}

export function isSubmissionLocked(userId: string, jobId: string): boolean {
  return submissionLocks.has(`${userId}::${jobId}`);
}

async function ensureQuotaDoc(userId: string, dateIst: string): Promise<DailyQuotaDoc> {
  const existing = await db.findOne<DailyQuotaDoc>('daily_quotas', { userId, dateIst });
  if (existing) return existing;

  // Reconcile against actual confirmed applications recorded on this IST calendar day
  const apps = await db.find<ApplicationDoc>('applications', { userId });
  let succeededCount = 0;
  let failedCount = 0;
  for (const a of apps) {
    const appDateKey =
      a.quotaDateIst ||
      (a.submittedAt ? getIstDateKey(new Date(a.submittedAt)) : undefined);
    if (appDateKey === dateIst && SUCCESSFUL_STATUSES.has(a.status)) {
      succeededCount += 1;
    } else if (a.status === 'failed' && a.failedAt && getIstDateKey(new Date(a.failedAt)) === dateIst) {
      failedCount += 1;
    }
  }

  return db.insert<DailyQuotaDoc>('daily_quotas', {
    _id: createId(),
    userId,
    dateIst,
    reservedCount: 0,
    succeededCount,
    failedCount,
  });
}

export interface QuotaSnapshot {
  dateIst: string;
  timezone: string;
  limit: number;
  succeededCount: number;
  reservedCount: number;
  failedCount: number;
  remaining: number;
}

export async function getDailyQuotaSnapshot(
  userId: string,
  limit = DEFAULT_DAILY_LIMIT,
  dateIst = getIstDateKey()
): Promise<QuotaSnapshot> {
  const cappedLimit = Math.max(1, Math.min(DEFAULT_DAILY_LIMIT, Number(limit) || DEFAULT_DAILY_LIMIT));
  const row = await ensureQuotaDoc(userId, dateIst);
  const used = row.succeededCount + row.reservedCount;
  return {
    dateIst,
    timezone: DEFAULT_TIMEZONE,
    limit: cappedLimit,
    succeededCount: row.succeededCount,
    reservedCount: row.reservedCount,
    failedCount: row.failedCount,
    remaining: Math.max(0, cappedLimit - used),
  };
}

/**
 * Atomically reserves 1 daily submission slot for `userId` in `Asia/Kolkata`.
 * Guarantees `succeededCount + reservedCount <= cappedLimit` even under parallel workers.
 */
export async function reserveDailySlot(
  userId: string,
  limit = DEFAULT_DAILY_LIMIT,
  dateIst = getIstDateKey()
): Promise<{ allowed: boolean; snapshot: QuotaSnapshot }> {
  const cappedLimit = Math.max(1, Math.min(DEFAULT_DAILY_LIMIT, Number(limit) || DEFAULT_DAILY_LIMIT));

  return withUserMutex(`${userId}::${dateIst}`, async () => {
    const row = await ensureQuotaDoc(userId, dateIst);

    if (db.mode === 'mongodb') {
      const updated = (await (mongooseModels.daily_quotas as any)
        .findOneAndUpdate(
          {
            userId,
            dateIst,
            $expr: { $lt: [{ $add: ['$succeededCount', '$reservedCount'] }, cappedLimit] },
          },
          { $inc: { reservedCount: 1 } },
          { new: true, lean: true }
        )
        .exec()) as DailyQuotaDoc | null;

      if (!updated) {
        return {
          allowed: false,
          snapshot: {
            dateIst,
            timezone: DEFAULT_TIMEZONE,
            limit: cappedLimit,
            succeededCount: row.succeededCount,
            reservedCount: row.reservedCount,
            failedCount: row.failedCount,
            remaining: Math.max(0, cappedLimit - (row.succeededCount + row.reservedCount)),
          },
        };
      }
      return {
        allowed: true,
        snapshot: {
          dateIst,
          timezone: DEFAULT_TIMEZONE,
          limit: cappedLimit,
          succeededCount: updated.succeededCount,
          reservedCount: updated.reservedCount,
          failedCount: updated.failedCount,
          remaining: Math.max(0, cappedLimit - (updated.succeededCount + updated.reservedCount)),
        },
      };
    }

    if (row.succeededCount + row.reservedCount >= cappedLimit) {
      return {
        allowed: false,
        snapshot: {
          dateIst,
          timezone: DEFAULT_TIMEZONE,
          limit: cappedLimit,
          succeededCount: row.succeededCount,
          reservedCount: row.reservedCount,
          failedCount: row.failedCount,
          remaining: 0,
        },
      };
    }

    const updated = (await db.updateOne<DailyQuotaDoc>(
      'daily_quotas',
      { _id: row._id },
      { reservedCount: row.reservedCount + 1 }
    ))!;

    return {
      allowed: true,
      snapshot: {
        dateIst,
        timezone: DEFAULT_TIMEZONE,
        limit: cappedLimit,
        succeededCount: updated.succeededCount,
        reservedCount: updated.reservedCount,
        failedCount: updated.failedCount,
        remaining: Math.max(0, cappedLimit - (updated.succeededCount + updated.reservedCount)),
      },
    };
  });
}

/**
 * Finalizes a reserved slot:
 *  - `outcome === 'succeeded'`: moves 1 from `reservedCount` -> `succeededCount` (counts toward 20/day).
 *  - `outcome === 'failed'`: releases `reservedCount` and increments `failedCount` (does NOT consume quota).
 *  - `outcome === 'released'`: releases `reservedCount` cleanly (e.g., paused for review / unknown question).
 */
export async function commitDailySlot(
  userId: string,
  outcome: 'succeeded' | 'failed' | 'released',
  dateIst = getIstDateKey()
): Promise<void> {
  await withUserMutex(`${userId}::${dateIst}`, async () => {
    const row = await ensureQuotaDoc(userId, dateIst);

    if (db.mode === 'mongodb') {
      const inc: Record<string, number> = {
        reservedCount: row.reservedCount > 0 ? -1 : 0,
      };
      if (outcome === 'succeeded') inc.succeededCount = 1;
      if (outcome === 'failed') inc.failedCount = 1;
      await (mongooseModels.daily_quotas as any)
        .updateOne({ _id: row._id }, { $inc: inc })
        .exec();
      return;
    }

    await db.updateOne<DailyQuotaDoc>('daily_quotas', { _id: row._id }, {
      reservedCount: Math.max(0, row.reservedCount - 1),
      succeededCount: outcome === 'succeeded' ? row.succeededCount + 1 : row.succeededCount,
      failedCount: outcome === 'failed' ? row.failedCount + 1 : row.failedCount,
    });
  });
}

export function buildDefaultAutomationRule(userId: string) {
  return {
    userId,
    enabled: false,
    mode: 'smart_auto_apply' as const,
    timezone: DEFAULT_TIMEZONE,
    discoveryIntervalMinutes: DEFAULT_DISCOVERY_INTERVAL_MINUTES,
    minMatchScore: DEFAULT_MIN_MATCH_SCORE,
    dailyApplicationLimit: DEFAULT_DAILY_LIMIT,
    requireEligible: true,
    strictLocationCheck: false,
    pauseOnUnknownQuestions: true,
    autoAttachResume: true,
    allowedSourceTypes: [
      'greenhouse',
      'lever',
      'ashby',
      'smartrecruiters',
      'remotive',
      'arbeitnow',
      'custom_feed',
    ] as AutomationRuleSourceType[],
    autoSubmitAuthorizedOnly: true,
  };
}

type AutomationRuleSourceType =
  | 'greenhouse'
  | 'lever'
  | 'ashby'
  | 'smartrecruiters'
  | 'remotive'
  | 'arbeitnow'
  | 'custom_feed';
