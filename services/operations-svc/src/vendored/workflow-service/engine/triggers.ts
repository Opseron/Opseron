import crypto from "crypto";
import { Kafka, type Consumer, type EachMessagePayload } from "kafkajs";
import { eq, and, sql } from "drizzle-orm";
import pino from "pino";
import { db } from "../db.js";
import { workflowsTable, workflowExecutionsTable, kafkaDlqTable } from "../schema/index.js";
import { executeWorkflow } from "./executor.js";
import type { WorkflowDefinition, WorkflowTrigger } from "./types.js";
import { withDlqFallback } from "@Opseron/shared/kafkaDlqHelper.js";
import { isAlreadyProcessed, markProcessed } from "@Opseron/shared/kafkaIdempotency.js";

const logger = pino({ base: { service: "workflow-triggers" } });

const DOMAIN_TOPICS = [
  "leads", "opportunities", "quotes", "orders", "invoices",
  "payments", "inventory", "work-orders", "tickets", "contracts",
  "campaigns", "hr-events", "finance-events", "service-events",
];

const GROUP_ID = "workflow-engine-triggers";

let consumer: Consumer | null = null;

export async function startTriggerConsumer(): Promise<void> {
  const brokers = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");
  const kafka = new Kafka({ clientId: "workflow-engine", brokers });

  consumer = kafka.consumer({ groupId: GROUP_ID });
  await consumer.connect();

  for (const topic of DOMAIN_TOPICS) {
    await consumer.subscribe({ topic, fromBeginning: false });
  }

  await consumer.run({
    eachMessage: async (payload: EachMessagePayload) => {
      await handleTriggerMessage(payload);
    },
  });

  logger.info({ topics: DOMAIN_TOPICS }, "Trigger consumer started");
}

export async function stopTriggerConsumer(): Promise<void> {
  if (consumer) {
    await consumer.disconnect();
    consumer = null;
  }
}

async function handleTriggerMessage({ topic, message }: EachMessagePayload): Promise<void> {
  const rawValue = message.value?.toString();
  const tenantId = message.headers?.["tenantId"]?.toString();
  const eventType = message.headers?.["eventType"]?.toString() ?? topic;

  if (!rawValue || !tenantId) return;

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawValue) as Record<string, unknown>;
  } catch {
    logger.warn({ topic }, "Failed to parse trigger message");
    return;
  }

  const eventId = message.headers?.["eventId"]?.toString()
    ?? (payload["eventId"] as string | undefined)
    ?? `${topic}:${Date.now()}`;
  const consumerId = `${GROUP_ID}:${topic}`;

  if (await isAlreadyProcessed(db, eventId, consumerId)) {
    logger.info({ eventId, topic }, "trigger event: already processed, skipping");
    return;
  }

  await withDlqFallback(
    async () => {
      await dispatchToMatchingWorkflows(tenantId, eventType, topic, payload);
      await markProcessed(db, eventId, consumerId);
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
    topic,
    eventId,
    tenantId,
    payload,
  );
}

async function createExecutionRecord(
  tenantId: string,
  workflowId: string,
  triggerPayload: Record<string, unknown>,
): Promise<string> {
  const executionId = crypto.randomUUID();
  await db.insert(workflowExecutionsTable).values({
    tenantId,
    workflowId,
    versionNumber: 1,
    status: "running",
    triggerPayload,
  });
  return executionId;
}

async function updateExecutionOnCompletion(executionId: string, status: string, error?: Record<string, unknown>): Promise<void> {
  const update: Record<string, unknown> = { status, completedAt: new Date() };
  if (error) update["error"] = error;
  await db
    .update(workflowExecutionsTable)
    .set(update as typeof workflowExecutionsTable.$inferInsert)
    .where(eq(workflowExecutionsTable.id, executionId));
}

async function dispatchToMatchingWorkflows(
  tenantId: string,
  eventType: string,
  topic: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const matching = await db.query.workflowsTable.findMany({
    where: and(
      eq(workflowsTable.tenantId, tenantId),
      eq(workflowsTable.status, "active"),
      sql`${workflowsTable.triggerConfig}->>'type' IN (${eventType}, ${topic})`,
    ),
  });

  for (const wf of matching) {
    if (!wf.triggerConfig) continue;

    const triggerConfig = wf.triggerConfig as { type: string; resourceType?: string; filters?: Array<{ field: string; operator: string; value: unknown }> };

    if (triggerConfig.filters && !matchFilters(triggerConfig.filters, payload)) continue;

    const definition: WorkflowDefinition = {
      id: wf.id,
      tenantId: wf.tenantId,
      name: wf.name,
      description: "",
      version: wf.activeVersionNumber ?? 1,
      trigger: {
        type: "event",
        config: triggerConfig as Record<string, unknown>,
      } as WorkflowTrigger,
      steps: (wf.actions as Array<{ type: string; name: string; config: Record<string, unknown>; dependsOn?: string[] }> | undefined)?.map((a, i) => ({
        id: `step-${i + 1}`,
        label: a.name ?? a.type,
        action: a.type,
        config: (a.config as Record<string, unknown>) ?? {},
        dependsOn: a.dependsOn ?? [],
      })) ?? [],
      metadata: {
        createdBy: wf.createdByUserId ?? "system",
        createdAt: wf.createdAt?.toISOString() ?? new Date().toISOString(),
      },
    };

    const triggerEventId = (payload["eventId"] as string) ?? `${topic}:${Date.now()}`;

    // Create execution record before dispatching to executor
    const executionId = await createExecutionRecord(tenantId, wf.id, payload);

    executeWorkflow(definition, payload, "trigger", triggerEventId)
      .then((instance) => updateExecutionOnCompletion(executionId, instance.status, instance.error as Record<string, unknown>))
      .catch((err) => {
        logger.error({ workflowId: wf.id, executionId, err }, "Triggered workflow execution failed");
        updateExecutionOnCompletion(executionId, "failed", { message: String(err) });
      });
  }
}

function matchFilters(
  filters: Array<{ field: string; operator: string; value: unknown }>,
  payload: Record<string, unknown>,
): boolean {
  return filters.every((f) => {
    const actual = payload[f.field];
    switch (f.operator) {
      case "eq": return actual === f.value;
      case "neq": return actual !== f.value;
      case "gt": return typeof actual === "number" && typeof f.value === "number" && actual > f.value;
      case "lt": return typeof actual === "number" && typeof f.value === "number" && actual < f.value;
      case "contains": return typeof actual === "string" && typeof f.value === "string" && actual.includes(f.value);
      default: return true;
    }
  });
}
