/**
 * Consolidated Kafka consumer for sales-svc.
 * Merged from: lead-service (opportunities consumer), commerce-service (payments consumer,
 * quotes consumer, commerce consumer), quotation-service, marketing-service
 */
import pino from "pino";
import { KafkaConsumer } from "@Opseron/kafka-client";
import type { KafkaMessage } from "@Opseron/kafka-client";
import { sql, eq, and } from "drizzle-orm";
import { db } from "../db.js";
import {
  opportunitiesTable,
  kafkaDlqTable,
  commerceInvoicesTable,
  commerceOrdersTable,
  commerceOrderLineItemsTable,
} from "../schema/index.js";
import { withDlqFallback } from "@Opseron/shared/kafkaDlqHelper.js";
import { publishOrderConfirmed } from "./producer.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

const logger = pino({ level: process.env["LOG_LEVEL"] ?? "info", base: { service: "sales-svc", module: "consumer" } });
const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");

const PROJECT_SERVICE_URL = process.env["PROJECT_SERVICE_URL"] ?? "http://localhost:3007";

// ── Consumer IDs ──────────────────────────────────────────────────────────────

const OPPORTUNITIES_CONSUMER_ID = "sales-svc-opportunities-consumer";
const OPPORTUNITIES_GROUP_ID = "sales-svc-opportunities-group";
const PAYMENTS_CONSUMER_ID = "sales-svc-payments-consumer";
const COMMERCE_CONSUMER_ID = "sales-svc-commerce-consumer";

// ── Idempotency helpers ───────────────────────────────────────────────────────

async function isAlreadyProcessed(eventId: string, consumerId: string): Promise<boolean> {
  try {
    const result = await db.execute(
      sql`SELECT 1 FROM kafka_processed_events WHERE event_id = ${eventId} AND consumer_id = ${consumerId} LIMIT 1`,
    );
    return (result as { rows: unknown[] }).rows.length > 0;
  } catch {
    return false;
  }
}

async function markProcessed(eventId: string, consumerId: string): Promise<void> {
  try {
    await db.execute(
      sql`INSERT INTO kafka_processed_events (event_id, consumer_id) VALUES (${eventId}, ${consumerId}) ON CONFLICT DO NOTHING`,
    );
  } catch {
    // ignore
  }
}

// ═══════════════════════════════════════════════════════════════════════════════
// 1. OPPORTUNITIES CONSUMER — lead-service merged
// ═══════════════════════════════════════════════════════════════════════════════

interface OpportunityEvent {
  eventType: "opportunity.created" | "opportunity.updated";
  eventId: string;
  tenantId: string;
  opportunityId: string;
  opportunityName: string;
  stage?: string;
  ownerId: string;
  amount?: number | string;
  currency?: string;
  accountId?: string;
  updatedAt?: string;
}

async function handleOpportunityUpsert(event: OpportunityEvent): Promise<void> {
  const {
    tenantId,
    opportunityId,
    opportunityName,
    stage,
    ownerId,
    amount,
    currency,
    accountId,
    updatedAt,
  } = event;

  const resolvedStage = (stage ?? "prospect") as typeof opportunitiesTable.$inferInsert["stage"];
  const resolvedCurrency = currency ?? "USD";
  const resolvedCompanyName = accountId ?? "";
  const resolvedUpdatedAt = updatedAt ? new Date(updatedAt) : new Date();
  const resolvedAmount = amount !== undefined ? String(amount) : null;

  await db.execute(
    sql`
      INSERT INTO ${opportunitiesTable} (
        id, tenant_id, name, stage, owner_id, estimated_value, currency, company_name, updated_at
      ) VALUES (
        ${opportunityId}::uuid,
        ${tenantId}::uuid,
        ${opportunityName},
        ${resolvedStage}::opportunity_stage,
        ${ownerId}::uuid,
        ${resolvedAmount},
        ${resolvedCurrency},
        ${resolvedCompanyName},
        ${resolvedUpdatedAt}
      )
      ON CONFLICT (id) DO UPDATE SET
        name            = EXCLUDED.name,
        stage           = EXCLUDED.stage,
        owner_id        = EXCLUDED.owner_id,
        estimated_value = EXCLUDED.estimated_value,
        currency        = EXCLUDED.currency,
        company_name    = EXCLUDED.company_name,
        updated_at      = EXCLUDED.updated_at
    `,
  );

  logger.info(
    { opportunityId, tenantId, eventType: event.eventType },
    "opportunity upserted into sales-svc",
  );
}

