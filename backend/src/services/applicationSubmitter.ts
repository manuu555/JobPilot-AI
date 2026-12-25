import nodemailer from 'nodemailer';
import { getEffectiveSmtp } from './integrationService.js';
import { verifyResumeBufferForSubmission } from './resumeSelectionService.js';
import type { CandidateProfileDoc, JobDoc, ResumeDoc } from '../models/types.js';
import { logger } from '../utils/logger.js';

export interface RealDispatchResult {
  dispatched: boolean;
  channel: 'smtp_email' | 'greenhouse_api' | 'mock_adapter' | 'portal_required';
  confirmationId?: string;
  retryable?: boolean;
  resumeAttachVerified?: boolean;
  evidence?: Record<string, unknown>;
  message: string;
}

export interface SubmissionAdapterInput {
  profile: CandidateProfileDoc;
  job: JobDoc;
  coverLetter: string;
  resume?: ResumeDoc | null;
  resumeBuffer?: Buffer | null;
  recruiterEmail?: string | null;
  applicationQuestions?: Array<{ question: string; answer?: string; required?: boolean; sensitive?: boolean }>;
  captchaDetected?: boolean;
}

export interface SubmissionAdapter {
  name: string;
  submit(input: SubmissionAdapterInput): Promise<RealDispatchResult>;
}

/**
 * Dispatches a REAL job application email via configured SMTP with the candidate's
 * verified decrypted resume PDF/DOCX attached. Returns the real SMTP Message-ID as proof.
 */
export async function sendRealEmailApplication(input: {
  recruiterEmail: string;
  profile: CandidateProfileDoc;
  job: JobDoc;
  coverLetter: string;
  resume?: ResumeDoc | null;
  resumeBuffer?: Buffer | null;
  requireResume?: boolean;
}): Promise<RealDispatchResult> {
  const smtp = await getEffectiveSmtp(input.profile.userId);
  if (!smtp) {
    return {
      dispatched: false,
      channel: 'smtp_email',
      retryable: false,
      resumeAttachVerified: false,
      message:
        'Connect your Gmail address and 16-char Google App Password inside Auto-Apply → Optional Email & AI to send direct email applications.',
    };
  }

  let fileBuf: Buffer | undefined = input.resumeBuffer || undefined;
  if (input.resume && !fileBuf) {
    const check = await verifyResumeBufferForSubmission(input.profile.userId, input.resume);
    if (!check.valid || !check.buffer) {
      if (input.requireResume !== false) {
        return {
          dispatched: false,
          channel: 'smtp_email',
          retryable: false,
          resumeAttachVerified: false,
          message: `Resume verification blocked send: ${check.error || 'Missing valid approved resume.'}`,
        };
      }
    } else {
      fileBuf = check.buffer;
    }
  } else if (!input.resume && input.requireResume !== false) {
    return {
      dispatched: false,
      channel: 'smtp_email',
      retryable: false,
      resumeAttachVerified: false,
      message: 'A candidate-approved PDF or DOCX resume is required before sending.',
    };
  }

  const attachments: Array<{ filename: string; content: Buffer; contentType?: string }> = [];
  if (input.resume && fileBuf) {
    attachments.push({
      filename: input.resume.fileName,
      content: fileBuf,
      contentType: input.resume.mimeType,
    });
  }

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: { user: smtp.user, pass: smtp.pass },
  });

  const subject = `Application: ${input.job.title} — ${input.profile.fullName}`;
  const textBody = [
    input.coverLetter,
    '',
    '---',
    `Candidate: ${input.profile.fullName}`,
    `Email: ${input.profile.email}`,
    input.profile.phone ? `Phone: ${input.profile.phone}` : '',
    input.profile.linkedinUrl ? `LinkedIn: ${input.profile.linkedinUrl}` : '',
    input.profile.githubUrl ? `GitHub: ${input.profile.githubUrl}` : '',
    input.profile.portfolioUrl ? `Portfolio: ${input.profile.portfolioUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const info = await transporter.sendMail({
      from: smtp.from,
      replyTo: input.profile.email,
      to: input.recruiterEmail,
      subject,
      text: textBody,
      attachments,
    });
    logger.info('Real application email sent via SMTP', {
      to: input.recruiterEmail,
      messageId: info.messageId,
      jobId: input.job._id,
    });
    const confirmationId = `SMTP-${info.messageId.replace(/[<>]/g, '').slice(0, 28)}`;
    return {
      dispatched: true,
      channel: 'smtp_email',
      confirmationId,
      resumeAttachVerified: attachments.length > 0,
      evidence: {
        channel: 'smtp_email',
        recipient: input.recruiterEmail,
        messageId: info.messageId,
        accepted: info.accepted,
        resumeFileName: input.resume?.fileName,
        resumeSizeBytes: fileBuf?.length,
        verifiedAt: new Date().toISOString(),
      },
      message: `Real application email dispatched to ${input.recruiterEmail} with SMTP Message-ID.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error('SMTP real application dispatch failed', { err: msg });
    return {
      dispatched: false,
      channel: 'smtp_email',
      retryable: /ETIMEDOUT|ECONNRESET|EAI_AGAIN|4\d\d/i.test(msg),
      resumeAttachVerified: false,
      message: `SMTP send failed: ${msg}`,
    };
  }
}

