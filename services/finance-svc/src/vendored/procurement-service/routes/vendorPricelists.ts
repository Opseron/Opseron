import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, lte, gte, or, isNull } from "drizzle-orm";
import { db } from "../db.js";
import { procurementVendorPricelistsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const vendorPricelistsRouter = Router();

const createPricelistSchema = z.object({
  vendorId: z.string().uuid(),
  skuId: z.string().uuid(),
  unitCost: z.number().positive(),
  currency: z.string().default("USD"),
  minQuantity: z.number().int().positive().default(1),
  validFrom: z.string().datetime().optional(),
  validTo: z.string().datetime().optional(),
});

const updatePricelistSchema = createPricelistSchema.partial();

// GET /vendor-pricelists
vendorPricelistsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { vendorId, skuId } = req.query as { vendorId?: string; skuId?: string };

  const conditions = [eq(procurementVendorPricelistsTable.tenantId, tenantId)];
  if (vendorId) conditions.push(eq(procurementVendorPricelistsTable.vendorId, vendorId));
  if (skuId) conditions.push(eq(procurementVendorPricelistsTable.skuId, skuId));

  const rows = await db
    .select()
    .from(procurementVendorPricelistsTable)
    .where(and(...conditions));

  return res.json(rows);
});

// POST /vendor-pricelists
vendorPricelistsRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createPricelistSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { unitCost, validFrom, validTo, ...rest } = parsed.data;

  const [row] = await db
    .insert(procurementVendorPricelistsTable)
    .values({
      ...rest,
      tenantId,
      unitCost: String(unitCost),
      validFrom: validFrom ? new Date(validFrom) : null,
      validTo: validTo ? new Date(validTo) : null,
    })
    .returning();

  return res.status(201).json(row);
});

// PATCH /vendor-pricelists/:id
vendorPricelistsRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = updatePricelistSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { unitCost, validFrom, validTo, ...rest } = parsed.data;

  const updates: Record<string, unknown> = { ...rest };
  if (unitCost !== undefined) updates["unitCost"] = String(unitCost);
  if (validFrom !== undefined) updates["validFrom"] = new Date(validFrom);
  if (validTo !== undefined) updates["validTo"] = new Date(validTo);

  const [updated] = await db
    .update(procurementVendorPricelistsTable)
    .set(updates)
    .where(
      and(
        eq(procurementVendorPricelistsTable.id, req.params["id"] as string),
        eq(procurementVendorPricelistsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "Price list entry not found");
  return res.json(updated);
});

// DELETE /vendor-pricelists/:id
vendorPricelistsRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [deleted] = await db
    .delete(procurementVendorPricelistsTable)
    .where(
      and(
        eq(procurementVendorPricelistsTable.id, req.params["id"] as string),
        eq(procurementVendorPricelistsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "Price list entry not found");
  return res.json({ success: true });
});

/**
 * Look up the best matching price list entry for a vendor + SKU + quantity.
 * Returns the entry with the highest minQuantity that is <= the requested quantity,
 * and is currently valid (validFrom <= now <= validTo or validTo is null).
 */
export async function lookupVendorPrice(
  tenantId: string,
  vendorId: string,
  skuId: string,
  quantity: number,
): Promise<string | null> {
  const now = new Date();

  const rows = await db
    .select()
    .from(procurementVendorPricelistsTable)
    .where(
      and(
        eq(procurementVendorPricelistsTable.tenantId, tenantId),
        eq(procurementVendorPricelistsTable.vendorId, vendorId),
        eq(procurementVendorPricelistsTable.skuId, skuId),
        lte(procurementVendorPricelistsTable.minQuantity, quantity),
        or(
          isNull(procurementVendorPricelistsTable.validFrom),
          lte(procurementVendorPricelistsTable.validFrom, now),
        ),
        or(
          isNull(procurementVendorPricelistsTable.validTo),
          gte(procurementVendorPricelistsTable.validTo, now),
        ),
      ),
    );

  if (rows.length === 0) return null;

  // Pick the entry with the highest minQuantity (best tier for the quantity)
  rows.sort((a, b) => b.minQuantity - a.minQuantity);
  return rows[0]!.unitCost;
}
