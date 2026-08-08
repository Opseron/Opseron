import { pool } from "../../db.js";
import type { Request } from "express";

export type BiEntityType =
  | "dashboard" | "report" | "kpi" | "widget" | "dataset" | "insight" | "export";

export type BiAction =
  | "create" | "update" | "delete" | "view" | "export" | "share" | "version" | "duplicate" | "favorite" | "refresh";

export interface BiAuditEntry {
  tenantId: string;
  userId?: string | null;
  action: BiAction;
  entityType: BiEntityType;
  entityId?: string | null;
  entityName?: string | null;
  branchId?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * writeBiAudit — append-only BI governance log (P3.5.8 S3).
 * Non-blocking: audit write failure must never fail the request path.
 */
export async function writeBiAudit(entry: BiAuditEntry): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO bi_audit_log (tenant_id, user_id, action, entity_type, entity_id, entity_name, branch_id, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        entry.tenantId,
        entry.userId ?? null,
        entry.action,
        entry.entityType,
        entry.entityId ?? null,
        entry.entityName ?? null,
        entry.branchId ?? null,
        JSON.stringify(entry.metadata ?? {}),
      ],
    );
  } catch (err) {
    console.error("[bi-audit] write failed (non-blocking):", err);
  }
}

/** Extract tenant/user/branch context from an express request. */
export function requestContext(req: Request): {
  tenantId: string;
  userId: string | null;
  branchId: string | null;
} {
  return {
    tenantId: (req.headers["x-tenant-id"] as string) ?? "",
    userId: (req.headers["x-user-id"] as string) ?? null,
    branchId: (req.headers["x-branch-id"] as string) ?? null,
  };
}

/** List recent audit log for a tenant with entity filtering. */
export async function listBiAudit(opts: {
  tenantId: string;
  entityType?: string;
  entityId?: string;
  limit?: number;
}): Promise<unknown[]> {
  const limit = Math.min(opts.limit ?? 50, 200);
  const params: unknown[] = [opts.tenantId];
  let where = "tenant_id = $1";
  if (opts.entityType) { params.push(opts.entityType); where += ` AND entity_type = $${params.length}`; }
  if (opts.entityId) { params.push(opts.entityId); where += ` AND entity_id = $${params.length}`; }
  params.push(limit);
  const res = await pool.query(
    `SELECT * FROM bi_audit_log WHERE ${where} ORDER BY occurred_at DESC LIMIT $${params.length}`,
    params,
  );
  return res.rows;
}
