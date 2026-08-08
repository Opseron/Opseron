import { Router, Request, Response } from "express";
import { and, eq, ilike, or } from "drizzle-orm";
import { db } from "../../db.js";
import { profilesTable } from "../../schema/users/index.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";

const router = Router();

router.get("/", async (req: Request, res: Response) => {
  try {
    if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "hr") === false) { res.json([]); return; }
    const tenantId = String(req.headers["x-tenant-id"] ?? "").trim();
    const requesterUserId = String(req.headers["x-user-id"] ?? "").trim();
    if (!tenantId || !requesterUserId) { res.status(401).json({ error: "auth.sessionExpired" }); return; }
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.max(1, Math.min(parseInt(String(req.query["limit"] ?? "10"), 10), 50));
    if (!q) { res.status(400).json({ error: "users.search.queryRequired" }); return; }
    const pattern = `%${q}%`;
    const rows = await db.select().from(profilesTable).where(
      and(eq(profilesTable.tenantId, tenantId), eq(profilesTable.isActive, true), or(
        ilike(profilesTable.firstName, pattern), ilike(profilesTable.lastName, pattern), ilike(profilesTable.email, pattern),
      )),
    ).limit(limit);
    const results = rows.map(r => ({ id: r.userId, type: "user", firstName: r.firstName, lastName: r.lastName, email: r.email, avatarUrl: r.avatarUrl ?? null }));
    res.json(results);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

export default router;
