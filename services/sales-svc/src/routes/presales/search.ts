import { Router, Request, Response } from "express";
import { and, eq, isNull, or } from "drizzle-orm";
import { db } from "../../db.js";
import { presalesRequestsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

/* ── Search ── */
router.get("/", async (req: Request, res: Response) => {
  try {
    if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "presales") === false) { res.json([]); return; }
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(presalesRequestsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(presalesRequestsTable.branchId, branchId), isNull(presalesRequestsTable.branchId)));
    const all = await db.query.presalesRequestsTable.findMany({ where: and(...conditions), limit: 200 });
    const lower = q.toLowerCase();
    const results = all
      .filter(r =>
        r.title.toLowerCase().includes(lower) ||
        (r.description ?? "").toLowerCase().includes(lower)
      )
      .slice(0, limit)
      .map(r => ({ id: r.id, type: "presales", title: r.title, subtitle: r.description?.slice(0, 80), status: r.status, url: `/presales/${r.id}` }));
    res.json(results);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

export default router;
