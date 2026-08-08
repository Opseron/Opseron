import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';

export const kafkaProcessedEventsTable = pgTable('kafka_processed_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  eventId: text('event_id').notNull(),
  consumerId: text('consumer_id').notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
});
