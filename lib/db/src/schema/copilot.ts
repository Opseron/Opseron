import { pgTable, uuid, text, timestamp, integer, boolean, numeric } from "drizzle-orm/pg-core";

export const copilotInteractionsTable = pgTable("copilot_interactions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id").notNull(),
  sessionId: text("session_id").notNull(),
  entityType: text("entity_type"),
  entityId: uuid("entity_id"),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  promptTokens: integer("prompt_tokens"),
  completionTokens: integer("completion_tokens"),
  durationMs: integer("duration_ms"),
  status: text("status").notNull().default("success"),
  errorCode: text("error_code"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const copilotInsightCardsTable = pgTable("copilot_insight_cards", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  insightType: text("insight_type").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  severity: text("severity").notNull().default("info"),
  score: numeric("score", { precision: 5, scale: 4 }),
  isDismissed: boolean("is_dismissed").default(false),
  generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
});

export type CopilotInteraction = typeof copilotInteractionsTable.$inferSelect;
export type CopilotInsightCard = typeof copilotInsightCardsTable.$inferSelect;
