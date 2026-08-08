import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { catalogPricingTiersTable, catalogPricingHistoryTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const pricingTiersRouter = Router();

const createPricingTierSchema = z.object({
  skuId: z.string().uuid(),
  tierName: z.enum(["list", "partner", "distributor", "end_customer"]),
  unitPrice: z.string().regex(/^\d+(\.\d+)?$/, "Must be a valid decimal number"),
  currency: z.string().default("USD"),
  effectiveFrom: z.string().datetime().optional(),
  effectiveTo: z.string().datetime().optional(),
});

// GET /pricing-tiers?skuId=...
pricingTiersRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { skuId } = req.query as { skuId?: string };

  const conditions = [eq(catalogPricingTiersTable.tenantId, tenantId)];
  if (skuId) conditions.push(eq(catalogPricingTiersTable.skuId, skuId));

  const tiers = await db
    .select()
    .from(catalogPricingTiersTable)
    .where(and(...conditions));

  return res.json(tiers);
});

// POST /pricing-tiers
pricingTiersRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createPricingTierSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { effectiveFrom, effectiveTo, ...rest } = parsed.data;

  const [tier] = await db
    .insert(catalogPricingTiersTable)
    .values({
      ...rest,
      tenantId,
      effectiveFrom: effectiveFrom ? new Date(effectiveFrom) : undefined,
      effectiveTo: effectiveTo ? new Date(effectiveTo) : undefined,
    })
    .returning();

  return res.status(201).json(tier);
});

const patchPricingTierSchema = z.object({
  unitPrice: z.string().regex(/^\d+(\.\d+)?$/, "Must be a valid decimal number").optional(),
  currency: z.string().optional(),
  effectiveFrom: z.string().datetime().optional(),
  effectiveTo: z.string().datetime().optional(),
});

// PATCH /pricing-tiers/:id
pricingTiersRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const changedById = req.headers["x-user-id"] as string;
  if (!changedById) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-user-id header");

  const parsed = patchPricingTierSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const id = String(req.params.id);

  // Fetch current tier to capture previous price before updating
  const [existing] = await db
    .select()
    .from(catalogPricingTiersTable)
    .where(
      and(
        eq(catalogPricingTiersTable.id, id),
        eq(catalogPricingTiersTable.tenantId, tenantId),
      ),
    );

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Pricing tier not found");

  const { effectiveFrom, effectiveTo, ...rest } = parsed.data;

  const [updated] = await db
    .update(catalogPricingTiersTable)
    .set({
      ...rest,
      effectiveFrom: effectiveFrom ? new Date(effectiveFrom) : undefined,
      effectiveTo: effectiveTo ? new Date(effectiveTo) : undefined,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(catalogPricingTiersTable.id, id),
        eq(catalogPricingTiersTable.tenantId, tenantId),
      ),
    )
    .returning();

  // If price changed, record it in pricing history
  if (parsed.data.unitPrice !== undefined && parsed.data.unitPrice !== existing.unitPrice) {
    await db.insert(catalogPricingHistoryTable).values({
      tenantId,
      skuId: existing.skuId,
      previousPrice: existing.unitPrice,
      newPrice: parsed.data.unitPrice,
      currency: updated.currency,
      changedById,
      changedAt: new Date(),
    });
  }

  return res.json(updated);
});
