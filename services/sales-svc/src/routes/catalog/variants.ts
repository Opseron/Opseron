import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { catalogSkusTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

// Mounted at /products/:id/variants — Express mergeParams required
export const variantsRouter = Router({ mergeParams: true });

const createVariantSchema = z.object({
  skuCode: z.string().min(1, "skuCode is required"),
  variantAttributes: z.record(z.unknown()).optional().default({}),
  stockStatus: z
    .enum(["in_stock", "out_of_stock", "discontinued", "backordered"])
    .default("in_stock"),
  isActive: z.boolean().default(true),
});

const updateVariantSchema = z.object({
  skuCode: z.string().min(1).optional(),
  variantAttributes: z.record(z.unknown()).optional(),
  stockStatus: z
    .enum(["in_stock", "out_of_stock", "discontinued", "backordered"])
    .optional(),
  isActive: z.boolean().optional(),
});

/**
 * GET /products/:id/variants
 * List all variants (SKUs) for a product, including JSONB attributes.
 */
variantsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const productId = String((req.params as Record<string, string>)["id"]);

  const variants = await db
    .select()
    .from(catalogSkusTable)
    .where(
      and(
        eq(catalogSkusTable.productId, productId),
        eq(catalogSkusTable.tenantId, tenantId),
      ),
    );

  return res.json(variants);
});

/**
 * POST /products/:id/variants
 * Create a new variant for a product.
 * Validates required attribute keys; returns 422 on missing keys.
 */
variantsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const productId = String((req.params as Record<string, string>)["id"]);

  const parsed = createVariantSchema.safeParse(req.body);
  if (!parsed.success) {
    const errors = parsed.error.issues.map((issue) => ({
      field: issue.path.join(".") || "unknown",
      message: issue.message,
    }));
    return errorResponse(res, 422, "VALIDATION_ERROR", "Validation failed", { errors } as Record<string, unknown>);
  }

  const { variantAttributes, ...rest } = parsed.data;

  // Validate required attribute keys are present (non-null, non-empty string values)
  const attributeErrors: { field: string; message: string }[] = [];
  if (variantAttributes) {
    for (const [key, value] of Object.entries(variantAttributes)) {
      if (value === null || value === undefined || value === "") {
        attributeErrors.push({
          field: `variantAttributes.${key}`,
          message: `Attribute "${key}" must have a non-empty value`,
        });
      }
    }
  }

  if (attributeErrors.length > 0) {
    return errorResponse(res, 422, "VALIDATION_ERROR", "Validation failed", { errors: attributeErrors } as Record<string, unknown>);
  }

  const [variant] = await db
    .insert(catalogSkusTable)
    .values({ ...rest, variantAttributes, productId, tenantId })
    .returning();

  return res.status(201).json(variant);
});

/**
 * PUT /products/:id/variants/:variantId
 * Update variant attributes (and other fields) for a specific variant.
 */
variantsRouter.put("/:variantId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const productId = String((req.params as Record<string, string>)["id"]);
  const variantId = String((req.params as Record<string, string>)["variantId"]);

  const parsed = updateVariantSchema.safeParse(req.body);
  if (!parsed.success) {
    const errors = parsed.error.issues.map((issue) => ({
      field: issue.path.join(".") || "unknown",
      message: issue.message,
    }));
    return errorResponse(res, 422, "VALIDATION_ERROR", "Validation failed", { errors } as Record<string, unknown>);
  }

  const [updated] = await db
    .update(catalogSkusTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(catalogSkusTable.id, variantId),
        eq(catalogSkusTable.productId, productId),
        eq(catalogSkusTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "Variant not found");
  return res.json(updated);
});

/**
 * DELETE /products/:id/variants/:variantId
 * Delete a variant and return a confirmation response.
 */
variantsRouter.delete("/:variantId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const productId = String((req.params as Record<string, string>)["id"]);
  const variantId = String((req.params as Record<string, string>)["variantId"]);

  const [deleted] = await db
    .delete(catalogSkusTable)
    .where(
      and(
        eq(catalogSkusTable.id, variantId),
        eq(catalogSkusTable.productId, productId),
        eq(catalogSkusTable.tenantId, tenantId),
      ),
    )
    .returning({ id: catalogSkusTable.id });

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "Variant not found");

  return res.json({ success: true, message: "Variant deleted" });
});
