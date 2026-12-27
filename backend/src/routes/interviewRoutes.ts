import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/database.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import { generateInterviewPrep } from '../services/aiClient.js';
import type { InterviewDoc, JobDoc } from '../models/types.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res) => {
    const interviews = await db.find<InterviewDoc>(
      'interviews',
      { userId: req.user!.id },
      { sort: { createdAt: -1 } }
    );
    res.json({ interviews });
  })
);

router.post(
  '/generate',
  asyncHandler(async (req: AuthRequest, res) => {
    const body = z
      .object({
        jobId: z.string().optional(),
        company: z.string().min(1).max(140).optional(),
        role: z.string().min(1).max(140).optional(),
        skills: z.array(z.string()).optional(),
        roundType: z
          .enum(['online_assessment', 'technical', 'hr', 'managerial', 'system_design'])
          .default('technical'),
        scheduledAt: z.string().optional(),
      })
      .parse(req.body);

    let company = body.company || 'Target Company';
    let role = body.role || 'Software Engineer';
    let skills = body.skills || [];
    let description = '';

    if (body.jobId) {
      const job = await db.findById<JobDoc>('jobs', body.jobId);
      if (job) {
        company = job.company;
        role = job.title;
        skills = job.requiredSkills;
        description = job.description;
      }
    }

    const prep = await generateInterviewPrep({ company, role, skills, description }, req.user!.id);
    const interview = await db.insert<InterviewDoc>('interviews', {
      userId: req.user!.id,
      jobId: body.jobId,
      company,
      role,
      scheduledAt: body.scheduledAt,
      roundType: body.roundType,
      checklist: prep.checklist,
      technicalQuestions: prep.technicalQuestions,
      hrQuestions: prep.hrQuestions,
      codingSuggestions: prep.codingSuggestions,
    });

    res.status(201).json({ interview, mode: prep.mode });
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req: AuthRequest, res) => {
    const body = z
      .object({
        checklist: z.array(z.object({ item: z.string(), done: z.boolean() })).optional(),
        notes: z.string().max(2000).optional(),
        scheduledAt: z.string().optional(),
      })
      .parse(req.body);
    const updated = await db.updateOne<InterviewDoc>(
      'interviews',
      { _id: String(req.params.id), userId: req.user!.id },
      body
    );
    if (!updated) throw new AppError(404, 'Interview prep kit not found.');
    res.json({ interview: updated });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req: AuthRequest, res) => {
    const ok = await db.deleteOne('interviews', { _id: String(req.params.id), userId: req.user!.id });
    if (!ok) throw new AppError(404, 'Interview prep kit not found.');
    res.json({ ok: true });
  })
);

export default router;
