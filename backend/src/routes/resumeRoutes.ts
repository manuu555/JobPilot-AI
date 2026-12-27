import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import { z } from 'zod';
import { db } from '../db/database.js';
import { env } from '../config/env.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import { storageService } from '../services/storageService.js';
import { extractTextFromResume } from '../services/resumeExtractService.js';
import { generateResumeQuestionsWithGemini, parseResumeWithAi } from '../services/aiClient.js';
import { computeProfileCompletion } from '../services/profileService.js';
import { recomputeMatchesForUser } from '../services/ingestionService.js';
import { recordAudit } from '../services/auditService.js';
import {
  ALLOWED_RESUME_EXTENSIONS,
  selectBestResumeForJob,
  validateResumeFile,
} from '../services/resumeSelectionService.js';
import type { CandidateProfileDoc, JobDoc, JobPreferenceDoc, ResumeDoc } from '../models/types.js';

const router = Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxResumeSizeMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_RESUME_EXTENSIONS.has(ext)) {
      return cb(new Error('Only PDF and DOCX resume files are allowed.'));
    }
    cb(null, true);
  },
});

function parseRoleTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(new Set(raw.map((s) => String(s).trim()).filter(Boolean))).slice(0, 12);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return Array.from(new Set(parsed.map((s) => String(s).trim()).filter(Boolean))).slice(0, 12);
      }
    } catch {
      // fall through to comma-separated parsing
    }
    return Array.from(
      new Set(
        raw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      )
    ).slice(0, 12);
  }
  return [];
}

router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res) => {
    const resumes = await db.find<ResumeDoc>(
      'resumes',
      { userId: req.user!.id },
      { sort: { createdAt: -1 } }
    );
    res.json({ resumes });
  })
);

router.post(
  '/upload',
  upload.single('resume'),
  asyncHandler(async (req: AuthRequest, res) => {
    const file = req.file;
    if (!file) throw new AppError(400, 'Please attach a PDF or DOCX resume file (field: resume).');
    const userId = req.user!.id;

    // Validate extension, MIME, size, and binary magic bytes (%PDF / ZIP PK)
    const validation = validateResumeFile(file.originalname, file.mimetype, file.buffer);
    if (!validation.valid) {
      throw new AppError(400, validation.error || 'Invalid resume file.');
    }

    let extractedText = '';
    try {
      extractedText = await extractTextFromResume(file.buffer, file.mimetype, file.originalname);
    } catch (err) {
      throw new AppError(
        400,
        err instanceof Error ? err.message : 'Unable to extract text from uploaded file.'
      );
    }

    const stored = await storageService.saveResume(userId, file.originalname, file.buffer);
    const existingCount = await db.count('resumes', { userId });
    const roleTags = parseRoleTags(req.body?.roleTags);
    const versionLabel =
      typeof req.body?.versionLabel === 'string' && req.body.versionLabel.trim()
        ? req.body.versionLabel.trim().slice(0, 40)
        : `v${existingCount + 1}`;
    const targetCategory =
      typeof req.body?.targetCategory === 'string' && req.body.targetCategory.trim()
        ? req.body.targetCategory.trim().slice(0, 60)
        : undefined;

    const makePrimary = existingCount === 0 || req.body?.setAsPrimary !== 'false';
    if (makePrimary) {
      await db.updateMany('resumes', { userId }, { isPrimary: false });
    }

    const resume = await db.insert<ResumeDoc>('resumes', {
      userId,
      fileName: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      storageProvider: stored.storageProvider,
      storageKey: stored.storageKey,
      extractedText: extractedText.slice(0, 40000),
      roleTags,
      targetCategory,
      formatVerified: true,
      isApproved: false,
      isPrimary: makePrimary,
      versionLabel,
    });

    const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
    if (profile) {
      const prefs = await db.findOne<JobPreferenceDoc>('job_preferences', { userId });
      await db.updateOne<CandidateProfileDoc>('candidate_profiles', { _id: profile._id }, {
        activeResumeId: resume._id,
        profileCompletion: computeProfileCompletion(profile, prefs, true),
      });
    }

    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: 'RESUME_UPLOADED',
      resource: 'resumes',
      resourceId: resume._id,
      metadata: { fileName: resume.fileName, sizeBytes: resume.sizeBytes },
    });

    res.status(201).json({ resume });
  })
);

