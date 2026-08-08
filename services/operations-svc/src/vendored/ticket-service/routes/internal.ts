import { Router } from "express";
import { eq, and, count, sql } from "drizzle-orm";
import pino from "pino";
import { db } from "../db.js";
import { ticketsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const logger = pino({ level: process.env["LOG_LEVEL"] ?? "info", base: { service: "ticket-service" } });

const router = Router();

/**
 * GET /internal/accounts/:accountId/ticket-stats
 * Returns ticket health metrics for a given account, used by CRM health score computation.
 */
router.get("/accounts/:accountId/ticket-stats", async (req, res) => {
  const { accountId } = req.params as { accountId: string };
  const tenantId = req.headers["x-tenant-id"] as string | undefined;

  try {
    const conditions = tenantId
      ? and(eq(ticketsTable.reportedById, accountId), eq(ticketsTable.tenantId, tenantId))
      : eq(ticketsTable.reportedById, accountId);

    const [stats] = await db
      .select({
        openTickets: sql<number>`count(*) filter (where ${ticketsTable.status} not in ('resolved','closed'))::int`,
        criticalCount: sql<number>`count(*) filter (where ${ticketsTable.priority} = 'critical' and ${ticketsTable.status} not in ('resolved','closed'))::int`,
        totalTickets: count(),
        avgResolutionDays: sql<number>`
          coalesce(
            avg(
              extract(epoch from (${ticketsTable.resolvedAt} - ${ticketsTable.createdAt})) / 86400.0
            ) filter (where ${ticketsTable.resolvedAt} is not null),
            0
          )::float
        `,
      })
      .from(ticketsTable)
      .where(conditions);

    return res.json({
      openTickets: stats?.openTickets ?? 0,
      criticalCount: stats?.criticalCount ?? 0,
      totalTickets: stats?.totalTickets ?? 0,
      avgResolutionDays: Math.round((stats?.avgResolutionDays ?? 0) * 10) / 10,
    });
  } catch (err) {
    logger.error({ err, accountId }, "[ticket-service/internal] ticket-stats error");
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/**
 * GET /internal/stats/sla?tenantId=
 * Returns SLA compliance rate — called by reports-service kpiComputation.
 */
router.get("/stats/sla", async (req, res) => {
  const tenantId = (req.query["tenantId"] ?? req.headers["x-tenant-id"]) as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "tenantId is required");

  try {
    const [row] = await db
      .select({
        compliant: sql<number>`count(*) filter (where resolved_at is not null and sla_breached = false)::float`,
        resolved:  sql<number>`count(*) filter (where resolved_at is not null)::float`,
      })
      .from(ticketsTable)
      .where(eq(ticketsTable.tenantId, tenantId));

    const compliant = row?.compliant ?? 0;
    const resolved  = row?.resolved  ?? 0;
    const rate = resolved === 0 ? 0 : Math.round((compliant / resolved) * 10000) / 10000;
    return res.json({ value: rate });
  } catch {
    return res.json({ value: 0 });
  }
});

export default router;