async function handleOpportunitiesMessage(msg: KafkaMessage<unknown>): Promise<void> {
  const event = msg.payload as { eventType?: string; eventId?: string };

  if (
    event.eventType !== "opportunity.created" &&
    event.eventType !== "opportunity.updated"
  ) {
    logger.debug({ eventType: event.eventType }, "Non-opportunity event — skipping");
    return;
  }

  const eventId = msg.eventId ?? event.eventId ?? `${event.eventType}-${Date.now()}`;
  const tenantId = (event as OpportunityEvent).tenantId ?? "system";

  if (await isAlreadyProcessed(eventId, OPPORTUNITIES_CONSUMER_ID)) {
    logger.info({ eventId }, "opportunity event: already processed, skipping");
    return;
  }

  await withDlqFallback(
    async (evt: OpportunityEvent) => {
      await handleOpportunityUpsert(evt);
      await markProcessed(eventId, OPPORTUNITIES_CONSUMER_ID);
    },
    async (entry) => {
      await db.insert(kafkaDlqTable).values({
        tenantId: entry.tenantId,
        topic: entry.topic,
        eventId: entry.eventId,
        payload: entry.payload,
        errorMessage: entry.errorMessage,
        retryCount: entry.retryCount,
      });
    },
    "opportunities",
    eventId,
    tenantId,
    event as OpportunityEvent,
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 2. PAYMENTS CONSUMER — commerce-service merged
// ═══════════════════════════════════════════════════════════════════════════════

interface FinancePaymentRecordedPayload {
  eventType: "finance.payment_recorded";
  eventId: string;
  tenantId: string;
  financeInvoiceId: string;
  commerceInvoiceId: string;
  amount: string;
  currency: string;
  paidAt: string;
}

async function handleFinancePaymentRecorded(event: FinancePaymentRecordedPayload): Promise<void> {
  const { tenantId, commerceInvoiceId, paidAt } = event;

  logger.info({ commerceInvoiceId, tenantId }, "Processing finance.payment_recorded");

  const [updated] = await db
    .update(commerceInvoicesTable)
    .set({
      status: "paid",
      outstandingBalance: "0",
      paidAt: new Date(paidAt),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(commerceInvoicesTable.id, commerceInvoiceId),
        eq(commerceInvoicesTable.tenantId, tenantId),
      ),
    )
    .returning({ id: commerceInvoicesTable.id });

  if (updated) {
    logger.info({ commerceInvoiceId }, "Invoice marked as paid via finance.payment_recorded");
  } else {
    logger.warn({ commerceInvoiceId, tenantId }, "No invoice found for finance.payment_recorded");
  }
}

async function handlePaymentsMessage(msg: KafkaMessage<unknown>): Promise<void> {
  const event = msg.payload as FinancePaymentRecordedPayload;

  if (event.eventType !== "finance.payment_recorded") {
    logger.debug({ eventType: event.eventType }, "Non-payment event — skipping");
    return;
  }

  const eventId = msg.eventId ?? event.eventId ?? `finance.payment_recorded-${Date.now()}`;
  const tenantId = event.tenantId ?? "system";

  if (await isAlreadyProcessed(eventId, PAYMENTS_CONSUMER_ID)) {
    logger.info({ eventId }, "payment event: already processed, skipping");
    return;
  }

  await withDlqFallback(
    async (evt: FinancePaymentRecordedPayload) => {
      await handleFinancePaymentRecorded(evt);
      await markProcessed(eventId, PAYMENTS_CONSUMER_ID);
    },
    async (entry) => {
      await db.insert(kafkaDlqTable).values({
        tenantId: entry.tenantId,
        topic: entry.topic,
        eventId: entry.eventId,
        payload: entry.payload,
        errorMessage: entry.errorMessage,
        retryCount: entry.retryCount,
      });
    },
    "payments",
    eventId,
    tenantId,
    event,
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// 3. COMMERCE CONSUMER — quote.accepted + opportunity.closed_won
// ═══════════════════════════════════════════════════════════════════════════════

interface QuoteAcceptedEvent {
  eventType: string;
  eventId: string;
  tenantId: string;
  quotationId?: string;
  quoteId?: string;
  quotationNumber?: string;
  quoteNumber?: string;
  opportunityId?: string;
  lineItems?: Array<{
    description: string;
    quantity: number;
    unitPrice: string;
    lineTotal: string;
  }>;
  total?: string;
  totalAmount?: string | number;
  currency?: string;
  acceptedAt?: string;
  customerId?: string | null;
}

interface OpportunityClosedWonEvent {
  eventType: "opportunity.closed_won";
  eventId: string;
  tenantId: string;
  opportunityId: string;
  opportunityName?: string;
  accountId?: string;
  ownerId?: string;
  closedAt: string;
  amount: string | number;
  currency: string;
}

function generateOrderNumber(tenantId: string): string {
  const ts = Date.now().toString(36).toUpperCase();
  const suffix = tenantId.slice(0, 4).toUpperCase();
  return `ORD-${suffix}-${ts}`;
}

async function handleQuoteAccepted(event: QuoteAcceptedEvent): Promise<void> {
  const eventId = event.eventId ?? `${event.quotationId ?? event.quoteId}-accepted`;
  const tenantId = event.tenantId;

  const quotationId = event.quotationId ?? event.quoteId;
  if (!tenantId || !quotationId) {
    logger.warn({ event }, "quote.accepted: missing tenantId or quotationId");
    return;
  }

  if (await isAlreadyProcessed(eventId, COMMERCE_CONSUMER_ID)) {
    logger.info({ eventId }, "quote.accepted: already processed, skipping");
    return;
  }

  await withDlqFallback(
    async (p: QuoteAcceptedEvent) => {
      const qId = p.quotationId ?? p.quoteId!;
      const qNumber = p.quotationNumber ?? p.quoteNumber ?? qId;
      const total = String(p.total ?? p.totalAmount ?? "0");

      const existing = await db
        .select({ id: commerceOrdersTable.id, autoProjectId: commerceOrdersTable.autoProjectId })
        .from(commerceOrdersTable)
        .where(and(eq(commerceOrdersTable.tenantId, tenantId), eq(commerceOrdersTable.quotationId, qId)))
        .limit(1);

      let orderId: string;

      if (existing.length > 0) {
        orderId = existing[0]!.id;
        if (existing[0]!.autoProjectId) {
          logger.info({ quotationId: qId, orderId }, "quote.accepted: order + project already exist, skipping");
          await markProcessed(eventId, COMMERCE_CONSUMER_ID);
          return;
        }
        logger.info({ quotationId: qId, orderId }, "commerce_order already exists, retrying project provision");
      } else {
        const [order] = await db
          .insert(commerceOrdersTable)
          .values({
            tenantId,
            quotationId: qId,
            orderNumber: generateOrderNumber(tenantId),
            currency: p.currency ?? "USD",
            subtotal: total,
            total,
            status: "confirmed",
            confirmedAt: new Date(),
          })
          .returning();

        orderId = order!.id;

        if (p.lineItems?.length) {
          await db.insert(commerceOrderLineItemsTable).values(
            p.lineItems.map((li) => ({
              tenantId,
              orderId,
              description: li.description,
              quantity: li.quantity,
              unitPrice: li.unitPrice,
              lineTotal: li.lineTotal,
            })),
          );
        }

        logger.info({ orderId, quotationId: qId }, "commerce_order created from quote.accepted");

        // Emit order.confirmed so the MRP/inventory/AR chain fires for
        // quote-accepted orders created through the Kafka path (P3.6.1 gap 2).
        publishOrderConfirmed({
          eventId: `order-confirmed-${orderId}-${Date.now()}`,
          tenantId,
          orderId,
          orderNumber: order!.orderNumber,
          customerId: p.customerId ?? undefined,
          lineItems: (p.lineItems ?? []).map((li) => ({
            skuId: undefined,
            description: li.description,
            quantity: li.quantity,
            unitPrice: li.unitPrice,
          })),
          total,
          currency: p.currency ?? "USD",
          confirmedAt: new Date().toISOString(),
        }).catch(() => {});
      }

      // Auto-provision project
      if (p.opportunityId) {
        const projectName = `Project — ${qNumber}`;
        const resp = await fetch(`${PROJECT_SERVICE_URL}/api/project/internal/auto-provision`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...internalAuthHeaders() },
          body: JSON.stringify({
            tenantId,
            opportunityId: p.opportunityId,
            orderId,
            quotationId: qId,
            projectName,
          }),
        });

        if (!resp.ok) {
          const body = await resp.text();
          logger.warn({ orderId, status: resp.status, body }, "project auto-provision returned non-OK status");
          throw new Error(`project-service responded ${resp.status}: ${body}`);
        }

        const { projectId } = await resp.json() as { projectId: string };
        await db
          .update(commerceOrdersTable)
          .set({ autoProjectId: projectId, updatedAt: new Date() })
          .where(eq(commerceOrdersTable.id, orderId));
        await db
          .update(opportunitiesTable)
          .set({ convertedProjectId: projectId, convertedToProjectAt: new Date(), updatedAt: new Date() })
          .where(eq(opportunitiesTable.id, p.opportunityId));
        logger.info({ orderId, projectId }, "auto-provisioned project for order");
      }

      await markProcessed(eventId, COMMERCE_CONSUMER_ID);
    },
    async (entry) => {
      await db.insert(kafkaDlqTable).values({
        tenantId: entry.tenantId,
        topic: entry.topic,
        eventId: entry.eventId,
        payload: entry.payload,
        errorMessage: entry.errorMessage,
        retryCount: entry.retryCount,
      });
    },
    "quotes",
    eventId,
    tenantId,
    event,
  );
}

async function handleOpportunityClosedWon(event: OpportunityClosedWonEvent): Promise<void> {
  const { tenantId, opportunityId, amount, currency } = event;
  const total = String(amount ?? "0");

  const [order] = await db
    .insert(commerceOrdersTable)
    .values({
      tenantId,
      quotationId: opportunityId,
      orderNumber: generateOrderNumber(tenantId),
      status: "draft",
      currency: currency ?? "USD",
      subtotal: total,
      total,
    })
    .returning({ id: commerceOrdersTable.id });

  logger.info(
    { orderId: order?.id, opportunityId, tenantId },
    "opportunity.closed_won: draft order created",
  );
}

async function handleCommerceMessage(msg: KafkaMessage<unknown>): Promise<void> {
  const event = msg.payload as { eventType?: string };

  if (event.eventType === "quote.accepted") {
    const quoteEvent = event as QuoteAcceptedEvent;
    quoteEvent.tenantId = quoteEvent.tenantId ?? msg.tenantId ?? "system";
    if (!quoteEvent.quotationId && !quoteEvent.quoteId) {
      logger.warn({ payload: event }, "quote.accepted: missing quotationId/quoteId, skipping");
      return;
    }
    await handleQuoteAccepted(quoteEvent);
    return;
  }

  if (event.eventType === "opportunity.closed_won") {
    const oppEvent = event as OpportunityClosedWonEvent;
    const eventId = msg.eventId ?? oppEvent.eventId ?? `opportunity.closed_won-${Date.now()}`;

    if (!oppEvent.opportunityId) {
      logger.warn({ payload: event }, "opportunity.closed_won: missing opportunityId, skipping");
      return;
    }

    if (await isAlreadyProcessed(eventId, COMMERCE_CONSUMER_ID)) {
      logger.info({ eventId }, "opportunity.closed_won: already processed, skipping");
      return;
    }

    try {
      await handleOpportunityClosedWon(oppEvent);
      await markProcessed(eventId, COMMERCE_CONSUMER_ID);
    } catch (err) {
      logger.error({ err, eventId, opportunityId: oppEvent.opportunityId }, "opportunity.closed_won: handler failed");
    }

    return;
  }

  logger.debug({ eventType: event.eventType }, "commerce consumer: unhandled event type, skipping");
}

// ═══════════════════════════════════════════════════════════════════════════════
// PUBLIC ENTRY POINT
// ═══════════════════════════════════════════════════════════════════════════════

export function startConsumers(): void {
  // 1. Opportunities consumer (presales opportunity sync → local opportunities table)
  const opportunitiesConsumer = new KafkaConsumer(
    { clientId: "sales-svc-opportunities", brokers: KAFKA_BROKERS },
  );
  opportunitiesConsumer
    .subscribe(["opportunities"], OPPORTUNITIES_GROUP_ID, handleOpportunitiesMessage)
    .then(() => logger.info("sales-svc opportunities consumer started"))
    .catch((err: unknown) => logger.error({ err }, "Failed to start opportunities consumer"));

  // 2. Payments consumer (finance.payment_recorded → mark invoice paid)
  const paymentsConsumer = new KafkaConsumer(
    { clientId: "sales-svc-payments", brokers: KAFKA_BROKERS },
  );
  paymentsConsumer
    .subscribe(["payments"], "sales-svc-payments-group", handlePaymentsMessage)
    .then(() => logger.info("sales-svc payments consumer started"))
    .catch((err: unknown) => logger.error({ err }, "Failed to start payments consumer"));

  // 3. Commerce consumer (quotes + opportunities → orders + projects)
  const commerceConsumer = new KafkaConsumer(
    { clientId: "sales-svc-commerce", brokers: KAFKA_BROKERS },
  );
  commerceConsumer
    .subscribe(["quotes", "opportunities"], "sales-svc-commerce-group", handleCommerceMessage)
    .then(() => logger.info("sales-svc commerce consumer started"))
    .catch((err: unknown) => logger.error({ err }, "Failed to start commerce consumer"));

  logger.info("sales-svc Kafka consumers started");
}
