import { Router } from "express";
import { z } from "zod";
import { eq, and, sql } from "drizzle-orm";
import { db } from "../db.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import {
  financePurchaseOrdersTable,
  financePurchaseOrderLinesTable,
  financeGoodsReceiptsTable,
  financeGoodsReceiptLinesTable,
  financeVendorInvoicesTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { enforceBudgetLimit } from "./budgetControl.js";

export const purchaseOrdersRouter = Router();

function getTenantId(req: import("express").Request): string | null {
  const h = req.headers["x-tenant-id"];
  return !h || Array.isArray(h) ? null : h;
}
function getUserId(req: import("express").Request): string {
  const h = req.headers["x-user-id"];
  return !h || Array.isArray(h) ? "system" : h;
}

const currentFiscalPeriod = () => ({
  fiscalYear: new Date().getFullYear(),
  periodMonth: new Date().getMonth() + 1,
});

function isBudgetCode(err: unknown, code: string): boolean {
  return err instanceof Error && (err as Error & { code?: string }).code === code;
}

const lineSchema = z.object({
  description: z.string().min(1),
  quantity: z.string().regex(/^\d+(\.\d+)?$/),
  unitPrice: z.string().regex(/^\d+(\.\d+)?$/),
  taxRateId: z.string().uuid().optional(),
  taxAmount: z.string().regex(/^\d+(\.\d+)?$/).default("0"),
  lineTotal: z.string().regex(/^\d+(\.\d+)?$/),
  accountId: z.string().uuid().optional(),
});

const createPOSchema = z.object({
  poNumber: z.string().min(1),
  vendorId: z.string().uuid(),
  orderDate: z.string().datetime(),
  expectedDeliveryDate: z.string().datetime().optional(),
  currency: z.string().default("USD"),
  notes: z.string().optional(),
  deliveryAddress: z.string().optional(),
  paymentTermsDays: z.number().int().min(0).default(30),
  lines: z.array(lineSchema).min(1),
});

// GET /purchase-orders
purchaseOrdersRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const orders = await db.select().from(financePurchaseOrdersTable)
    .where(eq(financePurchaseOrdersTable.tenantId, tenantId));
  res.json(orders);
});

// GET /purchase-orders/:id
purchaseOrdersRouter.get("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const [po] = await db.select().from(financePurchaseOrdersTable)
    .where(and(eq(financePurchaseOrdersTable.id, req.params.id as string), eq(financePurchaseOrdersTable.tenantId, tenantId)))
    .limit(1);
  if (!po) { errorResponse(res, 404, "NOT_FOUND", "Purchase order not found"); return; }
  const lines = await db.select().from(financePurchaseOrderLinesTable)
    .where(eq(financePurchaseOrderLinesTable.purchaseOrderId, po.id));
  res.json({ ...po, lines });
});

// POST /purchase-orders
purchaseOrdersRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const parsed = createPOSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }
  const { lines, ...header } = parsed.data;
  const subtotal = lines.reduce((s, l) => s + parseFloat(l.lineTotal), 0);
  const taxAmount = lines.reduce((s, l) => s + parseFloat(l.taxAmount), 0);
  const total = subtotal + taxAmount;

  // Enforce budget limits per line when an account is provided
  const budgetWarnings: string[] = [];
  for (const line of lines) {
    if (!line.accountId) continue;
    const amount = parseFloat(line.lineTotal);
    try {
      await enforceBudgetLimit(tenantId, { accountId: line.accountId, amount, ...currentFiscalPeriod() });
    } catch (err) {
      if (isBudgetCode(err, "BUDGET_EXCEEDED")) {
        return errorResponse(res, 409, "BUDGET_EXCEEDED", (err as Error).message);
      }
      if (isBudgetCode(err, "BUDGET_WARNING")) {
        budgetWarnings.push((err as Error).message);
        void emitAuditEvent(tenantId, getUserId(req), "BUDGET_WARNING", "purchase_order_line", line.accountId, "finance-service", "success", { severity: "warning", message: (err as Error).message, accountId: line.accountId, amount });
      } else {
        // Unexpected enforcement failure — do not block the PO, log and continue
        console.error("[purchase-orders] budget enforcement failed:", err);
      }
    }
  }

  const result = await db.transaction(async (tx) => {
    const [po] = await tx.insert(financePurchaseOrdersTable).values({
      tenantId,
      poNumber: header.poNumber,
      vendorId: header.vendorId,
      orderDate: new Date(header.orderDate),
      expectedDeliveryDate: header.expectedDeliveryDate ? new Date(header.expectedDeliveryDate) : undefined,
      currency: header.currency,
      notes: header.notes,
      deliveryAddress: header.deliveryAddress,
      paymentTermsDays: header.paymentTermsDays,
      subtotal: subtotal.toFixed(4),
      taxAmount: taxAmount.toFixed(4),
      total: total.toFixed(4),
      status: "draft",
      createdById: getUserId(req),
    }).returning();
    const insertedLines = await tx.insert(financePurchaseOrderLinesTable).values(
      lines.map(l => ({ tenantId, purchaseOrderId: po.id, ...l }))
    ).returning();
    return { ...po, lines: insertedLines };
  });
  void emitAuditEvent(tenantId, getUserId(req), "CREATE", "purchase_order", result.id, "finance-service", "success", { poNumber: result.poNumber });
  res.status(201).json({ ...result, budgetWarnings: budgetWarnings.length > 0 ? budgetWarnings : undefined });
});

