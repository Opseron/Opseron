import { Router } from "express";
import { eq, and, gte, lte, desc } from "drizzle-orm";
import { db } from "../../db.js";
import { catalogPricingHistoryTable, catalogSkusTable, catalogProductsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const pricingHistoryRouter = Router();

const PAGE_SIZE = 50;

function parsePage(raw: unknown): number {
  const n = parseInt(String(raw), 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

// GET /skus/:id/pricing-history
pricingHistoryRouter.get("/skus/:id/pricing-history", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const skuId = String(req.params.id);

  // Verify SKU exists for this tenant
  const [sku] = await db
    .select({ id: catalogSkusTable.id })
    .from(catalogSkusTable)
    .where(and(eq(catalogSkusTable.id, skuId), eq(catalogSkusTable.tenantId, tenantId)));

  if (!sku) return errorResponse(res, 404, "NOT_FOUND", "SKU not found");

  const { dateFrom, dateTo, page: pageRaw } = req.query as Record<string, string | undefined>;
  const page = parsePage(pageRaw);
  const offset = (page - 1) * PAGE_SIZE;

  const conditions = [
    eq(catalogPricingHistoryTable.tenantId, tenantId),
    eq(catalogPricingHistoryTable.skuId, skuId),
  ];
  if (dateFrom) conditions.push(gte(catalogPricingHistoryTable.changedAt, new Date(dateFrom)));
  if (dateTo) conditions.push(lte(catalogPricingHistoryTable.changedAt, new Date(dateTo)));

  const where = and(...conditions);

  const [rows, countRows] = await Promise.all([
    db
      .select()
      .from(catalogPricingHistoryTable)
      .where(where)
      .orderBy(desc(catalogPricingHistoryTable.changedAt))
      .limit(PAGE_SIZE)
      .offset(offset),
    db
      .select({ id: catalogPricingHistoryTable.id })
      .from(catalogPricingHistoryTable)
      .where(where),
  ]);

  return res.json({ data: rows, page, total: countRows.length });
});

// GET /products/:id/pricing-history
pricingHistoryRouter.get("/products/:id/pricing-history", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const productId = String(req.params.id);

  // Verify product exists for this tenant
  const [product] = await db
    .select({ id: catalogProductsTable.id })
    .from(catalogProductsTable)
    .where(and(eq(catalogProductsTable.id, productId), eq(catalogProductsTable.tenantId, tenantId)));

  if (!product) return errorResponse(res, 404, "NOT_FOUND", "Product not found");

  const { dateFrom, dateTo, page: pageRaw } = req.query as Record<string, string | undefined>;
  const page = parsePage(pageRaw);
  const offset = (page - 1) * PAGE_SIZE;

  // Join pricing history through SKUs to get product-level history
  const baseQuery = db
    .select({ history: catalogPricingHistoryTable })
    .from(catalogPricingHistoryTable)
    .innerJoin(
      catalogSkusTable,
      and(
        eq(catalogPricingHistoryTable.skuId, catalogSkusTable.id),
        eq(catalogSkusTable.productId, productId),
        eq(catalogSkusTable.tenantId, tenantId),
      ),
    )
    .where(
      and(
        eq(catalogPricingHistoryTable.tenantId, tenantId),
        ...(dateFrom ? [gte(catalogPricingHistoryTable.changedAt, new Date(dateFrom))] : []),
        ...(dateTo ? [lte(catalogPricingHistoryTable.changedAt, new Date(dateTo))] : []),
      ),
    );

  const [rows, countRows] = await Promise.all([
    baseQuery
      .orderBy(desc(catalogPricingHistoryTable.changedAt))
      .limit(PAGE_SIZE)
      .offset(offset),
    db
      .select({ id: catalogPricingHistoryTable.id })
      .from(catalogPricingHistoryTable)
      .innerJoin(
        catalogSkusTable,
        and(
          eq(catalogPricingHistoryTable.skuId, catalogSkusTable.id),
          eq(catalogSkusTable.productId, productId),
          eq(catalogSkusTable.tenantId, tenantId),
        ),
      )
      .where(
        and(
          eq(catalogPricingHistoryTable.tenantId, tenantId),
          ...(dateFrom ? [gte(catalogPricingHistoryTable.changedAt, new Date(dateFrom))] : []),
          ...(dateTo ? [lte(catalogPricingHistoryTable.changedAt, new Date(dateTo))] : []),
        ),
      ),
  ]);

  return res.json({ data: rows.map((r) => r.history), page, total: countRows.length });
});
