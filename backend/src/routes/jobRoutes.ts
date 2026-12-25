import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/database.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { optionalAuth, requireAuth, type AuthRequest } from '../middleware/auth.js';
import { computeHybridMatch } from '../services/matchingService.js';
import { ingestSource, recomputeMatchesForUser } from '../services/ingestionService.js';
import type {
  CandidateProfileDoc,
  JobDoc,
  JobMatchDoc,
  JobPreferenceDoc,
  JobSourceDoc,
  SavedJobDoc,
} from '../models/types.js';

const router = Router();

interface SearchParams {
  q?: string;
  company?: string;
  skill?: string;
  city?: string;
  workMode?: string;
  employmentType?: string;
  graduationYear?: number;
  degree?: string;
  fresherOnly?: boolean;
  eligibleOnly?: boolean;
  minSalaryLpa?: number;
  postedWithinDays?: number;
  sortBy?: 'recent' | 'match' | 'deadline';
  page: number;
  limit: number;
}

async function executeJobSearch(params: SearchParams, userId?: string) {
  let jobs = await db.find<JobDoc>('jobs', { status: 'active' }, { sort: { postedDate: -1 } });

  if (params.q?.trim()) {
    const q = params.q.toLowerCase().trim();
    jobs = jobs.filter(
      (j) =>
        j.title.toLowerCase().includes(q) ||
        j.company.toLowerCase().includes(q) ||
        j.description.toLowerCase().includes(q) ||
        j.requiredSkills.some((s) => s.toLowerCase().includes(q)) ||
        j.city.toLowerCase().includes(q)
    );
  }
  if (params.company?.trim()) {
    const c = params.company.toLowerCase().trim();
    jobs = jobs.filter((j) => j.company.toLowerCase().includes(c));
  }
  if (params.skill?.trim()) {
    const s = params.skill.toLowerCase().trim();
    jobs = jobs.filter(
      (j) =>
        j.requiredSkills.some((k) => k.toLowerCase().includes(s)) ||
        j.preferredSkills.some((k) => k.toLowerCase().includes(s)) ||
        j.description.toLowerCase().includes(s)
    );
  }
  if (params.city?.trim() && params.city !== 'all') {
    const ct = params.city.toLowerCase().trim();
    jobs = jobs.filter(
      (j) => j.city.toLowerCase().includes(ct) || j.location.toLowerCase().includes(ct)
    );
  }
  if (params.workMode && params.workMode !== 'all') {
    jobs = jobs.filter((j) => j.workMode === params.workMode);
  }
  if (params.employmentType && params.employmentType !== 'all') {
    jobs = jobs.filter((j) => j.employmentType === params.employmentType);
  }
  if (params.graduationYear) {
    jobs = jobs.filter(
      (j) =>
        !j.eligibleGraduationYears?.length ||
        j.eligibleGraduationYears.includes(params.graduationYear!)
    );
  }
  if (params.degree?.trim()) {
    const deg = params.degree.toLowerCase().trim();
    jobs = jobs.filter(
      (j) => !j.requiredDegree || j.requiredDegree.toLowerCase().includes(deg) || j.requiredDegree.toLowerCase().includes('any')
    );
  }
  if (params.fresherOnly) {
    jobs = jobs.filter((j) => j.minExperienceYears <= 1 || j.experienceLevel === 'fresher' || j.experienceLevel === 'internship');
  }
  if (params.minSalaryLpa) {
    jobs = jobs.filter((j) => {
      if (!j.salaryMax && !j.salaryMin) return false;
      const maxLpa = (j.salaryMax || j.salaryMin || 0) / 100000;
      return maxLpa >= params.minSalaryLpa!;
    });
  }
  if (params.postedWithinDays) {
    const cutoff = Date.now() - params.postedWithinDays * 24 * 60 * 60 * 1000;
    jobs = jobs.filter((j) => new Date(j.postedDate).getTime() >= cutoff);
  }

  let matchMap = new Map<string, JobMatchDoc>();
  let savedSet = new Set<string>();
  if (userId) {
    const [matches, saved] = await Promise.all([
      db.find<JobMatchDoc>('job_matches', { userId }),
      db.find<SavedJobDoc>('saved_jobs', { userId }),
    ]);
    matchMap = new Map(matches.map((m) => [m.jobId, m]));
    savedSet = new Set(saved.map((s) => s.jobId));
  }

  let enriched = jobs.map((job) => ({
    ...job,
    match: matchMap.get(job._id) || null,
    isSaved: savedSet.has(job._id),
  }));

  if (params.eligibleOnly && userId) {
    enriched = enriched.filter((e) => e.match?.eligible !== false);
  }

  if (params.sortBy === 'match' && userId) {
    enriched.sort((a, b) => (b.match?.score || 0) - (a.match?.score || 0));
  } else if (params.sortBy === 'deadline') {
    enriched.sort((a, b) => {
      if (!a.applicationDeadline) return 1;
      if (!b.applicationDeadline) return -1;
      return new Date(a.applicationDeadline).getTime() - new Date(b.applicationDeadline).getTime();
    });
  } else {
    enriched.sort((a, b) => new Date(b.postedDate).getTime() - new Date(a.postedDate).getTime());
  }

  const total = enriched.length;
  const page = Math.max(1, params.page);
  const limit = Math.min(50, Math.max(1, params.limit));
  const start = (page - 1) * limit;
  const items = enriched.slice(start, start + limit);

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
    hasOnlyDemoData: jobs.length > 0 && jobs.every((j) => j.isDemo),
  };
}

