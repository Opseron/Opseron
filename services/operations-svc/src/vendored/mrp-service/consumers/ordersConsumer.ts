/**
 * MRP-service Kafka consumer for the `orders` topic.
 *
 * Requirement 2.2.2:
 *   WHEN a commerce_order transitions to status `confirmed`, THE mrp-service
 *   SHALL consume the `order.confirmed` event from the `orders` Kafka topic
 *   and enqueue an MRP calculation run for the affected products.
 */

import pino from "pino";
import { KafkaConsumer } from "@Opseron/kafka-client";
import type { KafkaMessage } from "@Opseron/kafka-client";
import { sql } from "drizzle-orm";
import { db } from "../db.js";
import { kafkaDlqTable } from "../schema/index.js";
import { withDlqFallback } from "@Opseron/shared/kafkaDlqHelper.js";

const logger = pino({ base: { service: "mrp-service", consumer: "orders" } });

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");
const CONSUMER_ID = "mrp-service-orders-consumer";
const GROUP_ID = "mrp-service-orders-group";

// ── Types ─────────────────────────────────────────────────────────────────────

interface OrderLineItem {
  skuId?: string;
  description: string;
  quantity: number;
  unitPrice: string;
}

interface OrderConfirmedEvent {
  eventType: "order.confirmed";
  eventId: string;
  tenantId: string;
  orderId: string;
  orderNumber: string;
  customerId?: string;
  lineItems: OrderLineItem[];
  total: string;
  currency: string;
  confirmedAt: string;
}

// ── Idempotency ───────────────────────────────────────────────────────────────

async function isAlreadyProcessed(eventId: string): Promise<boolean> {
  try {
    const result = await db.execute(
      sql`SELECT 1 FROM kafka_processed_events WHERE event_id = ${eventId} AND consumer_id = ${CONSUMER_ID} LIMIT 1`,
    );
    return (result as { rows: unknown[] }).rows.length > 0;
  } catch {
    return false;
  }
}

async function markProcessed(eventId: string): Promise<void> {
  try {
    await db.execute(
      sql`INSERT INTO kafka_processed_events (event_id, consumer_id) VALUES (${eventId}, ${CONSUMER_ID}) ON CONFLICT DO NOTHING`,
    );
  } catch {
    // ignore — idempotency guard; duplicate inserts are safe to ignore
  }
}

// ── Event handler ─────────────────────────────────────────────────────────────

async function handleOrderConfirmed(event: OrderConfirmedEvent): Promise<void> {
  const { tenantId, orderId, orderNumber, lineItems } = event;

  logger.info(
    { orderId, orderNumber, tenantId, lineItemCount: lineItems.length },
    "Processing order.confirmed — triggering MRP calculation via internal API",
  );

  // Delegate to mrp-service's own HTTP endpoint instead of a local BullMQ queue.
  // This keeps all job scheduling centralised in job-service (REQ-BE-10 / task 36.1).
  const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000000";
  const MRP_SERVICE_URL =
    process.env["MRP_SERVICE_URL"] ??
    `http://localhost:${process.env["PORT"] ?? "3018"}`;

  const grossRequirements = lineItems
    .filter((item) => item.skuId)
    .map((item) => ({ skuId: item.skuId as string, quantity: item.quantity }));

  if (grossRequirements.length === 0) {
    logger.warn({ orderId, tenantId }, "No SKU-linked line items in order — skipping MRP run");
    return;
  }

  const response = await fetch(`${MRP_SERVICE_URL}/mrp-runs`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      "x-user-id": SYSTEM_USER_ID,
    },
    body: JSON.stringify({ grossRequirements }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(`MRP calculation failed: ${response.status} ${JSON.stringify(body)}`);
  }

  const result = (await response.json()) as {
    runId: string;
    status: string;
    plannedOrderCount: number;
  };

  logger.info(
    { runId: result.runId, orderId, tenantId, plannedOrderCount: result.plannedOrderCount },
    "MRP calculation triggered successfully",
  );
}

// ── Message handler ───────────────────────────────────────────────────────────

async function handleOrdersMessage(msg: KafkaMessage<unknown>): Promise<void> {
  const event = msg.payload as { eventType?: string; eventId?: string };

  if (event.eventType !== "order.confirmed") {
    logger.debug({ eventType: event.eventType }, "Non-confirmed order event — skipping");
    return;
  }

  const eventId = msg.eventId ?? event.eventId ?? `${event.eventType}-${Date.now()}`;
  const tenantId = (event as OrderConfirmedEvent).tenantId ?? "system";

  if (await isAlreadyProcessed(eventId)) {
    logger.info({ eventId }, "order.confirmed: already processed, skipping (idempotency)");
    return;
  }

  await withDlqFallback(
    async (evt: OrderConfirmedEvent) => {
      await handleOrderConfirmed(evt);
      await markProcessed(eventId);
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
    "orders",
    eventId,
    tenantId,
    event as OrderConfirmedEvent,
  );
}

// ── Start consumer ────────────────────────────────────────────────────────────

export function startOrdersConsumer(): void {
  const consumer = new KafkaConsumer(
    { clientId: "mrp-service-orders", brokers: KAFKA_BROKERS },
  );

  consumer
    .subscribe(["orders"], GROUP_ID, handleOrdersMessage)
    .then(() => {
      logger.info("MRP-service orders consumer started");
    })
    .catch((err) => {
      logger.error({ err }, "Failed to start orders consumer");
    });
}
