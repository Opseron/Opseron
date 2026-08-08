import { Router } from "express";
import { eq, and, gte, lte, SQL } from "drizzle-orm";
import { db } from "../db.js";
import { complianceAuditLogTable } from "../schema/index.js";

export const auditLogRouter = Router();

const PAGE_SIZE = 50;

// GET /audit-log
// Query params: actionType, actorId, dateFrom, dateTo, outcome, page
auditLogRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const { actionType, actorId, dateFrom, dateTo, outcome, page } = req.query as Record<string, string | undefined>;

  const pageNum = Math.max(1, parseInt(page ?? "1", 10) || 1);
  const offset = (pageNum - 1) * PAGE_SIZE;

  const conditions: SQL[] = [eq(complianceAuditLogTable.tenantId, tenantId)];

  if (actionType) conditions.push(eq(complianceAuditLogTable.actionType, actionType));
  if (actorId) conditions.push(eq(complianceAuditLogTable.actorId, actorId));
  if (outcome) conditions.push(eq(complianceAuditLogTable.outcome, outcome));
  if (dateFrom) conditions.push(gte(complianceAuditLogTable.occurredAt, new Date(dateFrom)));
  if (dateTo) conditions.push(lte(complianceAuditLogTable.occurredAt, new Date(dateTo)));

  const rows = await db
    .select()
    .from(complianceAuditLogTable)
    .where(and(...conditions))
    .orderBy(complianceAuditLogTable.occurredAt)
    .limit(PAGE_SIZE)
    .offset(offset);

  return res.json({ data: rows, page: pageNum, pageSize: PAGE_SIZE });
});

// GET /audit-log/export
// Query params: dateFrom, dateTo (required)
auditLogRouter.get("/export", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const { dateFrom, dateTo } = req.query as Record<string, string | undefined>;

  if (!dateFrom || !dateTo) {
    return res.status(400).json({ error: "dateFrom and dateTo are required for export" });
  }

  const from = new Date(dateFrom);
  const to = new Date(dateTo);

  if (isNaN(from.getTime()) || isNaN(to.getTime())) {
    return res.status(400).json({ error: "Invalid date range: dateFrom and dateTo must be valid ISO dates" });
  }

  if (from > to) {
    return res.status(400).json({ error: "Invalid date range: dateFrom must be before dateTo" });
  }

  const rows = await db
    .select()
    .from(complianceAuditLogTable)
    .where(
      and(
        eq(complianceAuditLogTable.tenantId, tenantId),
        gte(complianceAuditLogTable.occurredAt, from),
        lte(complianceAuditLogTable.occurredAt, to),
      ),
    )
    .orderBy(complianceAuditLogTable.occurredAt);

  // Build CSV
  const header = "id,actionType,actorId,targetResourceId,targetResourceType,outcome,occurredAt\n";
  const csvRows = rows.map((r) =>
    [r.id, r.actionType, r.actorId, r.targetResourceId, r.targetResourceType, r.outcome, r.occurredAt?.toISOString() ?? ""]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(","),
  );

  const csv = header + csvRows.join("\n");

  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="audit-log-${dateFrom}-${dateTo}.csv"`);
  return res.send(csv);
});
