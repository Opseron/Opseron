/**
 * MRP-service Kafka consumer for the `procurement` topic.
 *
 * REQ-BE-12 (MRP ↔ Procurement demand loop):
 *   WHEN procurement-service saves a demand forecast, it publishes a
 *   `demand_forecast.updated` event to the `procurement` Kafka topic.
 *   mrp-service consumes this event and stores the forecast data so that
 *   subsequent MRP runs can use it as an additional demand input alongside
 *   open sales orders.
 *
 * The forecast data is persisted in `mrp_demand_forecast_inputs` so the
 * MRP run detail page can show which forecasts were used as inputs.
 */

import pino from "pino";
import { KafkaConsumer } from "@Opseron/kafka-client";
import type { KafkaMessage } from "@Opseron/kafka-client";
import { sql } from "drizzle-orm";
import { db } from "../db.js";
import { mrpDemandForecastInputsTable, kafkaDlqTable } from "../schema/index.js";
import { withDlqFallback } from "@Opseron/shared/kafkaDlqHelper.js";

const logger = pino({ base: { service: "mrp-service", consumer: "procurement" } });

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");
const CONSUMER_ID = "mrp-service-procurement-consumer";
const GROUP_ID = "mrp-service-procurement-group";

// ── Types ─────────────────────────────────────────────────────────────────────

interface DemandForecastUpdatedEvent {
  eventType: "demand_forecast.updated";
  eventId: string;
  tenantId: string;
  forecastId: string;
  skuId: string;
  forecastPeriod: string;
  forecastedQuantity: number;
  manualOverride: number | null;
  /** The effective quantity MRP should use: manualOverride ?? forecastedQuantity */
  effectiveQuantity: number;
  computedAt: string;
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

/**
 * Upsert the demand forecast input record so MRP runs can reference it.
 * Uses (tenantId, skuId, forecastPeriod) as the natural key — a newer event
 * for the same period simply overwrites the previous value.
 */
async function handleDemandForecastUpdated(event: DemandForecastUpdatedEvent): Promise<void> {
  const { tenantId, forecastId, skuId, forecastPeriod, forecastedQuantity, manualOverride, effectiveQuantity, computedAt } = event;

  logger.info(
    { tenantId, skuId, forecastPeriod, effectiveQuantity },
    "demand_forecast.updated — upserting MRP demand forecast input",
  );

  await db
    .insert(mrpDemandForecastInputsTable)
    .values({
      tenantId,
      procurementForecastId: forecastId,
      skuId,
      forecastPeriod,
      forecastedQuantity,
      manualOverride: manualOverride ?? null,
      effectiveQuantity,
      receivedAt: new Date(computedAt),
    })
    .onConflictDoUpdate({
      target: [
        mrpDemandForecastInputsTable.tenantId,
        mrpDemandForecastInputsTable.skuId,
        mrpDemandForecastInputsTable.forecastPeriod,
      ],
      set: {
        procurementForecastId: forecastId,
        forecastedQuantity,
        manualOverride: manualOverride ?? null,
        effectiveQuantity,
        receivedAt: new Date(computedAt),
      },
    });

  logger.info(
    { tenantId, skuId, forecastPeriod },
    "MRP demand forecast input upserted",
  );
}

// ── Message handler ───────────────────────────────────────────────────────────

async function handleProcurementMessage(msg: KafkaMessage<unknown>): Promise<void> {
  const raw = msg.payload as Record<string, unknown>;

  // Events are wrapped in a PlatformEvent envelope — unwrap if needed
  const event = (raw["payload"] ?? raw) as { eventType?: string; eventId?: string };

  if (event.eventType !== "demand_forecast.updated") {
    logger.debug({ eventType: event.eventType }, "Non-demand_forecast event — skipping");
    return;
  }

  const typedEvent = event as DemandForecastUpdatedEvent;
  const eventId = msg.eventId ?? typedEvent.eventId ?? `${typedEvent.eventType}-${Date.now()}`;
  const tenantId = typedEvent.tenantId ?? "system";

  if (await isAlreadyProcessed(eventId)) {
    logger.info({ eventId }, "demand_forecast.updated: already processed, skipping (idempotency)");
    return;
  }

  await withDlqFallback(
    async (evt: DemandForecastUpdatedEvent) => {
      await handleDemandForecastUpdated(evt);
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
    "procurement",
    eventId,
    tenantId,
    typedEvent,
  );
}

// ── Start consumer ────────────────────────────────────────────────────────────

export function startProcurementConsumer(): void {
  const consumer = new KafkaConsumer(
    { clientId: "mrp-service-procurement", brokers: KAFKA_BROKERS },
  );

  consumer
    .subscribe(["procurement"], GROUP_ID, handleProcurementMessage)
    .then(() => {
      logger.info("MRP-service procurement consumer started");
    })
    .catch((err) => {
      logger.error({ err }, "Failed to start procurement consumer");
    });
}
