/**
 * Internal stats endpoints for lead-service.
 * Called by reports-service kpiComputation — not exposed via API Gateway.
 */

import { Router, Request, Response } from "express";
import { eq, and, sql, or, isNull } from "drizzle-orm";
import { db } from "../../db.js";
import { opportunitiesTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const internalStatsRouter = Router();

/**
 * GET /internal/pipeline/value?tenantId=
 * Returns total estimated value of open opportunities.
 */
internalStatsRouter.get("/pipeline/value", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string | undefined;
  const branchId = req.headers["x-branch-id"] as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "tenantId is required");

  try {
    const conditions = [
      eq(opportunitiesTable.tenantId, tenantId),
      sql`${opportunitiesTable.stage} in ('prospect','qualification','proposal','negotiation')`,
    ] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));

    const [row] = await db
      .select({
        value: sql<number>`coalesce(sum(${opportunitiesTable.estimatedValue}::numeric), 0)::float`,
        currency: sql<string>`coalesce(max(${opportunitiesTable.currency}), 'USD')`,
      })
      .from(opportunitiesTable)
      .where(and(...conditions));
    return res.json({ value: row?.value ?? 0, currency: row?.currency ?? "USD" });
  } catch {
    return res.json({ value: 0, currency: "USD" });
  }
});

/**
 * GET /internal/stats/conversion?tenantId=
 * Returns opportunity win rate: closed_won / (closed_won + closed_lost) as percentage 0-100.
 */
internalStatsRouter.get("/stats/conversion", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string | undefined;
  const branchId = req.headers["x-branch-id"] as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "tenantId is required");

  try {
    const conditions = [eq(opportunitiesTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(opportunitiesTable.branchId, branchId), isNull(opportunitiesTable.branchId)));

    const [row] = await db
      .select({
        closedWon:  sql<number>`count(*) filter (where ${opportunitiesTable.stage} = 'closed_won')::float`,
        closedLost: sql<number>`count(*) filter (where ${opportunitiesTable.stage} = 'closed_lost')::float`,
      })
      .from(opportunitiesTable)
      .where(and(...conditions));

    const won  = row?.closedWon  ?? 0;
    const lost = row?.closedLost ?? 0;
    const total = won + lost;
    const value = total === 0 ? 0 : Math.round((won / total) * 10000) / 100;
    return res.json({ value });
  } catch {
    return res.json({ value: 0 });
  }
});