/**
 * Authorized Greenhouse Job Board API submission adapter with verified resume attachment
 * and safe retry on transient 5xx/network errors.
 * Requires the employer's official Greenhouse Job Board API key (`GREENHOUSE_API_KEY`).
 */
export async function submitToAuthorizedGreenhouseApi(input: {
  boardToken: string;
  jobId: string;
  profile: CandidateProfileDoc;
  coverLetter: string;
  resume?: ResumeDoc | null;
  resumeBuffer?: Buffer | null;
  requireResume?: boolean;
}): Promise<RealDispatchResult> {
  const apiKey = process.env.GREENHOUSE_API_KEY || '';
  if (!apiKey) {
    return {
      dispatched: false,
      channel: 'portal_required',
      retryable: false,
      resumeAttachVerified: false,
      message:
        'No authorized GREENHOUSE_API_KEY configured for this employer. Open the official employer URL to submit directly (supported by the Chrome Extension).',
    };
  }

  let fileBuf: Buffer | undefined = input.resumeBuffer || undefined;
  if (input.resume && !fileBuf) {
    const check = await verifyResumeBufferForSubmission(input.profile.userId, input.resume);
    if (!check.valid || !check.buffer) {
      return {
        dispatched: false,
        channel: 'greenhouse_api',
        retryable: false,
        resumeAttachVerified: false,
        message: `Resume verification failed before Greenhouse upload: ${check.error || 'Missing valid approved resume.'}`,
      };
    }
    fileBuf = check.buffer;
  } else if (!input.resume && input.requireResume !== false) {
    return {
      dispatched: false,
      channel: 'greenhouse_api',
      retryable: false,
      resumeAttachVerified: false,
      message: 'Candidate-approved PDF/DOCX resume is required before submitting via Greenhouse API.',
    };
  }

  const parts = input.profile.fullName.trim().split(/\s+/);
  const firstName = parts[0] || input.profile.fullName;
  const lastName = parts.slice(1).join(' ') || '-';

  const endpoint = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(
    input.boardToken
  )}/jobs/${encodeURIComponent(input.jobId)}`;

  const maxAttempts = 2;
  let lastError = '';
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const form = new FormData();
    form.append('first_name', firstName);
    form.append('last_name', lastName);
    form.append('email', input.profile.email);
    if (input.profile.phone) form.append('phone', input.profile.phone);
    if (input.coverLetter) form.append('cover_letter_text', input.coverLetter);
    if (input.resume && fileBuf) {
      const mime =
        input.resume.mimeType ||
        (input.resume.fileName.toLowerCase().endsWith('.docx')
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/pdf');
      const blob = new Blob([new Uint8Array(fileBuf)], { type: mime });
      form.append('resume', blob, input.resume.fileName);
    }

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${apiKey}:`).toString('base64')}`,
        },
        body: form,
      });

      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { id?: string | number };
        const confirmationId = data.id ? `GH-${data.id}` : `GH-API-${Date.now()}`;
        return {
          dispatched: true,
          channel: 'greenhouse_api',
          confirmationId,
          resumeAttachVerified: Boolean(input.resume && fileBuf),
          evidence: {
            channel: 'greenhouse_api',
            endpoint,
            httpStatus: res.status,
            remoteId: data.id,
            resumeFileName: input.resume?.fileName,
            resumeSizeBytes: fileBuf?.length,
            attempt,
            verifiedAt: new Date().toISOString(),
          },
          message: 'Application submitted via authorized Greenhouse API with verified resume.',
        };
      }

      const errText = await res.text().catch(() => '');
      lastError = `Greenhouse API rejected submission (HTTP ${res.status}): ${errText.slice(0, 180)}`;
      const retryable = res.status >= 500 || res.status === 429;
      if (!retryable || attempt === maxAttempts) {
        return {
          dispatched: false,
          channel: 'greenhouse_api',
          retryable,
          resumeAttachVerified: false,
          evidence: { httpStatus: res.status, attempt },
          message: lastError,
        };
      }
    } catch (err) {
      lastError = `Greenhouse API network error: ${err instanceof Error ? err.message : String(err)}`;
      if (attempt === maxAttempts) {
        return {
          dispatched: false,
          channel: 'greenhouse_api',
          retryable: true,
          resumeAttachVerified: false,
          message: lastError,
        };
      }
    }
    await new Promise((r) => setTimeout(r, 350 * attempt));
  }

  return {
    dispatched: false,
    channel: 'greenhouse_api',
    retryable: true,
    resumeAttachVerified: false,
    message: lastError || 'Greenhouse API submission failed.',
  };
}
