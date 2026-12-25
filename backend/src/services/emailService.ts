import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export class EmailService {
  private transporter: nodemailer.Transporter | null = null;

  constructor() {
    if (env.smtpHost && env.smtpUser && env.smtpPass) {
      this.transporter = nodemailer.createTransport({
        host: env.smtpHost,
        port: env.smtpPort,
        secure: env.smtpPort === 465,
        auth: { user: env.smtpUser, pass: env.smtpPass },
      });
    }
  }

  isConfigured(): boolean {
    return Boolean(this.transporter);
  }

  async send(to: string, subject: string, html: string): Promise<boolean> {
    if (!this.transporter) {
      logger.info('Email skipped (SMTP not configured)', { to, subject });
      return false;
    }
    try {
      await this.transporter.sendMail({
        from: env.smtpFrom,
        to,
        subject,
        html,
      });
      return true;
    } catch (err) {
      logger.error('Failed to send email', { to, subject, err: String(err) });
      return false;
    }
  }
}

export const emailService = new EmailService();
