import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, sql, or, isNull } from "drizzle-orm";
import { db, pool } from "../db.js";
import {
  procurementPurchaseOrdersTable,
  procurementPoLineItemsTable,
  procurementGoodsReceiptsTable,
  procurementGoodsReceiptLinesTable,
} from "../schema/index.js";
import { lookupVendorPrice } from "./vendorPricelists.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { publishPurchaseOrderApproved } from "../kafka/producer.js";
import { enforceBudgetLimit } from "../../finance-service/routes/budgetControl.js";

export const purchaseOrdersRouter = Router();

const lineItemSchema = z.object({
  skuId: z.string().uuid().optional(),
  description: z.string().min(1),
  quantity: z.number().int().positive(),
  unitCost: z.number().positive(),
  accountId: z.string().uuid().optional(),
});

const currentFiscalPeriod = () => ({
  fiscalYear: new Date().getFullYear(),
  periodMonth: new Date().getMonth() + 1,
});

function isBudgetCode(err: unknown, code: string): boolean {
  return err instanceof Error && (err as Error & { code?: string }).code === code;
}

const createPoSchema = z.object({
  vendorId: z.string().uuid(),
  purchaseRequestId: z.string().uuid().optional(),
  deliveryAddress: z.string().optional(),
  paymentTerms: z.string().optional(),
  currency: z.string().default("USD"),
  lineItems: z.array(lineItemSchema).min(1),
});

/** Calls catalog-service to check if a SKU is active */
async function checkSkuActive(skuId: string, tenantId: string): Promise<boolean> {
  const catalogUrl = process.env["CATALOG_SERVICE_URL"] ?? "http://localhost:3003";
  try {
    const res = await fetch(`${catalogUrl}/api/catalog/skus/${skuId}/status`, {
      headers: { "x-tenant-id": tenantId },
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { isActive?: boolean };
    return data.isActive === true;
  } catch {
    // If catalog-service is unreachable, fail safe — reject
    return false;
  }
}

// GET /purchase-orders
purchaseOrdersRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
  const { cursor, limit = "50" } = req.query as Record<string, string | undefined>;
  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));

  const conditions = [eq(procurementPurchaseOrdersTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchIdStr) conditions.push(or(eq(procurementPurchaseOrdersTable.branchId, branchIdStr), isNull(procurementPurchaseOrdersTable.branchId)));
  if (cursor) conditions.push(sql`${procurementPurchaseOrdersTable.id} > ${cursor}` as ReturnType<typeof eq>);

  const rows = await db
    .select()
    .from(procurementPurchaseOrdersTable)
    .where(and(...conditions))
    .orderBy(procurementPurchaseOrdersTable.id)
    .limit(limitNum);

  const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
  return res.json({ items: rows, nextCursor });
});

