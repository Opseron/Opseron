import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, gte, lte, sql } from "drizzle-orm";
import { db, pool } from "../../db.js";
import {
  commerceSubscriptionsTable,
  commerceUsageEventsTable,
  commerceDeferredRevenueSchedulesTable,
  commerceRevenueRecognitionEntriesTable,
  commerceInvoicesTable,
} from "../../schema/index.js";
import { publishPlatformEvent } from "@Opseron/shared/createService.js";
import pino from "pino";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

export const commerceRouter = Router();

const logger = pino({ base: { service: "commerce-service" } });

// ─── Checkout Sessions ────────────────────────────────────────────────────────

commerceRouter.get("/checkout-sessions", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { status, customerId, cartId } = req.query as Record<string, string>;
  const result = await pool.query(
    `SELECT * FROM commerce_checkout_sessions WHERE tenant_id=$1 AND ($2::text IS NULL OR status=$2) AND ($3::uuid IS NULL OR customer_id=$3) AND ($4::uuid IS NULL OR cart_id=$4) ORDER BY created_at DESC LIMIT 200`,
    [tenantId, status ?? null, customerId ?? null, cartId ?? null],
  );
  return res.json(result.rows);
});

commerceRouter.post("/checkout-sessions", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { cartId, customerId, provider = "manual", providerSessionId, paymentIntentId } = req.body as Record<string, unknown>;
  const result = await pool.query(
    `INSERT INTO commerce_checkout_sessions (tenant_id, cart_id, customer_id, provider, provider_session_id, payment_intent_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [tenantId, cartId ?? null, customerId ?? null, provider, providerSessionId ?? null, paymentIntentId ?? null],
  );
  return res.status(201).json(result.rows[0]);
});

commerceRouter.post("/checkout-sessions/:id/complete", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const result = await pool.query(`UPDATE commerce_checkout_sessions SET status='completed', completed_at=NOW() WHERE tenant_id=$1 AND id=$2 RETURNING *`, [tenantId, req.params["id"]]);
  if (!result.rows[0]) return errorResponse(res, 404, "NOT_FOUND", "Checkout session not found");
  return res.json(result.rows[0]);
});

// ─── Subscriptions ────────────────────────────────────────────────────────────

const createSubscriptionSchema = z.object({
  customerId: z.string().uuid().optional(),
  contractId: z.string().uuid().optional(),
  planName: z.string().min(1),
  seats: z.number().int().positive().default(1),
  mrr: z.string().regex(/^\d+(\.\d{1,2})?$/),
  currency: z.string().length(3).default("USD"),
  billingCycle: z.enum(["monthly", "quarterly", "annual"]).default("monthly"),
  currentPeriodStart: z.string().datetime(),
  currentPeriodEnd: z.string().datetime(),
  trialEndsAt: z.string().datetime().optional(),
  metadata: z.record(z.unknown()).optional(),
});

const upgradeSubscriptionSchema = z.object({
  planName: z.string().min(1),
  seats: z.number().int().positive().optional(),
  mrr: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
});

// GET /subscriptions
commerceRouter.get("/subscriptions", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { status, customerId, createdThisMonth } = req.query;

  const conditions = [eq(commerceSubscriptionsTable.tenantId, tenantId)];

  if (status) {
    conditions.push(eq(commerceSubscriptionsTable.status, status as string));
  }
  if (customerId) {
    conditions.push(eq(commerceSubscriptionsTable.customerId, customerId as string));
  }
  if (createdThisMonth === "true") {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);
    conditions.push(gte(commerceSubscriptionsTable.createdAt, startOfMonth));
  }

  const subscriptions = await db
    .select()
    .from(commerceSubscriptionsTable)
    .where(and(...conditions));

  return res.json(subscriptions);
});

// POST /subscriptions
commerceRouter.post("/subscriptions", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createSubscriptionSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [subscription] = await db
    .insert(commerceSubscriptionsTable)
    .values({
      ...parsed.data,
      tenantId,
      currentPeriodStart: new Date(parsed.data.currentPeriodStart),
      currentPeriodEnd: new Date(parsed.data.currentPeriodEnd),
      trialEndsAt: parsed.data.trialEndsAt ? new Date(parsed.data.trialEndsAt) : undefined,
    })
    .returning();

  await publishPlatformEvent(tenantId, "subscription_created", "subscription", subscription!.id, {
    planName: subscription!.planName,
    seats: subscription!.seats,
  }, "commerce-service").catch(() => {});

  return res.status(201).json(subscription);
});

// POST /subscriptions/:id/upgrade — prorate, generate credit/charge
commerceRouter.post("/subscriptions/:id/upgrade", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = upgradeSubscriptionSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [subscription] = await db
    .select()
    .from(commerceSubscriptionsTable)
    .where(
      and(
        eq(commerceSubscriptionsTable.id, req.params["id"] as string),
        eq(commerceSubscriptionsTable.tenantId, tenantId),
      ),
    );

  if (!subscription) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const now = new Date();
  const periodEnd = new Date(subscription.currentPeriodEnd);
  const periodStart = new Date(subscription.currentPeriodStart);
  const totalDays = Math.ceil((periodEnd.getTime() - periodStart.getTime()) / 86_400_000);
  const remainingDays = Math.max(0, Math.ceil((periodEnd.getTime() - now.getTime()) / 86_400_000));

  const oldMrr = parseFloat(subscription.mrr);
  const newMrr = parsed.data.mrr ? parseFloat(parsed.data.mrr) : oldMrr;
  const dailyDiff = (newMrr - oldMrr) / (totalDays || 1);
  const prorationAmount = (dailyDiff * remainingDays).toFixed(2);

  // Update subscription
  const [updated] = await db
    .update(commerceSubscriptionsTable)
    .set({
      planName: parsed.data.planName,
      seats: parsed.data.seats ?? subscription.seats,
      mrr: parsed.data.mrr ?? subscription.mrr,
      updatedAt: now,
    })
    .where(eq(commerceSubscriptionsTable.id, subscription.id))
    .returning();

  // Generate proration invoice if there's a difference
  let prorationInvoice = null;
  if (Math.abs(parseFloat(prorationAmount)) > 0.01) {
    const invoiceNumber = `PRO-${tenantId.slice(0, 4).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
    const [invoice] = await db
      .insert(commerceInvoicesTable)
      .values({
        tenantId,
        invoiceNumber,
        invoiceDate: now,
        currency: subscription.currency,
        total: prorationAmount,
        outstandingBalance: prorationAmount,
        status: parseFloat(prorationAmount) > 0 ? "issued" : "credit_note",
      })
      .returning();
    prorationInvoice = invoice;
  }

  await publishPlatformEvent(tenantId, "subscription_upgraded", "subscription", subscription.id, {
    from: subscription.planName,
    to: parsed.data.planName,
    prorationAmount,
  }, "commerce-service").catch(() => {});

  return res.json({ subscription: updated, prorationInvoice, prorationAmount });
});

