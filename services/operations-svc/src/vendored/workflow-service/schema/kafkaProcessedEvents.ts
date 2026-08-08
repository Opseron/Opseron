import { pgTable, uuid, text, timestamp, integer, bigint, unique } from "drizzle-orm/pg-core";

/**
 * Kafka event idempotency table — tracks events already processed by each
 * consumer to prevent re-processing on restart (at-least-once → effectively-once).
 * Mirrors docker/postgres/init.sql `kafka_processed_events` exactly.
 * Vendored from lib/db/src/schema/kafka.ts (superset, single schema source of truth).
 */
export const kafkaProcessedEventsTable = pgTable(
  "kafka_processed_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: text("event_id").notNull(),
    consumerId: text("consumer_id").notNull(),
    topic: text("topic"),
    partition: integer("partition"),
    offset: bigint("offset", { mode: "number" }),
    processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("kafka_processed_events_event_consumer_unique").on(t.eventId, t.consumerId)],
);
