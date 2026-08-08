import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "../../db.js";
import { catalogSkusTable, catalogProductsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

export const skusRouter = Router();

const createSkuSchema = z.object({
  productId: z.string().uuid(),
  skuCode: z.string().min(1),
  variantAttributes: z.record(z.unknown()).optional(),
  stockStatus: z.enum(["in_stock", "out_of_stock", "discontinued", "backordered"]).default("in_stock"),
});

const skuMetadataSchema = z.object({
  skuIds: z.array(z.string().uuid()).max(1000),
});

// GET /skus
skusRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const skus = await db
    .select()
    .from(catalogSkusTable)
    .where(eq(catalogSkusTable.tenantId, tenantId));

  return res.json(skus);
});

// GET /skus/:id — full SKU record for a single id (used by MRP to resolve names).
// Includes the joined product's name so consumers get a human-readable label.
skusRouter.get("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const id = String(req.params.id);
  const [row] = await db
    .select({
      sku: catalogSkusTable,
      product: catalogProductsTable,
    })
    .from(catalogSkusTable)
    .leftJoin(
      catalogProductsTable,
      and(
        eq(catalogSkusTable.productId, catalogProductsTable.id),
        eq(catalogProductsTable.tenantId, tenantId),
      ),
    )
    .where(
      and(
        eq(catalogSkusTable.id, id),
        eq(catalogSkusTable.tenantId, tenantId),
      ),
    );

  if (!row) return errorResponse(res, 404, "NOT_FOUND", "SKU not found");
  return res.json({ ...row.sku, productName: row.product?.name ?? null });
});

// POST /skus/internal/sku-metadata — bulk metadata lookup joining catalog_skus → catalog_products.
// Used by MRP (mrpRuns.ts) to fetch leadTime/orderMultiple/category for many SKUs at once.
skusRouter.post("/internal/sku-metadata", internalSkuMetadataHandler);

// POST /skus
skusRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createSkuSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [sku] = await db
    .insert(catalogSkusTable)
    .values({ ...parsed.data, tenantId })
    .returning();

  return res.status(201).json(sku);
});

// GET /skus/:id/status — used by commerce-service and procurement-service
skusRouter.get("/:id/status", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const id = String(req.params.id);
  const [sku] = await db
    .select({
      id: catalogSkusTable.id,
      isActive: catalogSkusTable.isActive,
      stockStatus: catalogSkusTable.stockStatus,
    })
    .from(catalogSkusTable)
    .where(
      and(
        eq(catalogSkusTable.id, id),
        eq(catalogSkusTable.tenantId, tenantId),
      ),
    );

  if (!sku) return errorResponse(res, 404, "NOT_FOUND", "SKU not found");

  return res.json({ skuId: sku.id, isActive: sku.isActive, stockStatus: sku.stockStatus });
});

// POST /skus/:id/deactivate
skusRouter.post("/:id/deactivate", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const id = String(req.params.id);
  const [sku] = await db
    .select()
    .from(catalogSkusTable)
    .where(
      and(
        eq(catalogSkusTable.id, id),
        eq(catalogSkusTable.tenantId, tenantId),
      ),
    );

  if (!sku) return errorResponse(res, 404, "NOT_FOUND", "SKU not found");
  if (!sku.isActive) return res.json(sku); // already inactive, idempotent

  // Check for open orders via commerce-service and procurement-service
  const hasOpenOrders = await checkOpenOrders(id, tenantId);
  if (hasOpenOrders) {
    return errorResponse(res, 409, "CONFLICT", "SKU_HAS_OPEN_ORDERS");
  }

  const [updated] = await db
    .update(catalogSkusTable)
    .set({ isActive: false, updatedAt: new Date() })
    .where(
      and(
        eq(catalogSkusTable.id, id),
        eq(catalogSkusTable.tenantId, tenantId),
      ),
    )
    .returning();

  return res.json(updated);
});

async function checkOpenOrders(skuId: string, tenantId: string): Promise<boolean> {
  const commerceUrl = process.env["COMMERCE_SERVICE_URL"] ?? "http://localhost:3003";
  const procurementUrl = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";

  try {
    const [commerceRes, procurementRes] = await Promise.allSettled([
      fetch(`${commerceUrl}/api/commerce/internal/skus/${skuId}/open-orders`, {
        headers: { "x-tenant-id": tenantId, ...internalAuthHeaders() },
      }),
      fetch(`${procurementUrl}/api/procurement/internal/skus/${skuId}/open-orders`, {
        headers: { "x-tenant-id": tenantId, ...internalAuthHeaders() },
      }),
    ]);

    for (const result of [commerceRes, procurementRes]) {
      if (result.status === "fulfilled" && result.value.ok) {
        const data = (await result.value.json()) as { hasOpenOrders?: boolean };
        if (data.hasOpenOrders) return true;
      }
    }
  } catch {
    // If downstream services are unreachable, allow deactivation to proceed
  }

  return false;
}

/**
 * Bulk SKU metadata lookup for internal consumers (e.g. MRP).
 * Tenant-scoped; only returns SKUs that exist AND belong to the requesting tenant.
 * Joined with catalog_products so product-derived fields (name/category/type/UOM) resolve.
 */
export async function internalSkuMetadataHandler(req: Request, res: Response) {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = skuMetadataSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const rows = await db
    .select({
      skuId: catalogSkusTable.id,
      skuCode: catalogSkusTable.skuCode,
      leadTimeDays: catalogSkusTable.leadTimeDays,
      orderMultiple: catalogSkusTable.orderMultiple,
      isActive: catalogSkusTable.isActive,
      productName: catalogProductsTable.name,
      category: catalogProductsTable.category,
      productType: catalogProductsTable.productType,
      unitOfMeasure: catalogProductsTable.unitOfMeasure,
    })
    .from(catalogSkusTable)
    .leftJoin(
      catalogProductsTable,
      and(
        eq(catalogSkusTable.productId, catalogProductsTable.id),
        eq(catalogProductsTable.tenantId, tenantId),
      ),
    )
    .where(
      and(
        eq(catalogSkusTable.tenantId, tenantId),
        inArray(catalogSkusTable.id, parsed.data.skuIds),
      ),
    );

  return res.json(
    rows.map((r) => ({
      skuId: r.skuId,
      skuCode: r.skuCode,
      productName: r.productName ?? null,
      category: r.category ?? null,
      leadTimeDays: r.leadTimeDays,
      orderMultiple: Number(r.orderMultiple),
      productType: r.productType,
      unitOfMeasure: r.unitOfMeasure,
      isActive: r.isActive,
    })),
  );
}
