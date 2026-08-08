/**
 * DLQ replay handler for the workflow consumer.
 *
 * Re-processes a failed event from the kafka_dlq table by re-running the SAME
 * consumer entry point (`processWorkflowMessage`) that the live Kafka consumer
 * uses. This mirrors the finance-svc `dlqReplayHandler` pattern:
 *
 *   - idempotent — the workflow consumer marks an event processed only after a
 *     successful dispatch, so a replay re-dispatches the workflow rules exactly
 *     once (a previously-succeeded event is skipped by the pre-check);
 *   - preserves ordering — replay runs the handler inline in request order for
 *     the single replayed message;
 *   - respects maxAttempts — `processWorkflowMessage` wraps the dispatch in
 *     `withDlqFallback` (MAX_RETRIES retries with backoff) and re-inserts to the
 *     DLQ if the replay fails again.
 *
 * R30 — Cross-Service Event Integrity
 */
import type { KafkaDlqEntry } from '../schema/kafkaDlq.js';
import { processWorkflowMessage } from './workflowKafkaConsumer.js';

export async function handleWorkflowDlqReplay(entry: KafkaDlqEntry): Promise<void> {
  if (!entry.payload) {
    throw new Error(`DLQ entry ${entry.id} has no payload`);
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(entry.payload) as Record<string, unknown>;
  } catch {
    throw new Error(`Invalid JSON payload in DLQ entry ${entry.id}`);
  }

  if (!entry.tenantId) {
    throw new Error(`DLQ entry ${entry.id} is missing tenantId`);
  }

  // Re-run the real consumer path (idempotency pre-check + withDlqFallback +
  // mark-after-success). The eventId is taken from the DLQ row so the pre-check
  // suppresses a replay of an event that already succeeded downstream.
  await processWorkflowMessage(
    entry.topic,
    entry.tenantId,
    entry.eventId,
    typeof entry.payload === 'string' ? entry.payload : JSON.stringify(payload),
  );
}
