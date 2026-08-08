import { pgTable, uuid, text, timestamp, integer } from 'drizzle-orm/pg-core';

/**
 * Dead Letter Queue for failed Kafka events.
 * Events are moved here after 3 failed processing attempts.
 * R30 — Cross-Service Event Integrity
 */
export const kafkaDlqTable = pgTable('kafka_dlq', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull(),
  topic: text('topic').notNull(),
  eventId: text('event_id').notNull(),
  payload: text('payload').notNull(), // JSON string
  errorMessage: text('error_message'),
  retryCount: integer('retry_count').notNull().default(0),
  failedAt: timestamp('failed_at', { withTimezone: true }).notNull().defaultNow(),
  replayedAt: timestamp('replayed_at', { withTimezone: true }),
});

export type KafkaDlqEntry = typeof kafkaDlqTable.$inferSelect;
