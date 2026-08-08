import { Router, Request, Response } from "express";
import { and, eq, ilike, or } from "drizzle-orm";
import { db } from "../../db.js";
import { catalogProductsTable, catalogSkusTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { hasModuleAccess } from "@Opseron/shared/middleware/requirePermission.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

/* ── Global search — products + SKUs ── */
router.get("/", async (req: Request, res: Response) => {
  try {
    if (req.headers["x-user-role"] !== "admin" && hasModuleAccess(req.headers["x-module-roles"] as string | undefined, "catalog") === false) { res.json([]); return; }
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const pattern = `%${q}%`;
    const tenantId = tid(req);

    const [products, skus] = await Promise.all([
      db
        .select()
        .from(catalogProductsTable)
        .where(
          and(
            eq(catalogProductsTable.tenantId, tenantId),
            or(
              ilike(catalogProductsTable.name, pattern),
              ilike(catalogProductsTable.description, pattern),
              ilike(catalogProductsTable.category, pattern),
            ),
          ),
        )
        .limit(limit),
      db
        .select()
        .from(catalogSkusTable)
        .where(
          and(
            eq(catalogSkusTable.tenantId, tenantId),
            ilike(catalogSkusTable.skuCode, pattern),
          ),
        )
        .limit(limit),
    ]);

    const results = [
      ...products.map(p => ({
        id: p.id,
        type: "product",
        title: p.name,
        subtitle: p.category ?? p.description?.slice(0, 80) ?? undefined,
        status: p.lifecycleStatus,
        url: `/catalog/products/${p.id}`,
      })),
      ...skus.map(s => ({
        id: s.id,
        type: "sku",
        title: s.skuCode,
        subtitle: `SKU · ${s.stockStatus}`,
        status: s.isActive ? "active" : "inactive",
        url: `/catalog/skus/${s.id}`,
      })),
    ].slice(0, limit);

    res.json(results);
  } catch {
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