// POST /purchase-orders
purchaseOrdersRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createPoSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { lineItems, ...poData } = parsed.data;

  // Validate all SKUs are active before creating line items (Req 12.3, 18.4)
  for (const item of lineItems) {
    if (item.skuId) {
      const isActive = await checkSkuActive(item.skuId, tenantId);
      if (!isActive) {
        return errorResponse(res, 422, "SKU_INACTIVE", `SKU ${item.skuId} is not active and cannot be added to a purchase order`);
      }
    }
  }

  // Auto-populate unit cost from vendor price list if available (18.4)
  const resolvedLineItems = await Promise.all(
    lineItems.map(async (item: z.infer<typeof lineItemSchema>) => {
      let unitCost = item.unitCost;
      if (item.skuId) {
        const priceListCost = await lookupVendorPrice(tenantId, parsed.data.vendorId, item.skuId, item.quantity);
        if (priceListCost !== null) {
          unitCost = parseFloat(priceListCost);
        }
      }
      return { ...item, unitCost };
    }),
  );

  const poNumber = `PO-${Date.now()}`;
  const total = resolvedLineItems.reduce((sum, item) => sum + item.quantity * item.unitCost, 0);

  // Enforce budget limits per line when an account is provided (finance integration)
  const budgetWarnings: string[] = [];
  for (const item of resolvedLineItems) {
    if (!item.accountId) continue;
    const amount = item.quantity * item.unitCost;
    try {
      await enforceBudgetLimit(tenantId, { accountId: item.accountId, amount, ...currentFiscalPeriod() });
    } catch (err) {
      if (isBudgetCode(err, "BUDGET_EXCEEDED")) {
        return errorResponse(res, 409, "BUDGET_EXCEEDED", (err as Error).message);
      }
      if (isBudgetCode(err, "BUDGET_WARNING")) {
        budgetWarnings.push((err as Error).message);
        void emitAuditEvent(tenantId, (req.headers["x-user-id"] as string) ?? null, "BUDGET_WARNING", "purchase_order_line", item.accountId, "procurement-service", "success", { severity: "warning", message: (err as Error).message, accountId: item.accountId, amount });
      } else {
        // Unexpected enforcement failure — do not block the PO, log and continue
        console.error("[purchase-orders] budget enforcement failed:", err);
      }
    }
  }

  const { po, insertedLines } = await db.transaction(async (tx) => {
    const [po] = await tx
      .insert(procurementPurchaseOrdersTable)
      .values({ ...poData, tenantId, poNumber, total: String(total), status: "draft", branchId: (req.headers["x-branch-id"] as string | undefined) ?? null })
      .returning();

    const insertedLines = await tx
      .insert(procurementPoLineItemsTable)
      .values(
        resolvedLineItems.map((item) => ({
          tenantId,
          purchaseOrderId: po!.id,
          skuId: item.skuId ?? null,
          description: item.description,
          quantity: item.quantity,
          unitCost: String(item.unitCost),
          lineTotal: String(item.quantity * item.unitCost),
        })),
      )
      .returning();

    return { po: po!, insertedLines };
  });

  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "purchase_order", po.id, "procurement-service", "success", { poNumber: po.poNumber, vendorId: parsed.data.vendorId, total: po.total });
  return res.status(201).json({ ...po, lineItems: insertedLines, budgetWarnings: budgetWarnings.length > 0 ? budgetWarnings : undefined });
});

// GET /purchase-orders/:id
purchaseOrdersRouter.get("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
  const conditions = [eq(procurementPurchaseOrdersTable.id, req.params["id"] as string), eq(procurementPurchaseOrdersTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchIdStr) conditions.push(or(eq(procurementPurchaseOrdersTable.branchId, branchIdStr), isNull(procurementPurchaseOrdersTable.branchId)));

  const [po] = await db
    .select()
    .from(procurementPurchaseOrdersTable)
    .where(
      and(...conditions),
    );

  if (!po) return errorResponse(res, 404, "NOT_FOUND", "Purchase order not found");

  const lineItems = await db
    .select()
    .from(procurementPoLineItemsTable)
    .where(eq(procurementPoLineItemsTable.purchaseOrderId, po.id));

  return res.json({ ...po, lineItems });
});

// PATCH /purchase-orders/:id
const updatePoSchema = z.object({
  status: z.string().optional(),
  expectedDate: z.string().datetime().optional(),
  notes: z.string().optional(),
  deliveryAddress: z.string().optional(),
  paymentTerms: z.string().optional(),
  currency: z.string().optional(),
});

purchaseOrdersRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = updatePoSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [po] = await db
    .select()
    .from(procurementPurchaseOrdersTable)
    .where(
      and(
        eq(procurementPurchaseOrdersTable.id, req.params["id"] as string),
        eq(procurementPurchaseOrdersTable.tenantId, tenantId),
      ),
    );

  if (!po) return errorResponse(res, 404, "NOT_FOUND", "Purchase order not found");

  const updateData: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.status !== undefined) updateData["status"] = parsed.data.status;
  if (parsed.data.expectedDate !== undefined) updateData["expectedDate"] = new Date(parsed.data.expectedDate);
  if (parsed.data.notes !== undefined) updateData["notes"] = parsed.data.notes;
  if (parsed.data.deliveryAddress !== undefined) updateData["deliveryAddress"] = parsed.data.deliveryAddress;
  if (parsed.data.paymentTerms !== undefined) updateData["paymentTerms"] = parsed.data.paymentTerms;
  if (parsed.data.currency !== undefined) updateData["currency"] = parsed.data.currency;

  const [updated] = await db
    .update(procurementPurchaseOrdersTable)
    .set(updateData)
    .where(
      and(
        eq(procurementPurchaseOrdersTable.id, req.params["id"] as string),
        eq(procurementPurchaseOrdersTable.tenantId, tenantId),
      ),
    )
    .returning();

  void emitAuditEvent(tenantId, userId ?? null, "UPDATE", "purchase_order", updated!.id, "procurement-service", "success", { poNumber: updated!.poNumber });
  return res.json(updated);
});

// DELETE /purchase-orders/:id
purchaseOrdersRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [po] = await db
    .select()
    .from(procurementPurchaseOrdersTable)
    .where(
      and(
        eq(procurementPurchaseOrdersTable.id, req.params["id"] as string),
        eq(procurementPurchaseOrdersTable.tenantId, tenantId),
      ),
    );

  if (!po) return errorResponse(res, 404, "NOT_FOUND", "Purchase order not found");
  if (po.status !== "draft") {
    return errorResponse(res, 422, "ERROR_422", "Only draft purchase orders can be deleted");
  }

  // Delete associated line items first
  await db
    .delete(procurementPoLineItemsTable)
    .where(eq(procurementPoLineItemsTable.purchaseOrderId, po.id));

  await db
    .delete(procurementPurchaseOrdersTable)
    .where(
      and(
        eq(procurementPurchaseOrdersTable.id, req.params["id"] as string),
        eq(procurementPurchaseOrdersTable.tenantId, tenantId),
      ),
    );

  void emitAuditEvent(tenantId, userId ?? null, "DELETE", "purchase_order", po.id, "procurement-service", "success", { poNumber: po.poNumber });
  return res.status(204).end();
});

// POST /purchase-orders/:id/status — advance status lifecycle
const validTransitions: Record<string, string[]> = {
  draft: ["sent", "cancelled"],
  sent: ["acknowledged", "cancelled"],
  acknowledged: ["partially_received", "received", "cancelled"],
  partially_received: ["received", "cancelled"],
  received: [],
  cancelled: [],
};

purchaseOrdersRouter.post("/:id/status", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { status: newStatus } = z.object({ status: z.string() }).parse(req.body);

  const [po] = await db
    .select()
    .from(procurementPurchaseOrdersTable)
    .where(
      and(
        eq(procurementPurchaseOrdersTable.id, req.params["id"] as string),
        eq(procurementPurchaseOrdersTable.tenantId, tenantId),
      ),
    );

  if (!po) return errorResponse(res, 404, "NOT_FOUND", "Purchase order not found");

  const allowed = validTransitions[po.status] ?? [];
  if (!allowed.includes(newStatus)) {
    return errorResponse(res, 422, "INVALID_STATUS_TRANSITION", `Cannot transition from ${po.status} to ${newStatus}`);
  }

  const [updated] = await db
    .update(procurementPurchaseOrdersTable)
    .set({ status: newStatus as typeof po.status, updatedAt: new Date() })
    .where(
      and(
        eq(procurementPurchaseOrdersTable.id, req.params["id"] as string),
        eq(procurementPurchaseOrdersTable.tenantId, tenantId),
      ),
    )
    .returning();

  return res.json(updated);
});

