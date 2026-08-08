import { pgTable, uuid, text, timestamp, pgEnum, boolean, integer, index } from "drizzle-orm/pg-core";

export const articleStatusEnum = pgEnum("article_status", ["draft", "published", "archived"]);
export const articleTypeEnum = pgEnum("article_type", [
  "deployment_guide", "troubleshooting", "architecture", "how_to", "reference", "release_note",
]);

export const knowledgeCategoriesTable = pgTable("knowledge_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  parentId: uuid("parent_id"),
  description: text("description"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("knowledge_categories_tenant_idx").on(t.tenantId),
  index("knowledge_categories_parent_idx").on(t.parentId),
]);

export const articlesTable = pgTable("knowledge_articles", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  authorId: uuid("author_id").notNull(),
  categoryId: uuid("category_id"),
  title: text("title").notNull(),
  slug: text("slug").notNull(),
  content: text("content").notNull(),
  summary: text("summary"),
  type: articleTypeEnum("type").notNull().default("how_to"),
  status: articleStatusEnum("status").notNull().default("draft"),
  version: integer("version").notNull().default(1),
  vendorId: uuid("vendor_id"),
  productId: uuid("product_id"),
  tags: text("tags").array(),
  viewCount: integer("view_count").notNull().default(0),
  helpfulVotes: integer("helpful_votes").notNull().default(0),
  unhelpfulVotes: integer("unhelpful_votes").notNull().default(0),
  isInternal: boolean("is_internal").notNull().default(true),
  isPublic: boolean("is_public").notNull().default(false),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const articleVersionsTable = pgTable("knowledge_article_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  articleId: uuid("article_id").notNull().references(() => articlesTable.id),
  authorId: uuid("author_id").notNull(),
  content: text("content").notNull(),
  version: integer("version").notNull(),
  changeSummary: text("change_summary"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const articleFeedbackTable = pgTable("knowledge_feedback", {
  id: uuid("id").primaryKey().defaultRandom(),
  articleId: uuid("article_id").notNull().references(() => articlesTable.id),
  userId: uuid("user_id").notNull(),
  helpful: boolean("helpful").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const knowledgeTagsTable = pgTable("knowledge_tags", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("knowledge_tags_tenant_idx").on(t.tenantId),
]);

export const knowledgeArticleFeedbackTable = pgTable("knowledge_article_feedback", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  articleId: uuid("article_id").notNull().references(() => articlesTable.id),
  userId: text("user_id"),
  helpful: boolean("helpful").notNull(),
  comment: text("comment"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("knowledge_article_feedback_tenant_idx").on(t.tenantId),
  index("knowledge_article_feedback_article_idx").on(t.articleId),
]);

export type Article = typeof articlesTable.$inferSelect;
export type KnowledgeCategory = typeof knowledgeCategoriesTable.$inferSelect;
export type ArticleVersion = typeof articleVersionsTable.$inferSelect;
export type ArticleFeedback = typeof articleFeedbackTable.$inferSelect;
export type KnowledgeTag = typeof knowledgeTagsTable.$inferSelect;
export type KnowledgeArticleFeedback = typeof knowledgeArticleFeedbackTable.$inferSelect;
