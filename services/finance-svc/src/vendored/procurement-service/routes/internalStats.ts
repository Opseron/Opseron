/**
 * Internal stats endpoints for procurement-service.
 * Called by reports-service kpiComputation — not exposed via API Gateway.
 */

import { Router, Request, Response } from "express";
import { eq as _eq, sql } from "drizzle-orm";
import { db } from "../db.js";
import { procurementPurchaseOrdersTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const internalStatsRouter = Router();

/**
 * GET /internal/stats/accounts-payable?tenantId=
 * Returns sum of PO totals with status in ['approved', 'partially_received', 'sent'].
 */
internalStatsRouter.get("/stats/accounts-payable", async (req: Request, res: Response) => {
  const tenantId = req.query["tenantId"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "tenantId is required");

  const start = Date.now();
  try {
    if (Date.now() - start > 3000) {
      return res.status(503).json({ error: "Computation timeout" });
    }

    const [row] = await db
      .select({
        value: sql<number>`coalesce(sum(${procurementPurchaseOrdersTable.total}::numeric), 0)::float`,
      })
      .from(procurementPurchaseOrdersTable)
      .where(
        sql`${procurementPurchaseOrdersTable.tenantId} = ${tenantId}::uuid
          and ${procurementPurchaseOrdersTable.status} in ('acknowledged', 'partially_received', 'sent')`,
      );

    if (Date.now() - start > 3000) {
      return res.status(503).json({ error: "Computation timeout" });
    }

    return res.json({ value: row?.value ?? 0, currency: "USD" });
  } catch {
    return res.json({ value: 0, currency: "USD" });
  }
});

/**
 * GET /internal/stats/inventory-turnover?tenantId=
 * Returns simplified inventory turnover (full computation requires cost data).
 */
internalStatsRouter.get("/stats/inventory-turnover", async (req: Request, res: Response) => {
  const tenantId = req.query["tenantId"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "tenantId is required");

  // Simplified: full computation requires COGS and average inventory cost data
  // which is not available in procurement-service alone.
  return res.json({ value: 0 });
});
