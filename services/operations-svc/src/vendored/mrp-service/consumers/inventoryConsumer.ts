/**
 * MRP-service Kafka consumer for the `inventory` topic.
 *
 * Requirements:
 *   2.4.2 — On goods_receipt.recorded: update inventory quantity for received items
 *   2.4.3 — On goods_receipt.recorded: create quality inspection record for items
 *           where requiresQualityInspection=true, within 10 seconds
 *   2.7   — After updating inventory, publish stock.low if quantity < reorder_point
 */

import { randomUUID } from "crypto";
import pino from "pino";
import { KafkaConsumer } from "@Opseron/kafka-client";
import type { KafkaMessage } from "@Opseron/kafka-client";
import { sql } from "drizzle-orm";
import { db } from "../db.js";
import { mrpQualityInspectionsTable, kafkaDlqTable } from "../schema/index.js";
import { publishStockLow } from "../kafka/producer.js";
import { withDlqFallback } from "@Opseron/shared/kafkaDlqHelper.js";

const logger = pino({ base: { service: "mrp-service", consumer: "inventory" } });

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");
const CONSUMER_ID = "mrp-service-inventory-consumer";
const GROUP_ID = "mrp-service-inventory-group";

// ── Types ─────────────────────────────────────────────────────────────────────

interface GoodsReceiptLineItem {
  goodsReceiptLineId: string;
  skuId: string;
  receivedQuantity: number;
  warehouseLocation: string;
  requiresQualityInspection: boolean;
}

