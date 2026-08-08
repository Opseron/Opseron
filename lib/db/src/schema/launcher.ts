import { pgTable, uuid, text, boolean, integer, timestamp, jsonb, uniqueIndex } from "drizzle-orm/pg-core";

export const quickLinksTable = pgTable("launcher_quick_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  tenantId: uuid("tenant_id").notNull(),
  label: text("label").notNull(),
  url: text("url").notNull(),
  icon: text("icon"),
  color: text("color"),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const recentItemsTable = pgTable("launcher_recent_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  tenantId: uuid("tenant_id").notNull(),
  recordType: text("record_type").notNull(),
  recordId: text("record_id").notNull(),
  title: text("title").notNull(),
  subtitle: text("subtitle"),
  url: text("url").notNull(),
  visitedAt: timestamp("visited_at", { withTimezone: true }).notNull().defaultNow(),
});

export const pinnedActionsTable = pgTable("launcher_pinned_actions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  tenantId: uuid("tenant_id").notNull(),
  label: text("label").notNull(),
  actionType: text("action_type").notNull(),
  actionPayload: jsonb("action_payload"),
  icon: text("icon"),
  color: text("color"),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const businessPacksTable = pgTable("business_packs", {
  id: uuid("id").primaryKey().defaultRandom(),
  packId: text("pack_id").notNull(),
  version: text("version").notNull(),
  name: text("name").notNull(),
  industry: text("industry").notNull(),
  definition: jsonb("definition").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const tenantAppliedPacksTable = pgTable(
  "tenant_applied_packs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    packId: text("pack_id").notNull(),
    packVersion: text("pack_version").notNull(),
    appliedAt: timestamp("applied_at", { withTimezone: true }).defaultNow(),
    appliedByUserId: uuid("applied_by_user_id"),
  },
  (t) => [uniqueIndex("tenant_applied_packs_tenant_pack_key").on(t.tenantId, t.packId)],
);

export type QuickLink = typeof quickLinksTable.$inferSelect;
export type RecentItem = typeof recentItemsTable.$inferSelect;
export type PinnedAction = typeof pinnedActionsTable.$inferSelect;
export type BusinessPack = typeof businessPacksTable.$inferSelect;
export type TenantAppliedPack = typeof tenantAppliedPacksTable.$inferSelect;
