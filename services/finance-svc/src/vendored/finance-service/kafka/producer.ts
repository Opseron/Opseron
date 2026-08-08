/**
 * Kafka producer for finance-service.
 * Publishes domain events using the standard PlatformEvent envelope.
 * REQ-BE-03 — Finance AR ↔ Commerce Invoice Sync
 */
import { KafkaProducer } from "@Opseron/kafka-client";
import type { PlatformEvent } from "@Opseron/shared/createService.js";

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");

let producer: KafkaProducer | null = null;

function getProducer(): KafkaProducer {
  if (!producer) {
    producer = new KafkaProducer({
      clientId: "finance-service",
      brokers: KAFKA_BROKERS,
    });
  }
  return producer;
}

export async function publishPaymentRecorded(payload: {
  eventId: string;
  tenantId: string;
  financeInvoiceId: string;
  commerceInvoiceId: string;
  amount: string;
  currency: string;
  paidAt: string;
  correlationId?: string;
}): Promise<void> {
  const p = getProducer();
  const envelope: PlatformEvent = {
    eventId: payload.eventId,
    tenantId: payload.tenantId,
    eventType: "finance.payment_recorded",
    entityType: "payment",
    entityId: payload.financeInvoiceId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "finance-service",
    eventVersion: "1.0",
    correlationId: payload.correlationId,
  };
  try {
    await p.connect();
    await p.publish({
      topic: "payments",
      key: payload.financeInvoiceId,
      eventId: payload.eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      correlationId: payload.correlationId,
      payload: envelope,
    });
  } catch (err) {
    console.error("[finance-service] Failed to publish finance.payment_recorded event:", err);
  }
}