interface GoodsReceiptRecordedEvent {
  eventType: "goods_receipt.recorded";
  eventId: string;
  tenantId: string;
  goodsReceiptId: string;
  purchaseOrderId: string;
  receivedAt: string;
  lineItems: GoodsReceiptLineItem[];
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

// ── Inventory update ──────────────────────────────────────────────────────────

/**
 * Req 2.4.2: Update mrp-service inventory quantity for a received line item.
 * Uses an upsert on mrp_inventory (tenant_id, sku_id, warehouse_location).
 * Invariant: qty_after = qty_before + received_quantity (Req 2.11)
 *
 * Returns the updated quantity_on_hand and reorder_point for the stock.low check.
 */
async function updateInventoryQuantity(
  tenantId: string,
  skuId: string,
  warehouseLocation: string,
  receivedQuantity: number,
): Promise<{ quantityOnHand: number; reorderPoint: number }> {
  const result = await db.execute(
    sql`INSERT INTO mrp_inventory (tenant_id, sku_id, warehouse_location, quantity_on_hand)
        VALUES (${tenantId}::uuid, ${skuId}::uuid, ${warehouseLocation}, ${receivedQuantity})
        ON CONFLICT (tenant_id, sku_id, warehouse_location)
        DO UPDATE SET
          quantity_on_hand = mrp_inventory.quantity_on_hand + EXCLUDED.quantity_on_hand,
          updated_at = now()
        RETURNING quantity_on_hand, reorder_point`,
  );

  const row = (result as unknown as { rows: Array<{ quantity_on_hand: string; reorder_point: string }> }).rows[0];
  return {
    quantityOnHand: row ? parseFloat(row.quantity_on_hand) : receivedQuantity,
    reorderPoint: row ? parseFloat(row.reorder_point) : 0,
  };
}

// ── Quality inspection creation ───────────────────────────────────────────────

/**
 * Req 2.4.3: Create a quality inspection record linked to the goods receipt
 * for items where requiresQualityInspection=true.
 * Uses a system inspector placeholder UUID since no inspector is assigned at receipt time.
 */
async function createQualityInspection(
  tenantId: string,
  goodsReceiptId: string,
  goodsReceiptLineId: string,
  skuId: string,
  receivedQuantity: number,
): Promise<void> {
  // Use a deterministic system inspector UUID as placeholder
  const SYSTEM_INSPECTOR_ID = "00000000-0000-0000-0000-000000000001";

  await db.insert(mrpQualityInspectionsTable).values({
    tenantId,
    goodsReceiptId,
    inspectorId: SYSTEM_INSPECTOR_ID,
    productSkuId: skuId,
    sampleSize: receivedQuantity,
    passQuantity: 0,
    failQuantity: 0,
    outcome: "conditional_pass", // pending actual inspection — set to conditional_pass until reviewed
    notes: `Auto-created from goods receipt line ${goodsReceiptLineId}. Awaiting quality inspector review.`,
  });
}

// ── Event handler ─────────────────────────────────────────────────────────────

async function handleGoodsReceiptRecorded(event: GoodsReceiptRecordedEvent): Promise<void> {
  const { tenantId, goodsReceiptId, lineItems } = event;

  logger.info(
    { goodsReceiptId, tenantId, lineItemCount: lineItems.length },
    "Processing goods_receipt.recorded",
  );

  for (const line of lineItems) {
    // Req 2.4.2: Update inventory quantity
    const { quantityOnHand, reorderPoint } = await updateInventoryQuantity(
      tenantId,
      line.skuId,
      line.warehouseLocation,
      line.receivedQuantity,
    );

    logger.debug(
      { skuId: line.skuId, warehouseLocation: line.warehouseLocation, qty: line.receivedQuantity },
      "Inventory quantity updated",
    );

    // Req 2.7: Publish stock.low if quantity fell below reorder point
    if (reorderPoint > 0 && quantityOnHand < reorderPoint) {
      logger.info(
        { skuId: line.skuId, quantityOnHand, reorderPoint, tenantId },
        "Quantity below reorder point — publishing stock.low event",
      );
      await publishStockLow({
        eventId: randomUUID(),
        eventType: "stock.low",
        tenantId,
        skuId: line.skuId,
        warehouseLocation: line.warehouseLocation,
        currentQuantity: quantityOnHand,
        reorderPoint,
      });
    }

    // Req 2.4.3: Create quality inspection if required
    if (line.requiresQualityInspection) {
      await createQualityInspection(
        tenantId,
        goodsReceiptId,
        line.goodsReceiptLineId,
        line.skuId,
        line.receivedQuantity,
      );

      logger.info(
        { skuId: line.skuId, goodsReceiptLineId: line.goodsReceiptLineId },
        "Quality inspection record created",
      );
    }
  }
}

// ── Message handler ───────────────────────────────────────────────────────────

async function handleInventoryMessage(msg: KafkaMessage<unknown>): Promise<void> {
  const event = msg.payload as { eventType?: string; eventId?: string };

  if (event.eventType !== "goods_receipt.recorded") {
    logger.debug({ eventType: event.eventType }, "Non-goods-receipt inventory event — skipping");
    return;
  }

  const eventId = msg.eventId ?? event.eventId ?? `${event.eventType}-${Date.now()}`;
  const tenantId = (event as GoodsReceiptRecordedEvent).tenantId ?? "system";

  if (await isAlreadyProcessed(eventId)) {
    logger.info({ eventId }, "goods_receipt.recorded: already processed, skipping (idempotency)");
    return;
  }

  await withDlqFallback(
    async (evt: GoodsReceiptRecordedEvent) => {
      await handleGoodsReceiptRecorded(evt);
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
    event as GoodsReceiptRecordedEvent,
  );
}

// ── Start consumer ────────────────────────────────────────────────────────────

export function startInventoryConsumer(): void {
  const consumer = new KafkaConsumer(
    { clientId: "mrp-service-inventory", brokers: KAFKA_BROKERS },
  );

  consumer
    .subscribe(["inventory"], GROUP_ID, handleInventoryMessage)
    .then(() => {
      logger.info("MRP-service inventory consumer started");
    })
    .catch((err) => {
      logger.error({ err }, "Failed to start inventory consumer");
    });
}