// PATCH /purchase-orders/:id
purchaseOrdersRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const [po] = await db.select().from(financePurchaseOrdersTable)
    .where(and(eq(financePurchaseOrdersTable.id, req.params.id as string), eq(financePurchaseOrdersTable.tenantId, tenantId))).limit(1);
  if (!po) { errorResponse(res, 404, "NOT_FOUND", "Purchase order not found"); return; }
  if (po.status !== "draft") { errorResponse(res, 409, "CONFLICT", "Only draft POs can be edited"); return; }
  const patchSchema = z.object({
    notes: z.string().optional(),
    deliveryAddress: z.string().optional(),
    expectedDeliveryDate: z.string().datetime().optional(),
    paymentTermsDays: z.number().int().min(0).optional(),
  });
  const p = patchSchema.safeParse(req.body);
  if (!p.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }
  const updates: Record<string, unknown> = { ...p.data, updatedAt: new Date() };
  if (p.data.expectedDeliveryDate) updates.expectedDeliveryDate = new Date(p.data.expectedDeliveryDate);
  const [updated] = await db.update(financePurchaseOrdersTable).set(updates)
    .where(eq(financePurchaseOrdersTable.id, req.params.id as string)).returning();
  res.json(updated);
});

// POST /purchase-orders/:id/send — mark as sent to vendor
purchaseOrdersRouter.post("/:id/send", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const [po] = await db.select().from(financePurchaseOrdersTable)
    .where(and(eq(financePurchaseOrdersTable.id, req.params.id as string), eq(financePurchaseOrdersTable.tenantId, tenantId))).limit(1);
  if (!po) { errorResponse(res, 404, "NOT_FOUND", "Purchase order not found"); return; }
  if (po.status !== "draft") { errorResponse(res, 409, "CONFLICT", "Only draft POs can be sent"); return; }

  // Re-enforce budget limits against stored lines when an account is present
  const poLines = await db.select().from(financePurchaseOrderLinesTable)
    .where(eq(financePurchaseOrderLinesTable.purchaseOrderId, po.id));
  for (const line of poLines) {
    if (!line.accountId) continue;
    const amount = parseFloat(line.lineTotal);
    try {
      await enforceBudgetLimit(tenantId, { accountId: line.accountId, amount, ...currentFiscalPeriod() });
    } catch (err) {
      if (isBudgetCode(err, "BUDGET_EXCEEDED")) {
        return errorResponse(res, 409, "BUDGET_EXCEEDED", (err as Error).message);
      }
      if (isBudgetCode(err, "BUDGET_WARNING")) {
        void emitAuditEvent(tenantId, getUserId(req), "BUDGET_WARNING", "purchase_order_line", line.accountId, "finance-service", "success", { severity: "warning", message: (err as Error).message, accountId: line.accountId, amount });
      } else {
        console.error("[purchase-orders] budget enforcement failed on send:", err);
      }
    }
  }

  const [updated] = await db.update(financePurchaseOrdersTable)
    .set({ status: "sent", updatedAt: new Date() })
    .where(eq(financePurchaseOrdersTable.id, req.params.id as string)).returning();
  void emitAuditEvent(tenantId, getUserId(req), "UPDATE", "purchase_order", po.id, "finance-service", "success", { status: "sent" });
  res.json(updated);
});

// POST /purchase-orders/:id/receive — record goods receipt
const receiptSchema = z.object({
  receiptDate: z.string().datetime(),
  notes: z.string().optional(),
  lines: z.array(z.object({
    poLineId: z.string().uuid(),
    receivedQuantity: z.string().regex(/^\d+(\.\d+)?$/),
  })).min(1),
});

