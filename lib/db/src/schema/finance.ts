import {
  pgTable,
  pgEnum,
  uuid,
  text,
  timestamp,
  boolean,
  numeric,
  integer,
  jsonb,
  varchar,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const accountTypeEnum = pgEnum("finance_account_type", [
  "asset",
  "liability",
  "equity",
  "revenue",
  "expense",
]);

export const journalStatusEnum = pgEnum("finance_journal_status", [
  "draft",
  "pending_approval",
  "posted",
  "voided",
  "reversed",
]);

export const fiscalYearStatusEnum = pgEnum("finance_fiscal_year_status", [
  "open",
  "closing",
  "closed",
]);

export const paymentBatchStatusEnum = pgEnum("finance_payment_batch_status", [
  "draft",
  "pending_approval",
  "approved",
  "paid",
  "reversed",
]);

export const dimensionTypeEnum = pgEnum("finance_dimension_type", [
  "cost_center",
  "department",
  "project",
  "branch",
  "business_unit",
  "profit_center",
  "custom",
]);

export const assetStatusEnum = pgEnum("finance_asset_status", [
  "active",
  "disposed",
  "fully_depreciated",
]);

export const depreciationMethodEnum = pgEnum("finance_depreciation_method", [
  "straight_line",
  "declining_balance",
]);

export const expenseReportStatusEnum = pgEnum("finance_expense_report_status", [
  "draft",
  "submitted",
  "pending_approval",
  "approved",
  "rejected",
  "paid",
]);

export const paymentDirectionEnum = pgEnum("finance_payment_direction", ["inbound", "outbound"]);

export const paymentMethodEnum = pgEnum("finance_payment_method", ["bank_transfer", "check", "cash", "card", "other"]);

export const poStatusEnum = pgEnum("finance_po_status", [
  "draft", "sent", "partially_received", "received", "invoiced", "cancelled",
]);

export const dunningLevelEnum = pgEnum("finance_dunning_level", ["reminder", "warning", "final_notice", "collections"]);

export const dunningStatusEnum = pgEnum("finance_dunning_status", ["pending", "sent", "resolved", "escalated"]);

export const financeAccountsTable = pgTable("finance_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  type: accountTypeEnum("type").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  parentId: uuid("parent_id"),
  companyId: uuid("company_id"),
  runningBalance: numeric("running_balance", { precision: 20, scale: 4 })
    .notNull()
    .default("0"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const financeJournalEntriesTable = pgTable("finance_journal_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  entryNumber: text("entry_number").notNull(),
  status: journalStatusEnum("status").notNull().default("draft"),
  description: text("description"),
  referenceType: text("reference_type"),
  referenceId: uuid("reference_id"),
  postedById: uuid("posted_by_id").notNull(),
  postedAt: timestamp("posted_at", { withTimezone: true }),
  periodYear: integer("period_year").notNull(),
  periodMonth: integer("period_month").notNull(),
  branchId: uuid("branch_id"),
  sourceBranchId: uuid("source_branch_id"),
  intercompanyRef: uuid("intercompany_ref"),
  companyId: uuid("company_id"),
  reversalOfId: uuid("reversal_of_id"),
  reversalId: uuid("reversal_id"),
  reversedAt: timestamp("reversed_at", { withTimezone: true }),
  reversedById: uuid("reversed_by_id"),
  approvalLevel: integer("approval_level").notNull().default(0),
  requiredApprovalLevel: integer("required_approval_level").notNull().default(0),
  approvedById: uuid("approved_by_id"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const financeJournalLinesTable = pgTable("finance_journal_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  journalEntryId: uuid("journal_entry_id")
    .notNull()
    .references(() => financeJournalEntriesTable.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").notNull(),
  accountId: uuid("account_id")
    .notNull()
    .references(() => financeAccountsTable.id),
  debit: numeric("debit", { precision: 20, scale: 4 }).notNull().default("0"),
  credit: numeric("credit", { precision: 20, scale: 4 }).notNull().default("0"),
  description: text("description"),
  analyticAccountId: uuid("analytic_account_id"),
});

export const financeFiscalPeriodsTable = pgTable("finance_fiscal_periods", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  startDate: timestamp("start_date", { withTimezone: true }).notNull(),
  endDate: timestamp("end_date", { withTimezone: true }).notNull(),
  isClosed: boolean("is_closed").notNull().default(false),
  fiscalYear: integer("fiscal_year").notNull(),
  periodMonth: integer("period_month").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeVendorInvoicesTable = pgTable("finance_vendor_invoices", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  vendorId: uuid("vendor_id").notNull(),
  invoiceNumber: text("invoice_number").notNull(),
  invoiceDate: timestamp("invoice_date", { withTimezone: true }).notNull(),
  dueDate: timestamp("due_date", { withTimezone: true }).notNull(),
  currency: text("currency").notNull().default("USD"),
  total: numeric("total", { precision: 20, scale: 4 }).notNull(),
  outstanding: numeric("outstanding", { precision: 20, scale: 4 }).notNull(),
  status: text("status").notNull().default("pending"),
  documentType: text("document_type").notNull().default("invoice"),
  journalEntryId: uuid("journal_entry_id"),
  branchId: uuid("branch_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeCustomerInvoicesTable = pgTable(
  "finance_customer_invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    customerId: uuid("customer_id"),
    commerceInvoiceId: uuid("commerce_invoice_id"),
    invoiceNumber: text("invoice_number").notNull(),
    invoiceDate: timestamp("invoice_date", { withTimezone: true }).notNull(),
    dueDate: timestamp("due_date", { withTimezone: true }).notNull(),
    currency: text("currency").notNull().default("USD"),
    total: numeric("total", { precision: 20, scale: 4 }).notNull(),
    outstanding: numeric("outstanding", { precision: 20, scale: 4 }).notNull(),
    status: text("status").notNull().default("issued"),
    documentType: text("document_type").notNull().default("invoice"),
    journalEntryId: uuid("journal_entry_id"),
    branchId: uuid("branch_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("finance_invoices_commerce_idx").on(t.commerceInvoiceId)]
);

export const financeFixedAssetsTable = pgTable("finance_fixed_assets", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  assetCode: text("asset_code").notNull(),
  category: text("category"),
  status: assetStatusEnum("status").notNull().default("active"),
  depreciationMethod: depreciationMethodEnum("depreciation_method")
    .notNull()
    .default("straight_line"),
  purchaseDate: timestamp("purchase_date", { withTimezone: true }).notNull(),
  purchaseCost: numeric("purchase_cost", { precision: 20, scale: 4 }).notNull(),
  salvageValue: numeric("salvage_value", { precision: 20, scale: 4 })
    .notNull()
    .default("0"),
  usefulLifeMonths: integer("useful_life_months").notNull(),
  accumulatedDepreciation: numeric("accumulated_depreciation", {
    precision: 20,
    scale: 4,
  })
    .notNull()
    .default("0"),
  netBookValue: numeric("net_book_value", { precision: 20, scale: 4 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  accountId: uuid("account_id"),
  branchId: uuid("branch_id"),
  location: text("location"),
  assignedToId: uuid("assigned_to_id"),
  disposalReason: text("disposal_reason"),
  disposedAt: timestamp("disposed_at", { withTimezone: true }),
  disposedById: uuid("disposed_by_id"),
  disposalJournalEntryId: uuid("disposal_journal_entry_id"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const financeBankAccountsTable = pgTable("finance_bank_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  bankName: text("bank_name").notNull(),
  accountNumber: text("account_number"),
  currency: text("currency").notNull().default("USD"),
  currentBalance: numeric("current_balance", { precision: 20, scale: 4 })
    .notNull()
    .default("0"),
  glAccountId: uuid("gl_account_id"),
  isActive: boolean("is_active").notNull().default(true),
  branchId: uuid("branch_id"),
  isPettyCash: boolean("is_petty_cash").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const financeBankStatementLinesTable = pgTable("finance_bank_statement_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  bankAccountId: uuid("bank_account_id").notNull().references(() => financeBankAccountsTable.id),
  transactionDate: timestamp("transaction_date", { withTimezone: true }).notNull(),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 20, scale: 4 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  isReconciled: boolean("is_reconciled").notNull().default(false),
  journalEntryId: uuid("journal_entry_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeExpenseReportsTable = pgTable("finance_expense_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  submittedById: uuid("submitted_by_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  totalAmount: numeric("total_amount", { precision: 20, scale: 4 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  status: expenseReportStatusEnum("status").notNull().default("draft"),
  approvedById: uuid("approved_by_id"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  rejectedById: uuid("rejected_by_id"),
  rejectedAt: timestamp("rejected_at", { withTimezone: true }),
  rejectionReason: text("rejection_reason"),
  workflowRunId: uuid("workflow_run_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeExpenseLineItemsTable = pgTable("finance_expense_line_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  expenseReportId: uuid("expense_report_id")
    .notNull()
    .references(() => financeExpenseReportsTable.id),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 20, scale: 4 }).notNull(),
  category: text("category"),
  receiptFileId: uuid("receipt_file_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeDepreciationRunsTable = pgTable("finance_depreciation_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  assetId: uuid("asset_id").notNull().references(() => financeFixedAssetsTable.id),
  periodYear: integer("period_year").notNull(),
  periodMonth: integer("period_month").notNull(),
  depreciationAmount: numeric("depreciation_amount", { precision: 20, scale: 4 }).notNull(),
  journalEntryId: uuid("journal_entry_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeTaxRatesTable = pgTable("finance_tax_rates", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  rate: numeric("rate", { precision: 8, scale: 4 }).notNull(),
  taxType: text("tax_type").notNull().default("vat"),
  accountId: uuid("account_id").references(() => financeAccountsTable.id),
  isActive: boolean("is_active").notNull().default(true),
  country: text("country"),
  region: text("region"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeExchangeRatesTable = pgTable("finance_exchange_rates", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  fromCurrency: varchar("from_currency", { length: 8 }).notNull(),
  toCurrency: varchar("to_currency", { length: 8 }).notNull(),
  rate: numeric("rate", { precision: 14, scale: 8 }).notNull(),
  effectiveDate: timestamp("effective_date", { withTimezone: true }).notNull(),
  source: text("source").notNull().default("manual"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeAnalyticAccountsTable = pgTable("finance_analytic_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  type: text("type").notNull().default("cost_center"),
  parentId: uuid("parent_id"),
  dimensionId: uuid("dimension_id"),
  dimensionType: dimensionTypeEnum("dimension_type"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeBudgetsTable = pgTable("finance_budgets", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  fiscalYear: integer("fiscal_year").notNull(),
  status: text("status").notNull().default("draft"),
  spendLimitEnabled: boolean("spend_limit_enabled").notNull().default(false),
  alertThresholdPercent: numeric("alert_threshold_percent", { precision: 5, scale: 2 })
    .notNull()
    .default("90"),
  requiresApproval: boolean("requires_approval").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeBudgetLinesTable = pgTable("finance_budget_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  budgetId: uuid("budget_id").notNull().references(() => financeBudgetsTable.id),
  tenantId: uuid("tenant_id").notNull(),
  analyticAccountId: uuid("analytic_account_id"),
  accountId: uuid("account_id").notNull().references(() => financeAccountsTable.id),
  periodMonth: integer("period_month").notNull(),
  plannedAmount: numeric("planned_amount", { precision: 20, scale: 4 }).notNull(),
  currency: text("currency").notNull().default("USD"),
});

export const financeRecurringEntriesTable = pgTable("finance_recurring_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  frequency: text("frequency").notNull(),
  dayOfMonth: integer("day_of_month").notNull().default(1),
  nextRunDate: timestamp("next_run_date", { withTimezone: true }).notNull(),
  lastRunDate: timestamp("last_run_date", { withTimezone: true }),
  endDate: timestamp("end_date", { withTimezone: true }),
  isActive: boolean("is_active").notNull().default(true),
  journalLines: jsonb("journal_lines").$type<{
    accountId: string;
    description: string;
    debit: string;
    credit: string;
  }[]>().notNull(),
  currency: text("currency").notNull().default("USD"),
  totalAmount: numeric("total_amount", { precision: 20, scale: 4 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeFiscalPositionsTable = pgTable("finance_fiscal_positions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  country: text("country"),
  region: text("region"),
  taxMappings: jsonb("tax_mappings").$type<{ fromTaxId: string; toTaxId: string }[]>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeVendorInvoiceLinesTable = pgTable("finance_vendor_invoice_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  vendorInvoiceId: uuid("vendor_invoice_id").notNull().references(() => financeVendorInvoicesTable.id, { onDelete: "cascade" }),
  description: text("description").notNull(),
  quantity: numeric("quantity", { precision: 14, scale: 4 }).notNull().default("1"),
  unitPrice: numeric("unit_price", { precision: 20, scale: 4 }).notNull(),
  taxRateId: uuid("tax_rate_id"),
  taxAmount: numeric("tax_amount", { precision: 20, scale: 4 }).notNull().default("0"),
  lineTotal: numeric("line_total", { precision: 20, scale: 4 }).notNull(),
  accountId: uuid("account_id"),
  analyticAccountId: uuid("analytic_account_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeCustomerInvoiceLinesTable = pgTable("finance_customer_invoice_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  customerInvoiceId: uuid("customer_invoice_id").notNull().references(() => financeCustomerInvoicesTable.id, { onDelete: "cascade" }),
  description: text("description").notNull(),
  quantity: numeric("quantity", { precision: 14, scale: 4 }).notNull().default("1"),
  unitPrice: numeric("unit_price", { precision: 20, scale: 4 }).notNull(),
  taxRateId: uuid("tax_rate_id"),
  taxAmount: numeric("tax_amount", { precision: 20, scale: 4 }).notNull().default("0"),
  lineTotal: numeric("line_total", { precision: 20, scale: 4 }).notNull(),
  accountId: uuid("account_id"),
  analyticAccountId: uuid("analytic_account_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financePaymentsTable = pgTable("finance_payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  direction: paymentDirectionEnum("direction").notNull(),
  paymentDate: timestamp("payment_date", { withTimezone: true }).notNull(),
  amount: numeric("amount", { precision: 20, scale: 4 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  method: paymentMethodEnum("method").notNull().default("bank_transfer"),
  reference: text("reference"),
  bankAccountId: uuid("bank_account_id"),
  batchId: uuid("batch_id"),
  journalEntryId: uuid("journal_entry_id"),
  notes: text("notes"),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financePaymentAllocationsTable = pgTable("finance_payment_allocations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  paymentId: uuid("payment_id").notNull().references(() => financePaymentsTable.id, { onDelete: "cascade" }),
  invoiceType: text("invoice_type").notNull(),
  invoiceId: uuid("invoice_id").notNull(),
  allocatedAmount: numeric("allocated_amount", { precision: 20, scale: 4 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financePurchaseOrdersTable = pgTable("finance_purchase_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  poNumber: text("po_number").notNull(),
  vendorId: uuid("vendor_id").notNull(),
  status: poStatusEnum("status").notNull().default("draft"),
  orderDate: timestamp("order_date", { withTimezone: true }).notNull(),
  expectedDeliveryDate: timestamp("expected_delivery_date", { withTimezone: true }),
  currency: text("currency").notNull().default("USD"),
  subtotal: numeric("subtotal", { precision: 20, scale: 4 }).notNull().default("0"),
  taxAmount: numeric("tax_amount", { precision: 20, scale: 4 }).notNull().default("0"),
  total: numeric("total", { precision: 20, scale: 4 }).notNull().default("0"),
  notes: text("notes"),
  deliveryAddress: text("delivery_address"),
  paymentTermsDays: integer("payment_terms_days").notNull().default(30),
  approvedById: uuid("approved_by_id"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financePurchaseOrderLinesTable = pgTable("finance_purchase_order_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  purchaseOrderId: uuid("purchase_order_id").notNull().references(() => financePurchaseOrdersTable.id, { onDelete: "cascade" }),
  description: text("description").notNull(),
  quantity: numeric("quantity", { precision: 14, scale: 4 }).notNull(),
  unitPrice: numeric("unit_price", { precision: 20, scale: 4 }).notNull(),
  taxRateId: uuid("tax_rate_id"),
  taxAmount: numeric("tax_amount", { precision: 20, scale: 4 }).notNull().default("0"),
  lineTotal: numeric("line_total", { precision: 20, scale: 4 }).notNull(),
  receivedQuantity: numeric("received_quantity", { precision: 14, scale: 4 }).notNull().default("0"),
  accountId: uuid("account_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeGoodsReceiptsTable = pgTable("finance_goods_receipts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  purchaseOrderId: uuid("purchase_order_id").notNull().references(() => financePurchaseOrdersTable.id),
  receiptDate: timestamp("receipt_date", { withTimezone: true }).notNull(),
  receivedById: uuid("received_by_id").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeGoodsReceiptLinesTable = pgTable("finance_goods_receipt_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  goodsReceiptId: uuid("goods_receipt_id").notNull().references(() => financeGoodsReceiptsTable.id, { onDelete: "cascade" }),
  poLineId: uuid("po_line_id").notNull().references(() => financePurchaseOrderLinesTable.id),
  receivedQuantity: numeric("received_quantity", { precision: 14, scale: 4 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeDunningRunsTable = pgTable("finance_dunning_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  customerInvoiceId: uuid("customer_invoice_id").notNull().references(() => financeCustomerInvoicesTable.id),
  level: dunningLevelEnum("level").notNull(),
  status: dunningStatusEnum("status").notNull().default("pending"),
  daysOverdue: integer("days_overdue").notNull(),
  amountDue: numeric("amount_due", { precision: 20, scale: 4 }).notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeAuditLogTable = pgTable("finance_audit_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id").notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  changes: jsonb("changes"),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeBudgetRevisionsTable = pgTable("finance_budget_revisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  budgetId: uuid("budget_id").notNull().references(() => financeBudgetsTable.id),
  revisionNumber: integer("revision_number").notNull().default(1),
  reason: text("reason").notNull(),
  revisedById: uuid("revised_by_id").notNull(),
  snapshotLines: jsonb("snapshot_lines").$type<{
    accountId: string;
    periodMonth: number;
    originalAmount: string;
    revisedAmount: string;
  }[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeAccountCfClassTable = pgTable("finance_account_cf_class", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  accountId: uuid("account_id").notNull().references(() => financeAccountsTable.id),
  cfClass: text("cf_class").notNull().default("operating"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeCompaniesTable = pgTable("finance_companies", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  legalName: text("legal_name"),
  registrationNumber: text("registration_number"),
  taxId: text("tax_id"),
  country: text("country"),
  baseCurrency: text("base_currency").notNull().default("USD"),
  accountingStandard: text("accounting_standard").notNull().default("local"),
  fiscalYearEndMonth: integer("fiscal_year_end_month").notNull().default(12),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeCompanyConfigsTable = pgTable("finance_company_configs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  companyId: uuid("company_id").notNull().references(() => financeCompaniesTable.id),
  branchId: uuid("branch_id"),
  arControlAccountId: uuid("ar_control_account_id").references(() => financeAccountsTable.id),
  apControlAccountId: uuid("ap_control_account_id").references(() => financeAccountsTable.id),
  bankAccountId: uuid("bank_account_id"),
  cashAccountId: uuid("cash_account_id").references(() => financeAccountsTable.id),
  taxOutputAccountId: uuid("tax_output_account_id").references(() => financeAccountsTable.id),
  taxInputAccountId: uuid("tax_input_account_id").references(() => financeAccountsTable.id),
  retainedEarningsAccountId: uuid("retained_earnings_account_id").references(() => financeAccountsTable.id),
  paymentTermsDays: integer("payment_terms_days").notNull().default(30),
  reconciliationMatchTolerance: numeric("reconciliation_match_tolerance", {
    precision: 10,
    scale: 2,
  })
    .notNull()
    .default("0.01"),
  reconciliationMatchWindowDays: integer("reconciliation_match_window_days")
    .notNull()
    .default(5),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeCurrenciesTable = pgTable("finance_currencies", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  code: varchar("code", { length: 8 }).notNull(),
  name: text("name"),
  symbol: text("symbol"),
  isBase: boolean("is_base").notNull().default(false),
  isReporting: boolean("is_reporting").notNull().default(false),
  decimalPlaces: integer("decimal_places").notNull().default(2),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeFiscalYearsTable = pgTable("finance_fiscal_years", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  year: integer("year").notNull(),
  startDate: timestamp("start_date", { withTimezone: true }).notNull(),
  endDate: timestamp("end_date", { withTimezone: true }).notNull(),
  status: fiscalYearStatusEnum("status").notNull().default("open"),
  closedById: uuid("closed_by_id"),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  reopenedById: uuid("reopened_by_id"),
  reopenedAt: timestamp("reopened_at", { withTimezone: true }),
  openingBalanceEntryId: uuid("opening_balance_entry_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeFinancialDimensionsTable = pgTable("finance_financial_dimensions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  type: dimensionTypeEnum("type").notNull().default("cost_center"),
  parentId: uuid("parent_id"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financePaymentBatchesTable = pgTable("finance_payment_batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  paymentDate: timestamp("payment_date", { withTimezone: true }).notNull(),
  currency: text("currency").notNull().default("USD"),
  totalAmount: numeric("total_amount", { precision: 20, scale: 4 }).notNull().default("0"),
  status: paymentBatchStatusEnum("status").notNull().default("draft"),
  approvalLevel: integer("approval_level").notNull().default(0),
  requiredApprovalLevel: integer("required_approval_level").notNull().default(1),
  createdById: uuid("created_by_id").notNull(),
  approvedById: uuid("approved_by_id"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  reversedById: uuid("reversed_by_id"),
  reversedAt: timestamp("reversed_at", { withTimezone: true }),
  reversalJournalEntryId: uuid("reversal_journal_entry_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeCustomerWriteOffsTable = pgTable("finance_customer_write_offs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  customerInvoiceId: uuid("customer_invoice_id").notNull().references(() => financeCustomerInvoicesTable.id),
  amount: numeric("amount", { precision: 20, scale: 4 }).notNull(),
  reason: text("reason"),
  glAccountId: uuid("gl_account_id").references(() => financeAccountsTable.id),
  journalEntryId: uuid("journal_entry_id"),
  writtenOffById: uuid("written_off_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeAssetTransfersTable = pgTable("finance_asset_transfers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  assetId: uuid("asset_id").notNull().references(() => financeFixedAssetsTable.id),
  fromBranchId: uuid("from_branch_id"),
  toBranchId: uuid("to_branch_id"),
  fromLocation: text("from_location"),
  toLocation: text("to_location"),
  transferredById: uuid("transferred_by_id").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeAssetMaintenanceTable = pgTable(
  "finance_asset_maintenance",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    assetId: uuid("asset_id").notNull(),
    maintenanceDate: timestamp("maintenance_date", { withTimezone: true }).notNull(),
    type: text("type").notNull(),
    description: text("description"),
    cost: numeric("cost", { precision: 18, scale: 2 }).notNull().default("0"),
    performedById: uuid("performed_by_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdById: uuid("created_by_id"),
  },
  (t) => [
    index("finance_asset_maintenance_tenant_asset_idx").on(t.tenantId, t.assetId),
    index("finance_asset_maintenance_tenant_date_idx").on(t.tenantId, t.maintenanceDate),
  ]
);

export const financeInventoryValuationHistoryTable = pgTable(
  "finance_inventory_valuation_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull(),
    itemId: uuid("item_id").notNull(),
    warehouseId: uuid("warehouse_id"),
    valuationMethod: text("valuation_method").notNull(),
    periodYear: integer("period_year").notNull(),
    periodMonth: integer("period_month").notNull(),
    quantity: numeric("quantity", { precision: 18, scale: 4 }).notNull(),
    unitCost: numeric("unit_cost", { precision: 18, scale: 4 }).notNull(),
    totalValue: numeric("total_value", { precision: 18, scale: 2 }).notNull(),
    snapshotAt: timestamp("snapshot_at", { withTimezone: true }).notNull().defaultNow(),
    createdById: uuid("created_by_id"),
  },
  (t) => [
    uniqueIndex("finance_inventory_valuation_history_tenant_uniq").on(
      t.tenantId,
      t.itemId,
      t.warehouseId,
      t.periodYear,
      t.periodMonth,
      t.valuationMethod
    ),
    index("finance_inventory_valuation_history_tenant_item_idx").on(t.tenantId, t.itemId),
  ]
);

export type FinanceAccount = typeof financeAccountsTable.$inferSelect;
export type FinanceJournalEntry = typeof financeJournalEntriesTable.$inferSelect;
export type FinanceJournalLine = typeof financeJournalLinesTable.$inferSelect;
export type FinanceFiscalPeriod = typeof financeFiscalPeriodsTable.$inferSelect;
export type FinanceVendorInvoice = typeof financeVendorInvoicesTable.$inferSelect;
export type FinanceCustomerInvoice = typeof financeCustomerInvoicesTable.$inferSelect;
export type FinanceFixedAsset = typeof financeFixedAssetsTable.$inferSelect;
export type FinanceBankAccount = typeof financeBankAccountsTable.$inferSelect;
export type FinanceBankStatementLine = typeof financeBankStatementLinesTable.$inferSelect;
export type FinanceExpenseReport = typeof financeExpenseReportsTable.$inferSelect;
export type FinanceExpenseLineItem = typeof financeExpenseLineItemsTable.$inferSelect;
export type FinanceDepreciationRun = typeof financeDepreciationRunsTable.$inferSelect;
export type FinanceTaxRate = typeof financeTaxRatesTable.$inferSelect;
export type FinanceExchangeRate = typeof financeExchangeRatesTable.$inferSelect;
export type FinanceAnalyticAccount = typeof financeAnalyticAccountsTable.$inferSelect;
export type FinanceBudget = typeof financeBudgetsTable.$inferSelect;
export type FinanceBudgetLine = typeof financeBudgetLinesTable.$inferSelect;
export type FinanceRecurringEntry = typeof financeRecurringEntriesTable.$inferSelect;
export type FinanceFiscalPosition = typeof financeFiscalPositionsTable.$inferSelect;
export type FinanceVendorInvoiceLine = typeof financeVendorInvoiceLinesTable.$inferSelect;
export type FinanceCustomerInvoiceLine = typeof financeCustomerInvoiceLinesTable.$inferSelect;
export type FinancePayment = typeof financePaymentsTable.$inferSelect;
export type FinancePaymentAllocation = typeof financePaymentAllocationsTable.$inferSelect;
export type FinancePurchaseOrder = typeof financePurchaseOrdersTable.$inferSelect;
export type FinancePurchaseOrderLine = typeof financePurchaseOrderLinesTable.$inferSelect;
export type FinanceGoodsReceipt = typeof financeGoodsReceiptsTable.$inferSelect;
export type FinanceGoodsReceiptLine = typeof financeGoodsReceiptLinesTable.$inferSelect;
export type FinanceDunningRun = typeof financeDunningRunsTable.$inferSelect;
export type FinanceAuditLog = typeof financeAuditLogTable.$inferSelect;
export type FinanceBudgetRevision = typeof financeBudgetRevisionsTable.$inferSelect;
export type FinanceAccountCfClass = typeof financeAccountCfClassTable.$inferSelect;
export type FinanceCompany = typeof financeCompaniesTable.$inferSelect;
export type FinanceCompanyConfig = typeof financeCompanyConfigsTable.$inferSelect;
export type FinanceCurrency = typeof financeCurrenciesTable.$inferSelect;
export type FinanceFiscalYear = typeof financeFiscalYearsTable.$inferSelect;
export type FinanceFinancialDimension = typeof financeFinancialDimensionsTable.$inferSelect;
export type FinancePaymentBatch = typeof financePaymentBatchesTable.$inferSelect;
export type FinanceCustomerWriteOff = typeof financeCustomerWriteOffsTable.$inferSelect;
export type FinanceAssetTransfer = typeof financeAssetTransfersTable.$inferSelect;
export type FinanceAssetMaintenance = typeof financeAssetMaintenanceTable.$inferSelect;
export type FinanceInventoryValuationHistory = typeof financeInventoryValuationHistoryTable.$inferSelect;