router.post(
  '/generate-questions',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const { resumeId, jobId } = z
      .object({
        resumeId: z.string().optional(),
        jobId: z.string().optional(),
      })
      .parse(req.body || {});

    const resume = resumeId
      ? await db.findOne<ResumeDoc>('resumes', { _id: resumeId, userId })
      : (await db.find<ResumeDoc>('resumes', { userId }, { sort: { isPrimary: -1, createdAt: -1 }, limit: 1 }))[0];

    if (!resume) throw new AppError(404, 'Upload a resume first to generate tailored questions.');
    if (!resume.extractedText || resume.extractedText.trim().length < 20) {
      throw new AppError(400, 'Resume text is too short. Upload a text-selectable PDF or DOCX.');
    }

    const [profile, job] = await Promise.all([
      db.findOne<CandidateProfileDoc>('candidate_profiles', { userId }),
      jobId ? db.findById<JobDoc>('jobs', jobId) : Promise.resolve(null),
    ]);

    const generated = await generateResumeQuestionsWithGemini({
      userId,
      resumeFileName: resume.fileName,
      resumeText: resume.extractedText,
      profile,
      job,
    });

    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: 'RESUME_QUESTIONS_GENERATED',
      resource: 'resumes',
      resourceId: resume._id,
      metadata: {
        mode: generated.mode,
        jobId: jobId || null,
        counts: {
          application: generated.applicationQuestions.length,
          technical: generated.technicalQuestions.length,
          hr: generated.hrQuestions.length,
        },
      },
    });

    res.json(generated);
  })
);

router.post(
  '/analyze',
  asyncHandler(async (req: AuthRequest, res) => {
    const { resumeId } = z.object({ resumeId: z.string().optional() }).parse(req.body || {});
    const userId = req.user!.id;
    const resume = resumeId
      ? await db.findOne<ResumeDoc>('resumes', { _id: resumeId, userId })
      : (await db.find<ResumeDoc>('resumes', { userId }, { sort: { createdAt: -1 }, limit: 1 }))[0];

    if (!resume) throw new AppError(404, 'No uploaded resume found to analyze.');
    if (!resume.extractedText || resume.extractedText.trim().length < 20) {
      throw new AppError(
        400,
        'Resume contains insufficient readable text. Upload a text-selectable PDF or DOCX.'
      );
    }

    const parsedData = await parseResumeWithAi(resume.extractedText, userId);
    const updated = await db.updateOne<ResumeDoc>('resumes', { _id: resume._id }, { parsedData });

    await recordAudit({
      userId,
      actorRole: req.user!.role,
      action: 'RESUME_ANALYZED',
      resource: 'resumes',
      resourceId: resume._id,
      metadata: { parserMode: parsedData.parserMode, skillCount: parsedData.skills.length },
    });

    res.json({ resume: updated, parsedData });
  })
);

