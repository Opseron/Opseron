import pino from "pino";
import { KafkaConsumer } from "@Opseron/kafka-client";
import type { KafkaMessage } from "@Opseron/kafka-client";
import { db } from "../db.js";
import { businessGraphEdgesTable, kafkaDlqTable } from "../schema/collab/index.js";
import { withDlqFallback } from "@Opseron/shared/kafkaDlqHelper.js";
import { tryClaim, releaseClaim } from "@Opseron/shared/kafkaIdempotency.js";

const logger = pino({ base: { service: "people-svc", consumer: "platform-event" } });

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");
const TOPIC = "platform.event";
const GROUP_ID = "people-svc-platform-event-group";
const CONSUMER_ID = "people-svc-platform-event-consumer";

interface PlatformEvent {
  eventId?: string; tenantId: string; eventType: string;
  entityType: string; entityId: string;
  payload?: Record<string, unknown>;
  publishedAt?: string; publishedBy?: string; eventVersion?: string;
}

const RELATIONSHIP_FIELD_MAP: Record<string, string> = {
  customerId: "customer", accountId: "customer", projectId: "project",
  ticketId: "ticket", invoiceId: "invoice", orderId: "order",
  contactId: "contact", leadId: "lead", opportunityId: "opportunity",
  contractId: "contract", workOrderId: "work_order", employeeId: "employee",
  campaignId: "campaign",
};

async function upsertEdge(tenantId: string, sourceType: string, sourceId: string, targetType: string, targetId: string, edgeType: string): Promise<void> {
  await db.insert(businessGraphEdgesTable).values({ tenantId, sourceType, sourceId, targetType, targetId, edgeType }).onConflictDoNothing();
}

async function handlePlatformEvent(event: PlatformEvent): Promise<void> {
  const { tenantId, entityType, entityId, payload } = event;
  if (!tenantId || !entityType || !entityId) { logger.warn({ event }, "platform.event missing required fields — skipping"); return; }
  if (!payload || typeof payload !== "object") { logger.debug({ eventType: event.eventType, entityType, entityId }, "No payload — no edges to create"); return; }
  let edgesCreated = 0;
  for (const [field, relatedType] of Object.entries(RELATIONSHIP_FIELD_MAP)) {
    const relatedId = payload[field];
    if (!relatedId || typeof relatedId !== "string") continue;
    if (relatedId === entityId && relatedType === entityType) continue;
    let edgeType = "references";
    if (field === "customerId" || field === "accountId") edgeType = "belongs_to";
    else if (field === "projectId") edgeType = "created_from";
    else if (field === "invoiceId") edgeType = "references";
    try {
      await upsertEdge(tenantId, entityType, entityId, relatedType, relatedId, edgeType);
      edgesCreated++;
      logger.debug({ tenantId, sourceType: entityType, sourceId: entityId, targetType: relatedType, targetId: relatedId, edgeType }, "Graph edge created");
    } catch (err) { logger.warn({ err, field, relatedId }, "Failed to create graph edge for field"); }
  }
  if (edgesCreated > 0) { logger.info({ tenantId, entityType, entityId, edgesCreated, eventType: event.eventType }, "Business graph edges created from platform event"); }
}

async function handleMessage(msg: KafkaMessage<unknown>): Promise<void> {
  const raw = msg.payload as Record<string, unknown>;
  const event: PlatformEvent = {
    eventId: String(raw.eventId ?? msg.eventId ?? ""),
    tenantId: String(raw.tenantId ?? msg.tenantId ?? ""),
    eventType: String(raw.eventType ?? ""),
    entityType: String(raw.entityType ?? ""),
    entityId: String(raw.entityId ?? ""),
    payload: (raw.payload as Record<string, unknown>) ?? raw,
    publishedAt: raw.publishedAt ? String(raw.publishedAt) : undefined,
    publishedBy: raw.publishedBy ? String(raw.publishedBy) : undefined,
  };
  const tenantId = event.tenantId ?? "system";
  const eventId = event.eventId || `platform.event-${Date.now()}`;

  // Atomic claim — a concurrent replica racing on the same event can never
  // double-process: exactly one INSERT ... ON CONFLICT DO NOTHING wins.
  // On final failure the claim is released so a DLQ replay can re-claim.
  if (!(await tryClaim(db, eventId, CONSUMER_ID))) {
    logger.info({ eventId }, "platform event: already claimed/processed, skipping");
    return;
  }

  const handled = await withDlqFallback(
    async (evt: PlatformEvent) => {
      await handlePlatformEvent(evt);
    },
    async (entry) => { await db.insert(kafkaDlqTable).values({ tenantId: entry.tenantId, topic: entry.topic, eventId: entry.eventId, payload: entry.payload, errorMessage: entry.errorMessage, retryCount: entry.retryCount }); },
    TOPIC, eventId, tenantId, event,
  );

  if (!handled) {
    await releaseClaim(db, eventId, CONSUMER_ID);
  }
}

export function startPlatformEventConsumer(): void {
  const consumer = new KafkaConsumer({ clientId: "people-svc-platform-event", brokers: KAFKA_BROKERS });
  consumer.subscribe([TOPIC], GROUP_ID, handleMessage)
    .then(() => { logger.info({ topic: TOPIC, groupId: GROUP_ID }, "Platform event consumer started"); })
    .catch((err) => { logger.error({ err }, "Failed to start platform event consumer"); });
}
