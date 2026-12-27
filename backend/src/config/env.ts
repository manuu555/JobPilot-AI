import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function toList(raw: string | undefined, fallback: string[] = []): string[] {
  if (!raw || !raw.trim()) return fallback;
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test' || process.env.VITEST === 'true',
  port: Number(process.env.PORT || 5000),
  appUrl: process.env.APP_URL || 'http://localhost:5173',
  apiUrl: process.env.API_URL || 'http://localhost:5000',
  corsOrigins: toList(process.env.CORS_ORIGINS, [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ]),

  jwtSecret: process.env.JWT_SECRET || 'dev-only-jobpilot-jwt-secret-change-in-production-32chars',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  encryptionKey:
    process.env.ENCRYPTION_KEY ||
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',

  mongoUri: process.env.MONGODB_URI || '',
  mongoDbName: process.env.MONGODB_DB_NAME || 'jobpilot_ai',
  redisUrl: process.env.REDIS_URL || '',

  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://localhost:8000',
  aiServiceApiKey: process.env.AI_SERVICE_API_KEY || '',
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS || 20000),

  s3Endpoint: process.env.S3_ENDPOINT || '',
  s3Region: process.env.S3_REGION || 'ap-south-1',
  s3Bucket: process.env.S3_BUCKET || '',
  s3AccessKeyId: process.env.S3_ACCESS_KEY_ID || '',
  s3SecretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
  maxResumeSizeMb: Number(process.env.MAX_RESUME_SIZE_MB || 5),

  smtpHost: process.env.SMTP_HOST || '',
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpFrom: process.env.SMTP_FROM || 'JobPilot AI <no-reply@jobpilot.ai>',

  greenhouseBoards: toList(process.env.GREENHOUSE_BOARDS),
  leverCompanies: toList(process.env.LEVER_COMPANIES),
  ashbyBoards: toList(process.env.ASHBY_BOARDS),
  smartRecruitersCompanies: toList(process.env.SMARTRECRUITERS_COMPANIES),

  ingestionCronMinutes: Number(process.env.INGESTION_CRON_MINUTES || 120),
  ingestionMaxRetries: Number(process.env.INGESTION_MAX_RETRIES || 3),
  ingestionRateLimitMs: Number(process.env.INGESTION_RATE_LIMIT_MS || 400),

  allowDemoSeed: process.env.ALLOW_DEMO_SEED === 'true',
  adminEmail: process.env.ADMIN_EMAIL || 'admin@jobpilot.ai',
  adminPassword: process.env.ADMIN_PASSWORD || 'ChangeMeAdmin@2026',

  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
};