// GET /subscriptions/changes — recent subscription change events
commerceRouter.get("/subscriptions/changes", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const limit = Math.min(parseInt(req.query.limit as string ?? "10", 10), 50);

  // Return recently updated subscriptions as change events
  const subscriptions = await db
    .select()
    .from(commerceSubscriptionsTable)
    .where(eq(commerceSubscriptionsTable.tenantId, tenantId))
    .limit(limit);

  const changes = subscriptions.map(s => ({
    id: s.id,
    customerName: s.customerId ?? "Customer",
    planName: s.planName,
    changeType: s.status === "cancelled" ? "cancelled" : s.cancelledAt ? "cancelled" : "active",
    occurredAt: s.updatedAt,
  }));

  return res.json(changes);
});

// GET /subscriptions/renewals-due
commerceRouter.get("/subscriptions/renewals-due", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const thirtyDaysOut = new Date();
  thirtyDaysOut.setDate(thirtyDaysOut.getDate() + 30);

  const subscriptions = await db
    .select()
    .from(commerceSubscriptionsTable)
    .where(
      and(
        eq(commerceSubscriptionsTable.tenantId, tenantId),
        eq(commerceSubscriptionsTable.status, "active"),
        lte(commerceSubscriptionsTable.currentPeriodEnd, thirtyDaysOut),
      ),
    );

  return res.json(subscriptions);
});

// ─── Revenue Recognition ──────────────────────────────────────────────────────

