/**
 * Kafka consumer for the workflow-service.
 * Subscribes to all 13 domain topics and dispatches events to active workflows.
 * Replaces the in-memory trigger registry for cross-service event types.
 * Offset commits are managed by KafkaJS consumer groups — on restart the consumer
 * resumes from the last committed offset, preventing re-processing.
 */
import { Kafka, type Consumer, type EachMessagePayload } from 'kafkajs';
import { eq, and, sql } from 'drizzle-orm';
import pino from 'pino';
import { db } from '../db.js';
import {
  workflowsTable,
  workflowExecutionsTable,
  workflowExecutionStepsTable,
  kafkaDlqTable,
} from '../schema/index.js';
import { evaluateConditions, type Condition } from '../engine/conditionEvaluator.js';
import { executeActions, type ActionDefinition } from '../engine/actionExecutors.js';
import type { WorkflowRegistration } from '../engine/triggerRegistry.js';
import { withDlqFallback } from '@Opseron/shared/kafkaDlqHelper.js';
import { isAlreadyProcessed, markProcessed } from '@Opseron/shared/kafkaIdempotency.js';
import { maybePublishWorkflowHealth } from './workflowHealth.js';

const logger = pino({ base: { service: 'workflow-kafka-consumer' } });

const DOMAIN_TOPICS = [
  'leads', 'opportunities', 'quotes', 'orders', 'invoices',
  'payments', 'inventory', 'work-orders', 'tickets', 'contracts',
  'campaigns', 'hr-events', 'finance-events', 'service-events',
];

const GROUP_ID = 'workflow-service-consumer';

let consumer: Consumer | null = null;

export async function startWorkflowKafkaConsumer(): Promise<void> {
  const brokers = (process.env['KAFKA_BROKERS'] ?? 'localhost:9092').split(',');
  const kafka = new Kafka({ clientId: 'workflow-service', brokers });

  consumer = kafka.consumer({ groupId: GROUP_ID });
  await consumer.connect();

  for (const topic of DOMAIN_TOPICS) {
    await consumer.subscribe({ topic, fromBeginning: false });
  }

  await consumer.run({
    // autoCommit: true (default) — KafkaJS commits offsets after each batch,
    // ensuring at-least-once delivery and resume-from-last-offset on restart.
    eachMessage: async (payload: EachMessagePayload) => {
      await handleKafkaMessage(payload);
    },
  });

  logger.info({ topics: DOMAIN_TOPICS }, '[workflow-kafka] Consumer started');
}

export async function stopWorkflowKafkaConsumer(): Promise<void> {
  if (consumer) {
    await consumer.disconnect();
    consumer = null;
  }
}

async function handleKafkaMessage({ topic, message }: EachMessagePayload): Promise<void> {
  const eventId = message.headers?.['eventId']?.toString();
  const tenantId = message.headers?.['tenantId']?.toString();
  const rawValue = message.value?.toString();

  if (!rawValue || !tenantId) return;

  await processWorkflowMessage(topic, tenantId, eventId, rawValue);
}

/**
 * Single entry point for processing a workflow-trigger event — used both by the
 * Kafka consumer (above) and by DLQ replay (kafka/workflowDlqReplayHandler.ts).
 *
 * Idempotency: the kafka_processed_events row is written ONLY after the handler
 * succeeds, so a failed event can be re-executed via DLQ replay.
 */
export async function processWorkflowMessage(
  topic: string,
  tenantId: string,
  eventId: string | undefined,
  rawValue: string,
): Promise<void> {
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawValue) as Record<string, unknown>;
  } catch {
    console.warn('[workflow-kafka] Failed to parse message on topic', topic);
    return;
  }

  // Idempotency pre-check — skip if already processed.
  if (eventId) {
    const consumerId = `${GROUP_ID}:${topic}`;
    if (await isAlreadyProcessed(db, eventId, consumerId)) return;
  }

  await withDlqFallback(
    async (p: Record<string, unknown>) => {
      const rawEventType = (p['eventType'] as string | undefined) ?? topic;
      await dispatchToWorkflows(tenantId, rawEventType, p);
      if (eventId) {
        await markProcessed(db, eventId, `${GROUP_ID}:${topic}`);
      }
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
    eventId ?? `${topic}-${Date.now()}`,
    tenantId,
    payload,
  );
}

