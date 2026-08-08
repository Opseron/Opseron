/**
 * Procurement-service Kafka consumer for the `inventory` topic.
 *
 * Requirement 2.7:
 *   WHEN an inventory item's quantity falls below its configured Reorder_Point,
 *   THE mrp-service SHALL publish a `stock.low` event to the `inventory` topic,
 *   and THE procurement-service SHALL consume that event and create a purchase
 *   request, provided no open purchase request already exists for that item.
 */

import pino from "pino";
import { KafkaConsumer } from "@Opseron/kafka-client";
import type { KafkaMessage } from "@Opseron/kafka-client";
import { sql } from "drizzle-orm";
import { db } from "../db.js";
import { procurementPurchaseRequestsTable, kafkaDlqTable } from "../schema/index.js";
import { withDlqFallback } from "@Opseron/shared/kafkaDlqHelper.js";

const logger = pino({ base: { service: "procurement-service", consumer: "inventory" } });

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");
const CONSUMER_ID = "procurement-service-inventory-consumer";
const GROUP_ID = "procurement-service-inventory-group";

// ── Types ─────────────────────────────────────────────────────────────────────

interface StockLowEvent {
  eventType: "stock.low";
  eventId: string;
  tenantId: string;
  skuId: string;
  warehouseLocation: string;
  currentQuantity: number;
  reorderPoint: number;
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

// ── Deduplication check ───────────────────────────────────────────────────────

/**
 * Req 2.7: Check if an open purchase request already exists for this skuId + tenantId.
 * "Open" means status in ('draft', 'open', 'pending_approval', 'approved').
 */
async function hasOpenPurchaseRequest(tenantId: string, skuId: string): Promise<boolean> {
  const result = await db.execute(
    sql`SELECT 1 FROM procurement_purchase_requests
        WHERE tenant_id = ${tenantId}::uuid
          AND sku_id = ${skuId}::uuid
          AND status IN ('draft', 'open', 'pending_approval', 'approved')
        LIMIT 1`,
  );
  return (result as { rows: unknown[] }).rows.length > 0;
}

// ── Event handler ─────────────────────────────────────────────────────────────

async function handleStockLow(event: StockLowEvent): Promise<void> {
  const { tenantId, skuId, warehouseLocation, currentQuantity, reorderPoint } = event;

  logger.info(
    { tenantId, skuId, currentQuantity, reorderPoint },
    "Processing stock.low event",
  );

  // Req 2.7: Deduplication — skip if an open PR already exists for this SKU
  if (await hasOpenPurchaseRequest(tenantId, skuId)) {
    logger.info(
      { tenantId, skuId },
      "Open purchase request already exists for SKU — skipping stock.low PR creation",
    );
    return;
  }

  const systemRequesterId = "00000000-0000-0000-0000-000000000000";
  const suggestedQuantity = Math.max(1, Math.ceil(reorderPoint - currentQuantity));

  const [pr] = await db
    .insert(procurementPurchaseRequestsTable)
    .values({
      tenantId,
      requesterId: systemRequesterId,
      skuId,
      quantity: suggestedQuantity,
      status: "open",
      source: "stock_low_alert",
      justification: `Auto-created: stock.low alert for SKU ${skuId} at ${warehouseLocation}. Current qty: ${currentQuantity}, reorder point: ${reorderPoint}.`,
    })
    .returning();

  logger.info(
    { purchaseRequestId: pr!.id, skuId, tenantId, suggestedQuantity },
    "Purchase request created from stock.low event",
  );
}

// ── Message handler ───────────────────────────────────────────────────────────

async function handleInventoryMessage(msg: KafkaMessage<unknown>): Promise<void> {
  const event = msg.payload as { eventType?: string; eventId?: string };

  if (event.eventType !== "stock.low") {
    logger.debug({ eventType: event.eventType }, "Non-stock.low inventory event — skipping");
    return;
  }

  const eventId = msg.eventId ?? event.eventId ?? `${event.eventType}-${Date.now()}`;
  const tenantId = (event as StockLowEvent).tenantId ?? "system";

  if (await isAlreadyProcessed(eventId)) {
    logger.info({ eventId }, "stock.low: already processed, skipping (idempotency)");
    return;
  }

  await withDlqFallback(
    async (evt: StockLowEvent) => {
      await handleStockLow(evt);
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
    "inventory",
    eventId,
    tenantId,
    event as StockLowEvent,
  );
}

// ── Start consumer ────────────────────────────────────────────────────────────

export function startInventoryConsumer(): void {
  const consumer = new KafkaConsumer(
    { clientId: "procurement-service-inventory", brokers: KAFKA_BROKERS },
  );

  consumer
    .subscribe(["inventory"], GROUP_ID, handleInventoryMessage)
    .then(() => {
      logger.info("Procurement-service inventory consumer started");
    })
    .catch((err: unknown) => {
      logger.error({ err }, "Failed to start inventory consumer");
    });
}
