import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, or, isNull, desc, sql } from "drizzle-orm";
import { db } from "../../db.js";
import { commerceOrdersTable, commerceOrderLineItemsTable, catalogSkusTable, catalogProductsTable } from "../../schema/index.js";
import pino from "pino";
import { publishOrderConfirmed, publishOrderCancelled, publishOrderStatusChanged, publishOrderShipped } from "../../kafka/producer.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { checkOptimisticLock, buildConflictResponse } from "@Opseron/shared/optimisticLock.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

export const ordersRouter = Router();

const logger = pino({ base: { service: "commerce-service" } });

const lineItemSchema = z.object({
  skuId: z.string().uuid().optional(),
  description: z.string().min(1),
  quantity: z.number().int().positive(),
  unitPrice: z.string().regex(/^\d+(\.\d{1,2})?$/),
  lineTotal: z.string().regex(/^\d+(\.\d{1,2})?$/),
});

type LineItem = z.infer<typeof lineItemSchema>;

const createOrderSchema = z.object({
  quotationId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  currency: z.string().default("USD"),
  subtotal: z.string().regex(/^\d+(\.\d{1,2})?$/).default("0"),
  taxAmount: z.string().regex(/^\d+(\.\d{1,2})?$/).default("0"),
  total: z.string().regex(/^\d+(\.\d{1,2})?$/).default("0"),
  lineItems: z.array(lineItemSchema).optional(),
});

const cancelOrderSchema = z.object({
  cancellationReason: z.string().min(1),
});

const patchOrderSchema = z.object({
  status: z.enum(["draft", "confirmed", "in_fulfillment", "partially_shipped", "shipped", "delivered", "cancelled"]).optional(),
  customerId: z.string().uuid().optional(),
  currency: z.string().optional(),
  subtotal: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  taxAmount: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  total: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  notes: z.string().optional(),
});

function generateOrderNumber(tenantId: string): string {
  const ts = Date.now().toString(36).toUpperCase();
  const suffix = tenantId.slice(0, 4).toUpperCase();
  return `ORD-${suffix}-${ts}`;
}

/**
 * Best-effort rollback of an order confirmation's downstream side effects:
 * releases the inventory reservation and voids the AR journal entry. Never
 * throws — failures are logged so an operator can reconcile leftovers.
 */
async function compensateOrderConfirmation(
  tenantId: string,
  userId: string,
  orderId: string,
  reserveLines: { skuId: string; warehouseLocation: string; quantity: number }[],
  journalEntryId: string | undefined,
): Promise<void> {
  const procurementUrl = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
  try {
    const unreserveRes = await fetch(`${procurementUrl}/api/procurement/internal/unreserve`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        ...(userId ? { "x-user-id": userId } : {}),
        ...internalAuthHeaders(),
      },
      body: JSON.stringify({ orderId, lines: reserveLines }),
    });
    if (!unreserveRes.ok) {
      logger.warn({ tenantId, orderId, status: unreserveRes.status }, "Order confirm compensation: inventory unreserve returned non-2xx");
    }
  } catch (err) {
    logger.warn({ err, tenantId, orderId }, "Order confirm compensation: inventory unreserve call failed");
  }

  if (!journalEntryId) return;
  const financeUrl = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
  try {
    const voidRes = await fetch(`${financeUrl}/api/finance/internal/journal-entries/${journalEntryId}/reverse`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        ...(userId ? { "x-user-id": userId } : {}),
        ...internalAuthHeaders(),
      },
    });
    if (!voidRes.ok) {
      logger.warn({ tenantId, orderId, journalEntryId, status: voidRes.status }, "Order confirm compensation: journal reverse returned non-2xx");
    }
  } catch (err) {
    logger.warn({ err, tenantId, orderId, journalEntryId }, "Order confirm compensation: journal reverse call failed");
  }
}

/**
 * Reverts the status claim made by an order confirmation that failed downstream:
 * the order returns to draft and the confirmation timestamp is cleared so a
 * retry can pick it up. Best-effort — failures are logged for reconciliation.
 */
async function revertOrderConfirmation(
  tenantId: string,
  orderId: string,
): Promise<void> {
  try {
    await db
      .update(commerceOrdersTable)
      .set({ status: "draft", confirmedAt: null, updatedAt: new Date() })
      .where(and(eq(commerceOrdersTable.id, orderId), eq(commerceOrdersTable.tenantId, tenantId), eq(commerceOrdersTable.status, "confirmed")));
  } catch (err) {
    logger.warn({ err, tenantId, orderId }, "Order confirm compensation: status revert to draft failed");
  }
}

