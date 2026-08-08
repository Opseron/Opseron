import { pgTable, uuid, text, timestamp, integer, bigint, boolean } from "drizzle-orm/pg-core";

/**
 * Dead Letter Queue for failed Kafka events — superset of the legacy bootstrap
 * definition and the per-service consumer models (workflow/finance/mrp/etc.
 * insert tenant_id, topic, event_id, payload, error_message, retry_count).
 * Mirrors docker/postgres/init.sql `kafka_dlq` exactly.
 * Vendored from lib/db/src/schema/kafka.ts (superset, single schema source of truth).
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

export type KafkaDlqEntry = typeof kafkaDlqTable.$inferSelect;
