/**
 * Shared Kafka DLQ helper.
 * Wraps a Kafka message handler with retry logic — after 3 failed attempts,
 * the event is written to the kafka_dlq table.
 *
 * R30 — Cross-Service Event Integrity
 */

export const MAX_RETRIES = 3;

export interface DlqInsertFn {
  (entry: {
    tenantId: string;
    topic: string;
    eventId: string;
    payload: string;
    errorMessage: string;
    retryCount: number;
  }): Promise<void>;
}

/**
 * Wraps a message handler with DLQ retry logic.
 * On failure, retries up to MAX_RETRIES times with exponential backoff.
 * After MAX_RETRIES failures, inserts the event into the DLQ table.
 *
 * Returns `true` when the handler succeeded, `false` when the event was sent to
 * the DLQ after all retries were exhausted. Callers that claimed the event with
 * `kafkaIdempotency.tryClaim` should `releaseClaim` on `false` so a later DLQ
 * replay can re-process it.
 *
 * @param handler - The original message handler
 * @param insertDlq - Function to insert a failed event into the DLQ table
 * @param topic - The Kafka topic name
 * @param eventId - The event ID for idempotency
 * @param tenantId - The tenant ID
 * @param payload - The raw event payload (JSON string or object)
 */
export async function withDlqFallback<T>(
  handler: (payload: T) => Promise<void>,
  insertDlq: DlqInsertFn,
  topic: string,
  eventId: string,
  tenantId: string,
  payload: T,
): Promise<boolean> {
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      await handler(payload);
      return true; // success
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < MAX_RETRIES) {
        // Exponential backoff: 100ms, 200ms, 400ms
        await new Promise((resolve) => setTimeout(resolve, 100 * Math.pow(2, attempt - 1)));
      }
    }
  }

  // All retries exhausted — write to DLQ
  const payloadStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
  try {
    await insertDlq({
      tenantId,
      topic,
      eventId,
      payload: payloadStr,
      errorMessage: lastError?.message ?? 'Unknown error',
      retryCount: MAX_RETRIES,
    });
  } catch (dlqErr) {
    console.error(`[DLQ] Failed to insert event ${eventId} into DLQ:`, dlqErr);
  }
  return false;
}
