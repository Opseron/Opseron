import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, or, isNull } from "drizzle-orm";
import { db } from "../../db.js";
import {
  commerceReturnOrdersTable,
  commerceReturnOrderLinesTable,
} from "../../schema/index.js";
import pino from "pino";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

export const returnOrdersRouter = Router();

const logger = pino({ base: { service: "commerce-service" } });

// ─── Validation schemas ────────────────────────────────────────────────────

const returnLineSchema = z.object({
  originalOrderLineId: z.string().uuid(),
  skuId: z.string().uuid(),
  quantity: z.string().regex(/^\d+(\.\d{1,4})?$/),
  unitPrice: z.string().regex(/^\d+(\.\d{1,2})?$/),
  currency: z.string().default("USD"),
  condition: z.enum(["resalable", "damaged", "destroyed"]).default("resalable"),
  restockLocation: z.string().optional(),
});

const createReturnOrderSchema = z.object({
  originalOrderId: z.string().uuid(),
  reason: z.enum(["defective", "wrong_item", "not_needed", "damaged_in_transit", "other"]),
  notes: z.string().optional(),
  lines: z.array(returnLineSchema).min(1),
});

const updateReturnOrderSchema = z.object({
  reason: z.enum(["defective", "wrong_item", "not_needed", "damaged_in_transit", "other"]).optional(),
  notes: z.string().optional(),
  status: z.enum(["draft", "received", "completed", "cancelled"]).optional(),
});

function generateReturnNumber(tenantId: string): string {
  const ts = Date.now().toString(36).toUpperCase();
  const suffix = tenantId.slice(0, 4).toUpperCase();
  return `RET-${suffix}-${ts}`;
}

// ─── GET /return-orders ────────────────────────────────────────────────────

returnOrdersRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { status } = req.query;
  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
  const conditions = [eq(commerceReturnOrdersTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchIdStr) conditions.push(or(eq(commerceReturnOrdersTable.branchId, branchIdStr), isNull(commerceReturnOrdersTable.branchId)));

  const rows = await db
    .select()
    .from(commerceReturnOrdersTable)
    .where(and(...conditions));

  const filtered = status ? rows.filter((r) => r.status === status) : rows;
  return res.json(filtered);
});

// ─── GET /return-orders/:id ────────────────────────────────────────────────

returnOrdersRouter.get("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const id = req.params["id"] as string;

  const [returnOrder] = await db
    .select()
    .from(commerceReturnOrdersTable)
    .where(
      and(
        eq(commerceReturnOrdersTable.id, id),
        eq(commerceReturnOrdersTable.tenantId, tenantId),
      ),
    );

  if (!returnOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const lines = await db
    .select()
    .from(commerceReturnOrderLinesTable)
    .where(eq(commerceReturnOrderLinesTable.returnOrderId, returnOrder.id));

  return res.json({ ...returnOrder, lines });
});

// ─── POST /return-orders ───────────────────────────────────────────────────

returnOrdersRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createReturnOrderSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { lines, ...orderData } = parsed.data;
  const returnNumber = generateReturnNumber(tenantId);
  const branchId = req.headers["x-branch-id"] as string | undefined;

  const [returnOrder] = await db
    .insert(commerceReturnOrdersTable)
    .values({ ...orderData, tenantId, returnNumber, status: "draft", branchId: branchId ?? null })
    .returning();

  if (lines.length && returnOrder) {
    await db.insert(commerceReturnOrderLinesTable).values(
      lines.map((line) => ({ ...line, tenantId, returnOrderId: returnOrder.id })),
    );
  }

  return res.status(201).json(returnOrder);
});

// ─── PATCH /return-orders/:id ──────────────────────────────────────────────

returnOrdersRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = updateReturnOrderSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const id = req.params["id"] as string;

  const [existing] = await db
    .select()
    .from(commerceReturnOrdersTable)
    .where(
      and(
        eq(commerceReturnOrdersTable.id, id),
        eq(commerceReturnOrdersTable.tenantId, tenantId),
      ),
    );

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const [updated] = await db
    .update(commerceReturnOrdersTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(commerceReturnOrdersTable.id, existing.id))
    .returning();

  return res.json(updated);
});