purchaseOrdersRouter.post("/:id/receive", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const [po] = await db.select().from(financePurchaseOrdersTable)
    .where(and(eq(financePurchaseOrdersTable.id, req.params.id as string), eq(financePurchaseOrdersTable.tenantId, tenantId))).limit(1);
  if (!po) { errorResponse(res, 404, "NOT_FOUND", "Purchase order not found"); return; }
  if (po.status === "cancelled" || po.status === "invoiced") {
    errorResponse(res, 409, "CONFLICT", "Cannot receive goods for a cancelled or fully invoiced PO"); return;
  }
  const parsed = receiptSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }
  const result = await db.transaction(async (tx) => {
    const [receipt] = await tx.insert(financeGoodsReceiptsTable).values({
      tenantId,
      purchaseOrderId: po.id,
      receiptDate: new Date(parsed.data.receiptDate),
      receivedById: getUserId(req),
      notes: parsed.data.notes,
    }).returning();
    await tx.insert(financeGoodsReceiptLinesTable).values(
      parsed.data.lines.map(l => ({ tenantId, goodsReceiptId: receipt.id, poLineId: l.poLineId, receivedQuantity: l.receivedQuantity }))
    );
    // Update received quantities on PO lines
    for (const l of parsed.data.lines) {
      await tx.update(financePurchaseOrderLinesTable)
        .set({ receivedQuantity: sql`${financePurchaseOrderLinesTable.receivedQuantity} + ${parseFloat(l.receivedQuantity)}` })
        .where(eq(financePurchaseOrderLinesTable.id, l.poLineId));
    }
    // Check if fully received
    const poLines = await tx.select().from(financePurchaseOrderLinesTable)
      .where(eq(financePurchaseOrderLinesTable.purchaseOrderId, po.id));
    const fullyReceived = poLines.every(l => parseFloat(l.receivedQuantity) >= parseFloat(l.quantity));
    const newStatus = fullyReceived ? "received" : "partially_received";
    await tx.update(financePurchaseOrdersTable).set({ status: newStatus, updatedAt: new Date() })
      .where(eq(financePurchaseOrdersTable.id, po.id));
    return { receipt, status: newStatus };
  });
  void emitAuditEvent(tenantId, getUserId(req), "UPDATE", "purchase_order", po.id, "finance-service", "success", { action: "goods_receipt" });
  res.status(201).json(result);
});

// GET /purchase-orders/:id/match — 3-way match status
purchaseOrdersRouter.get("/:id/match", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const [po] = await db.select().from(financePurchaseOrdersTable)
    .where(and(eq(financePurchaseOrdersTable.id, req.params.id as string), eq(financePurchaseOrdersTable.tenantId, tenantId))).limit(1);
  if (!po) { errorResponse(res, 404, "NOT_FOUND", "Purchase order not found"); return; }
  const [poLines, receipts, vendorInvoices] = await Promise.all([
    db.select().from(financePurchaseOrderLinesTable).where(eq(financePurchaseOrderLinesTable.purchaseOrderId, po.id)),
    db.select().from(financeGoodsReceiptsTable).where(eq(financeGoodsReceiptsTable.purchaseOrderId, po.id)),
    db.select().from(financeVendorInvoicesTable).where(eq(financeVendorInvoicesTable.tenantId, tenantId)),
  ]);
  const totalOrdered = poLines.reduce((s, l) => s + parseFloat(l.lineTotal), 0);
  const totalReceived = poLines.reduce((s, l) => s + parseFloat(l.receivedQuantity) * parseFloat(l.unitPrice), 0);
  const matchedInvoices = vendorInvoices.filter(i => i.journalEntryId); // simplified linkage
  const totalInvoiced = matchedInvoices.reduce((s, i) => s + parseFloat(i.total), 0);
  const isMatched = Math.abs(totalOrdered - totalReceived) < 0.01 && Math.abs(totalReceived - totalInvoiced) < 0.01;
  res.json({
    purchaseOrderId: po.id,
    poNumber: po.poNumber,
    totalOrdered: parseFloat(totalOrdered.toFixed(2)),
    totalReceived: parseFloat(totalReceived.toFixed(2)),
    totalInvoiced: parseFloat(totalInvoiced.toFixed(2)),
    receiptsCount: receipts.length,
    isMatched,
    matchStatus: isMatched ? "matched" : totalReceived === 0 ? "pending_receipt" : "partial",
  });
});