// POST /purchase-orders/:id/approve — approve a draft PO and publish Kafka event
purchaseOrdersRouter.post("/:id/approve", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string | undefined;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [po] = await db
    .select()
    .from(procurementPurchaseOrdersTable)
    .where(
      and(
        eq(procurementPurchaseOrdersTable.id, req.params["id"] as string),
        eq(procurementPurchaseOrdersTable.tenantId, tenantId),
      ),
    );

  if (!po) return errorResponse(res, 404, "NOT_FOUND", "Purchase order not found");
  if (po.status !== "draft") {
    return errorResponse(res, 422, "ERROR_422", "Only draft purchase orders can be approved");
  }

  const poLines = await db
    .select()
    .from(procurementPoLineItemsTable)
    .where(eq(procurementPoLineItemsTable.purchaseOrderId, po.id));

  // Re-enforce budget limits against stored lines when an account is present
  for (const line of poLines) {
    const accountId = (line as { accountId?: string | null }).accountId;
    if (!accountId) continue;
    const amount = line.quantity * Number(line.unitCost);
    try {
      await enforceBudgetLimit(tenantId, { accountId, amount, ...currentFiscalPeriod() });
    } catch (err) {
      if (isBudgetCode(err, "BUDGET_EXCEEDED")) {
        return errorResponse(res, 409, "BUDGET_EXCEEDED", (err as Error).message);
      }
      if (isBudgetCode(err, "BUDGET_WARNING")) {
        void emitAuditEvent(tenantId, (req.headers["x-user-id"] as string) ?? null, "BUDGET_WARNING", "purchase_order_line", accountId, "procurement-service", "success", { severity: "warning", message: (err as Error).message, accountId, amount });
      } else {
        console.error("[purchase-orders] budget enforcement failed on approve:", err);
      }
    }
  }

  const [updated] = await db
    .update(procurementPurchaseOrdersTable)
    .set({ status: "sent", updatedAt: new Date() })
    .where(
      and(
        eq(procurementPurchaseOrdersTable.id, req.params["id"] as string),
        eq(procurementPurchaseOrdersTable.tenantId, tenantId),
      ),
    )
    .returning();

  // Compute totalAmount from PO line items (Requirements 2.4, 2.5)
  const totalAmount = poLines.reduce(
    (sum, line) => sum + line.quantity * Number(line.unitCost),
    0,
  );

  publishPurchaseOrderApproved({
    eventId: crypto.randomUUID(),
    eventType: "purchase_order.approved",
    id: po.id,
    tenantId,
    purchaseOrderId: po.id,
    approvedBy: userId ?? "system",
    supplierId: po.vendorId ?? "",
    approvedAt: new Date().toISOString(),
    totalAmount,
    currency: po.currency ?? "USD",
  }).catch(() => {});

  return res.json(updated);
});

