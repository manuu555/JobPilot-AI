import { db } from '../db/database.js';
import { recordAudit } from './auditService.js';
import { SUCCESSFUL_STATUSES } from './quotaService.js';
import type {
  ApplicationDoc,
  NotificationDoc,
  PendingActionType,
  SavedFormState,
  WorkflowState,
} from '../models/types.js';

/**
 * Valid transitions for the Human-in-the-Loop Smart Auto-Apply state machine.
 */
const ALLOWED_TRANSITIONS: Record<WorkflowState, WorkflowState[]> = {
  discovered: ['eligible', 'rejected', 'cancelled'],
  eligible: ['preparing', 'rejected', 'cancelled'],
  rejected: ['eligible'],
  preparing: ['filling', 'pending_review', 'awaiting_verification', 'ready_to_submit', 'failed', 'cancelled'],
  filling: ['awaiting_verification', 'pending_review', 'ready_to_submit', 'submitting', 'failed', 'cancelled'],
  awaiting_verification: ['filling', 'ready_to_submit', 'pending_review', 'applied', 'failed', 'cancelled'],
  pending_review: ['preparing', 'filling', 'ready_to_submit', 'awaiting_verification', 'submitting', 'applied', 'failed', 'cancelled'],
  ready_to_submit: ['submitting', 'awaiting_verification', 'pending_review', 'applied', 'failed', 'cancelled'],
  submitting: ['applied', 'failed', 'awaiting_verification', 'pending_review'],
  applied: [], // terminal — duplicate submission strictly prevented!
  failed: ['preparing', 'filling', 'ready_to_submit', 'pending_review', 'cancelled'],
  cancelled: ['preparing'],
};

export function canTransitionWorkflow(from: WorkflowState, to: WorkflowState): boolean {
  if (from === to) return true;
  return (ALLOWED_TRANSITIONS[from] || []).includes(to);
}

/**
 * Creates an in-app notification with deduplication so repeated OTP/CAPTCHA/match alerts never spam.
 */
export async function emitSmartNotification(input: {
  userId: string;
  type: NotificationDoc['type'];
  title: string;
  message: string;
  link?: string;
  company?: string;
  jobTitle?: string;
  applicationId?: string;
  applicationUrl?: string;
  applicationStatus?: string;
  requiredAction?: string;
  dedupeKey?: string;
}): Promise<NotificationDoc | null> {
  if (input.dedupeKey) {
    const existing = await db.findOne<NotificationDoc>('notifications', {
      userId: input.userId,
      dedupeKey: input.dedupeKey,
      read: false,
    });
    if (existing) return existing;
  }

  const now = new Date().toISOString();
  return db.insert<NotificationDoc>('notifications', {
    userId: input.userId,
    type: input.type,
    title: input.title,
    message: input.message,
    link: input.link || '/applications',
    company: input.company,
    jobTitle: input.jobTitle,
    applicationId: input.applicationId,
    applicationUrl: input.applicationUrl,
    applicationStatus: input.applicationStatus,
    requiredAction: input.requiredAction,
    detectedAt: now,
    dedupeKey: input.dedupeKey,
    read: false,
    emailSent: false,
  });
}

function mapActionToNotificationType(action: PendingActionType): NotificationDoc['type'] {
  switch (action) {
    case 'otp_required':
      return 'otp_required';
    case 'captcha_required':
      return 'captcha_required';
    case 'resume_upload_failed':
      return 'resume_failed';
    case 'session_expired':
      return 'session_expired';
    default:
      return 'manual_review';
  }
}

function mapActionToLabel(action: PendingActionType): string {
  switch (action) {
    case 'otp_required':
      return 'Complete OTP verification directly on employer site';
    case 'captcha_required':
      return 'Complete CAPTCHA verification directly on employer site';
    case 'legal_declaration':
      return 'Review & approve legal/accuracy declaration';
    case 'resume_upload_failed':
      return 'Verify or attach PDF/DOCX resume manually';
    case 'session_expired':
      return 'Sign in again on employer portal (session expired)';
    case 'profile_incomplete':
      return 'Complete missing required profile fields';
    default:
      return 'Review required question(s) before continuing';
  }
}

/**
 * Safely pauses an application workflow for human verification or approval,
 * preserving completed fields and verified resume state without storing OTPs.
 */
