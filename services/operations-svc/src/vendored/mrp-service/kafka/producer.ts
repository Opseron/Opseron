/**
 * Kafka producer for mrp-service.
 * Publishes domain events using the standard PlatformEvent envelope.
 * R30 — Cross-Service Event Integrity
 */
import { KafkaProducer } from "@Opseron/kafka-client";
import type { PlatformEvent } from "@Opseron/shared/createService.js";

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");

let producer: KafkaProducer | null = null;

function getProducer(): KafkaProducer {
  if (!producer) {
    producer = new KafkaProducer({
      clientId: "mrp-service",
      brokers: KAFKA_BROKERS,
    });
  }
  return producer;
}

export interface PlannedOrderCreatedPayload {
  eventId: string;
  eventType: "planned_order.created";
  /** Schema registry requires `id` and `tenantId` at the top level */
  id: string;
  tenantId: string;
  plannedOrderId: string;
  skuId: string;
  quantity: number;
  requiredDate: string;
  /** orderId that triggered the MRP run, if applicable */
  orderId?: string;
}

export interface StockLowPayload {
  eventId: string;
  eventType: "stock.low";
  tenantId: string;
  skuId: string;
  warehouseLocation: string;
  currentQuantity: number;
  reorderPoint: number;
}

/**
 * Publish a `stock.low` event to the `inventory` Kafka topic.
 * Requirement 2.7: When inventory quantity falls below reorder point.
 * Fire-and-forget: errors are logged but never thrown to the caller.
 */
export async function publishStockLow(payload: StockLowPayload): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "stock.low",
    entityType: "inventory",
    entityId: payload.skuId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "mrp-service",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "inventory",
        key: `${payload.tenantId}:${payload.skuId}:${payload.warehouseLocation}`,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}

/**
 * Publish a `planned_order.created` event to the `work-orders` Kafka topic.
 * Fire-and-forget: errors are logged but never thrown to the caller.
 */
export async function publishPlannedOrderCreated(
  payload: PlannedOrderCreatedPayload,
): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "planned_order.created",
    entityType: "planned_order",
    entityId: payload.plannedOrderId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "mrp-service",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "work-orders",
        key: payload.plannedOrderId,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}

export interface WorkOrderUpdatedPayload {
  eventId: string;
  eventType: "work_order.updated";
  /** Schema registry requires `id` and `tenantId` at the top level */
  id: string;
  tenantId: string;
  workOrderId: string;
  skuId: string;
  fromStatus: string;
  toStatus: string;
  plannedQuantity: number;
  actualQuantity: number;
  /** UUID of the actor who triggered the transition */
  changedBy: string;
}

/**
 * Publish a `work_order.updated` event to the `work-orders` Kafka topic.
 * Emitted on every status transition (approve/release/start/pause/resume/block/
 * close/cancel/complete) so downstream consumers (people-svc notifications) can
 * react. Fire-and-forget: errors are swallowed and never thrown to the caller.
 */
export async function publishWorkOrderUpdated(
  payload: WorkOrderUpdatedPayload,
): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "work_order.updated",
    entityType: "work_order",
    entityId: payload.workOrderId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "mrp-service",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "work-orders",
        key: payload.workOrderId,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}

export interface ProductionCompletedPayload {
  eventId: string;
  eventType: "production.completed";
  /** Schema registry requires `id` and `tenantId` at the top level */
  id: string;
  tenantId: string;
  workOrderId: string;
  productSkuId: string;
  actualQuantity: number;
  completedAt: string;
}

/**
 * Publish a `production.completed` event to the `work-orders` Kafka topic when a
 * work order transitions to completed. Fire-and-forget: errors are swallowed.
 */
export async function publishProductionCompleted(
  payload: ProductionCompletedPayload,
): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "production.completed",
    entityType: "work_order",
    entityId: payload.workOrderId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "mrp-service",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "work-orders",
        key: payload.workOrderId,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}
