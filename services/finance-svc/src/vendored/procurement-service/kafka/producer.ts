/**
 * Kafka producer for procurement-service.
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
      clientId: "procurement-service",
      brokers: KAFKA_BROKERS,
    });
  }
  return producer;
}

// ─── Demand Forecast Event ────────────────────────────────────────────────────

export interface DemandForecastUpdatedPayload {
  eventId: string;
  eventType: "demand_forecast.updated";
  /** Schema registry requires `id` and `tenantId` at the top level */
  id: string;
  tenantId: string;
  forecastId: string;
  skuId: string;
  forecastPeriod: string;
  forecastedQuantity: number;
  /** Set when the user manually overrode the computed quantity */
  manualOverride: number | null;
  /** The effective quantity MRP should use: manualOverride ?? forecastedQuantity */
  effectiveQuantity: number;
  computedAt: string;
}

/**
 * Publish a `demand_forecast.updated` event to the `procurement` Kafka topic.
 * Consumed by mrp-service to use forecast data as MRP demand input (REQ-BE-12).
 * Fire-and-forget: errors are swallowed and never thrown to the caller.
 */
export async function publishDemandForecastUpdated(
  payload: DemandForecastUpdatedPayload,
): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "demand_forecast.updated",
    entityType: "demand_forecast",
    entityId: payload.forecastId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "procurement-service",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "procurement",
        key: `${payload.tenantId}:${payload.skuId}:${payload.forecastPeriod}`,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}

export interface GoodsReceiptLineItem {
  goodsReceiptLineId: string;
  skuId: string;
  receivedQuantity: number;
  warehouseLocation: string;
  requiresQualityInspection: boolean;
}

export interface GoodsReceiptRecordedPayload {
  eventId: string;
  eventType: "goods_receipt.recorded";
  /** Schema registry requires `id` and `tenantId` at the top level */
  id: string;
  tenantId: string;
  goodsReceiptId: string;
  purchaseOrderId: string;
  receivedAt: string;
  lineItems: GoodsReceiptLineItem[];
}

/**
 * Publish a `goods_receipt.recorded` event to the `inventory` Kafka topic.
 * Fire-and-forget: errors are swallowed and never thrown to the caller.
 */
export async function publishGoodsReceiptRecorded(
  payload: GoodsReceiptRecordedPayload,
): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "goods_receipt.recorded",
    entityType: "goods_receipt",
    entityId: payload.goodsReceiptId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "procurement-service",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "inventory",
        key: payload.goodsReceiptId,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}

// ─── Goods Receipt Created Event ──────────────────────────────────────────────

export interface GoodsReceiptCreatedLineItem {
  productId: string;
  quantity: number;
  unitCost: number;
}

export interface GoodsReceiptCreatedPayload {
  eventId: string;
  eventType: "goods_receipt.created";
  /** Schema registry requires `id` and `tenantId` at the top level */
  id: string;
  tenantId: string;
  goodsReceiptId: string;
  purchaseOrderId: string;
  supplierId: string;
  warehouseId: string;
  /** ISO-8601 timestamp */
  receivedAt: string;
  lineItems: GoodsReceiptCreatedLineItem[];
}

/**
 * Publish a `goods_receipt.created` event to the `inventory` Kafka topic.
 * Fire-and-forget: errors are swallowed and never thrown to the caller.
 */
export async function publishGoodsReceiptCreated(
  payload: GoodsReceiptCreatedPayload,
): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "goods_receipt.created",
    entityType: "goods_receipt",
    entityId: payload.goodsReceiptId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "procurement-service",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "inventory",
        key: payload.goodsReceiptId,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}

// ─── Inventory Updated Event ──────────────────────────────────────────────────
// Emitted after any inventory mutation (goods receipt, return, GR reversal) so
// consumers can keep mrp_inventory consistent with procurement_inventory
// (single event ledger for the split-truth problem, P3.6.2 #1).

export interface InventoryUpdatedLineItem {
  skuId: string;
  warehouseLocation: string;
  quantity: number;
}

export interface InventoryUpdatedPayload {
  eventId: string;
  eventType: "inventory.updated";
  id: string;
  tenantId: string;
  source: "goods_receipt" | "goods_return" | "gr_reversal";
  referenceId: string;
  lineItems: InventoryUpdatedLineItem[];
}

/**
 * Publish an `inventory.updated` event to the `inventory` Kafka topic.
 * Fire-and-forget: errors are swallowed and never thrown to the caller.
 */
export async function publishInventoryUpdated(
  payload: InventoryUpdatedPayload,
): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "inventory.updated",
    entityType: "inventory",
    entityId: payload.referenceId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "procurement-service",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "inventory",
        key: payload.referenceId,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}

// ─── Purchase Request Submitted Event ────────────────────────────────────────

export interface PurchaseRequestSubmittedLineItem {
  productId: string;
  quantity: number;
  estimatedUnitCost: number;
}

export interface PurchaseRequestSubmittedPayload {
  eventId: string;
  eventType: "purchase_request.submitted";
  /** Schema registry requires `id` and `tenantId` at the top level */
  id: string;
  tenantId: string;
  purchaseRequestId: string;
  requestedBy: string;
  departmentId: string;
  /** ISO-8601 timestamp */
  submittedAt: string;
  lineItems: PurchaseRequestSubmittedLineItem[];
}

/**
 * Publish a `purchase_request.submitted` event to the `inventory` Kafka topic.
 * Fire-and-forget: errors are swallowed and never thrown to the caller.
 */
export async function publishPurchaseRequestSubmitted(
  payload: PurchaseRequestSubmittedPayload,
): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "purchase_request.submitted",
    entityType: "purchase_request",
    entityId: payload.purchaseRequestId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "procurement-service",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "inventory",
        key: payload.purchaseRequestId,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}

// ─── Purchase Order Approved Event ───────────────────────────────────────────

export interface PurchaseOrderApprovedPayload {
  eventId: string;
  eventType: "purchase_order.approved";
  /** Schema registry requires `id` and `tenantId` at the top level */
  id: string;
  tenantId: string;
  purchaseOrderId: string;
  approvedBy: string;
  supplierId: string;
  /** ISO-8601 timestamp */
  approvedAt: string;
  totalAmount: number;
  currency: string;
}

/**
 * Publish a `purchase_order.approved` event to the `inventory` Kafka topic.
 * Fire-and-forget: errors are swallowed and never thrown to the caller.
 */
export async function publishPurchaseOrderApproved(
  payload: PurchaseOrderApprovedPayload,
): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "purchase_order.approved",
    entityType: "purchase_order",
    entityId: payload.purchaseOrderId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "procurement-service",
    eventVersion: "1.0",
  };
  p.connect()
    .then(() =>
      p.publish({
        topic: "inventory",
        key: payload.purchaseOrderId,
        eventId: payload.eventId,
        tenantId: payload.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}
