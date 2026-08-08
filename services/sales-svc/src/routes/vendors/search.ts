import { Router, Request, Response } from "express";
import { and, eq, ilike, or } from "drizzle-orm";
import { db } from "../../db.js";
import { vendorsTable, vendorContactsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

/* ── Search ── */
router.get("/", async (req: Request, res: Response) => {
  try {
    if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "vendors") === false) { res.json([]); return; }
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const pattern = `%${q}%`;

    // Search vendors by name
    const byName = await db
      .select()
      .from(vendorsTable)
      .where(
        and(
          eq(vendorsTable.tenantId, tid(req)),
          ilike(vendorsTable.name, pattern),
        ),
      )
      .limit(limit);

    // Search vendors via contact name or email
    const byContact = await db
      .selectDistinctOn([vendorContactsTable.vendorId], {
        vendorId: vendorContactsTable.vendorId,
      })
      .from(vendorContactsTable)
      .where(
        and(
          eq(vendorContactsTable.tenantId, tid(req)),
          or(
            ilike(vendorContactsTable.firstName, pattern),
            ilike(vendorContactsTable.lastName, pattern),
            ilike(vendorContactsTable.email, pattern),
          ),
        ),
      );

    // Collect vendor IDs from contact matches not already in byName
    const nameIds = new Set(byName.map(v => v.id));
    const contactVendorIds = byContact
      .map(c => c.vendorId)
      .filter(id => !nameIds.has(id));

    let contactVendors: typeof byName = [];
    if (contactVendorIds.length > 0) {
      contactVendors = await db
        .select()
        .from(vendorsTable)
        .where(
          and(
            eq(vendorsTable.tenantId, tid(req)),
            or(...contactVendorIds.map(id => eq(vendorsTable.id, id))),
          ),
        );
    }

    const combined = [...byName, ...contactVendors].slice(0, limit);
    const results = combined.map(r => ({
      id: r.id,
      type: "vendor",
      title: r.name,
      subtitle: r.description?.slice(0, 80),
      status: r.isActive ? "active" : "inactive",
      url: `/vendors/${r.id}`,
    }));
    res.json(results);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

export default router;
