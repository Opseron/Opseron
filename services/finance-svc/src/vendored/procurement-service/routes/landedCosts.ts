import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import pino from "pino";
import { db } from "../db.js";
import {
  procurementLandedCostsTable,
  procurementLandedCostLinesTable,
  procurementGoodsReceiptLinesTable,
  procurementPoLineItemsTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

const logger = pino({ base: { service: "procurement-service" } });

export const landedCostsRouter = Router();

// ── Schemas ────────────────────────────────────────────────────────────────

const createLandedCostSchema = z.object({
  goodsReceiptId: z.string().uuid(),
  name: z.string().min(1),
  vendorId: z.string().uuid().optional(),
  totalAmount: z.number().positive(),
  currency: z.string().default("USD"),
  allocationMethod: z.enum(["quantity", "value", "weight"]),
});

// ── Allocation logic ───────────────────────────────────────────────────────

interface GoodsReceiptLine {
  id: string;
  skuId: string;
  quantity: number;
  unitCost: number;
  weight?: number;
}

interface AllocationResult {
  lineId: string;
  skuId: string;
  allocatedAmount: number;
  basis: number;
}

export function allocateLandedCost(
  totalAmount: number,
  lines: GoodsReceiptLine[],
  method: "quantity" | "value" | "weight",
): AllocationResult[] {
  if (lines.length === 0) return [];

  let getBasis: (l: GoodsReceiptLine) => number;

  if (method === "quantity") {
    getBasis = (l) => l.quantity;
  } else if (method === "value") {
    getBasis = (l) => l.quantity * l.unitCost;
  } else {
    getBasis = (l) => l.quantity * (l.weight ?? 1);
  }

  const totalBasis = lines.reduce((sum, l) => sum + getBasis(l), 0);

  if (totalBasis === 0) {
    // Distribute evenly when basis is zero
    const even = totalAmount / lines.length;
    return lines.map((l) => ({ lineId: l.id, skuId: l.skuId, allocatedAmount: even, basis: 0 }));
  }

  const results: AllocationResult[] = lines.map((l) => ({
    lineId: l.id,
    skuId: l.skuId,
    allocatedAmount: (getBasis(l) / totalBasis) * totalAmount,
    basis: getBasis(l),
  }));

  // Rounding adjustment: ensure sum equals totalAmount exactly
  const allocated = results.reduce((s, r) => s + r.allocatedAmount, 0);
  const diff = totalAmount - allocated;
  if (Math.abs(diff) > 0.000001 && results.length > 0) {
    results[results.length - 1]!.allocatedAmount += diff;
  }

  return results;
}

// ── Routes ─────────────────────────────────────────────────────────────────

// GET /landed-costs
landedCostsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { goodsReceiptId } = req.query as { goodsReceiptId?: string };

  const conditions = [eq(procurementLandedCostsTable.tenantId, tenantId)];
  if (goodsReceiptId) {
    conditions.push(eq(procurementLandedCostsTable.goodsReceiptId, goodsReceiptId));
  }

  const rows = await db
    .select()
    .from(procurementLandedCostsTable)
    .where(and(...conditions));

  return res.json(rows);
});

// GET /landed-costs/:id
landedCostsRouter.get("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const id = req.params["id"] as string;

  const [landedCost] = await db
    .select()
    .from(procurementLandedCostsTable)
    .where(
      and(
        eq(procurementLandedCostsTable.id, id),
        eq(procurementLandedCostsTable.tenantId, tenantId),
      ),
    );

  if (!landedCost) return errorResponse(res, 404, "NOT_FOUND", "Landed cost not found");

  const lines = await db
    .select()
    .from(procurementLandedCostLinesTable)
    .where(eq(procurementLandedCostLinesTable.landedCostId, id));

  return res.json({ ...landedCost, lines });
});

// POST /landed-costs
landedCostsRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createLandedCostSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { totalAmount, ...rest } = parsed.data;

  const [row] = await db
    .insert(procurementLandedCostsTable)
    .values({
      ...rest,
      tenantId,
      totalAmount: String(totalAmount),
    })
    .returning();

  return res.status(201).json(row);
});