// ─── DELETE /return-orders/:id ─────────────────────────────────────────────

returnOrdersRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const id = req.params["id"] as string;

  const [existing] = await db
    .select()
    .from(commerceReturnOrdersTable)
    .where(
      and(
        eq(commerceReturnOrdersTable.id, id),
        eq(commerceReturnOrdersTable.tenantId, tenantId),
      ),
    );

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (existing.status !== "draft") {
    return errorResponse(res, 422, "INVALID_STATUS", "Only draft return orders can be cancelled");
  }

  const [updated] = await db
    .update(commerceReturnOrdersTable)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(eq(commerceReturnOrdersTable.id, existing.id))
    .returning();

  return res.json(updated);
});

// ─── POST /return-orders/:id/receive ──────────────────────────────────────
// Tasks 41.4 + 41.5: inventory restoration + credit note creation

returnOrdersRouter.post("/:id/receive", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const id = req.params["id"] as string;

  const [returnOrder] = await db
    .select()
    .from(commerceReturnOrdersTable)
    .where(
      and(
        eq(commerceReturnOrdersTable.id, id),
        eq(commerceReturnOrdersTable.tenantId, tenantId),
      ),
    );

  if (!returnOrder) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (returnOrder.status !== "draft") {
    return errorResponse(res, 422, "INVALID_STATUS", "Only draft return orders can be received");
  }

  // Mark as received
  await db
    .update(commerceReturnOrdersTable)
    .set({ status: "received", receivedAt: new Date(), updatedAt: new Date() })
    .where(eq(commerceReturnOrdersTable.id, returnOrder.id));

  // Fetch return lines
  const lines = await db
    .select()
    .from(commerceReturnOrderLinesTable)
    .where(eq(commerceReturnOrderLinesTable.returnOrderId, returnOrder.id));

  // ── 41.4: Restore inventory for resalable items ──────────────────────────
  const procurementUrl = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
  const resalableLines = lines.filter((l) => l.condition === "resalable");

  for (const line of resalableLines) {
    try {
      await fetch(`${procurementUrl}/api/procurement/internal/inventory/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, ...internalAuthHeaders() },
        body: JSON.stringify({
          tenantId,
          skuId: line.skuId,
          quantity: parseFloat(line.quantity),
          location: line.restockLocation ?? "default",
          reason: "return_receipt",
          referenceId: returnOrder.id,
        }),
      });
    } catch (err) {
      logger.warn({ err, skuId: line.skuId, tenantId }, "Failed to restore inventory for returned item");
    }
  }

  // ── 41.5: Create credit note in Finance_Service ──────────────────────────
  const totalAmount = lines.reduce(
    (sum, l) => sum + parseFloat(l.quantity) * parseFloat(l.unitPrice),
    0,
  );

  let creditNoteId: string | undefined;
  const financeUrl = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";

  try {
    const creditRes = await fetch(`${financeUrl}/api/finance/internal/credit-notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, ...internalAuthHeaders() },
      body: JSON.stringify({
        tenantId,
        referenceType: "return_order",
        referenceId: returnOrder.id,
        originalOrderId: returnOrder.originalOrderId,
        amount: totalAmount,
        currency: lines[0]?.currency ?? "USD",
        lines: lines.map((l) => ({
          skuId: l.skuId,
          quantity: parseFloat(l.quantity),
          unitPrice: parseFloat(l.unitPrice),
          amount: parseFloat(l.quantity) * parseFloat(l.unitPrice),
        })),
      }),
    });

    if (creditRes.ok) {
      const creditData = (await creditRes.json()) as { id?: string };
      creditNoteId = creditData.id;
    } else {
      logger.warn({ status: creditRes.status, tenantId }, "Finance_Service credit note creation failed");
    }
  } catch (err) {
    logger.warn({ err, tenantId }, "Failed to create credit note in Finance_Service");
  }

  // Mark as completed
  const [completed] = await db
    .update(commerceReturnOrdersTable)
    .set({
      status: "completed",
      completedAt: new Date(),
      creditNoteId: creditNoteId ?? null,
      updatedAt: new Date(),
    })
    .where(eq(commerceReturnOrdersTable.id, returnOrder.id))
    .returning();

  return res.json({ ...completed, lines });
});
