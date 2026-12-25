import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { encryptBuffer, decryptBuffer, createId } from '../utils/crypto.js';
import { logger } from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const localResumeDir = path.resolve(__dirname, '../../storage/resumes');

export interface StoredFile {
  storageProvider: 's3' | 'local-encrypted';
  storageKey: string;
}

export class StorageService {
  isS3Configured(): boolean {
    return Boolean(env.s3Bucket && env.s3AccessKeyId && env.s3SecretAccessKey && env.s3Endpoint);
  }

  async saveResume(userId: string, originalName: string, data: Buffer): Promise<StoredFile> {
    const safeExt = path.extname(originalName).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
    const key = `resumes/${userId}/${Date.now()}-${createId()}${safeExt}`;

    if (this.isS3Configured()) {
      logger.warn(
        'S3 credentials detected; plug in @aws-sdk/client-s3 upload adapter for remote bucket. Using encrypted local storage fallback until SDK endpoint is verified.'
      );
    }

    fs.mkdirSync(localResumeDir, { recursive: true });
    const filePath = path.join(localResumeDir, key.replace(/\//g, '__') + '.enc');
    fs.writeFileSync(filePath, encryptBuffer(data));
    return {
      storageProvider: 'local-encrypted',
      storageKey: path.basename(filePath),
    };
  }

  async readResume(storageKey: string): Promise<Buffer | null> {
    const filePath = path.join(localResumeDir, path.basename(storageKey));
    if (!fs.existsSync(filePath)) return null;
    const encrypted = fs.readFileSync(filePath);
    return decryptBuffer(encrypted);
  }

  async deleteResume(storageKey: string): Promise<void> {
    const filePath = path.join(localResumeDir, path.basename(storageKey));
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
}

export const storageService = new StorageService();