// POST /landed-costs/:id/validate
landedCostsRouter.post("/:id/validate", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const id = req.params["id"] as string;

  // Fetch the landed cost
  const [landedCost] = await db
    .select()
    .from(procurementLandedCostsTable)
    .where(
      and(
        eq(procurementLandedCostsTable.id, id),
        eq(procurementLandedCostsTable.tenantId, tenantId),
      ),
    );

  if (!landedCost) return errorResponse(res, 404, "NOT_FOUND", "Landed cost not found");
  if (landedCost.status === "validated") {
    return errorResponse(res, 422, "ERROR_422", "Landed cost is already validated");
  }

  // Fetch goods receipt lines for this receipt
  const receiptLines = await db
    .select()
    .from(procurementGoodsReceiptLinesTable)
    .where(
      and(
        eq(procurementGoodsReceiptLinesTable.goodsReceiptId, landedCost.goodsReceiptId),
        eq(procurementGoodsReceiptLinesTable.tenantId, tenantId),
      ),
    );

  if (receiptLines.length === 0) {
    return errorResponse(res, 422, "ERROR_422", "No goods receipt lines found for this receipt");
  }

  // Fetch PO line items to get unit costs
  const poLines = await db
    .select()
    .from(procurementPoLineItemsTable)
    .where(eq(procurementPoLineItemsTable.tenantId, tenantId));

  const poLineMap = new Map(poLines.map((l) => [l.id, l]));

  // Build GoodsReceiptLine objects for allocation
  const allocationLines: GoodsReceiptLine[] = receiptLines
    .filter((l) => l.skuId != null)
    .map((l) => {
      const poLine = poLineMap.get(l.poLineItemId);
      return {
        id: l.id,
        skuId: l.skuId!,
        quantity: l.receivedQuantity,
        unitCost: poLine ? parseFloat(poLine.unitCost) : 0,
        weight: undefined,
      };
    });

  if (allocationLines.length === 0) {
    return errorResponse(res, 422, "ERROR_422", "No allocatable lines found (all lines missing SKU)");
  }

  const method = landedCost.allocationMethod as "quantity" | "value" | "weight";
  const totalAmount = parseFloat(landedCost.totalAmount);
  const allocations = allocateLandedCost(totalAmount, allocationLines, method);

  // Insert allocation lines
  const insertedLines = [];
  for (const alloc of allocations) {
    const receiptLine = receiptLines.find((l) => l.id === alloc.lineId)!;
    const [line] = await db
      .insert(procurementLandedCostLinesTable)
      .values({
        tenantId,
        landedCostId: id,
        goodsReceiptLineId: alloc.lineId,
        skuId: alloc.skuId,
        allocatedAmount: alloc.allocatedAmount.toFixed(4),
        currency: landedCost.currency,
        quantity: method === "quantity" ? String(alloc.basis) : String(receiptLine.receivedQuantity),
        lineValue: method === "value" ? alloc.basis.toFixed(4) : null,
        weight: method === "weight" ? alloc.basis.toFixed(4) : null,
      })
      .returning();
    insertedLines.push(line);
  }

  // Update landed cost status
  const [updated] = await db
    .update(procurementLandedCostsTable)
    .set({ status: "validated", validatedAt: new Date(), updatedAt: new Date() })
    .where(eq(procurementLandedCostsTable.id, id))
    .returning();

  // Post the landed-cost capitalization to Finance_Service (GL + valuation history)
  const financeUrl = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
  const userId = req.headers["x-user-id"] as string | undefined;
  fetch(`${financeUrl}/api/finance/internal/landed-costs-recorded`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      ...(userId ? { "x-user-id": userId } : {}),
      ...internalAuthHeaders(),
    },
    body: JSON.stringify({
      tenantId,
      landedCostId: landedCost.id,
      goodsReceiptId: landedCost.goodsReceiptId,
      totalAmount: totalAmount,
      currency: landedCost.currency,
      allocationLines: allocations.map((alloc) => {
        const receiptLine = receiptLines.find((l) => l.id === alloc.lineId);
        return {
          skuId: alloc.skuId,
          allocatedAmount: alloc.allocatedAmount,
          quantity: receiptLine?.receivedQuantity ?? 1,
        };
      }),
    }),
  }).catch((err) => logger.warn({ err }, "Failed to emit landed_cost_posted event"));

  return res.json({ ...updated, lines: insertedLines });
});