router.post(
  '/:id/approve',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const resume = await db.findOne<ResumeDoc>('resumes', { _id: String(req.params.id), userId });
    if (!resume) throw new AppError(404, 'Resume not found.');

    const body = z
      .object({
        fullName: z.string().optional(),
        phone: z.string().optional(),
        githubUrl: z.string().optional(),
        linkedinUrl: z.string().optional(),
        skills: z.array(z.string()).optional(),
        certifications: z.array(z.string()).optional(),
        roleTags: z.array(z.string().max(60)).max(12).optional(),
        versionLabel: z.string().max(40).optional(),
        setAsPrimary: z.boolean().optional(),
        education: z
          .object({
            degree: z.string().optional(),
            branch: z.string().optional(),
            graduationYear: z.number().int().optional(),
            cgpa: z.number().optional(),
          })
          .optional(),
        projects: z.array(z.any()).optional(),
        experience: z.array(z.any()).optional(),
      })
      .parse(req.body || {});

    const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
    if (profile) {
      const mergedSkills = body.skills
        ? Array.from(new Set([...profile.technicalSkills, ...body.skills]))
        : profile.technicalSkills;
      const mergedCerts = body.certifications
        ? Array.from(new Set([...profile.certifications, ...body.certifications]))
        : profile.certifications;

      const updatedProfileData: Partial<CandidateProfileDoc> = {
        fullName: body.fullName || profile.fullName,
        phone: body.phone || profile.phone,
        githubUrl: body.githubUrl || profile.githubUrl,
        linkedinUrl: body.linkedinUrl || profile.linkedinUrl,
        technicalSkills: mergedSkills,
        certifications: mergedCerts,
        education: body.education
          ? {
              ...profile.education,
              ...(body.education.degree ? { degree: body.education.degree } : {}),
              ...(body.education.branch ? { branch: body.education.branch } : {}),
              ...(body.education.graduationYear
                ? { graduationYear: body.education.graduationYear }
                : {}),
              ...(body.education.cgpa !== undefined ? { cgpa: body.education.cgpa } : {}),
            }
          : profile.education,
        projects: body.projects && body.projects.length ? body.projects : profile.projects,
        experience: body.experience && body.experience.length ? body.experience : profile.experience,
        activeResumeId: resume._id,
      };
      const prefs = await db.findOne<JobPreferenceDoc>('job_preferences', { userId });
      updatedProfileData.profileCompletion = computeProfileCompletion(
        { ...profile, ...updatedProfileData },
        prefs,
        true
      );
      await db.updateOne<CandidateProfileDoc>('candidate_profiles', { _id: profile._id }, updatedProfileData);
    }

    if (body.setAsPrimary) {
      await db.updateMany('resumes', { userId }, { isPrimary: false });
    }
    const updatedResume = await db.updateOne<ResumeDoc>('resumes', { _id: resume._id }, {
      isApproved: true,
      ...(body.roleTags !== undefined ? { roleTags: body.roleTags } : {}),
      ...(body.versionLabel ? { versionLabel: body.versionLabel } : {}),
      ...(body.setAsPrimary ? { isPrimary: true } : {}),
    });
    await recomputeMatchesForUser(userId);
    res.json({ resume: updatedResume, message: 'Approved resume fields merged into your profile.' });
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const resume = await db.findOne<ResumeDoc>('resumes', { _id: String(req.params.id), userId });
    if (!resume) throw new AppError(404, 'Resume not found.');

    const body = z
      .object({
        roleTags: z.array(z.string().max(60)).max(12).optional(),
        versionLabel: z.string().min(1).max(40).optional(),
        targetCategory: z.string().max(60).optional(),
        isPrimary: z.boolean().optional(),
        isApproved: z.boolean().optional(),
      })
      .parse(req.body || {});

    if (body.isPrimary) {
      await db.updateMany('resumes', { userId }, { isPrimary: false });
    }

    const updated = await db.updateOne<ResumeDoc>('resumes', { _id: resume._id }, body);
    if (body.isPrimary && updated) {
      await db.updateOne<CandidateProfileDoc>('candidate_profiles', { userId }, {
        activeResumeId: updated._id,
      });
    }
    res.json({ resume: updated });
  })
);

router.post(
  '/select-for-job',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const body = z
      .object({
        jobId: z.string().min(1),
        acceptedExtensions: z.array(z.string()).optional(),
        maxSizeBytes: z.number().int().positive().optional(),
      })
      .parse(req.body || {});

    const job = await db.findById<JobDoc>('jobs', body.jobId);
    if (!job) throw new AppError(404, 'Job not found.');

    const selected = await selectBestResumeForJob(userId, job, {
      acceptedExtensions: body.acceptedExtensions,
      maxSizeBytes: body.maxSizeBytes,
    });

    if (!selected) {
      return res.json({
        selected: null,
        message: 'No candidate-approved resume matches the target form constraints.',
      });
    }

    res.json({
      selected: {
        resumeId: selected.resume._id,
        fileName: selected.resume.fileName,
        versionLabel: selected.resume.versionLabel,
        roleTags: selected.resume.roleTags || [],
        score: selected.score,
        matchedTags: selected.matchedTags,
        matchedSkills: selected.matchedSkills,
        reason: selected.reason,
      },
    });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req: AuthRequest, res) => {
    const userId = req.user!.id;
    const resume = await db.findOne<ResumeDoc>('resumes', { _id: String(req.params.id), userId });
    if (!resume) throw new AppError(404, 'Resume not found.');

    await storageService.deleteResume(resume.storageKey);
    await db.deleteOne('resumes', { _id: resume._id });

    const remaining = await db.find<ResumeDoc>('resumes', { userId }, { sort: { createdAt: -1 } });
    const profile = await db.findOne<CandidateProfileDoc>('candidate_profiles', { userId });
    if (profile && profile.activeResumeId === resume._id) {
      await db.updateOne<CandidateProfileDoc>('candidate_profiles', { _id: profile._id }, {
        activeResumeId: remaining[0]?._id,
      });
    }
    res.json({ ok: true });
  })
);

export default router;
