import { pgTable, pgEnum, uuid, text, timestamp, integer, numeric, boolean, jsonb, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const commerceOrderStatusEnum = pgEnum("commerce_order_status", [
  "draft", "confirmed", "in_fulfillment", "partially_shipped", "shipped", "delivered", "cancelled",
]);
export const commerceContractStatusEnum = pgEnum("commerce_contract_status", [
  "draft", "active", "expired", "terminated", "renewed",
]);
export const commerceBillingFrequencyEnum = pgEnum("commerce_billing_frequency", [
  "monthly", "quarterly", "annual",
]);

export const commerceOrdersTable = pgTable("commerce_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  quotationId: uuid("quotation_id"),
  customerId: uuid("customer_id"),
  autoProjectId: uuid("auto_project_id"),
  orderNumber: text("order_number").notNull(),
  status: commerceOrderStatusEnum("status").notNull().default("draft"),
  currency: text("currency").notNull().default("USD"),
  subtotal: numeric("subtotal", { precision: 15, scale: 2 }).notNull().default("0"),
  taxAmount: numeric("tax_amount", { precision: 15, scale: 2 }).notNull().default("0"),
  total: numeric("total", { precision: 15, scale: 2 }).notNull().default("0"),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  cancellationReason: text("cancellation_reason"),
  branchId: uuid("branch_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  // A quotation maps to at most one commerce order. Both the HTTP and Kafka
  // quote-acceptance paths create the order; this partial unique index lets the
  // loser of the race detect the existing order instead of inserting a duplicate.
  uniqueIndex("commerce_orders_tenant_quotation_uniq")
    .on(table.tenantId, table.quotationId)
    .where(sql`${table.quotationId} IS NOT NULL`),
]);

export const commerceOrderLineItemsTable = pgTable("commerce_order_line_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  orderId: uuid("order_id").notNull().references(() => commerceOrdersTable.id),
  skuId: uuid("sku_id"),
  description: text("description").notNull(),
  quantity: integer("quantity").notNull(),
  shippedQuantity: integer("shipped_quantity").notNull().default(0),
  unitPrice: numeric("unit_price", { precision: 15, scale: 2 }).notNull(),
  lineTotal: numeric("line_total", { precision: 15, scale: 2 }).notNull(),
});

