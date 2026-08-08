import { Router, type Request, type Response } from "express";
import { z } from "zod";
import pino from "pino";
import { db } from "../../db.js";
import { commerceOrdersTable, commerceOrderLineItemsTable, commerceInvoicesTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { sql, eq, and } from "drizzle-orm";
import { publishOrderConfirmed } from "../../kafka/producer.js";

const logger = pino({ level: process.env["LOG_LEVEL"] ?? "info", base: { service: "commerce-service" } });

export const internalRouter = Router();

const lineItemSchema = z.object({
  skuId: z.string().uuid().optional(),
  description: z.string().min(1),
  quantity: z.number().int().positive(),
  unitPrice: z.string().regex(/^\d+(\.\d{1,2})?$/),
  lineTotal: z.string().regex(/^\d+(\.\d{1,2})?$/),
});

const createOrderSchema = z.object({
  tenantId: z.string().uuid(),
  quotationId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  currency: z.string().default("USD"),
  subtotal: z.string().regex(/^\d+(\.\d{1,2})?$/).default("0"),
  taxAmount: z.string().regex(/^\d+(\.\d{1,2})?$/).default("0"),
  total: z.string().regex(/^\d+(\.\d{1,2})?$/).default("0"),
  lineItems: z.array(lineItemSchema).optional(),
});

// POST /internal/orders — accept order creation from quotation-service on quote acceptance
internalRouter.post("/orders", async (req, res) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { tenantId, lineItems, quotationId, ...orderData } = parsed.data;

  // Idempotency: a quotation may be accepted through both the HTTP and Kafka
  // paths. If an order already exists for this quotation, return it without
  // publishing again — the creating path already emitted order.confirmed.
  if (quotationId) {
    const existing = await db
      .select({ id: commerceOrdersTable.id, orderNumber: commerceOrdersTable.orderNumber })
      .from(commerceOrdersTable)
      .where(and(eq(commerceOrdersTable.tenantId, tenantId), eq(commerceOrdersTable.quotationId, quotationId)))
      .limit(1);
    if (existing.length > 0) {
      return res.status(200).json({ orderId: existing[0]!.id, orderNumber: existing[0]!.orderNumber });
    }
  }

  const ts = Date.now().toString(36).toUpperCase();
  const orderNumber = `ORD-${tenantId.slice(0, 4).toUpperCase()}-${ts}`;

  try {
    const [order] = await db
      .insert(commerceOrdersTable)
      .values({
        ...orderData,
        quotationId,
        tenantId,
        orderNumber,
        status: "confirmed",
        confirmedAt: new Date(),
      })
      .returning();

    if (lineItems?.length && order) {
      await db.insert(commerceOrderLineItemsTable).values(
        lineItems.map((li) => ({ ...li, tenantId, orderId: order.id })),
      );
    }

    // Emit order.confirmed so the MRP/inventory/AR chain fires for quote-accepted
    // orders created through the HTTP path (P3.6.1 gap 2).
    publishOrderConfirmed({
      eventId: `order-confirmed-${order!.id}-${Date.now()}`,
      tenantId,
      orderId: order!.id,
      orderNumber: order!.orderNumber,
      customerId: orderData.customerId ?? undefined,
      lineItems: (lineItems ?? []).map((li) => ({
        skuId: li.skuId ?? undefined,
        description: li.description,
        quantity: li.quantity,
        unitPrice: li.unitPrice,
      })),
      total: order!.total,
      currency: order!.currency,
      confirmedAt: new Date().toISOString(),
    }).catch(() => {});

    return res.status(201).json({ orderId: order!.id, orderNumber: order!.orderNumber });
  } catch (err) {
    // Race with the Kafka acceptance path: the unique (tenant_id, quotation_id)
    // index rejects the duplicate insert — return the winner's order.
    if (quotationId && (err as { code?: string })?.code === "23505") {
      const existing = await db
        .select({ id: commerceOrdersTable.id, orderNumber: commerceOrdersTable.orderNumber })
        .from(commerceOrdersTable)
        .where(and(eq(commerceOrdersTable.tenantId, tenantId), eq(commerceOrdersTable.quotationId, quotationId)))
        .limit(1);
      if (existing.length > 0) {
        return res.status(200).json({ orderId: existing[0]!.id, orderNumber: existing[0]!.orderNumber });
      }
    }
    throw err;
  }
});

// GET /internal/invoices/:id/tenant — resolve the tenant owning a commerce invoice.
// Used by the Stripe connector (platform-svc) to stamp the real tenantId on payment
// events so the finance payments consumer can post its journal entry (P3.6.1 gap).
internalRouter.get("/invoices/:id/tenant", async (req, res) => {
  const { id } = req.params as { id: string };
  const [invoice] = await db
    .select({ tenantId: commerceInvoicesTable.tenantId })
    .from(commerceInvoicesTable)
    .where(eq(commerceInvoicesTable.id, id))
    .limit(1);
  if (!invoice) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json({ tenantId: invoice.tenantId });
});

