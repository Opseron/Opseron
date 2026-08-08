import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

/**
 * Kafka event idempotency helpers — backed by the real `kafka_processed_events`
 * table (lib/db/src/schema/kafka.ts): unique on (event_id, consumer_id).
 *
 * At-least-once Kafka delivery → effectively-once consumer processing.
 * Mirrors the hand-rolled pattern used across services (SELECT check first,
 * INSERT ... ON CONFLICT DO NOTHING after success) so all consumers share one
 * mechanism.
 */

const IDEMPOTENCY_TABLE = "kafka_processed_events";

/**
 * Returns true when this consumer has already processed the event.
 * Failures are swallowed — an unreadable table must not break message delivery.
 */
export async function isAlreadyProcessed(
  db: NodePgDatabase<Record<string, unknown>>,
  eventId: string,
  consumerId: string,
): Promise<boolean> {
  try {
    const result = await db.execute(
      sql`SELECT 1 FROM ${sql.identifier(IDEMPOTENCY_TABLE)} WHERE event_id = ${eventId} AND consumer_id = ${consumerId} LIMIT 1`,
    );
    return (result as { rows: unknown[] }).rows.length > 0;
  } catch {
    return false;
  }
}

/**
 * Records that this consumer processed the event.
 * INSERT ... ON CONFLICT DO NOTHING — a concurrent duplicate is ignored.
 * Failures are swallowed (best-effort marker).
 */
export async function markProcessed(
  db: NodePgDatabase<Record<string, unknown>>,
  eventId: string,
  consumerId: string,
): Promise<void> {
  try {
    await db.execute(
      sql`INSERT INTO ${sql.identifier(IDEMPOTENCY_TABLE)} (event_id, consumer_id) VALUES (${eventId}, ${consumerId}) ON CONFLICT DO NOTHING`,
    );
  } catch {
    // ignore
  }
}

/**
 * Atomically claims an event for this consumer.
 * Returns true when the event is new (the caller should process it) and false
 * when it was already processed (the caller should skip). Uses a single
 * INSERT ... ON CONFLICT DO NOTHING ... RETURNING — race-safe.
 */
export async function tryClaim(
  db: NodePgDatabase<Record<string, unknown>>,
  eventId: string,
  consumerId: string,
): Promise<boolean> {
  try {
    const result = await db.execute(
      sql`INSERT INTO ${sql.identifier(IDEMPOTENCY_TABLE)} (event_id, consumer_id) VALUES (${eventId}, ${consumerId}) ON CONFLICT DO NOTHING RETURNING id`,
    );
    return (result as { rows: unknown[] }).rows.length > 0;
  } catch {
    return true; // table unavailable — process (fail-open) rather than drop the event
  }
}

/**
 * Releases an earlier claim so the event can be re-processed.
 *
 * Consumers that adopt `tryClaim` MUST call this on final failure (after their
 * DLQ write) so a later DLQ replay — which re-runs the handler — is able to
 * re-claim and re-process the event. Without the release the claim row would
 * permanently suppress replay (the same DLQ-replay breakage that motivated
 * mark-after-success ordering).
 *
 * A crash between `tryClaim` and handler success keeps the row, which is exactly
 * the duplicate-processing window `tryClaim` closes. Failures are swallowed
 * (best-effort).
 */
export async function releaseClaim(
  db: NodePgDatabase<Record<string, unknown>>,
  eventId: string,
  consumerId: string,
): Promise<void> {
  try {
    await db.execute(
      sql`DELETE FROM ${sql.identifier(IDEMPOTENCY_TABLE)} WHERE event_id = ${eventId} AND consumer_id = ${consumerId}`,
    );
  } catch {
    // ignore
  }
}

