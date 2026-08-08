/**
 * Kafka producer for project-service.
 * Publishes domain events using the standard PlatformEvent envelope.
 * R30 — Cross-Service Event Integrity
 */
import { KafkaProducer } from "@Opseron/kafka-client";
import { randomUUID } from "crypto";
import type { PlatformEvent } from "@Opseron/shared/createService.js";

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");

let producer: KafkaProducer | null = null;

function getProducer(): KafkaProducer {
  if (!producer) {
    producer = new KafkaProducer({
      clientId: "project-service",
      brokers: KAFKA_BROKERS,
    });
  }
  return producer;
}

// ── project.status_changed ────────────────────────────────────────────────────

export interface ProjectStatusChangedPayload {
  projectId: string;
  tenantId: string;
  previousStatus: string;
  newStatus: string;
  managerId?: string;
}

export async function publishProjectStatusChanged(payload: ProjectStatusChangedPayload): Promise<void> {
  const p = getProducer();
  const eventId = randomUUID();
  const envelope: PlatformEvent = {
    eventId,
    tenantId: payload.tenantId,
    eventType: "project.status_changed",
    entityType: "project",
    entityId: payload.projectId,
    payload: payload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "project-service",
    eventVersion: "1.0",
  };
  try {
    await p.connect();
    await p.publish({
      topic: "project-events",
      key: payload.projectId,
      eventId,
      tenantId: payload.tenantId,
      schemaVersion: "1.0",
      payload: envelope,
    });
  } catch (err) {
    console.error("[project-service] Failed to publish project.status_changed event:", err);
  }
}
