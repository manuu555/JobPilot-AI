import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { db } from '../db/database.js';
import { env } from '../config/env.js';
import { decryptBuffer, encryptBuffer } from '../utils/crypto.js';
import type { UserIntegrationDoc } from '../models/types.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dotEnvPath = path.resolve(__dirname, '../../.env');
let lastDotEnvMtimeMs = 0;

function refreshEnvFromDiskIfChanged(): void {
  if (env.isTest) return;
  try {
    const stat = fs.statSync(dotEnvPath);
    if (stat.mtimeMs === lastDotEnvMtimeMs) return;
    lastDotEnvMtimeMs = stat.mtimeMs;
    const parsed = dotenv.parse(fs.readFileSync(dotEnvPath, 'utf8'));
    for (const key of [
      'SMTP_HOST',
      'SMTP_PORT',
      'SMTP_USER',
      'SMTP_PASS',
      'SMTP_FROM',
      'GEMINI_API_KEY',
      'GEMINI_MODEL',
      'GREENHOUSE_API_KEY',
    ]) {
      if (parsed[key] !== undefined && parsed[key].trim() !== '') {
        process.env[key] = parsed[key].trim();
      }
    }
  } catch {
    // Missing or unreadable .env is non-fatal
  }
}

export function encryptSecret(plain: string): string {
  return encryptBuffer(Buffer.from(plain, 'utf8')).toString('base64');
}

export function decryptSecret(encoded?: string): string | null {
  if (!encoded) return null;
  try {
    return decryptBuffer(Buffer.from(encoded, 'base64')).toString('utf8');
  } catch {
    return null;
  }
}

export interface EffectiveSmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  source: 'user' | 'server_env';
}

export interface EffectiveGeminiConfig {
  apiKey: string;
  model: string;
  source: 'user' | 'server_env';
}

export async function getUserIntegration(userId: string): Promise<UserIntegrationDoc | null> {
  return db.findOne<UserIntegrationDoc>('user_integrations', { userId });
}

export async function getEffectiveSmtp(userId: string): Promise<EffectiveSmtpConfig | null> {
  const userCfg = await getUserIntegration(userId);
  if (userCfg?.smtpHost && userCfg.smtpUser && userCfg.smtpPassEncrypted) {
    const pass = decryptSecret(userCfg.smtpPassEncrypted);
    if (pass) {
      return {
        host: userCfg.smtpHost,
        port: userCfg.smtpPort || 465,
        user: userCfg.smtpUser,
        pass,
        from: userCfg.smtpFrom || userCfg.smtpUser,
        source: 'user',
      };
    }
  }
  refreshEnvFromDiskIfChanged();
  const host = process.env.SMTP_HOST?.trim() || env.smtpHost;
  const user = process.env.SMTP_USER?.trim() || env.smtpUser;
  const pass = process.env.SMTP_PASS?.trim() || env.smtpPass;
  const port = Number(process.env.SMTP_PORT || env.smtpPort || 465);
  const from = process.env.SMTP_FROM?.trim() || env.smtpFrom || user;
  if (host && user && pass) {
    return {
      host,
      port,
      user,
      pass,
      from,
      source: 'server_env',
    };
  }
  return null;
}

export async function getEffectiveGemini(userId: string): Promise<EffectiveGeminiConfig | null> {
  const userCfg = await getUserIntegration(userId);
  if (userCfg?.geminiApiKeyEncrypted) {
    const apiKey = decryptSecret(userCfg.geminiApiKeyEncrypted);
    if (apiKey) {
      return {
        apiKey,
        model: userCfg.geminiModel || 'gemini-3.5-flash-lite',
        source: 'user',
      };
    }
  }
  refreshEnvFromDiskIfChanged();
  if (process.env.GEMINI_API_KEY?.trim()) {
    return {
      apiKey: process.env.GEMINI_API_KEY.trim(),
      model: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
      source: 'server_env',
    };
  }
  return null;
}