// GET /revenue-recognition/schedules
commerceRouter.get("/revenue-recognition/schedules", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { contractId, status } = req.query;
  const conditions = [eq(commerceDeferredRevenueSchedulesTable.tenantId, tenantId)];

  if (contractId) {
    conditions.push(eq(commerceDeferredRevenueSchedulesTable.contractId, contractId as string));
  }
  if (status) {
    conditions.push(eq(commerceDeferredRevenueSchedulesTable.status, status as string));
  }

  const schedules = await db
    .select()
    .from(commerceDeferredRevenueSchedulesTable)
    .where(and(...conditions));

  // Attach recognition entries for each schedule
  const schedulesWithEntries = await Promise.all(
    schedules.map(async (schedule) => {
      const entries = await db
        .select()
        .from(commerceRevenueRecognitionEntriesTable)
        .where(eq(commerceRevenueRecognitionEntriesTable.scheduleId, schedule.id));
      return { ...schedule, entries };
    }),
  );

  return res.json(schedulesWithEntries);
});

// POST /revenue-recognition/schedules — create deferred revenue schedule for a contract
commerceRouter.post("/revenue-recognition/schedules", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const schema = z.object({
    contractId: z.string().uuid(),
    invoiceId: z.string().uuid().optional(),
    totalAmount: z.string().regex(/^\d+(\.\d{1,2})?$/),
    currency: z.string().length(3).default("USD"),
    startDate: z.string().datetime(),
    endDate: z.string().datetime(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const startDate = new Date(parsed.data.startDate);
  const endDate = new Date(parsed.data.endDate);
  const totalAmount = parseFloat(parsed.data.totalAmount);

  // Calculate number of months for the schedule
  const months =
    (endDate.getFullYear() - startDate.getFullYear()) * 12 +
    (endDate.getMonth() - startDate.getMonth()) || 1;
  const monthlyAmount = (totalAmount / months).toFixed(2);

  const [schedule] = await db
    .insert(commerceDeferredRevenueSchedulesTable)
    .values({
      tenantId,
      contractId: parsed.data.contractId,
      invoiceId: parsed.data.invoiceId,
      totalAmount: parsed.data.totalAmount,
      deferredAmount: parsed.data.totalAmount,
      currency: parsed.data.currency,
      startDate,
      endDate,
      status: "pending",
    })
    .returning();

  // Generate monthly recognition entries
  const entries = [];
  for (let i = 0; i < months; i++) {
    const periodStart = new Date(startDate);
    periodStart.setMonth(periodStart.getMonth() + i);
    const periodEnd = new Date(periodStart);
    periodEnd.setMonth(periodEnd.getMonth() + 1);
    periodEnd.setDate(periodEnd.getDate() - 1);

    const [entry] = await db
      .insert(commerceRevenueRecognitionEntriesTable)
      .values({
        tenantId,
        scheduleId: schedule!.id,
        periodStart,
        periodEnd,
        amount: monthlyAmount,
        currency: parsed.data.currency,
        status: "scheduled",
      })
      .returning();
    entries.push(entry);
  }

  return res.status(201).json({ schedule, entries });
});

// ─── Usage Events ─────────────────────────────────────────────────────────────

const usageEventSchema = z.object({
  subscriptionId: z.string().uuid(),
  metricName: z.string().min(1),
  quantity: z.string().regex(/^\d+(\.\d{1,4})?$/),
  unitPrice: z.string().regex(/^\d+(\.\d{1,6})?$/).optional(),
  billingPeriodStart: z.string().datetime(),
  billingPeriodEnd: z.string().datetime(),
  metadata: z.record(z.unknown()).optional(),
});

// POST /usage-events
commerceRouter.post("/usage-events", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = usageEventSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  // Verify subscription belongs to tenant
  const [subscription] = await db
    .select()
    .from(commerceSubscriptionsTable)
    .where(
      and(
        eq(commerceSubscriptionsTable.id, parsed.data.subscriptionId),
        eq(commerceSubscriptionsTable.tenantId, tenantId),
      ),
    );

  if (!subscription) return errorResponse(res, 404, "NOT_FOUND", "Subscription not found");

  const [event] = await db
    .insert(commerceUsageEventsTable)
    .values({
      tenantId,
      subscriptionId: parsed.data.subscriptionId,
      metricName: parsed.data.metricName,
      quantity: parsed.data.quantity,
      unitPrice: parsed.data.unitPrice,
      billingPeriodStart: new Date(parsed.data.billingPeriodStart),
      billingPeriodEnd: new Date(parsed.data.billingPeriodEnd),
      metadata: parsed.data.metadata,
    })
    .returning();

  return res.status(201).json(event);
});

// GET /usage-events — aggregate usage per subscription
commerceRouter.get("/usage-events", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { subscriptionId, metricName, periodStart, periodEnd } = req.query;
  const conditions = [eq(commerceUsageEventsTable.tenantId, tenantId)];

  if (subscriptionId) {
    conditions.push(eq(commerceUsageEventsTable.subscriptionId, subscriptionId as string));
  }
  if (metricName) {
    conditions.push(eq(commerceUsageEventsTable.metricName, metricName as string));
  }
  if (periodStart) {
    conditions.push(gte(commerceUsageEventsTable.billingPeriodStart, new Date(periodStart as string)));
  }
  if (periodEnd) {
    conditions.push(lte(commerceUsageEventsTable.billingPeriodEnd, new Date(periodEnd as string)));
  }

  const events = await db
    .select()
    .from(commerceUsageEventsTable)
    .where(and(...conditions));

  // Aggregate by subscription + metric
  const aggregated: Record<string, { subscriptionId: string; metricName: string; totalQuantity: number; events: typeof events }> = {};
  for (const event of events) {
    const key = `${event.subscriptionId}:${event.metricName}`;
    if (!aggregated[key]) {
      aggregated[key] = {
        subscriptionId: event.subscriptionId,
        metricName: event.metricName,
        totalQuantity: 0,
        events: [],
      };
    }
    aggregated[key]!.totalQuantity += parseFloat(event.quantity);
    aggregated[key]!.events.push(event);
  }

  return res.json(Object.values(aggregated));
});

