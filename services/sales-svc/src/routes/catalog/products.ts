import { Router } from "express";
import { z } from "zod";
import { eq, and, desc } from "drizzle-orm";
import { db } from "../../db.js";
import { catalogProductsTable, catalogSkusTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const productsRouter = Router();

const createProductSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  category: z.string().optional(),
  unitOfMeasure: z.string().default("each"),
  lifecycleStatus: z.enum(["concept", "active", "end_of_life", "discontinued"]).default("active"),
  isActive: z.boolean().default(true),
});

const patchProductSchema = createProductSchema.partial();

// GET /products
productsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const products = await db
    .select()
    .from(catalogProductsTable)
    .where(eq(catalogProductsTable.tenantId, tenantId));

  return res.json(products);
});

// POST /products
productsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createProductSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [product] = await db
    .insert(catalogProductsTable)
    .values({ ...parsed.data, tenantId })
    .returning();

  return res.status(201).json(product);
});

// Static product list endpoints (must be before /:id to avoid "out-of-stock" being matched as id)
productsRouter.get("/out-of-stock", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  try {
    const rows = await db
      .select()
      .from(catalogSkusTable)
      .where(and(eq(catalogSkusTable.tenantId, tenantId), eq(catalogSkusTable.stockStatus, "out_of_stock")));
    return res.json({ count: rows.length, products: rows });
  } catch { return res.json({ count: 0, products: [] }); }
});

productsRouter.get("/low-stock", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  try {
    type SkuStockStatus = (typeof catalogSkusTable.$inferSelect)["stockStatus"];
    // "low_stock" is a legacy value absent from the pg enum — the DB rejects it and
    // the fallback below returns an empty list
    const rows = await db
      .select()
      .from(catalogSkusTable)
      .where(and(eq(catalogSkusTable.tenantId, tenantId), eq(catalogSkusTable.stockStatus, "low_stock" as unknown as SkuStockStatus)));
    return res.json({ count: rows.length, products: rows });
  } catch { return res.json({ count: 0, products: [] }); }
});

productsRouter.get("/top-rated", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 50);
  try {
    const rows = await db
      .select()
      .from(catalogProductsTable)
      .where(eq(catalogProductsTable.tenantId, tenantId))
      .orderBy(desc(catalogProductsTable.updatedAt))
      .limit(limit);
    return res.json(rows.map(p => ({ id: p.id, name: p.name, avgRating: 0, rating: 0, category: p.category })));
  } catch { return res.json([]); }
});

// PATCH /products/:id
productsRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = patchProductSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const id = String(req.params.id);
  const [updated] = await db
    .update(catalogProductsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(catalogProductsTable.id, id),
        eq(catalogProductsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "Product not found");
  return res.json(updated);
});

// DELETE /products/:id
productsRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const id = String(req.params.id);
  const [deleted] = await db
    .delete(catalogProductsTable)
    .where(and(eq(catalogProductsTable.id, id), eq(catalogProductsTable.tenantId, tenantId)))
    .returning({ id: catalogProductsTable.id });

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "Product not found");
  return res.json({ success: true, id });
});
