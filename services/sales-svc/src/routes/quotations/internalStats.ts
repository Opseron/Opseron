/**
 * Internal stats endpoints for quotation-service.
 * Called by reports-service kpiComputation — not exposed via API Gateway.
 */

import { Router, Request, Response } from "express";
import { eq, sql } from "drizzle-orm";
import { db } from "../../db.js";
import { quotationsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const internalStatsRouter = Router();

/**
 * GET /internal/stats/win-rate?tenantId=
 * Returns quote win rate (accepted / decided).
 */
internalStatsRouter.get("/stats/win-rate", async (req: Request, res: Response) => {
  const tenantId = (req.query["tenantId"] ?? req.headers["x-tenant-id"]) as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "tenantId is required");

  try {
    const [row] = await db
      .select({
        won:     sql<number>`count(*) filter (where ${quotationsTable.status} = 'accepted')::float`,
        decided: sql<number>`count(*) filter (where ${quotationsTable.status} in ('accepted','rejected','expired'))::float`,
      })
      .from(quotationsTable)
      .where(eq(quotationsTable.tenantId, tenantId));

    const won     = row?.won     ?? 0;
    const decided = row?.decided ?? 0;
    const rate    = decided === 0 ? 0 : Math.round((won / decided) * 10000) / 10000;
    return res.json({ value: rate });
  } catch {
    return res.json({ value: 0 });
  }
});
