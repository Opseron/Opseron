/**
 * Procurement-service Kafka consumer for the `work-orders` topic.
 *
 * Requirement 2.3.3:
 *   WHEN the mrp-service creates a planned order, THE mrp-service SHALL publish
 *   a `planned_order.created` event to the `work-orders` topic, and THE
 *   procurement-service SHALL consume that event and create a purchase request
 *   record.
 */

import pino from "pino";
import { KafkaConsumer } from "@Opseron/kafka-client";
import type { KafkaMessage } from "@Opseron/kafka-client";
import { sql } from "drizzle-orm";
import { db } from "../db.js";
import { procurementPurchaseRequestsTable, kafkaDlqTable } from "../schema/index.js";
import { withDlqFallback } from "@Opseron/shared/kafkaDlqHelper.js";

const logger = pino({ base: { service: "procurement-service", consumer: "work-orders" } });

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");
const CONSUMER_ID = "procurement-service-work-orders-consumer";
const GROUP_ID = "procurement-service-work-orders-group";

// ── Types ─────────────────────────────────────────────────────────────────────

interface PlannedOrderCreatedEvent {
  eventType: "planned_order.created";
  eventId: string;
  id: string;
  tenantId: string;
  plannedOrderId: string;
  skuId: string;
  quantity: number;
  requiredDate: string;
  orderId?: string;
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

async function handlePlannedOrderCreated(event: PlannedOrderCreatedEvent): Promise<void> {
  const { tenantId, plannedOrderId, skuId, quantity, requiredDate } = event;

  logger.info(
    { plannedOrderId, skuId, quantity, tenantId },
    "Processing planned_order.created — creating purchase request",
  );

  // Use a system requester ID for MRP-triggered requests
  const systemRequesterId = "00000000-0000-0000-0000-000000000000";

  const [pr] = await db
    .insert(procurementPurchaseRequestsTable)
    .values({
      tenantId,
      requesterId: systemRequesterId,
      plannedOrderId,
      skuId,
      quantity,
      requiredDate: new Date(requiredDate),
      status: "open",
      source: "mrp_planned_order",
      justification: `Auto-created from MRP planned order ${plannedOrderId}`,
    })
    .returning();

  logger.info(
    { purchaseRequestId: pr!.id, plannedOrderId, tenantId },
    "Purchase request created from planned_order.created event",
  );
}

// ── Message handler ───────────────────────────────────────────────────────────

async function handleWorkOrdersMessage(msg: KafkaMessage<unknown>): Promise<void> {
  const event = msg.payload as { eventType?: string; eventId?: string };

  if (event.eventType !== "planned_order.created") {
    logger.debug({ eventType: event.eventType }, "Non-planned-order event — skipping");
    return;
  }

  const eventId = msg.eventId ?? event.eventId ?? `${event.eventType}-${Date.now()}`;
  const tenantId = (event as PlannedOrderCreatedEvent).tenantId ?? "system";

  if (await isAlreadyProcessed(eventId)) {
    logger.info({ eventId }, "planned_order.created: already processed, skipping (idempotency)");
    return;
  }

  await withDlqFallback(
    async (evt: PlannedOrderCreatedEvent) => {
      await handlePlannedOrderCreated(evt);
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
    "work-orders",
    eventId,
    tenantId,
    event as PlannedOrderCreatedEvent,
  );
}

// ── Start consumer ────────────────────────────────────────────────────────────

export function startWorkOrdersConsumer(): void {
  const consumer = new KafkaConsumer(
    { clientId: "procurement-service-work-orders", brokers: KAFKA_BROKERS },
  );

  consumer
    .subscribe(["work-orders"], GROUP_ID, handleWorkOrdersMessage)
    .then(() => {
      logger.info("Procurement-service work-orders consumer started");
    })
    .catch((err: unknown) => {
      logger.error({ err }, "Failed to start work-orders consumer");
    });
}