// ─── Billing Cycle Close ──────────────────────────────────────────────────────

// POST /billing/close-cycle — aggregate usage, generate invoice, emit invoice_created
commerceRouter.post("/billing/close-cycle", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const schema = z.object({
    subscriptionId: z.string().uuid(),
    periodStart: z.string().datetime(),
    periodEnd: z.string().datetime(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [subscription] = await db
    .select()
    .from(commerceSubscriptionsTable)
    .where(
      and(
        eq(commerceSubscriptionsTable.id, parsed.data.subscriptionId),
        eq(commerceSubscriptionsTable.tenantId, tenantId),
      ),
    );

  if (!subscription) return errorResponse(res, 404, "NOT_FOUND", "Subscription not found");

  const periodStart = new Date(parsed.data.periodStart);
  const periodEnd = new Date(parsed.data.periodEnd);

  // Aggregate unbilled usage events for this period
  const usageEvents = await db
    .select()
    .from(commerceUsageEventsTable)
    .where(
      and(
        eq(commerceUsageEventsTable.tenantId, tenantId),
        eq(commerceUsageEventsTable.subscriptionId, subscription.id),
        gte(commerceUsageEventsTable.billingPeriodStart, periodStart),
        lte(commerceUsageEventsTable.billingPeriodEnd, periodEnd),
        sql`${commerceUsageEventsTable.invoiceId} IS NULL`,
      ),
    );

  // Calculate usage charges
  let usageTotal = 0;
  for (const event of usageEvents) {
    const qty = parseFloat(event.quantity);
    const price = event.unitPrice ? parseFloat(event.unitPrice) : 0;
    usageTotal += qty * price;
  }

  // Base subscription charge (MRR)
  const baseCharge = parseFloat(subscription.mrr);
  const totalCharge = (baseCharge + usageTotal).toFixed(2);

  const invoiceNumber = `INV-${tenantId.slice(0, 4).toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
  const now = new Date();

  const [invoice] = await db
    .insert(commerceInvoicesTable)
    .values({
      tenantId,
      invoiceNumber,
      invoiceDate: now,
      currency: subscription.currency,
      total: totalCharge,
      outstandingBalance: totalCharge,
      status: "issued",
    })
    .returning();

  // Mark usage events as billed
  if (usageEvents.length > 0) {
    for (const event of usageEvents) {
      await db
        .update(commerceUsageEventsTable)
        .set({ invoiceId: invoice!.id })
        .where(eq(commerceUsageEventsTable.id, event.id));
    }
  }

  // Emit invoice_created to finance-service
  const financeUrl = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
  try {
    await fetch(`${financeUrl}/api/finance/internal/journal-entries`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        ...internalAuthHeaders(),
      },
      body: JSON.stringify({
        referenceType: "subscription_invoice",
        referenceId: invoice!.id,
        description: `Subscription billing: ${invoiceNumber}`,
        periodYear: now.getFullYear(),
        periodMonth: now.getMonth() + 1,
        lines: [
          { accountCode: "accounts_receivable", debit: totalCharge, credit: "0", description: "Subscription AR" },
          { accountCode: "sales_revenue", debit: "0", credit: totalCharge, description: "Subscription revenue" },
        ],
      }),
    });
  } catch (err) {
    logger.warn({ err, invoiceId: invoice!.id }, "Failed to emit invoice_created to finance-service");
  }

  await publishPlatformEvent(tenantId, "invoice_created", "invoice", invoice!.id, {
    subscriptionId: subscription.id,
    total: totalCharge,
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
  }, "commerce-service").catch(() => {});

  return res.status(201).json({
    invoice,
    baseCharge,
    usageTotal: usageTotal.toFixed(2),
    totalCharge,
    usageEventsCount: usageEvents.length,
  });
});

// ─── Metrics ──────────────────────────────────────────────────────────────────

// GET /metrics/mrr
commerceRouter.get("/metrics/mrr", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const result = await db
    .select({ mrr: sql<string>`COALESCE(SUM(mrr), 0)` })
    .from(commerceSubscriptionsTable)
    .where(
      and(
        eq(commerceSubscriptionsTable.tenantId, tenantId),
        eq(commerceSubscriptionsTable.status, "active"),
      ),
    );

  return res.json({ mrr: parseFloat(result[0]?.mrr ?? "0") });
});

// GET /metrics/arr
commerceRouter.get("/metrics/arr", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const result = await db
    .select({ mrr: sql<string>`COALESCE(SUM(mrr), 0)` })
    .from(commerceSubscriptionsTable)
    .where(
      and(
        eq(commerceSubscriptionsTable.tenantId, tenantId),
        eq(commerceSubscriptionsTable.status, "active"),
      ),
    );

  const arr = parseFloat(result[0]?.mrr ?? "0") * 12;
  return res.json({ arr });
});

// GET /metrics/churn
commerceRouter.get("/metrics/churn", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [totalResult] = await db
    .select({ count: sql<string>`COUNT(*)` })
    .from(commerceSubscriptionsTable)
    .where(eq(commerceSubscriptionsTable.tenantId, tenantId));

  const [cancelledResult] = await db
    .select({ count: sql<string>`COUNT(*)` })
    .from(commerceSubscriptionsTable)
    .where(
      and(
        eq(commerceSubscriptionsTable.tenantId, tenantId),
        eq(commerceSubscriptionsTable.status, "cancelled"),
        gte(commerceSubscriptionsTable.cancelledAt, thirtyDaysAgo),
      ),
    );

  const total = parseInt(totalResult?.count ?? "0", 10);
  const cancelled = parseInt(cancelledResult?.count ?? "0", 10);
  const rate = total > 0 ? ((cancelled / total) * 100).toFixed(1) : "0.0";

  return res.json({ rate: parseFloat(rate), churnRate: parseFloat(rate) });
});

// GET /metrics/revenue-by-product
commerceRouter.get("/metrics/revenue-by-product", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const limit = Math.min(parseInt(req.query.limit as string ?? "10", 10), 50);

  const result = await db
    .select({
      name: commerceSubscriptionsTable.planName,
      revenue: sql<string>`SUM(mrr)`,
    })
    .from(commerceSubscriptionsTable)
    .where(
      and(
        eq(commerceSubscriptionsTable.tenantId, tenantId),
        eq(commerceSubscriptionsTable.status, "active"),
      ),
    )
    .groupBy(commerceSubscriptionsTable.planName)
    .limit(limit);

  return res.json(result.map(r => ({ name: r.name, revenue: parseFloat(r.revenue ?? "0") })));
});
