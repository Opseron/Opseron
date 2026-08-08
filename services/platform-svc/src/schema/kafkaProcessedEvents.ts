import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';

// Infra table (kafka_processed_events) — idempotency marker for Kafka consumers.
// NOT defined in lib/db; matches docker/postgres/init.sql so it stays local.
export const kafkaProcessedEventsTable = pgTable('kafka_processed_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  eventId: text('event_id').notNull(),
  consumerId: text('consumer_id').notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
});
