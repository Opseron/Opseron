import { pgTable, uuid, text, timestamp, pgEnum, index, unique } from "drizzle-orm/pg-core";

export const commentableTypeEnum = pgEnum("commentable_type", [
  "lead", "opportunity", "presales_request", "project", "ticket", "article",
  "vendor", "rfq", "quotation", "account", "contact", "order", "invoice", "employee",
]);
export const activityTypeEnum = pgEnum("activity_type", [
  "created", "updated", "status_changed", "assigned", "commented", "mentioned", "escalated", "resolved",
]);

export const commentsTable = pgTable("collab_comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  authorId: uuid("author_id").notNull(),
  resourceType: commentableTypeEnum("resource_type").notNull(),
  resourceId: uuid("resource_id").notNull(),
  content: text("content").notNull(),
  parentCommentId: uuid("parent_comment_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const mentionsTable = pgTable("collab_mentions", {
  id: uuid("id").primaryKey().defaultRandom(),
  commentId: uuid("comment_id").notNull().references(() => commentsTable.id),
  mentionedUserId: uuid("mentioned_user_id").notNull(),
  tenantId: uuid("tenant_id").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const activityLogsTable = pgTable("collab_activity_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id").notNull(),
  resourceType: commentableTypeEnum("resource_type").notNull(),
  resourceId: uuid("resource_id").notNull(),
  activityType: activityTypeEnum("activity_type").notNull(),
  description: text("description").notNull(),
  metadata: text("metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const collabCommentThreadsTable = pgTable("collab_comment_threads", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const collabCommentsTable = pgTable("collab_thread_comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  threadId: uuid("thread_id").notNull().references(() => collabCommentThreadsTable.id, { onDelete: "cascade" }),
  authorId: uuid("author_id").notNull(),
  content: text("content").notNull(),
  parentCommentId: uuid("parent_comment_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const collabMentionsTable = pgTable("collab_thread_mentions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  commentId: uuid("comment_id").notNull().references(() => collabCommentsTable.id, { onDelete: "cascade" }),
  mentionedUserId: uuid("mentioned_user_id").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const collabPresenceSessionsTable = pgTable("collab_presence_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  userId: uuid("user_id").notNull(),
  userName: text("user_name").notNull(),
  userColor: text("user_color").notNull().default("#6366f1"),
  userAvatar: text("user_avatar"),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const collabActivityFeedEventsTable = pgTable("collab_activity_feed_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  actorId: uuid("actor_id").notNull(),
  actorName: text("actor_name").notNull(),
  eventType: text("event_type").notNull(),
  summary: text("summary").notNull(),
  payload: text("payload"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const businessGraphEdgesTable = pgTable("business_graph_edges", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  sourceType: text("source_type").notNull(),
  sourceId: uuid("source_id").notNull(),
  targetType: text("target_type").notNull(),
  targetId: uuid("target_id").notNull(),
  edgeType: text("edge_type").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  sourceIdx: index("bge_source_idx").on(t.tenantId, t.sourceType, t.sourceId),
  targetIdx: index("bge_target_idx").on(t.tenantId, t.targetType, t.targetId),
  uniqueEdge: unique("bge_unique_edge").on(t.tenantId, t.sourceType, t.sourceId, t.targetType, t.targetId, t.edgeType),
}));

export type Comment = typeof commentsTable.$inferSelect;
export type Mention = typeof mentionsTable.$inferSelect;
export type ActivityLog = typeof activityLogsTable.$inferSelect;
export type CollabCommentThread = typeof collabCommentThreadsTable.$inferSelect;
export type CollabComment = typeof collabCommentsTable.$inferSelect;
export type CollabMention = typeof collabMentionsTable.$inferSelect;
export type CollabPresenceSession = typeof collabPresenceSessionsTable.$inferSelect;
export type CollabActivityFeedEvent = typeof collabActivityFeedEventsTable.$inferSelect;
export type BusinessGraphEdge = typeof businessGraphEdgesTable.$inferSelect;
