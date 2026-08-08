import { Router, Request, Response } from "express";
import { and, eq, ilike, isNull, or } from "drizzle-orm";
import { db } from "../../db.js";
import { marketingCampaignsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";

export const searchRouter = Router();

const tid = (req: Request) => req.headers["x-tenant-id"] as string;

searchRouter.get("/", async (req: Request, res: Response) => {
  try {
    if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "marketing") === false) { res.json([]); return; }
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const pattern = `%${q}%`;

    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(marketingCampaignsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(marketingCampaignsTable.branchId, branchId), isNull(marketingCampaignsTable.branchId)));
    conditions.push(or(
      ilike(marketingCampaignsTable.name, pattern),
      ilike(marketingCampaignsTable.type, pattern),
      ilike(marketingCampaignsTable.status, pattern),
    ));

    const campaigns = await db.select().from(marketingCampaignsTable)
      .where(and(...conditions))
      .limit(limit);

    const results = campaigns.map(c => ({
      id: c.id, type: "campaign", title: c.name,
      subtitle: `${c.type ?? "campaign"} · ${c.status ?? ""}`.replace(/ · $/, ""),
      status: c.status,
      url: `/marketing/campaigns/${c.id}`,
    }));

    res.json(results);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});
