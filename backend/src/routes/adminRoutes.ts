import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/database.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { requireAdmin, requireAuth, type AuthRequest } from '../middleware/auth.js';
import { listSupportedConnectorTypes } from '../connectors/registry.js';
import {
  enqueueSourceIngestion,
  getQueueMode,
  getSchedulerStatus,
  runDiscoveryAndAutoApplyCycle,
} from '../queues/ingestionQueue.js';
import { checkAiServiceHealth } from '../services/aiClient.js';
import { storageService } from '../services/storageService.js';
import { emailService } from '../services/emailService.js';
import { recordAudit } from '../services/auditService.js';
import type {
  ApplicationDoc,
  AuditLogDoc,
  IngestionLogDoc,
  JobDoc,
  JobSourceDoc,
  UserDoc,
} from '../models/types.js';

const router = Router();
router.use(requireAuth, requireAdmin);

router.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    const [
      totalCandidates,
      totalJobs,
      activeJobs,
      expiredJobs,
      disabledJobs,
      demoJobs,
      sources,
      recentLogs,
      applications,
      aiHealth,
      scheduler,
    ] = await Promise.all([
      db.count('users', { role: 'candidate' }),
      db.count('jobs', {}),
      db.count('jobs', { status: 'active' }),
      db.count('jobs', { status: 'expired' }),
      db.count('jobs', { status: 'disabled' }),
      db.count('jobs', { isDemo: true }),
      db.find<JobSourceDoc>('job_sources', {}, { sort: { updatedAt: -1 } }),
      db.find<IngestionLogDoc>('ingestion_logs', {}, { sort: { createdAt: -1 }, limit: 25 }),
      db.find<ApplicationDoc>('applications', {}),
      checkAiServiceHealth(),
      getSchedulerStatus(),
    ]);

    const duplicateRecords = recentLogs.reduce((acc, l) => acc + (l.duplicateCount || 0), 0);
    const failedRequests = recentLogs.filter((l) => l.status === 'failed').length;
    const appByStatus: Record<string, number> = {};
    for (const a of applications) {
      appByStatus[a.status] = (appByStatus[a.status] || 0) + 1;
    }

    res.json({
      metrics: {
        totalCandidates,
        totalJobs,
        activeJobs,
        expiredJobs,
        disabledJobs,
        demoJobs,
        liveJobs: totalJobs - demoJobs,
        connectedSources: sources.filter((s) => s.enabled).length,
        totalSources: sources.length,
        failedSourceRequests: failedRequests,
        duplicateRecords,
        totalApplications: applications.length,
      },
      applicationWorkflowStats: appByStatus,
      recentLogs: recentLogs.slice(0, 10),
      scheduler,
      systemHealth: {
        databaseMode: db.mode,
        queueMode: getQueueMode(),
        aiService: aiHealth,
        storageMode: storageService.isS3Configured() ? 's3' : 'local-encrypted',
        emailConfigured: emailService.isConfigured(),
      },
    });
  })
);

router.get(
  '/users',
  asyncHandler(async (_req, res) => {
    const users = await db.find<UserDoc>('users', {}, { sort: { createdAt: -1 }, limit: 100 });
    // Minimal admin view — do not unnecessarily expose private resume/profile content
    res.json({
      users: users.map((u) => ({
        id: u._id,
        name: u.name,
        email: u.email,
        role: u.role,
        isActive: u.isActive,
        emailVerified: u.emailVerified,
        onboardingCompleted: u.onboardingCompleted,
        createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt,
      })),
    });
  })
);

router.patch(
  '/users/:id',
  asyncHandler(async (req: AuthRequest, res) => {
    const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);
    const id = String(req.params.id);
    if (id === req.user!.id && !isActive) {
      throw new AppError(400, 'Admins cannot deactivate their own account.');
    }
    const updated = await db.updateOne<UserDoc>('users', { _id: id }, { isActive });
    if (!updated) throw new AppError(404, 'User not found.');
    await recordAudit({
      userId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_USER_STATUS_UPDATED',
      resource: 'users',
      resourceId: id,
      metadata: { isActive },
    });
    res.json({ ok: true, id, isActive });
  })
);

router.get('/connector-types', (_req, res) => {
  res.json({ connectors: listSupportedConnectorTypes() });
});

router.get(
  '/sources',
  asyncHandler(async (_req, res) => {
    const sources = await db.find<JobSourceDoc>('job_sources', {}, { sort: { createdAt: -1 } });
    res.json({ sources });
  })
);