/**
 * Best-effort resolution of a SKU id for a commerce line item that lacks one
 * (quote.accepted orders carry description-only lines — P3.6.1 gap). Matches the
 * line's description against the catalog product name and backfills the stored
 * line so the inventory reservation stays populated and a later manual confirm
 * does not 422 on an empty reserveLines array.
 */

/** Case-insensitive trimmed equality between a line description and a product name. */
export function isSkuDescriptionMatch(description: string, productName: string): boolean {
  return description.trim().toLowerCase() === productName.trim().toLowerCase();
}

async function resolveSkuIdByDescription(tenantId: string, description: string): Promise<string | null> {
  const candidates = await db
    .select({ id: catalogSkusTable.id, productName: catalogProductsTable.name })
    .from(catalogSkusTable)
    .innerJoin(catalogProductsTable, eq(catalogSkusTable.productId, catalogProductsTable.id))
    .where(
      and(
        eq(catalogSkusTable.tenantId, tenantId),
        eq(catalogSkusTable.isActive, true),
        sql`${catalogProductsTable.name} ilike ${`%${description}%`}`,
      ),
    )
    .limit(20);
  const exact = candidates.find((c) => isSkuDescriptionMatch(description, c.productName));
  return exact?.id ?? null;
}

/**
 * Builds the `/internal/reserve` / `/internal/unreserve` payload lines from an
 * order's line items, backfilling missing skuIds by catalog description match.
 * Line items whose SKU can still not be resolved are skipped (non-inventory
 * lines do not block the order flow).
 */
async function buildReserveLines(
  tenantId: string,
  lineItems: Array<typeof commerceOrderLineItemsTable.$inferSelect>,
): Promise<{ skuId: string; warehouseLocation: string; quantity: number }[]> {
  const reserveLines: { skuId: string; warehouseLocation: string; quantity: number }[] = [];
  for (const li of lineItems) {
    let skuId = li.skuId;
    if (!skuId) {
      const resolvedId = await resolveSkuIdByDescription(tenantId, li.description);
      if (resolvedId) {
        await db.update(commerceOrderLineItemsTable).set({ skuId: resolvedId }).where(eq(commerceOrderLineItemsTable.id, li.id));
        skuId = resolvedId;
      }
    }
    if (!skuId) continue;
    const [sku] = await db
      .select({ defaultWarehouseLocation: catalogSkusTable.defaultWarehouseLocation })
      .from(catalogSkusTable)
      .where(and(eq(catalogSkusTable.id, skuId), eq(catalogSkusTable.tenantId, tenantId)))
      .limit(1);
    reserveLines.push({ skuId, warehouseLocation: sku?.defaultWarehouseLocation ?? "DEFAULT", quantity: li.quantity });
  }
  return reserveLines;
}

/** Best-effort release of an order's inventory reservation (order cancellation). */
async function releaseInventoryReservation(
  tenantId: string,
  orderId: string,
  reserveLines: { skuId: string; warehouseLocation: string; quantity: number }[],
  userId: string,
): Promise<void> {
  if (reserveLines.length === 0) return;
  const procurementUrl = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
  try {
    const res = await fetch(`${procurementUrl}/api/procurement/internal/unreserve`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        ...(userId ? { "x-user-id": userId } : {}),
        ...internalAuthHeaders(),
      },
      body: JSON.stringify({ orderId, lines: reserveLines }),
    });
    if (!res.ok) {
      logger.warn({ tenantId, orderId, status: res.status }, "Order cancel: inventory unreserve returned non-2xx");
    }
  } catch (err) {
    logger.warn({ err, tenantId, orderId }, "Order cancel: inventory unreserve call failed");
  }
}

/** Best-effort AR revenue reversal for a cancelled order that was confirmed. */
async function reverseOrderArJournal(tenantId: string, order: { id: string; orderNumber: string; total: string }): Promise<void> {
  const financeUrl = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
  const now = new Date();
  try {
    const res = await fetch(`${financeUrl}/api/finance/internal/journal-entries`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system", ...internalAuthHeaders() },
      body: JSON.stringify({
        referenceType: "sales_order_cancelled",
        referenceId: order.id,
        description: `AR reversal for cancelled order ${order.orderNumber}`,
        periodYear: now.getFullYear(),
        periodMonth: now.getMonth() + 1,
        lines: [
          { accountCode: "sales_revenue", debit: order.total, credit: "0", description: "Revenue reversal (order cancelled)" },
          { accountCode: "accounts_receivable", debit: "0", credit: order.total, description: "AR reversal (order cancelled)" },
        ],
      }),
    });
    if (!res.ok) {
      logger.warn({ tenantId, orderId: order.id, status: res.status }, "Order cancel: AR reversal journal returned non-2xx");
    }
  } catch (err) {
    logger.warn({ err, tenantId, orderId: order.id }, "Order cancel: AR reversal journal call failed");
  }
}