// POST /purchase-orders/:id/match-invoice — 3-way matching (18.5)
purchaseOrdersRouter.post("/:id/match-invoice", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { invoiceId } = z.object({ invoiceId: z.string().uuid() }).parse(req.body);

  // 1. Fetch the PO
  const [po] = await db
    .select()
    .from(procurementPurchaseOrdersTable)
    .where(
      and(
        eq(procurementPurchaseOrdersTable.id, req.params["id"] as string),
        eq(procurementPurchaseOrdersTable.tenantId, tenantId),
      ),
    );

  if (!po) return errorResponse(res, 404, "NOT_FOUND", "Purchase order not found");

  // 2. Fetch PO line items
  const poLines = await db
    .select()
    .from(procurementPoLineItemsTable)
    .where(eq(procurementPoLineItemsTable.purchaseOrderId, po.id));

  const poQuantity = poLines.reduce((sum, l) => sum + l.quantity, 0);
  const poUnitCost = poLines.length > 0 ? parseFloat(poLines[0]!.unitCost) : 0;

  // 3. Fetch goods receipts linked to this PO
  const receipts = await db
    .select()
    .from(procurementGoodsReceiptsTable)
    .where(
      and(
        eq(procurementGoodsReceiptsTable.purchaseOrderId, po.id),
        eq(procurementGoodsReceiptsTable.tenantId, tenantId),
      ),
    );

  const receiptIds = receipts.map((r) => r.id);
  let receivedQuantity = 0;
  if (receiptIds.length > 0) {
    const receiptLines = await db
      .select()
      .from(procurementGoodsReceiptLinesTable)
      .where(eq(procurementGoodsReceiptLinesTable.tenantId, tenantId));
    receivedQuantity = receiptLines
      .filter((l) => receiptIds.includes(l.goodsReceiptId))
      .reduce((sum, l) => sum + l.receivedQuantity, 0);
  }

  // 4. Fetch vendor invoice from Finance_Service
  const financeUrl = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
  let invoicedQuantity = 0;
  let invoicedUnitCost = 0;
  let invoiceTotal: number;
  let lineBased = false;

  try {
    const invoiceRes = await fetch(`${financeUrl}/api/finance/vendor-invoices/${invoiceId}`, {
      headers: { "x-tenant-id": tenantId },
    });
    if (!invoiceRes.ok) {
      return errorResponse(res, 404, "NOT_FOUND", "Vendor invoice not found");
    }
    const invoice = (await invoiceRes.json()) as {
      lines?: { quantity?: number; unitCost?: number; unitPrice?: number }[];
      total?: number;
    };
    invoiceTotal = Number(invoice.total ?? 0);
    if (invoice.lines && invoice.lines.length > 0) {
      lineBased = true;
      invoicedQuantity = invoice.lines.reduce((sum, l) => sum + (l.quantity ?? 0), 0);
      invoicedUnitCost = invoice.lines[0]?.unitCost ?? invoice.lines[0]?.unitPrice ?? 0;
    }
  } catch (_err) {
    return res.status(502).json({ error: "Failed to fetch vendor invoice from Finance Service" });
  }

  // 5. Compare quantities and prices. When the invoice has no line items
  // (header-only record), fall back to an amount-based comparison against the
  // PO total — a missing-lines invoice must never silently pass a line-level
  // match, nor be reported as a price mismatch it cannot prove.
  const PRICE_TOLERANCE = 0.01; // 1%
  let quantityMatch: boolean;
  let priceMatch: boolean;
  if (lineBased) {
    quantityMatch = receivedQuantity >= poQuantity && invoicedQuantity <= receivedQuantity;
    priceMatch =
      poUnitCost === 0 ||
      Math.abs(invoicedUnitCost - poUnitCost) / poUnitCost <= PRICE_TOLERANCE;
  } else {
    const poTotal = Number(po.total ?? 0);
    quantityMatch = false; // quantities cannot be verified without invoice lines
    priceMatch = poTotal > 0 && invoiceTotal > 0 && Math.abs(invoiceTotal - poTotal) / poTotal <= PRICE_TOLERANCE;
  }

  let status: "matched" | "quantity_mismatch" | "price_mismatch" | "partial_match";
  if (quantityMatch && priceMatch) {
    status = "matched";
  } else if (!priceMatch && !quantityMatch) {
    status = "partial_match";
  } else if (!priceMatch) {
    status = "price_mismatch";
  } else {
    status = "quantity_mismatch";
  }

  const qtyVariance = receivedQuantity - invoicedQuantity;
  const priceVariance = poUnitCost - invoicedUnitCost;
  const amountVariance = lineBased
    ? Number(po.total ?? 0) - Number((invoicedQuantity * invoicedUnitCost).toFixed(2))
    : Number(po.total ?? 0) - invoiceTotal;
  const matchStatus = status === "matched" ? "matched" : "exception";
  const match = await pool.query(
    `INSERT INTO procurement_three_way_matches (tenant_id, po_id, grn_id, vendor_invoice_id, qty_variance, price_variance, amount_variance, status, exception_reason, matched_by_id, matched_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW()) RETURNING *`,
    [tenantId, po.id, receipts[0]?.id ?? null, invoiceId, qtyVariance, priceVariance, amountVariance, matchStatus, matchStatus === "matched" ? null : status, req.headers["x-user-id"] ?? null],
  );

  return res.json({
    status,
    match: match.rows[0],
    details: {
      poQuantity,
      receivedQuantity,
      invoicedQuantity,
      poUnitCost,
      invoicedUnitCost,
      quantityMatch,
      priceMatch,
    },
  });
});