router.post(
  '/sources',
  asyncHandler(async (req: AuthRequest, res) => {
    const body = z
      .object({
        name: z.string().min(2).max(120),
        type: z.enum([
          'greenhouse',
          'lever',
          'ashby',
          'smartrecruiters',
          'remotive',
          'arbeitnow',
          'custom_feed',
          'demo_mock',
        ]),
        boardIdentifier: z.string().min(1).max(160),
        endpointUrl: z.string().url().optional().or(z.literal('')),
        enabled: z.boolean().default(true),
        supportsApiSubmission: z.boolean().default(false),
        rateLimitMs: z.number().int().min(0).max(10000).default(500),
        notes: z.string().max(400).optional(),
      })
      .parse(req.body);

    const source = await db.insert<JobSourceDoc>('job_sources', {
      ...body,
      endpointUrl: body.endpointUrl || undefined,
      isDemoSource: body.type === 'demo_mock',
      status: body.enabled ? 'healthy' : 'disabled',
      totalJobsSynced: 0,
    });

    await recordAudit({
      userId: req.user!.id,
      actorRole: 'admin',
      action: 'SOURCE_CREATED',
      resource: 'job_sources',
      resourceId: source._id,
      metadata: { type: source.type, name: source.name },
    });

    res.status(201).json({ source });
  })
);

router.patch(
  '/sources/:id',
  asyncHandler(async (req: AuthRequest, res) => {
    const body = z
      .object({
        enabled: z.boolean().optional(),
        name: z.string().min(2).max(120).optional(),
        endpointUrl: z.string().url().optional().or(z.literal('')),
        rateLimitMs: z.number().int().min(0).max(10000).optional(),
        notes: z.string().max(400).optional(),
      })
      .parse(req.body);
    const updated = await db.updateOne<JobSourceDoc>('job_sources', { _id: String(req.params.id) }, {
      ...body,
      ...(body.enabled === false ? { status: 'disabled' } : {}),
    });
    if (!updated) throw new AppError(404, 'Source not found.');
    res.json({ source: updated });
  })
);

router.post(
  '/sources/:id/sync',
  asyncHandler(async (req: AuthRequest, res) => {
    const source = await db.findById<JobSourceDoc>('job_sources', String(req.params.id));
    if (!source) throw new AppError(404, 'Source not found.');
    const result = await enqueueSourceIngestion(source._id);
    await recordAudit({
      userId: req.user!.id,
      actorRole: 'admin',
      action: 'SOURCE_SYNC_TRIGGERED',
      resource: 'job_sources',
      resourceId: source._id,
    });
    res.json(result);
  })
);

router.get(
  '/ingestion-logs',
  asyncHandler(async (_req, res) => {
    const logs = await db.find<IngestionLogDoc>('ingestion_logs', {}, {
      sort: { createdAt: -1 },
      limit: 100,
    });
    res.json({ logs });
  })
);

router.patch(
  '/jobs/:id/status',
  asyncHandler(async (req: AuthRequest, res) => {
    const { status } = z.object({ status: z.enum(['active', 'expired', 'disabled']) }).parse(req.body);
    const updated = await db.updateOne<JobDoc>('jobs', { _id: String(req.params.id) }, { status });
    if (!updated) throw new AppError(404, 'Job not found.');
    await recordAudit({
      userId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_JOB_STATUS_UPDATED',
      resource: 'jobs',
      resourceId: updated._id,
      metadata: { status },
    });
    res.json({ job: updated });
  })
);

router.delete(
  '/demo-jobs',
  asyncHandler(async (req: AuthRequest, res) => {
    const deletedJobs = await db.deleteMany('jobs', { isDemo: true });
    const deletedSources = await db.deleteMany('job_sources', { isDemoSource: true });
    await recordAudit({
      userId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_DEMO_JOBS_PURGED',
      resource: 'jobs',
      metadata: { deletedJobs, deletedSources },
    });
    res.json({ ok: true, deletedJobs, deletedSources });
  })
);

router.get(
  '/scheduler-status',
  asyncHandler(async (_req, res) => {
    const scheduler = await getSchedulerStatus();
    res.json({ scheduler });
  })
);

router.post(
  '/scheduler-run',
  asyncHandler(async (req: AuthRequest, res) => {
    const run = await runDiscoveryAndAutoApplyCycle('manual');
    await recordAudit({
      userId: req.user!.id,
      actorRole: 'admin',
      action: 'ADMIN_SCHEDULER_RUN',
      resource: 'scheduler_runs',
      resourceId: run._id,
      metadata: { status: run.status, autoApplied: run.autoApplied, autoFailed: run.autoFailed },
    });
    res.json({ run });
  })
);

router.get(
  '/audit-logs',
  asyncHandler(async (_req, res) => {
    const logs = await db.find<AuditLogDoc>('audit_logs', {}, {
      sort: { createdAt: -1 },
      limit: 60,
    });
    res.json({ logs });
  })
);

export default router;