router.get(
  '/',
  optionalAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const q = req.query;
    const result = await executeJobSearch(
      {
        q: typeof q.q === 'string' ? q.q : undefined,
        company: typeof q.company === 'string' ? q.company : undefined,
        skill: typeof q.skill === 'string' ? q.skill : undefined,
        city: typeof q.city === 'string' ? q.city : undefined,
        workMode: typeof q.workMode === 'string' ? q.workMode : undefined,
        employmentType: typeof q.employmentType === 'string' ? q.employmentType : undefined,
        graduationYear: q.graduationYear ? Number(q.graduationYear) : undefined,
        degree: typeof q.degree === 'string' ? q.degree : undefined,
        fresherOnly: q.fresherOnly === 'true',
        eligibleOnly: q.eligibleOnly === 'true',
        minSalaryLpa: q.minSalaryLpa ? Number(q.minSalaryLpa) : undefined,
        postedWithinDays: q.postedWithinDays ? Number(q.postedWithinDays) : undefined,
        sortBy: (q.sortBy as SearchParams['sortBy']) || 'recent',
        page: Number(q.page || 1),
        limit: Number(q.limit || 12),
      },
      req.user?.id
    );
    res.json(result);
  })
);

router.post(
  '/search',
  optionalAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      q: z.string().optional(),
      company: z.string().optional(),
      skill: z.string().optional(),
      city: z.string().optional(),
      workMode: z.string().optional(),
      employmentType: z.string().optional(),
      graduationYear: z.number().optional(),
      degree: z.string().optional(),
      fresherOnly: z.boolean().optional(),
      eligibleOnly: z.boolean().optional(),
      minSalaryLpa: z.number().optional(),
      postedWithinDays: z.number().optional(),
      sortBy: z.enum(['recent', 'match', 'deadline']).optional(),
      page: z.number().int().min(1).default(1),
      limit: z.number().int().min(1).max(50).default(12),
    });
    const body = schema.parse(req.body || {});
    const result = await executeJobSearch(body, req.user?.id);
    res.json(result);
  })
);

router.get(
  '/matches',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const minScore = Number(req.query.minScore || 0);
    const eligibleOnly = req.query.eligibleOnly === 'true';

    const [matches, activeJobs] = await Promise.all([
      db.find<JobMatchDoc>('job_matches', { userId }, { sort: { score: -1 } }),
      db.find<JobDoc>('jobs', { status: 'active' }),
    ]);
    const jobMap = new Map(activeJobs.map((j) => [j._id, j]));
    const items = matches
      .filter((m) => jobMap.has(m.jobId) && m.score >= minScore && (!eligibleOnly || m.eligible))
      .map((m) => ({ job: jobMap.get(m.jobId)!, match: m }));

    res.json({ items, total: items.length });
  })
);

