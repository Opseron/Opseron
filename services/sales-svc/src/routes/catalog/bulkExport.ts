import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { eq, and, gte, lte, SQL } from "drizzle-orm";
import { db } from "../../db.js";
import { catalogProductsTable, catalogSkusTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";

export const bulkExportRouter = Router();

const exportQuerySchema = z.object({
  category: z.string().optional(),
  status: z.enum(["concept", "active", "end_of_life", "discontinued"]).optional(),
  dateFrom: z.string().datetime({ offset: true }).optional(),
  dateTo: z.string().datetime({ offset: true }).optional(),
  format: z.enum(["csv", "json"]).default("json"),
});

/** Serialize an array of objects to CSV string. */
function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]!);
  const escape = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return s.includes(",") || s.includes('"') || s.includes("\n")
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  const lines = [
    headers.join(","),
    ...rows.map((row) => headers.map((h) => escape(row[h])).join(",")),
  ];
  return lines.join("\n");
}

/**
 * GET /bulk-export
 * Query params: category, status, dateFrom, dateTo, format (csv|json)
 * Returns all matching products with their SKUs.
 * Enforces a 30-second timeout; responds with 504 if exceeded.
 */
bulkExportRouter.get("/", requirePermission("catalog", "read"), async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = exportQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  }

  const { category, status, dateFrom, dateTo, format } = parsed.data;

  // Build WHERE conditions
  const conditions: SQL[] = [eq(catalogProductsTable.tenantId, tenantId)];

  if (category) conditions.push(eq(catalogProductsTable.category, category));
  if (status) conditions.push(eq(catalogProductsTable.lifecycleStatus, status));
  if (dateFrom) conditions.push(gte(catalogProductsTable.createdAt, new Date(dateFrom)));
  if (dateTo) conditions.push(lte(catalogProductsTable.createdAt, new Date(dateTo)));

  // 30-second timeout enforced via Promise.race
  const queryPromise = db
    .select()
    .from(catalogProductsTable)
    .where(and(...conditions))
    .limit(10_000);

  const timeoutPromise = new Promise<null>((resolve) =>
    setTimeout(() => resolve(null), 30_000),
  );

  const products = await Promise.race([queryPromise, timeoutPromise]);

  if (products === null) {
    return errorResponse(res, 504, "ERROR_504", "Export timed out. Try narrowing your filter criteria.");
  }

  // Fetch SKUs for all returned products
  const productIds = products.map((p) => p.id);
  const skus =
    productIds.length > 0
      ? await db
          .select()
          .from(catalogSkusTable)
          .where(
            and(
              eq(catalogSkusTable.tenantId, tenantId),
            ),
          )
      : [];

  // Join SKUs onto products
  const skusByProduct = new Map<string, typeof skus>();
  for (const sku of skus) {
    if (!productIds.includes(sku.productId)) continue;
    const list = skusByProduct.get(sku.productId) ?? [];
    list.push(sku);
    skusByProduct.set(sku.productId, list);
  }

  const rows = products.map((p) => ({
    ...p,
    skus: skusByProduct.get(p.id) ?? [],
  }));

  if (format === "csv") {
    // Flatten for CSV: one row per SKU (or one row per product if no SKUs)
    const flatRows: Record<string, unknown>[] = [];
    for (const p of rows) {
      if (p.skus.length === 0) {
        flatRows.push({ ...p, skus: undefined, skuCode: "", skuId: "", stockStatus: "" });
      } else {
        for (const sku of p.skus) {
          flatRows.push({
            productId: p.id,
            productName: p.name,
            category: p.category,
            lifecycleStatus: p.lifecycleStatus,
            unitOfMeasure: p.unitOfMeasure,
            isActive: p.isActive,
            createdAt: p.createdAt,
            skuId: sku.id,
            skuCode: sku.skuCode,
            stockStatus: sku.stockStatus,
            variantAttributes: JSON.stringify(sku.variantAttributes ?? {}),
          });
        }
      }
    }

    const filename = `catalog-export-${Date.now()}.csv`;
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return res.send(toCsv(flatRows));
  }

  // JSON response
  const filename = `catalog-export-${Date.now()}.json`;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  return res.json(rows);
});
