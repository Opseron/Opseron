import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { catalogVolumePricingTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const volumePricingRouter = Router();

const createVolumePricingSchema = z.object({
  productId: z.string().uuid(),
  minQty: z.number().int().positive(),
  maxQty: z.number().int().positive().optional().nullable(),
  pricePerUnit: z.string().regex(/^\d+(\.\d+)?$/, "Must be a valid decimal number"),
  currency: z.string().default("USD"),
  label: z.string().optional().nullable(),
});

// GET /volume-pricing
volumePricingRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { productId } = req.query as { productId?: string };

  const conditions = [eq(catalogVolumePricingTable.tenantId, tenantId)];
  if (productId) conditions.push(eq(catalogVolumePricingTable.productId, productId));

  const tiers = await db
    .select()
    .from(catalogVolumePricingTable)
    .where(and(...conditions))
    .orderBy(catalogVolumePricingTable.minQty);

  return res.json({ tiers });
});

// POST /volume-pricing
volumePricingRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createVolumePricingSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { maxQty, label, ...rest } = parsed.data;

  const [tier] = await db
    .insert(catalogVolumePricingTable)
    .values({
      ...rest,
      tenantId,
      maxQty: maxQty ?? null,
      label: label ?? null,
    })
    .returning();

  return res.status(201).json(tier);
});

// DELETE /volume-pricing/:id
volumePricingRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const id = String(req.params.id);
  const [deleted] = await db
    .delete(catalogVolumePricingTable)
    .where(and(eq(catalogVolumePricingTable.id, id), eq(catalogVolumePricingTable.tenantId, tenantId)))
    .returning({ id: catalogVolumePricingTable.id });

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "Volume pricing tier not found");

  return res.json({ success: true, id });
});