export async function pauseApplicationForHumanAction(input: {
  userId: string;
  application: ApplicationDoc;
  pendingAction: PendingActionType;
  detail: string;
  savedFormState?: SavedFormState;
  resumeId?: string;
}): Promise<ApplicationDoc> {
  const { application, pendingAction, userId } = input;
  // Never downgrade an already confirmed applied application
  if (SUCCESSFUL_STATUSES.has(application.status) || application.workflowState === 'applied') {
    return application;
  }

  const now = new Date().toISOString();
  const nextWorkflow: WorkflowState =
    pendingAction === 'otp_required' ||
    pendingAction === 'captcha_required' ||
    pendingAction === 'session_expired'
      ? 'awaiting_verification'
      : 'pending_review';

  const mergedFormState: SavedFormState = {
    ...(application.savedFormState || {}),
    ...(input.savedFormState || {}),
    savedAt: now,
  };

  const requiredAction = mapActionToLabel(pendingAction);
  const note = `[${pendingAction.replace(/_/g, ' ').toUpperCase()}] ${input.detail}`;

  const updated = (await db.updateOne<ApplicationDoc>('applications', { _id: application._id }, {
    status: 'pending_review',
    workflowState: nextWorkflow,
    pendingAction,
    actionDetectedAt: now,
    needsReviewReason: note,
    sessionExpired: pendingAction === 'session_expired',
    savedFormState: mergedFormState,
    ...(pendingAction === 'resume_upload_failed' ? { resumeAttachVerified: false } : {}),
    statusHistory: [
      ...(application.statusHistory || []),
      { status: 'pending_review', note, at: now },
    ],
  }))!;

  await emitSmartNotification({
    userId,
    type: mapActionToNotificationType(pendingAction),
    title: `${pendingAction === 'otp_required' ? 'OTP Required' : pendingAction === 'captcha_required' ? 'CAPTCHA Required' : pendingAction === 'session_expired' ? 'Session Expired' : 'Action Required'}: ${application.company}`,
    message: `${requiredAction} for ${application.jobTitle}. ${input.detail}`,
    link: `/applications?filter=${
      pendingAction === 'otp_required'
        ? 'otp_required'
        : pendingAction === 'captcha_required'
        ? 'captcha_required'
        : 'pending_review'
    }`,
    company: application.company,
    jobTitle: application.jobTitle,
    applicationId: application._id,
    applicationUrl: application.applyUrl,
    applicationStatus: 'pending_review',
    requiredAction,
    dedupeKey: `${application._id}::${pendingAction}`,
  });

  await recordAudit({
    userId,
    actorRole: 'candidate',
    action: 'WORKFLOW_PAUSED_HUMAN_ACTION',
    resource: 'applications',
    resourceId: application._id,
    metadata: {
      pendingAction,
      workflowState: nextWorkflow,
      filledCount: mergedFormState.filledFields?.length || 0,
      resumeAttached: Boolean(mergedFormState.resumeAttached),
    },
  });

  return updated;
}

/**
 * Resumes a paused workflow after the candidate verifies OTP/CAPTCHA/login or approves a declaration.
 * Strictly checks ownership, prevents double submission, and preserves saved form progress.
 */
export async function resumeApplicationWorkflow(input: {
  userId: string;
  applicationId: string;
  actorRole?: string;
  verificationNote?: string;
}): Promise<{ ok: boolean; reason?: string; application?: ApplicationDoc }> {
  const app = await db.findOne<ApplicationDoc>('applications', {
    _id: input.applicationId,
    userId: input.userId,
  });
  if (!app) {
    return { ok: false, reason: 'Application not found or belongs to another candidate.' };
  }

  // Strictly block resuming/double-submitting an already confirmed application
  if (SUCCESSFUL_STATUSES.has(app.status) || app.workflowState === 'applied') {
    return { ok: false, reason: 'Application already submitted — duplicate submission prevented.', application: app };
  }

  if (app.workflowState === 'cancelled' || app.status === 'withdrawn') {
    return { ok: false, reason: 'Application workflow was cancelled.', application: app };
  }

  const now = new Date().toISOString();
  const nextState: WorkflowState = 'ready_to_submit';
  const note =
    input.verificationNote ||
    `Resumed workflow after human action (${app.pendingAction || 'review'}). Ready to continue.`;

  const updated = (await db.updateOne<ApplicationDoc>('applications', { _id: app._id }, {
    status: 'ready_to_apply',
    workflowState: nextState,
    pendingAction: 'none',
    sessionExpired: false,
    needsReviewReason: undefined,
    statusHistory: [
      ...(app.statusHistory || []),
      { status: 'ready_to_apply', note, at: now },
    ],
  }))!;

  await emitSmartNotification({
    userId: input.userId,
    type: 'application_update',
    title: `Ready to Continue: ${app.company}`,
    message: `${app.jobTitle} verification complete — ready to continue submitting.`,
    link: '/applications',
    company: app.company,
    jobTitle: app.jobTitle,
    applicationId: app._id,
    applicationUrl: app.applyUrl,
    applicationStatus: 'ready_to_apply',
    requiredAction: 'Continue submission on employer portal or authorized integration',
    dedupeKey: `${app._id}::ready_to_submit`,
  });

  await recordAudit({
    userId: input.userId,
    actorRole: input.actorRole || 'candidate',
    action: 'WORKFLOW_RESUMED',
    resource: 'applications',
    resourceId: app._id,
    metadata: { previousAction: app.pendingAction, nextState },
  });

  return { ok: true, application: updated };
}
