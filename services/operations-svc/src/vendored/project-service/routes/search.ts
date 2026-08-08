import { Router, Request, Response } from "express";
import { and, eq, ilike, isNull, or } from "drizzle-orm";
import { db } from "../db.js";
import { projectsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

/* ── Search ── */
router.get("/", async (req: Request, res: Response) => {
  try {
    if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "projects") === false) { res.json([]); return; }
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const pattern = `%${q}%`;
    const conditions = [
      eq(projectsTable.tenantId, tid(req)),
      or(
        ilike(projectsTable.name, pattern),
        ilike(projectsTable.description, pattern),
      ),
    ] as Parameters<typeof and>;
    const branchId = req.headers["x-branch-id"] as string | undefined;
    if (branchId) conditions.push(or(eq(projectsTable.branchId, branchId), isNull(projectsTable.branchId)));
    const rows = await db
      .select()
      .from(projectsTable)
      .where(and(...conditions))
      .limit(limit);
    const results = rows.map(r => ({
      id: r.id,
      type: "project",
      title: r.name,
      subtitle: r.description?.slice(0, 80),
      status: r.status,
      url: `/projects/${r.id}`,
    }));
    res.json(results);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

export default router;
