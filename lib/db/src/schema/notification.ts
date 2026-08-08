import { pgTable, uuid, text, timestamp, pgEnum, boolean } from "drizzle-orm/pg-core";

export const notificationChannelEnum = pgEnum("notification_channel", ["in_app", "email", "push"]);

export const notificationsTable = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id").notNull(),
  type: text("type").notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  resourceType: text("resource_type"),
  resourceId: uuid("resource_id"),
  routingUrl: text("routing_url"),
  mentions: text("mentions").array().notNull().default([]),
  tags: text("tags").array().notNull().default([]),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  isRead: boolean("is_read").notNull().default(false),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const emailQueueTable = pgTable("notification_email_queue", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  toEmail: text("to_email").notNull(),
  toName: text("to_name"),
  subject: text("subject").notNull(),
  htmlBody: text("html_body").notNull(),
  textBody: text("text_body"),
  attachmentName: text("attachment_name"),
  attachmentBase64: text("attachment_base64"),
  status: text("status").notNull().default("pending"),
  errorMessage: text("error_message"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  retryCount: text("retry_count").notNull().default("0"),
  digestDate: text("digest_date"),
  digestUserId: uuid("digest_user_id"),
  trackingId: uuid("tracking_id"),
  messageType: text("message_type"),
  eventType: text("event_type"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notificationPreferencesTable = pgTable("notification_preferences", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  tenantId: uuid("tenant_id").notNull(),
  eventType: text("event_type"),
  channel: text("channel").notNull().default("in_app"),
  enabled: boolean("enabled").notNull().default(true),
  emailFrequency: text("email_frequency").notNull().default("instant"),
  unsubscribeToken: text("unsubscribe_token"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notificationDigestQueueTable = pgTable("notification_digest_queue", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  tenantId: uuid("tenant_id").notNull(),
  toEmail: text("to_email").notNull(),
  eventType: text("event_type").notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  digestDate: text("digest_date").notNull(),
  sent: boolean("sent").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notificationDigestSchedulesTable = pgTable("notification_digest_schedules", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  tenantId: uuid("tenant_id").notNull(),
  frequency: text("frequency").notNull().default("daily"),
  dayOfWeek: text("day_of_week"),
  timeOfDay: text("time_of_day").notNull().default("08:00"),
  timezone: text("timezone").notNull().default("UTC"),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notificationDigestRunsTable = pgTable("notification_digest_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  tenantId: uuid("tenant_id").notNull(),
  digestDate: text("digest_date").notNull(),
  frequency: text("frequency").notNull(),
  itemCount: text("item_count").notNull().default("0"),
  skipped: boolean("skipped").notNull().default(false),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notificationPushSubscriptionsTable = pgTable("notification_push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id").notNull(),
  deviceToken: text("device_token").notNull(),
  platform: text("platform").notNull(),
  deviceId: text("device_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Notification = typeof notificationsTable.$inferSelect;
export type EmailQueue = typeof emailQueueTable.$inferSelect;
export type NotificationPreference = typeof notificationPreferencesTable.$inferSelect;
export type NotificationDigestQueue = typeof notificationDigestQueueTable.$inferSelect;
export type NotificationDigestSchedule = typeof notificationDigestSchedulesTable.$inferSelect;
export type NotificationDigestRun = typeof notificationDigestRunsTable.$inferSelect;
export type NotificationPushSubscription = typeof notificationPushSubscriptionsTable.$inferSelect;
