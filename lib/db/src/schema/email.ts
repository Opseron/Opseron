import { pgTable, uuid, text, timestamp, boolean, pgEnum } from "drizzle-orm/pg-core";

export const emailTrackingEventTypeEnum = pgEnum("email_tracking_event_type", ["open", "click"]);

export const emailSignaturesTable = pgTable("email_signatures", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id").notNull(),
  name: text("name").notNull(),
  bodyHtml: text("body_html").notNull(),
  bodyText: text("body_text"),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const emailMessagesTable = pgTable("email_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  customerEntityType: text("customer_entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  direction: text("direction").notNull().default("outbound"),
  to: text("to").notNull(),
  from: text("from").notNull(),
  subject: text("subject").notNull(),
  bodyHtml: text("body_html").notNull(),
  bodyText: text("body_text"),
  inReplyTo: uuid("in_reply_to"),
  threadId: uuid("thread_id"),
  messageId: text("message_id"),
  trackingId: uuid("tracking_id"),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  status: text("status").notNull().default("sent"),
  error: text("error"),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  messageType: text("message_type"),
  eventType: text("event_type"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const emailTrackingEventsTable = pgTable("email_tracking_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id"),
  trackingId: uuid("tracking_id").notNull(),
  eventType: emailTrackingEventTypeEnum("event_type").notNull(),
  url: text("url"),
  userAgent: text("user_agent"),
  ip: text("ip"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
});

export type EmailSignature = typeof emailSignaturesTable.$inferSelect;
export type EmailMessage = typeof emailMessagesTable.$inferSelect;
export type EmailTrackingEvent = typeof emailTrackingEventsTable.$inferSelect;