// GET /internal/accounts/:accountId/contract-stats
// Called by CRM service for health score computation
internalRouter.get("/accounts/:accountId/contract-stats", async (req, res) => {
  const { accountId } = req.params as { accountId: string };
  const tenantId = req.headers["x-tenant-id"] as string | undefined;

  try {
    const { commerceContractsTable } = await import("../../schema/index.js");
    const { eq: eqOp, and: andOp, sql: sqlOp } = await import("drizzle-orm");

    const conditions = tenantId
      ? andOp(
          eqOp(commerceContractsTable.customerId, accountId),
          eqOp(commerceContractsTable.tenantId, tenantId),
        )
      : eqOp(commerceContractsTable.customerId, accountId);

    const [stats] = await db
      .select({
        activeContracts: sqlOp<number>`count(*) filter (where ${commerceContractsTable.status} = 'active')::int`,
        totalContracts: sqlOp<number>`count(*)::int`,
        hasExpired: sqlOp<boolean>`bool_or(${commerceContractsTable.status} = 'expired')`,
        daysUntilRenewal: sqlOp<number>`
          coalesce(
            min(
              extract(epoch from (${commerceContractsTable.endDate} - now())) / 86400.0
            ) filter (
              where ${commerceContractsTable.status} = 'active'
              and ${commerceContractsTable.endDate} is not null
            ),
            365
          )::float
        `,
      })
      .from(commerceContractsTable)
      .where(conditions);

    return res.json({
      activeContracts: stats?.activeContracts ?? 0,
      totalContracts: stats?.totalContracts ?? 0,
      hasExpired: stats?.hasExpired ?? false,
      daysUntilRenewal: Math.max(0, Math.round(stats?.daysUntilRenewal ?? 365)),
    });
  } catch (err) {
    logger.error({ err }, "[commerce-service/internal] contract-stats error");
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── KPI stats endpoints — called by reports-service kpiComputation ────────────

/**
 * GET /internal/stats/revenue?days=30
 * Returns total paid invoice revenue for the last N days.
 * Canonical implementation — internalStats.ts delegates here.
 */
export async function statsRevenueHandler(req: Request, res: Response): Promise<void> {
  const tenantId = req.headers["x-tenant-id"] as string | undefined;
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "tenantId is required"); return; }
  const days = parseInt(String(req.query["days"] ?? "30"), 10) || 30;

  try {
    const { commerceInvoicesTable } = await import("../../schema/index.js");
    const [row] = await db
      .select({
        value: sql<number>`coalesce(sum(${commerceInvoicesTable.total}::numeric), 0)::float`,
        currency: sql<string>`coalesce(max(${commerceInvoicesTable.currency}), 'USD')`,
      })
      .from(commerceInvoicesTable)
      .where(
        and(
          eq(commerceInvoicesTable.tenantId, tenantId),
          sql`${commerceInvoicesTable.status} = 'paid'`,
          sql`${commerceInvoicesTable.paidAt} >= now() - interval '${sql.raw(String(days))} days'`,
        ),
      );
    res.json({ value: row?.value ?? 0, currency: row?.currency ?? "USD" });
  } catch {
    res.json({ value: 0, currency: "USD" });
  }
}

/**
 * GET /internal/stats/cashflow?days=7
 * Returns paid invoice total for the last N days (short-term cashflow).
 */
export async function statsCashflowHandler(req: Request, res: Response): Promise<void> {
  const tenantId = req.headers["x-tenant-id"] as string | undefined;
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "tenantId is required"); return; }
  const days = parseInt(String(req.query["days"] ?? "7"), 10) || 7;

  try {
    const { commerceInvoicesTable } = await import("../../schema/index.js");
    const [row] = await db
      .select({
        value: sql<number>`coalesce(sum(${commerceInvoicesTable.total}::numeric), 0)::float`,
        currency: sql<string>`coalesce(max(${commerceInvoicesTable.currency}), 'USD')`,
      })
      .from(commerceInvoicesTable)
      .where(
        and(
          eq(commerceInvoicesTable.tenantId, tenantId),
          sql`${commerceInvoicesTable.status} = 'paid'`,
          sql`${commerceInvoicesTable.paidAt} >= now() - interval '${sql.raw(String(days))} days'`,
        ),
      );
    res.json({ value: row?.value ?? 0, currency: row?.currency ?? "USD" });
  } catch {
    res.json({ value: 0, currency: "USD" });
  }
}

/**
 * GET /internal/stats/accounts-receivable
 * Returns total outstanding (unpaid) invoice amount.
 */
export async function statsAccountsReceivableHandler(req: Request, res: Response): Promise<void> {
  const tenantId = req.headers["x-tenant-id"] as string | undefined;
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "tenantId is required"); return; }

  try {
    const { commerceInvoicesTable } = await import("../../schema/index.js");
    const [row] = await db
      .select({
        value: sql<number>`coalesce(sum(${commerceInvoicesTable.outstandingBalance}::numeric), 0)::float`,
        currency: sql<string>`coalesce(max(${commerceInvoicesTable.currency}), 'USD')`,
      })
      .from(commerceInvoicesTable)
      .where(
        and(
          eq(commerceInvoicesTable.tenantId, tenantId),
          sql`${commerceInvoicesTable.status} in ('issued', 'overdue')`,
        ),
      );
    res.json({ value: row?.value ?? 0, currency: row?.currency ?? "USD" });
  } catch {
    res.json({ value: 0, currency: "USD" });
  }
}

internalRouter.get("/stats/revenue", statsRevenueHandler);
internalRouter.get("/stats/cashflow", statsCashflowHandler);
internalRouter.get("/stats/accounts-receivable", statsAccountsReceivableHandler);