export const commerceInvoicesTable = pgTable("commerce_invoices", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  orderId: uuid("order_id"),
  contractId: uuid("contract_id"),
  creditNoteForId: uuid("credit_note_for_id"),
  invoiceNumber: text("invoice_number").notNull(),
  invoiceDate: timestamp("invoice_date", { withTimezone: true }).notNull(),
  dueDate: timestamp("due_date", { withTimezone: true }),
  currency: text("currency").notNull().default("USD"),
  total: numeric("total", { precision: 15, scale: 2 }).notNull(),
  outstandingBalance: numeric("outstanding_balance", { precision: 15, scale: 2 }).notNull(),
  status: text("status").notNull().default("issued"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  paymentMethod: text("payment_method"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const commerceContractsTable = pgTable("commerce_contracts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  customerId: uuid("customer_id"),
  predecessorContractId: uuid("predecessor_contract_id"),
  startDate: timestamp("start_date", { withTimezone: true }).notNull(),
  endDate: timestamp("end_date", { withTimezone: true }).notNull(),
  value: numeric("value", { precision: 15, scale: 2 }).notNull(),
  paymentTerms: text("payment_terms"),
  billingFrequency: commerceBillingFrequencyEnum("billing_frequency"),
  status: commerceContractStatusEnum("status").notNull().default("draft"),
  renewalNoticeDays: integer("renewal_notice_days").notNull().default(30),
  branchId: uuid("branch_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const commerceBillingSchedulesTable = pgTable("commerce_billing_schedules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  contractId: uuid("contract_id").notNull().references(() => commerceContractsTable.id),
  frequency: commerceBillingFrequencyEnum("frequency").notNull(),
  nextBillingDate: timestamp("next_billing_date", { withTimezone: true }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const commerceReturnOrdersTable = pgTable("commerce_return_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  originalOrderId: uuid("original_order_id").notNull().references(() => commerceOrdersTable.id),
  returnNumber: text("return_number").notNull(),
  status: text("status").notNull().default("draft"),
  reason: text("reason").notNull(),
  notes: text("notes"),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  receivedAt: timestamp("received_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  creditNoteId: uuid("credit_note_id"),
  branchId: uuid("branch_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const commerceSubscriptionsTable = pgTable("commerce_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  customerId: uuid("customer_id"),
  contractId: uuid("contract_id"),
  planName: text("plan_name").notNull(),
  seats: integer("seats").notNull().default(1),
  mrr: numeric("mrr", { precision: 15, scale: 2 }).notNull().default("0"),
  currency: text("currency").notNull().default("USD"),
  billingCycle: commerceBillingFrequencyEnum("billing_cycle").notNull().default("monthly"),
  status: text("status").notNull().default("active"),
  currentPeriodStart: timestamp("current_period_start", { withTimezone: true }).notNull(),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }).notNull(),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const commerceUsageEventsTable = pgTable("commerce_usage_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  subscriptionId: uuid("subscription_id").notNull().references(() => commerceSubscriptionsTable.id),
  metricName: text("metric_name").notNull(),
  quantity: numeric("quantity", { precision: 15, scale: 4 }).notNull(),
  unitPrice: numeric("unit_price", { precision: 15, scale: 6 }),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  billingPeriodStart: timestamp("billing_period_start", { withTimezone: true }).notNull(),
  billingPeriodEnd: timestamp("billing_period_end", { withTimezone: true }).notNull(),
  invoiceId: uuid("invoice_id"),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const commerceDeferredRevenueSchedulesTable = pgTable("commerce_deferred_revenue_schedules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  contractId: uuid("contract_id").notNull().references(() => commerceContractsTable.id),
  invoiceId: uuid("invoice_id"),
  totalAmount: numeric("total_amount", { precision: 15, scale: 2 }).notNull(),
  recognizedAmount: numeric("recognized_amount", { precision: 15, scale: 2 }).notNull().default("0"),
  deferredAmount: numeric("deferred_amount", { precision: 15, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  startDate: timestamp("start_date", { withTimezone: true }).notNull(),
  endDate: timestamp("end_date", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const commerceRevenueRecognitionEntriesTable = pgTable("commerce_revenue_recognition_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  scheduleId: uuid("schedule_id").notNull().references(() => commerceDeferredRevenueSchedulesTable.id),
  periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
  periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
  amount: numeric("amount", { precision: 15, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  status: text("status").notNull().default("scheduled"),
  recognizedAt: timestamp("recognized_at", { withTimezone: true }),
  journalEntryId: text("journal_entry_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const commerceReturnOrderLinesTable = pgTable("commerce_return_order_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  returnOrderId: uuid("return_order_id").notNull().references(() => commerceReturnOrdersTable.id),
  originalOrderLineId: uuid("original_order_line_id").notNull(),
  skuId: uuid("sku_id").notNull(),
  quantity: numeric("quantity", { precision: 10, scale: 4 }).notNull(),
  unitPrice: numeric("unit_price", { precision: 15, scale: 2 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  condition: text("condition").notNull().default("resalable"),
  restockLocation: text("restock_location"),
});

export type CommerceOrder = typeof commerceOrdersTable.$inferSelect;
export type CommerceOrderLineItem = typeof commerceOrderLineItemsTable.$inferSelect;
export type CommerceInvoice = typeof commerceInvoicesTable.$inferSelect;
export type CommerceContract = typeof commerceContractsTable.$inferSelect;
export type CommerceBillingSchedule = typeof commerceBillingSchedulesTable.$inferSelect;
export type CommerceReturnOrder = typeof commerceReturnOrdersTable.$inferSelect;
export type CommerceSubscription = typeof commerceSubscriptionsTable.$inferSelect;
export type CommerceUsageEvent = typeof commerceUsageEventsTable.$inferSelect;
export type CommerceDeferredRevenueSchedule = typeof commerceDeferredRevenueSchedulesTable.$inferSelect;
export type CommerceRevenueRecognitionEntry = typeof commerceRevenueRecognitionEntriesTable.$inferSelect;
export type CommerceReturnOrderLine = typeof commerceReturnOrderLinesTable.$inferSelect;
