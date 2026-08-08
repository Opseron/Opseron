import { Router, Request, Response, NextFunction } from "express";
import { pool } from "../../db.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { internalServiceToken } from "@Opseron/shared/middleware/requireInternalToken.js";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const activityLogRouter = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

/** Nil-UUID sentinel for system-initiated entries (repo convention — see
 * crm/internal.ts SYSTEM_USER_ID). `actor_id` is a UUID column, so a literal
 * "system" string is not storable; the sentinel is the strongest valid option. */
const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000000";

/**
 * Service-to-service auth: accept a valid shared `x-internal-token` in place of
 * RBAC headers (wave-2, P3.6.6 re-audit bug 3). Cross-service write-sides (e.g.
 * operations-svc ticket lifecycle) attach internalAuthHeaders() on every
 * emitCrmActivity call; the gateway never forwards this token to clients, so it
 * cannot be used to bypass RBAC from outside the internal network.
 */
function isInternalCall(req: Request): boolean {
  const expected = internalServiceToken();
  if (!expected) return false;
  const provided = req.headers["x-internal-token"];
  const providedStr = Array.isArray(provided) ? provided[0] : provided;
  if (!providedStr) return false;
  return timingSafeEqual(Buffer.from(providedStr), Buffer.from(expected));
}

/** requirePermission("crm","write") with an internal-token bypass. */
function requireCrmWriteOrInternal(req: Request, res: Response, next: NextFunction): void {
  if (isInternalCall(req)) {
    next();
    return;
  }
  requirePermission("crm", "write")(req, res, next);
}

/** Mutations must be validated; the actor is NEVER taken from the client body
 * (Squad B hardening: trusted identity comes from the gateway `x-user-id`, the
 * same contract used by accounts/contacts audit trails). */
const createLogEntrySchema = z.object({
  entityType: z.enum(["account", "contact", "opportunity", "activity", "ticket", "order", "project", "meeting"]),
  entityId: z.string().uuid(),
  verb: z.string().min(1).max(64),
  diff: z.record(z.unknown()).nullable().optional(),
  context: z.record(z.unknown()).nullable().optional(),
});

activityLogRouter.get("/", requirePermission("crm", "read"), async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { entityType, entityId, actorId, limit = "100" } = req.query as Record<string, string>;
  const result = await pool.query(
    `SELECT * FROM crm_activity_log WHERE tenant_id=$1 AND ($2::text IS NULL OR entity_type=$2) AND ($3::uuid IS NULL OR entity_id=$3) AND ($4::uuid IS NULL OR actor_id=$4) ORDER BY occurred_at DESC LIMIT $5`,
    [tenantId, entityType ?? null, entityId ?? null, actorId ?? null, Math.min(parseInt(limit, 10) || 100, 200)],
  );
  res.json(result.rows);
});

activityLogRouter.post("/", requireCrmWriteOrInternal, async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createLogEntrySchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { entityType, entityId, verb, diff = null, context = null } = parsed.data;
  // Trusted actor: forwarded identity from the gateway; client-supplied actorId
  // in the body is never read. Falls back to the system sentinel.
  const actorId = (req.headers["x-user-id"] as string | undefined) ?? SYSTEM_USER_ID;
  const result = await pool.query(
    `INSERT INTO crm_activity_log (tenant_id, actor_id, entity_type, entity_id, verb, diff, context) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [tenantId, actorId, entityType, entityId, verb, diff, context],
  );
  res.status(201).json(result.rows[0]);
});