// GET /orders
ordersRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
  const conditions = [eq(commerceOrdersTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchIdStr) conditions.push(or(eq(commerceOrdersTable.branchId, branchIdStr), isNull(commerceOrdersTable.branchId)));

  const { cursor, limit = "1000", accountId } = req.query as Record<string, string | undefined>;
  const limitNum = Math.min(1000, Math.max(1, parseInt(limit ?? "1000", 10) || 1000));
  if (cursor) conditions.push(sql`${commerceOrdersTable.id} > ${cursor}`);
  if (accountId) conditions.push(eq(commerceOrdersTable.customerId, accountId));

  const orders = await db
    .select()
    .from(commerceOrdersTable)
    .where(and(...conditions))
    .orderBy(sql`${commerceOrdersTable.id} ASC`)
    .limit(limitNum);

  return res.json(orders);
});

// GET /orders/export
ordersRouter.get("/export", requirePermission("commerce_orders", "read"), async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
  const conditions = [eq(commerceOrdersTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchIdStr) conditions.push(or(eq(commerceOrdersTable.branchId, branchIdStr), isNull(commerceOrdersTable.branchId)));

  const orders = await db
    .select()
    .from(commerceOrdersTable)
    .where(and(...conditions))
    .orderBy(desc(commerceOrdersTable.createdAt));

  const columns = [
    "id", "orderNumber", "customerId", "status", "total",
    "currency", "createdAt", "updatedAt", "branchId",
  ];

  const escape = (val: unknown): string => {
    if (val === null || val === undefined) return "";
    const str = String(val);
    if (str.includes(",") || str.includes('"') || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = orders.map(o => [
    o.id, o.orderNumber, o.customerId ?? "", o.status, o.total,
    o.currency,
    o.createdAt ? new Date(o.createdAt).toISOString() : "",
    o.updatedAt ? new Date(o.updatedAt).toISOString() : "",
    o.branchId ?? "",
  ].map(escape).join(","));

  const csv = [columns.join(","), ...rows].join("\n");

  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string | null, "EXPORT", "order", null, "commerce-service", "success", { count: orders.length, format: "csv" });

  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="orders-export-${Date.now()}.csv"`);
  res.send(csv);
});

// POST /orders
ordersRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { lineItems, ...orderData } = parsed.data;
  const orderNumber = generateOrderNumber(tenantId);
  const branchId = req.headers["x-branch-id"] as string | undefined;

  const [order] = await db
    .insert(commerceOrdersTable)
    .values({ ...orderData, tenantId, orderNumber, branchId: branchId ?? null })
    .returning();

  if (lineItems?.length && order) {
    await db.insert(commerceOrderLineItemsTable).values(
      lineItems.map((li: LineItem) => ({ ...li, tenantId, orderId: order.id })),
    );
  }

  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "commerce_order", order!.id, "commerce-service", "success", { orderNumber: order!.orderNumber, total: order!.total });

  return res.status(201).json(order);
});

// POST /orders/:id/confirm
ordersRouter.post("/:id/confirm", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const orderId = String(req.params["id"] ?? "");
  const branchId = req.headers["x-branch-id"] as string | undefined;
  const scope = [
    eq(commerceOrdersTable.id, orderId),
    eq(commerceOrdersTable.tenantId, tenantId),
    branchId ? or(eq(commerceOrdersTable.branchId, branchId), isNull(commerceOrdersTable.branchId)) : undefined,
  ] as Parameters<typeof and>;

  // Atomic claim: the draft status check and the status transition are a single
  // conditional UPDATE inside one transaction. Two concurrent confirms cannot
  // both pass, so inventory is reserved and the AR entry is posted at most once.
  const claim = await db.transaction(async (tx) => {
    const claimed = await tx
      .update(commerceOrdersTable)
      .set({ status: "confirmed", confirmedAt: new Date(), updatedAt: new Date() })
      .where(and(...scope, eq(commerceOrdersTable.status, "draft")))
      .returning();
    if (claimed.length === 1) return { ok: true, order: claimed[0] };
    const [current] = await tx.select().from(commerceOrdersTable).where(and(...scope)).limit(1);
    return { ok: false, order: current };
  });

  if (!claim.order) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (!claim.ok) {
    // Lost the race against another confirm — idempotent 200 if the order was
    // already confirmed by the other request, otherwise a conflict.
    if (claim.order.status === "confirmed") {
      return res.status(200).json(claim.order);
    }
    return errorResponse(res, 409, "ERROR_409", "Order is no longer in draft — cannot confirm");
  }
  const order = claim.order;

  // Fetch line items for downstream calls
  const lineItems = await db
    .select()
    .from(commerceOrderLineItemsTable)
    .where(eq(commerceOrderLineItemsTable.orderId, order.id));

  // Build the inventory reserve payload. Commerce line items carry no warehouse
  // location, so each SKU's default location is used (falling back to "DEFAULT"
  // when the SKU has none configured). The procurement internal schema requires
  // `{ orderId, lines: [{ skuId, warehouseLocation, quantity }] }`.
  // skuIds missing on quote-accepted lines are backfilled by catalog description.
  const reserveLines = await buildReserveLines(tenantId, lineItems);

  // Call procurement-service to reserve inventory
  const procurementUrl = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
  try {
    const reserveRes = await fetch(`${procurementUrl}/api/procurement/internal/reserve`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        ...(userId ? { "x-user-id": userId } : {}),
        ...internalAuthHeaders(),
      },
      body: JSON.stringify({ orderId: order.id, lines: reserveLines }),
    });
    if (!reserveRes.ok) {
      logger.error(
        { tenantId, targetService: "procurement-service", endpoint: "/internal/reserve", statusCode: reserveRes.status },
        "Downstream reserve call failed",
      );
      // Revert the status claim so the order is not left confirmed without a reservation.
      await revertOrderConfirmation(tenantId, order.id);
      return res.status(502).json({ error: "DOWNSTREAM_ERROR", message: "Downstream service call failed" });
    }
  } catch (err) {
    logger.error({ err, tenantId, targetService: "procurement-service" }, "Downstream reserve call error");
    await revertOrderConfirmation(tenantId, order.id);
    return res.status(502).json({ error: "DOWNSTREAM_ERROR", message: "Downstream service call failed" });
  }

  // Call finance-service to create the AR journal entry (DR AR / CR revenue).
  // The finance internal schema requires periodYear, periodMonth and a balanced
  // lines[] array; accounts are referenced by code and resolved on the finance
  // side (auto-created when a tenant has not configured them).
  const financeUrl = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
  const now = new Date();
  let journalEntryId: string | undefined;
  try {
    const journalRes = await fetch(`${financeUrl}/api/finance/internal/journal-entries`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        ...(userId ? { "x-user-id": userId } : {}),
        ...internalAuthHeaders(),
      },
      body: JSON.stringify({
        referenceType: "sales_order",
        referenceId: order.id,
        description: `AR entry for order ${order.orderNumber}`,
        periodYear: now.getFullYear(),
        periodMonth: now.getMonth() + 1,
        lines: [
          { accountCode: "accounts_receivable", debit: order.total, credit: "0", description: "Accounts receivable" },
          { accountCode: "sales_revenue", debit: "0", credit: order.total, description: "Sales revenue" },
        ],
      }),
    });
    if (!journalRes.ok) {
      logger.error(
        { tenantId, targetService: "finance-service", endpoint: "/internal/journal-entries", statusCode: journalRes.status },
        "Downstream journal entry call failed",
      );
      // Release the reservation taken above and revert the status claim.
      await compensateOrderConfirmation(tenantId, userId, order.id, reserveLines, undefined);
      await revertOrderConfirmation(tenantId, order.id);
      return res.status(502).json({ error: "DOWNSTREAM_ERROR", message: "Downstream service call failed" });
    }
    const journalBody = (await journalRes.json().catch(() => ({}))) as { id?: string };
    journalEntryId = journalBody.id;
  } catch (err) {
    logger.error({ err, tenantId, targetService: "finance-service" }, "Downstream journal entry call error");
    await compensateOrderConfirmation(tenantId, userId, order.id, reserveLines, journalEntryId);
    await revertOrderConfirmation(tenantId, order.id);
    return res.status(502).json({ error: "DOWNSTREAM_ERROR", message: "Downstream service call failed" });
  }

  // Publish order.confirmed event to Kafka for downstream MRP calculation
  publishOrderConfirmed({
    eventId: `order-confirmed-${order.id}-${Date.now()}`,
    tenantId,
    orderId: order.id,
    orderNumber: order.orderNumber,
    customerId: order.customerId ?? undefined,
    lineItems: lineItems.map((li) => ({
      skuId: li.skuId ?? undefined,
      description: li.description,
      quantity: li.quantity,
      unitPrice: li.unitPrice,
    })),
    total: order.total,
    currency: order.currency,
    confirmedAt: new Date().toISOString(),
  }).catch(() => {});

  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "order.confirmed", "order", order.id, "commerce-service", "success", { orderNumber: order.orderNumber, total: order.total, currency: order.currency });

  return res.json(order);
});

// POST /orders/:id/cancel
ordersRouter.post("/:id/cancel", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = cancelOrderSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const cancelOrderId = String(req.params["id"] ?? "");
  const branchId = req.headers["x-branch-id"] as string | undefined;

  const [order] = await db
    .select()
    .from(commerceOrdersTable)
    .where(
      and(
        eq(commerceOrdersTable.id, cancelOrderId),
        eq(commerceOrdersTable.tenantId, tenantId),
        branchId ? or(eq(commerceOrdersTable.branchId, branchId), isNull(commerceOrdersTable.branchId)) : undefined,
      ),
    );

  if (!order) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (order.status === "cancelled") {
    return errorResponse(res, 422, "ERROR_422", "Order is already cancelled");
  }

  const wasConfirmed = ["confirmed", "in_fulfillment", "partially_shipped", "shipped", "delivered"].includes(order.status);

  const [updated] = await db
    .update(commerceOrdersTable)
    .set({
      status: "cancelled",
      cancelledAt: new Date(),
      cancellationReason: parsed.data.cancellationReason,
      updatedAt: new Date(),
    })
    .where(eq(commerceOrdersTable.id, order.id))
    .returning();

  const userId = req.headers["x-user-id"] as string ?? "system";

  // Cancel side effects (P3.6.1 gap 6): release the inventory reservation,
  // reverse the AR entry when the order had already been confirmed/posted, and
  // publish order.cancelled so downstream consumers (MRP, notifications) react.
  const lineItems = await db
    .select()
    .from(commerceOrderLineItemsTable)
    .where(eq(commerceOrderLineItemsTable.orderId, order.id));
  const reserveLines = await buildReserveLines(tenantId, lineItems);
  await releaseInventoryReservation(tenantId, order.id, reserveLines, userId);
  if (wasConfirmed) {
    await reverseOrderArJournal(tenantId, updated);
  }
  void publishOrderCancelled({
    eventId: `order-cancelled-${order.id}-${Date.now()}`,
    tenantId,
    orderId: order.id,
    orderNumber: order.orderNumber,
    customerId: order.customerId ?? undefined,
    total: order.total,
    currency: order.currency,
    cancellationReason: parsed.data.cancellationReason,
    fromStatus: order.status,
    toStatus: "cancelled",
    changedAt: new Date().toISOString(),
  });

  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "order.cancelled", "order", updated.id, "commerce-service", "success", { orderNumber: order.orderNumber, total: order.total, cancellationReason: parsed.data.cancellationReason });

  return res.json(updated);
});

// PATCH /orders/:id — partial update with optimistic lock check
ordersRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = patchOrderSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const orderId = String(req.params["id"] ?? "");

  // Optimistic lock check
  const submittedUpdatedAt = (req.body as Record<string, unknown>)["updatedAt"] as string | undefined;
  const [current] = await db
    .select()
    .from(commerceOrdersTable)
    .where(and(eq(commerceOrdersTable.id, orderId), eq(commerceOrdersTable.tenantId, tenantId)));

  if (!current) return errorResponse(res, 404, "NOT_FOUND", "Order not found");

  if (submittedUpdatedAt) {
    const lockResult = checkOptimisticLock(current as unknown as Record<string, unknown>, submittedUpdatedAt);
    if (lockResult.isConflict) {
      return res.status(409).json(buildConflictResponse(lockResult, parsed.data as Record<string, unknown>));
    }
  }

  const [updated] = await db
    .update(commerceOrdersTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(commerceOrdersTable.id, orderId), eq(commerceOrdersTable.tenantId, tenantId)))
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "Order not found");

  // Publish a status transition when the PATCH moved the order between states
  // (P3.6.1 gap 6): order.status_changed on every transition and an additional
  // order.shipped once the order reaches shipped/delivered.
  if (parsed.data.status && parsed.data.status !== current.status) {
    const base = {
      eventId: `order-status-${orderId}-${Date.now()}`,
      tenantId,
      orderId,
      orderNumber: updated.orderNumber,
      customerId: updated.customerId ?? undefined,
      total: updated.total,
      currency: updated.currency,
      fromStatus: current.status,
      toStatus: parsed.data.status,
      changedAt: new Date().toISOString(),
    };
    void publishOrderStatusChanged(base);
    if (parsed.data.status === "shipped" || parsed.data.status === "delivered") {
      void publishOrderShipped(base);
    }
  }

  return res.json(updated);
});