function normalizeEventType(kafkaEventType: string): string {
  return kafkaEventType.replace(/\./g, '_');
}

async function dispatchToWorkflows(
  tenantId: string,
  eventType: string,
  payload: Record<string, unknown>,
): Promise<void> {
  // Match both the underscore-normalized form (the stored convention) and the raw
  // dotted eventType (e.g. `opportunity.closed_won` vs `opportunity_closed_won`)
  // so workflows configured under either convention keep firing.
  const normalized = normalizeEventType(eventType);
  const eventTypes = normalized === eventType ? [eventType] : [normalized, eventType];

  const matchingWorkflows = await db.query.workflowsTable.findMany({
    where: and(
      eq(workflowsTable.tenantId, tenantId),
      eq(workflowsTable.status, 'active'),
      sql`${workflowsTable.triggerConfig}->>'type' IN (${sql.join(eventTypes.map(t => sql`${t}`), sql`, `)})`,
    ),
  });

  for (const wf of matchingWorkflows) {
    if (!wf.triggerConfig) continue;

    const registration: WorkflowRegistration = {
      workflowId: wf.id,
      tenantId: wf.tenantId,
      triggerConfig: wf.triggerConfig as WorkflowRegistration['triggerConfig'],
      conditions: (wf.conditions as WorkflowRegistration['conditions']) ?? [],
      actions: (wf.actions as WorkflowRegistration['actions']) ?? [],
      versionNumber: wf.activeVersionNumber ?? 1,
    };

    try {
      await executeWorkflow(registration, payload);
    } catch (err) {
      console.error(`[workflow-kafka] Error executing workflow ${wf.id}:`, err);
    }
  }
}

async function executeWorkflow(
  registration: WorkflowRegistration,
  payload: Record<string, unknown>,
): Promise<void> {
  const { workflowId, tenantId, conditions, actions, versionNumber } = registration;
  const startedAt = Date.now();

  const { passed: conditionsMet } = evaluateConditions(
    (conditions ?? []) as Condition[],
    payload,
  );

  const [execution] = await db
    .insert(workflowExecutionsTable)
    .values({
      tenantId,
      workflowId,
      versionNumber,
      status: conditionsMet ? 'running' : 'conditions_not_met',
      triggerPayload: payload,
    })
    .returning();

  if (!conditionsMet) {
    await db
      .update(workflowExecutionsTable)
      .set({ status: 'conditions_not_met', completedAt: new Date(), durationMs: Date.now() - startedAt })
      .where(eq(workflowExecutionsTable.id, execution!.id));
    return;
  }

  const actionDefs = (actions ?? []) as ActionDefinition[];
  const results = await executeActions(actionDefs, payload);

  const overallStatus: 'success' | 'failed' = results.some(r => r.status === 'failed')
    ? 'failed'
    : 'success';

  for (const result of results) {
    await db.insert(workflowExecutionStepsTable).values({
      tenantId,
      executionId: execution!.id,
      actionType: result.actionType,
      actionName: result.actionName,
      status: result.status,
      inputPayload: payload,
      outputPayload: result.outputPayload,
      errorMessage: result.errorMessage ?? null,
      attemptCount: result.attemptCount,
    });
  }

  await db
    .update(workflowExecutionsTable)
    .set({ status: overallStatus, completedAt: new Date(), durationMs: Date.now() - startedAt })
    .where(eq(workflowExecutionsTable.id, execution!.id));
  await maybePublishWorkflowHealth(tenantId, workflowId);
}
