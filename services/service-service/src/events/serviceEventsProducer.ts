/**
 * Kafka producer for the `service-events` topic.
 *
 * Task 27.3 — Create `service-events` Kafka topic producer in service-service
 * Task 27.4 — Publish service_order.created, service_order.completed, service_order.sla_breached
 *
 * Design 4.6: service-service publishes events to the `service-events` topic so that
 * crm-service can consume them and update account health scores.
 */

import { KafkaProducer } from "@Opseron/kafka-client";
import { randomUUID } from "node:crypto";
import pino from "pino";

const logger = pino({ base: { service: "service-service", module: "serviceEventsProducer" } });

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");
const TOPIC = "service-events";

let _producer: KafkaProducer | null = null;

function getProducer(): KafkaProducer {
  if (!_producer) {
    _producer = new KafkaProducer({ clientId: "service-service", brokers: KAFKA_BROKERS });
  }
  return _producer;
}

// ── Event payload types ───────────────────────────────────────────────────────

export interface ServiceOrderCreatedPayload {
  eventId: string;
  eventType: "service_order.created";
  tenantId: string;
  serviceOrderId: string;
  crmAccountId: string | null;
  priority: string;
}

export interface ServiceOrderCompletedPayload {
  eventId: string;
  eventType: "service_order.completed";
  tenantId: string;
  serviceOrderId: string;
  crmAccountId: string | null;
  resolutionTimeHours: number;
  slaBreached: boolean;
}

export interface ServiceOrderSlaBreachedPayload {
  eventId: string;
  eventType: "service_order.sla_breached";
  tenantId: string;
  serviceOrderId: string;
  crmAccountId: string | null;
}

// ── Publish helpers ───────────────────────────────────────────────────────────

async function publishEvent(
  eventId: string,
  tenantId: string,
  serviceOrderId: string,
  payload: ServiceOrderCreatedPayload | ServiceOrderCompletedPayload | ServiceOrderSlaBreachedPayload,
): Promise<void> {
  try {
    const producer = getProducer();
    await producer.connect();
    await producer.publish({
      topic: TOPIC,
      key: serviceOrderId,
      eventId,
      tenantId,
      schemaVersion: "1.0",
      payload,
    });
    logger.info({ eventId, eventType: payload.eventType, serviceOrderId, tenantId }, "Published service event");
  } catch (err) {
    // Fire-and-forget — log but do not block the response
    logger.error({ err, eventType: payload.eventType, serviceOrderId }, "Failed to publish service event");
  }
}

/**
 * Publish `service_order.created` when a new service order is created.
 */
export async function publishServiceOrderCreated(params: {
  tenantId: string;
  serviceOrderId: string;
  crmAccountId: string | null;
  priority: string;
}): Promise<void> {
  const eventId = randomUUID();
  const payload: ServiceOrderCreatedPayload = {
    eventId,
    eventType: "service_order.created",
    tenantId: params.tenantId,
    serviceOrderId: params.serviceOrderId,
    crmAccountId: params.crmAccountId,
    priority: params.priority,
  };
  await publishEvent(eventId, params.tenantId, params.serviceOrderId, payload);
}

/**
 * Publish `service_order.completed` when a service order status transitions to `completed`.
 */
export async function publishServiceOrderCompleted(params: {
  tenantId: string;
  serviceOrderId: string;
  crmAccountId: string | null;
  startedAt: Date | null;
  completedAt: Date;
  slaDeadlineAt: Date | null;
}): Promise<void> {
  const eventId = randomUUID();

  // Compute resolution time in hours
  const resolutionTimeHours = params.startedAt
    ? (params.completedAt.getTime() - params.startedAt.getTime()) / 3_600_000
    : 0;

  // SLA breached if completed after the deadline
  const slaBreached = params.slaDeadlineAt != null
    ? params.completedAt > params.slaDeadlineAt
    : false;

  const payload: ServiceOrderCompletedPayload = {
    eventId,
    eventType: "service_order.completed",
    tenantId: params.tenantId,
    serviceOrderId: params.serviceOrderId,
    crmAccountId: params.crmAccountId,
    resolutionTimeHours: parseFloat(resolutionTimeHours.toFixed(2)),
    slaBreached,
  };
  await publishEvent(eventId, params.tenantId, params.serviceOrderId, payload);
}

/**
 * Publish `service_order.sla_breached` when an active order passes its SLA deadline.
 * Called from the PATCH handler when the deadline is detected as crossed.
 */
export async function publishServiceOrderSlaBreached(params: {
  tenantId: string;
  serviceOrderId: string;
  crmAccountId: string | null;
}): Promise<void> {
  const eventId = randomUUID();
  const payload: ServiceOrderSlaBreachedPayload = {
    eventId,
    eventType: "service_order.sla_breached",
    tenantId: params.tenantId,
    serviceOrderId: params.serviceOrderId,
    crmAccountId: params.crmAccountId,
  };
  await publishEvent(eventId, params.tenantId, params.serviceOrderId, payload);
}
