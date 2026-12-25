import { db } from '../db/database.js';
import { env } from '../config/env.js';
import { decryptBuffer, encryptBuffer } from '../utils/crypto.js';
import type { UserIntegrationDoc } from '../models/types.js';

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
  if (env.smtpHost && env.smtpUser && env.smtpPass) {
    return {
      host: env.smtpHost,
      port: env.smtpPort,
      user: env.smtpUser,
      pass: env.smtpPass,
      from: env.smtpFrom || env.smtpUser,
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
        model: userCfg.geminiModel || 'gemini-2.0-flash',
        source: 'user',
      };
    }
  }
  if (process.env.GEMINI_API_KEY?.trim()) {
    return {
      apiKey: process.env.GEMINI_API_KEY.trim(),
      model: process.env.GEMINI_MODEL?.trim() || 'gemini-2.0-flash',
      source: 'server_env',
    };
  }
  return null;
}
