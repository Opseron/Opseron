import { Router } from "express";
import { eq, gte, lte, gt, asc } from "drizzle-orm";
import { db } from "../db.js";
import { financeAuditLogTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";

export const auditLogRouter = Router();

function getTenantId(req: import("express").Request): string | null {
  const h = req.headers["x-tenant-id"];
  return !h || Array.isArray(h) ? null : h;
}

// GET /audit-log
auditLogRouter.get("/", requirePermission("finance_invoices", "read"), async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }

  const { entityType, entityId, userId, from, to, limit: limitStr, cursor } = req.query as Record<string, string | undefined>;
  const limit = Math.min(parseInt(limitStr ?? "100", 10), 500);

  let query = db.select().from(financeAuditLogTable)
    .where(eq(financeAuditLogTable.tenantId, tenantId))
    .$dynamic();

  if (entityType) query = query.where(eq(financeAuditLogTable.entityType, entityType));
  if (entityId) query = query.where(eq(financeAuditLogTable.entityId, entityId));
  if (userId) query = query.where(eq(financeAuditLogTable.userId, userId));
  if (from) query = query.where(gte(financeAuditLogTable.createdAt, new Date(from)));
  if (to) query = query.where(lte(financeAuditLogTable.createdAt, new Date(to)));
  if (cursor) query = query.where(gt(financeAuditLogTable.id, cursor));

  const logs = await query.orderBy(asc(financeAuditLogTable.id)).limit(limit);
  const nextCursor = logs.length === limit ? (logs.at(-1)?.["id"] ?? null) : null;
  res.json({ logs, count: logs.length, nextCursor });
});

// POST /audit-log — internal endpoint to write audit entries from other services
auditLogRouter.post("/", requirePermission("finance_invoices", "write"), async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const { userId, action, entityType, entityId, changes, ipAddress, userAgent } = req.body as {
    userId: string; action: string; entityType: string; entityId: string;
    changes?: Record<string, unknown>; ipAddress?: string; userAgent?: string;
  };
  if (!userId || !action || !entityType || !entityId) {
    errorResponse(res, 422, "ERROR_422", "Missing required fields: userId, action, entityType, entityId"); return;
  }
  const [log] = await db.insert(financeAuditLogTable).values({
    tenantId,
    userId,
    action,
    entityType,
    entityId,
    changes,
    ipAddress: ipAddress ?? (req.ip ?? undefined),
    userAgent: userAgent ?? req.headers["user-agent"],
  }).returning();
  res.status(201).json(log);
});
