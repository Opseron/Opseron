import { pgTable, uuid, text, timestamp, pgEnum, numeric, integer, boolean, jsonb } from "drizzle-orm/pg-core";

export const quoteStatusEnum = pgEnum("quote_status", [
  "draft", "pending_approval", "approved", "rejected", "sent", "accepted", "expired",
]);
export const approvalStatusEnum = pgEnum("approval_status", ["pending", "approved", "rejected"]);
export const esigStatusEnum = pgEnum("esig_status", ["not_sent", "pending", "signed", "declined", "expired"]);

export const quotationsTable = pgTable("quotations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  opportunityId: uuid("opportunity_id"),
  createdById: uuid("created_by_id").notNull(),
  quoteNumber: text("quote_number").notNull().unique(),
  title: text("title").notNull(),
  status: quoteStatusEnum("status").notNull().default("draft"),
  currency: text("currency").notNull().default("USD"),
  subtotal: numeric("subtotal", { precision: 15, scale: 2 }).notNull().default("0"),
  discountAmount: numeric("discount_amount", { precision: 15, scale: 2 }).notNull().default("0"),
  taxAmount: numeric("tax_amount", { precision: 15, scale: 2 }).notNull().default("0"),
  total: numeric("total", { precision: 15, scale: 2 }).notNull().default("0"),
  marginPercent: numeric("margin_percent", { precision: 5, scale: 2 }),
  notes: text("notes"),
  validUntil: timestamp("valid_until", { withTimezone: true }),
  expiryRemindedAt: timestamp("expiry_reminded_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  convertedToOrderAt: timestamp("converted_to_order_at", { withTimezone: true }),
  approvalStatus: text("approval_status").notNull().default("not_required"),
  approvalThreshold: numeric("approval_threshold", { precision: 15, scale: 2 }),
  esigStatus: esigStatusEnum("esig_status").notNull().default("not_sent"),
  esigProviderId: text("esig_provider_id"),
  esigSignedAt: timestamp("esig_signed_at", { withTimezone: true }),
  branchId: uuid("branch_id"),
  templateId: uuid("template_id"),
  exchangeRate: numeric("exchange_rate").default("1"),
  taxRateId: uuid("tax_rate_id"),
  shippingAmount: numeric("shipping_amount").default("0"),
  viewToken: text("view_token").unique(),
  firstViewedAt: timestamp("first_viewed_at", { withTimezone: true }),
  rejectionReason: text("rejection_reason"),
  paymentTerms: text("payment_terms"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const quoteLineItemsTable = pgTable("quote_line_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  quotationId: uuid("quotation_id").notNull().references(() => quotationsTable.id),
  tenantId: uuid("tenant_id").notNull(),
  productId: uuid("product_id"),
  vendorId: uuid("vendor_id"),
  partNumber: text("part_number"),
  description: text("description").notNull(),
  quantity: integer("quantity").notNull().default(1),
  unitCost: numeric("unit_cost", { precision: 15, scale: 2 }).notNull(),
  unitPrice: numeric("unit_price", { precision: 15, scale: 2 }).notNull(),
  discountPercent: numeric("discount_percent", { precision: 5, scale: 2 }).default("0"),
  lineTotal: numeric("line_total", { precision: 15, scale: 2 }).notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  sku: text("sku"),
  lineDiscountPct: numeric("line_discount_pct").default("0"),
  lineDiscountAmt: numeric("line_discount_amt").default("0"),
});

export const quoteApprovalsTable = pgTable("quote_approvals", {
  id: uuid("id").primaryKey().defaultRandom(),
  quotationId: uuid("quotation_id").notNull().references(() => quotationsTable.id),
  tenantId: uuid("tenant_id").notNull(),
  requestedById: uuid("requested_by_id").notNull(),
  approvedById: uuid("approved_by_id"),
  status: approvalStatusEnum("status").notNull().default("pending"),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
});

export const discountRulesTable = pgTable("quote_discount_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  discountType: text("discount_type").notNull(),
  discountValue: numeric("discount_value", { precision: 10, scale: 4 }).notNull(),
  minQuantity: integer("min_quantity"),
  maxDiscountPercent: numeric("max_discount_percent", { precision: 5, scale: 2 }),
  requiresApproval: boolean("requires_approval").notNull().default(false),
  approvalThresholdPercent: numeric("approval_threshold_percent", { precision: 5, scale: 2 }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const quotationVersionsTable = pgTable("quotation_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  quotationId: uuid("quotation_id").notNull().references(() => quotationsTable.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull(),
  versionNumber: integer("version_number").notNull(),
  snapshot: jsonb("snapshot").notNull(),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cpqRulesTable = pgTable("cpq_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name"),
  productId: uuid("product_id").notNull(),
  ruleType: text("rule_type").notNull(),
  sourceOptionId: text("source_option_id").notNull(),
  targetOptionId: text("target_option_id"),
  condition: jsonb("condition"),
  priceAdjustment: numeric("price_adjustment", { precision: 15, scale: 2 }),
  priceAdjustmentType: text("price_adjustment_type"),
  errorMessage: text("error_message"),
  isActive: boolean("is_active").notNull().default(true),
  triggerCount: integer("trigger_count").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const quoteTemplatesTable = pgTable("quote_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  name: text("name").notNull(),
  layout: text("layout"),
  logoUrl: text("logo_url"),
  primaryColor: text("primary_color"),
  sections: jsonb("sections"),
  isDefault: boolean("is_default").default(false),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const taxRatesTable = pgTable("tax_rates", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  name: text("name").notNull(),
  rate: numeric("rate").notNull(),
  region: text("region"),
  isDefault: boolean("is_default").default(false),
});

export const quoteCommentsTable = pgTable("quote_comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: text("tenant_id").notNull(),
  quotationId: uuid("quotation_id").notNull().references(() => quotationsTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull(),
  text: text("text").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const quoteViewEventsTable = pgTable("quote_view_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  quotationId: uuid("quotation_id").notNull().references(() => quotationsTable.id, { onDelete: "cascade" }),
  viewedAt: timestamp("viewed_at", { withTimezone: true }).defaultNow(),
  ipCountry: text("ip_country"),
  durationSec: integer("duration_sec"),
  token: text("token"),
});

export type Quotation = typeof quotationsTable.$inferSelect;
export type QuoteLineItem = typeof quoteLineItemsTable.$inferSelect;
export type QuoteApproval = typeof quoteApprovalsTable.$inferSelect;
export type DiscountRule = typeof discountRulesTable.$inferSelect;
export type QuotationVersion = typeof quotationVersionsTable.$inferSelect;
export type CpqRule = typeof cpqRulesTable.$inferSelect;
export type QuoteTemplate = typeof quoteTemplatesTable.$inferSelect;
export type TaxRate = typeof taxRatesTable.$inferSelect;
export type QuoteComment = typeof quoteCommentsTable.$inferSelect;
export type QuoteViewEvent = typeof quoteViewEventsTable.$inferSelect;
