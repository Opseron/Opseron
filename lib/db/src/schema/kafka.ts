import { pgTable, uuid, text, timestamp, integer, bigint, boolean, unique } from "drizzle-orm/pg-core";

/**
 * Kafka event idempotency table — tracks events already processed by each
 * consumer to prevent re-processing on restart (at-least-once → effectively-once).
 * Mirrors docker/postgres/init.sql `kafka_processed_events` exactly.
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

/**
 * Dead Letter Queue for failed Kafka events — superset of the legacy bootstrap
 * definition and the per-service consumer models (workflow/finance/mrp/etc.
 * insert tenant_id, topic, event_id, payload, error_message, retry_count).
 * Mirrors docker/postgres/init.sql `kafka_dlq` exactly.
 */
export const kafkaDlqTable = pgTable("kafka_dlq", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  eventId: text("event_id").notNull(),
  topic: text("topic").notNull(),
  partition: integer("partition"),
  offset: bigint("offset", { mode: "number" }),
  key: text("key"),
  payload: text("payload"),
  value: text("value"),
  errorMessage: text("error_message"),
  retryCount: integer("retry_count").notNull().default(0),
  failedAt: timestamp("failed_at", { withTimezone: true }).notNull().defaultNow(),
  replayedAt: timestamp("replayed_at", { withTimezone: true }),
  resolved: boolean("resolved").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type KafkaProcessedEvent = typeof kafkaProcessedEventsTable.$inferSelect;
export type KafkaDlqEntry = typeof kafkaDlqTable.$inferSelect;
