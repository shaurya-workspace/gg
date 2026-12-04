import crypto from 'node:crypto';
import type { DbWrapper } from '../db/database.js';

export function logAudit(
  db: DbWrapper,
  params: {
    companyId: string;
    userId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    details?: Record<string, unknown>;
  }
): void {
  db.run(
    `INSERT INTO audit_logs (id, company_id, user_id, action, entity_type, entity_id, details_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      params.companyId,
      params.userId ?? null,
      params.action,
      params.entityType,
      params.entityId ?? null,
      params.details ? JSON.stringify(params.details) : null,
      new Date().toISOString(),
    ]
  );
}
