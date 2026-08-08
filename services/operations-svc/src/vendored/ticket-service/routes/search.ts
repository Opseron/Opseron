import { Router, Request, Response } from "express";
import { and, eq, ilike, isNull, or } from "drizzle-orm";
import { db } from "../db.js";
import { ticketsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

/* ── Search ── */
router.get("/", async (req: Request, res: Response) => {
  try {
    if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "tickets") === false) { res.json([]); return; }
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const pattern = `%${q}%`;
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const conditions = [eq(ticketsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchId) conditions.push(or(eq(ticketsTable.branchId, branchId), isNull(ticketsTable.branchId)));
    conditions.push(or(
      ilike(ticketsTable.ticketNumber, pattern),
      ilike(ticketsTable.title, pattern),
      ilike(ticketsTable.description, pattern),
    ));
    const rows = await db
      .select()
      .from(ticketsTable)
      .where(and(...conditions))
      .limit(limit);
    const results = rows.map(r => ({
      id: r.id,
      type: "ticket",
      title: r.ticketNumber,
      subtitle: r.title,
      status: r.status,
      url: `/tickets/${r.id}`,
    }));
    res.json(results);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

export default router;
