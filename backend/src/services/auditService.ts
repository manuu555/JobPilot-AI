import { db } from '../db/database.js';
import type { AuditLogDoc } from '../models/types.js';

export async function recordAudit(input: {
  userId?: string;
  actorRole?: string;
  action: string;
  resource: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
}) {
  try {
    await db.insert<AuditLogDoc>('audit_logs', input);
  } catch {
    // Audit failures must not crash the request path
  }
}
