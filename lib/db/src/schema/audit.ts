import { pgTable, uuid, text, timestamp, integer, boolean, jsonb } from "drizzle-orm/pg-core";

/**
 * Security alerts detected by auth-service-go pattern analysis on audit events.
 * Mirrors docker/postgres/init.sql `audit_alerts` (auth-service-go
 * migrations/0009_audit_schema.sql) exactly. Owned by auth-service-go; this
 * table models the shape for TS schema consumers without a FK reference, since
 * auth_tenants is not modeled in lib/db.
 */
export const auditAlertsTable = pgTable("audit_alerts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  patternName: text("pattern_name").notNull(),
  severity: text("severity").notNull(),
  message: text("message").notNull(),
  matchCount: integer("match_count").notNull().default(0),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  windowEnd: timestamp("window_end", { withTimezone: true }).notNull(),
  sampleIds: jsonb("sample_ids"),
  acknowledged: boolean("acknowledged").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type AuditAlert = typeof auditAlertsTable.$inferSelect;