router.post(
  '/recompute-matches',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const updatedCount = await recomputeMatchesForUser(req.user!.id);
    res.json({ ok: true, updatedCount });
  })
);

router.post(
  '/sync-live',
  requireAuth,
  asyncHandler(async (_req: AuthRequest, res) => {
    const sources = await db.find<JobSourceDoc>('job_sources', {
      enabled: true,
      isDemoSource: false,
    });
    const logs = [];
    // Controlled batches of 4 for fast, polite API syncing
    for (let i = 0; i < sources.length; i += 4) {
      const batch = sources.slice(i, i + 4);
      const batchLogs = await Promise.all(batch.map((s) => ingestSource(s._id)));
      logs.push(...batchLogs);
    }
    const inserted = logs.reduce((acc, l) => acc + l.insertedCount, 0);
    const updated = logs.reduce((acc, l) => acc + l.updatedCount, 0);
    const failed = logs.filter((l) => l.status === 'failed').length;
    res.json({
      ok: true,
      sourcesSynced: sources.length,
      insertedCount: inserted,
      updatedCount: updated,
      failedCount: failed,
      logs,
    });
  })
);

router.get(
  '/saved',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const saved = await db.find<SavedJobDoc>('saved_jobs', { userId }, { sort: { createdAt: -1 } });
    const items = await Promise.all(
      saved.map(async (s) => ({
        saved: s,
        job: await db.findById<JobDoc>('jobs', s.jobId),
        match: await db.findOne<JobMatchDoc>('job_matches', { userId, jobId: s.jobId }),
      }))
    );
    res.json({ items: items.filter((i) => Boolean(i.job)) });
  })
);

router.post(
  '/saved',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const { jobId, notes } = z
      .object({ jobId: z.string().min(1), notes: z.string().max(500).optional() })
      .parse(req.body);
    const job = await db.findById<JobDoc>('jobs', jobId);
    if (!job) throw new AppError(404, 'Job not found.');
    const saved = await db.updateOne<SavedJobDoc>(
      'saved_jobs',
      { userId: req.user!.id, jobId },
      { userId: req.user!.id, jobId, notes },
      { upsert: true }
    );
    res.status(201).json({ saved });
  })
);

router.delete(
  '/saved/:id',
  requireAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const id = String(req.params.id);
    const deletedBySavedId = await db.deleteOne('saved_jobs', { _id: id, userId: req.user!.id });
    if (!deletedBySavedId) {
      await db.deleteOne('saved_jobs', { jobId: id, userId: req.user!.id });
    }
    res.json({ ok: true });
  })
);

router.get(
  '/:id',
  optionalAuth,
  asyncHandler(async (req: AuthRequest, res) => {
    const job = await db.findById<JobDoc>('jobs', String(req.params.id));
    if (!job) throw new AppError(404, 'Job not found.');

    let match: JobMatchDoc | null = null;
    let isSaved = false;
    if (req.user) {
      match = await db.findOne<JobMatchDoc>('job_matches', {
        userId: req.user.id,
        jobId: job._id,
      });
      if (!match) {
        const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', {
          userId: req.user.id,
        });
        if (profile) {
          const prefs = await db.findOne<JobPreferenceDoc>('job_preferences', {
            userId: req.user.id,
          });
          const computed = computeHybridMatch(profile, prefs, job);
          match = await db.updateOne<JobMatchDoc>(
            'job_matches',
            { userId: req.user.id, jobId: job._id },
            computed,
            { upsert: true }
          );
        }
      }
      isSaved = Boolean(await db.findOne('saved_jobs', { userId: req.user.id, jobId: job._id }));
    }

    res.json({ job, match, isSaved });
  })
);

export default router;
