# @Opseron/finance-svc

Unified financial management microservice combining the legacy `finance-service` (GL, AR/AP, reporting) and `procurement-service` (PO, inventory, RFQ) into a single Express application on port **3015**.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Node.js 22+ (ESM) |
| Framework | Express 5 |
| Language | TypeScript 5.9 |
| ORM | Drizzle ORM 0.45 |
| Database | PostgreSQL 16 (via `pg` + `node-postgres`) |
| Validation | Zod 3.25 + drizzle-zod |
| Logging | Pino 9 |
| Tracing | OpenTelemetry (HTTP, Express, pg, ioredis, KafkaJS) |
| Messaging | Apache Kafka via `@Opseron/kafka-client` + `@Opseron/schema-registry` |
| Build | esbuild 0.27 (shared build.mjs) |
| Auth | `@Opseron/shared` — `requirePermission` middleware |

---

## Architecture

The service is a **thin routing shell** (`src/server.ts`) that mounts two route groups:

- `/api/finance` — imports routers from `src/vendored/finance-service/routes/*.ts` (absorbed 2026-08-01 per ADR-001)
- `/api/procurement` — imports routers from `src/vendored/procurement-service/routes/*.ts` (absorbed 2026-08-01 per ADR-001)

Each imported route file is a fully self-contained Express `Router` that directly queries the shared PostgreSQL database via Drizzle ORM. There are no controller abstraction layers — routes ARE the business logic.

### Folder Tree

```
services/finance-svc/
├── package.json
├── tsconfig.json
├── README.md                  ← this file
├── dist/                      ← compiled output (esbuild)
│   ├── server.mjs
│   ├── server.mjs.map
│   ├── pino-worker.mjs
│   ├── pino-pretty.mjs
│   ├── pino-file.mjs
│   └── thread-stream-worker.mjs
├── node_modules/
└── src/
    ├── server.ts              ← entry point, mounts routes
    ├── db.ts                  ← Drizzle + pg.Pool setup
    ├── schema/
    │   └── index.ts           ← passthrough re-export from finance-service
    └── routes/
        ├── finance/
        │   └── index.ts       ← mounts finance routers + inlined receivable endpoints
        └── procurement/
            └── index.ts       ← mounts procurement routers + inlined stats endpoints
```

The actual route implementations live in two sibling services imported at build time:

```
services/finance-service/
└── src/
    ├── app.ts                  ← Express app with middleware, all routes mounted
    ├── index.ts                ← server bootstrap + Kafka consumer startup
    ├── db.ts                   ← Drizzle + pg.Pool (SSL-aware)
    ├── tsconfig.json
    ├── drizzle.config.ts
    ├── fixtures/
    │   └── pcg.json            ← Moroccan PCG chart of accounts seed data
    ├── schema/
    │   ├── index.ts            ← ALL 30+ table definitions + enums + type exports
    │   ├── kafkaDlq.ts         ← dead letter queue schema
    │   └── kafkaProcessedEvents.ts ← consumer idempotency tracking
    ├── kafka/
    │   └── producer.ts         ← Kafka producer for finance.payment_recorded
    └── consumers/
        ├── paymentsConsumer.ts ← subscribes to `payments` topic
        ├── invoicesConsumer.ts ← subscribes to `invoices` topic (REQ-BE-03)
        └── payrollConsumer.ts  ← subscribes to `hr-events` topic

services/procurement-service/
└── src/
    └── routes/                 ← sub-routers imported by finance-svc
        ├── purchaseRequests.ts
        ├── purchaseOrders.ts
        ├── goodsReceipts.ts
        ├── inventory.ts
        ├── demandForecasts.ts
        ├── shipments.ts
        ├── vendorPricelists.ts
        ├── warehouses.ts
        ├── rfq.ts
        ├── vendorEvaluations.ts
        ├── threeWayMatch.ts
        ├── traceability.ts
        ├── landedCosts.ts
        ├── internal.ts
        ├── internalStats.ts
        └── dlq.ts
```

---

## API Endpoints

All endpoints are prefixed with `/api/finance` or `/api/procurement` respectively.

### Required Headers

| Header | Description |
|--------|-------------|
| `x-tenant-id` | Tenant UUID (required on all endpoints) |
| `x-user-id` | User UUID (used for audit/creation tracking) |
| `x-branch-id` | Branch UUID (multi-branch filtering, optional) |

---

### Finance Routes (`/api/finance`)

#### Receivable Widgets (inlined)

| Method | Path | Description | Response |
|--------|------|-------------|----------|
| GET | `/receivable/summary` | AR summary | `{ totalReceivable, outstanding, invoiceCount, total }` |
| GET | `/receivable/overdue` | Overdue AR list | `{ invoices[], overdue[] }` each: `{ id, invoiceNumber, customerId, total, outstanding, dueDate, status }` |

#### Chart of Accounts

| Method | Path | Description | Body |
|--------|------|-------------|------|
| GET | `/accounts` | List all accounts | — |
| GET | `/accounts/:id` | Account with recent journal lines | — |
| POST | `/accounts` | Create account | `{ code, name, type: asset\|liability\|equity\|revenue\|expense, isActive?, parentId? }` |
| PATCH | `/accounts/:id` | Partial update | `{ code?, name?, type?, isActive?, parentId? }` |
| DELETE | `/accounts/:id` | Soft-delete (set inactive) | — |

#### Journal Entries

| Method | Path | Description | Body / Notes |
|--------|------|-------------|--------------|
| GET | `/journal-entries` | List (paginated, filterable) | Query: `status?`, `periodYear?`, `periodMonth?`, `cursor?`, `limit?` |
| GET | `/journal-entries/:id` | Entry with lines + account info | — |
| POST | `/journal-entries` | Create (double-entry verified) | `{ description?, referenceType?, referenceId?, periodYear, periodMonth, lines: [{ accountId, debit, credit, description? }] }` |
| POST | `/journal-entries/:id/post` | Post draft (requires `finance:post_journal`) | Checks period lock, updates running balances |
| POST | `/journal-entries/:id/void` | Void posted entry | Reverses running balances |
| POST | `/journal-entries/:id/approve` | Approve pending entry | Sets status → `draft` |
| POST | `/journal-entries/:id/reject` | Reject pending entry | Sets status → `voided` |

#### Fiscal Periods

| Method | Path | Description |
|--------|------|-------------|
| GET | `/fiscal-periods` | List all |
| GET | `/fiscal-periods/:id` | Get one |
| POST | `/fiscal-periods` | Create `{ name, startDate, endDate, fiscalYear, periodMonth }` |
| PATCH | `/fiscal-periods/:id` | Update (only if not closed) |
| DELETE | `/fiscal-periods/:id` | Delete (only if no posted entries) |
| POST | `/fiscal-periods/:id/lock` | Close period (`isClosed: true`) |
| POST | `/fiscal-periods/:id/unlock` | Re-open period |

#### Vendor Invoices (AP)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/vendor-invoices` | List (cursor paginated, branch filter) |
| GET | `/vendor-invoices/:id` | Get one |
| POST | `/vendor-invoices` | Create + auto-post JE (debit expense, credit AP) |
| PATCH | `/vendor-invoices/:id` | Edit pending invoice (optimistic lock) |
| DELETE | `/vendor-invoices/:id` | Delete pending invoice |
| POST | `/vendor-invoices/:id/approve` | Approve + auto-post JE with optional tax/fiscal position |
| POST | `/vendor-invoices/:id/payments` | Record payment (debit AP, credit bank) |

#### Customer Invoices (AR)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/customer-invoices` | List (cursor paginated, branch filter) |
| GET | `/customer-invoices/:id` | Get one with `agingBucket` |
| POST | `/customer-invoices` | Create + auto-post JE (debit AR, credit revenue) |
| PATCH | `/customer-invoices/:id` | Edit (optimistic lock) |
| DELETE | `/customer-invoices/:id` | Void invoice |
| POST | `/customer-invoices/:id/payments` | Record payment + Kafka event + overdue notifications |
| POST | `/customer-invoices/:id/credit-notes` | Apply credit note (reversing JE) |

#### Expense Reports

| Method | Path | Description |
|--------|------|-------------|
| GET | `/expense-reports` | List all |
| GET | `/expense-reports/:id` | Get with line items |
| POST | `/expense-reports` | Create with line items `{ lineItems: [{ description, amount, category?, receiptFileId? }] }` |
| POST | `/expense-reports/:id/submit` | Submit for approval (triggers workflow) |
| POST | `/expense-reports/:id/approve` | Approve |
| POST | `/expense-reports/:id/reject` | Reject with reason |

#### Reports

| Method | Path | Description |
|--------|------|-------------|
| GET | `/reports/balance-sheet` | Balance sheet (query: `date/asOf`, `format`(csv), `reportCurrency`) |
| GET | `/reports/pnl` | P&L / revenue trend (query: `startDate`, `endDate`, `format`) |
| GET | `/reports/cash-flow` | Cash flow statement (query: `startDate`, `endDate`) |
| GET | `/reports/cash-flow-classified` | Indirect method O/I/F (query: `startDate`, `endDate`) |
| GET | `/reports/trial-balance` | Trial balance (query: `asOf`, `format`) |
| GET | `/reports/drill-down` | Account transactions (query: `accountCode`, `from`, `to`, `page?`, `pageSize?`) |
| GET | `/reports/dgi-declaration` | Moroccan TVA XML (query: `month`, `year`) |
| GET | `/reports/vat-return` | VAT return XML (query: `quarter`, `year`) |
| GET | `/reports/cgnc-balance-sheet` | Moroccan CGNC balance sheet (query: `fiscalYear`) |
| GET | `/reports/income-statement` | Income statement (query: `fiscalYear`) |
| GET/POST | `/reports/cf-classification` | Manage account CF classifications |

#### Bank Accounts & Statements

| Method | Path | Description |
|--------|------|-------------|
| GET | `/bank-accounts` | List all |
| POST | `/bank-accounts` | Create `{ accountName, bankName, accountNumber?, currency?, currentBalance?, glAccountId?, isActive? }` |
| PATCH | `/bank-accounts/:id` | Update |
| DELETE | `/bank-accounts/:id` | Soft-delete |
| POST | `/bank-accounts/:id/statements` | Import CSV/JSON statement lines + auto-match |
| GET | `/bank-accounts/:id/reconciliation-summary` | Reconciliation stats |
| GET | `/bank-accounts/:id/statement-lines` | All statement lines for account |
| POST | `/bank-accounts/:id/reconcile` | Manual reconcile suggestion |
| GET | `/bank-accounts/:id/reconciliation-suggestions` | Match suggestions |
| POST | `/bank-statement-lines/:id/match` | Manual match to journal line |

#### Fixed Assets

| Method | Path | Description |
|--------|------|-------------|
| GET | `/fixed-assets` | List (query: `status?`) |
| POST | `/fixed-assets` | Create `{ name, assetCode, category?, purchaseDate, purchaseCost, salvageValue?, usefulLifeMonths, depreciationMethod?, netBookValue, accountId? }` |
| GET | `/fixed-assets/:id` | Get one |
| PATCH | `/fixed-assets/:id` | Update metadata |
| GET | `/fixed-assets/:id/schedule` | Future depreciation schedule |
| POST | `/fixed-assets/run-depreciation` | Idempotent depreciation run |
| POST | `/fixed-assets/depreciation-run` | Depreciation run (creates JEs) |
| GET | `/fixed-assets/depreciation-history` | Depreciation run history |
| POST | `/fixed-assets/:id/dispose` | Dispose asset + reversing JE |

#### Tax Rates

| Method | Path | Description |
|--------|------|-------------|
| GET | `/tax-rates` | List |
| POST | `/tax-rates` | Create `{ name, rate, taxType?, accountId?, isActive?, country?, region? }` |
| PATCH | `/tax-rates/:id` | Update |
| DELETE | `/tax-rates/:id` | Delete |

#### Fiscal Positions

| Method | Path | Description |
|--------|------|-------------|
| GET | `/fiscal-positions` | List |
| POST | `/fiscal-positions` | Create `{ name, country?, region?, taxMappings?: [{ fromTaxId, toTaxId }] }` |
| PATCH | `/fiscal-positions/:id` | Update |
| DELETE | `/fiscal-positions/:id` | Delete |

#### Exchange Rates

| Method | Path | Description |
|--------|------|-------------|
| GET | `/exchange-rates` | List (filter: `fromCurrency`, `toCurrency`, paginated) |
| POST | `/exchange-rates` | Create manual rate |
| POST | `/exchange-rates/fetch` | Fetch live rates from exchangerate-api.com |
| PATCH | `/exchange-rates/:id` | Update rate |
| DELETE | `/exchange-rates/:id` | Delete |

#### Analytic Accounts (Cost/Profit Centers)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/analytic-accounts` | List |
| POST | `/analytic-accounts` | Create `{ code, name, type?, parentId?, isActive? }` |
| PATCH | `/analytic-accounts/:id` | Update |
| DELETE | `/analytic-accounts/:id` | Delete |
| GET | `/analytic-accounts/:id/report` | Journal lines + totals for analytic account |
| GET | `/analytic-accounts/profit-loss` | Revenue/expense per analytic account (query: `from?`, `to?`) |

#### Budgets

| Method | Path | Description |
|--------|------|-------------|
| GET | `/budgets` | List |
| GET | `/budgets/variance` | Aggregate variance across all confirmed budgets |
| GET | `/budgets/vs-actuals` | Budget vs actuals (before `/:id`) |
| GET | `/budgets/:id` | Get with lines |
| POST | `/budgets` | Create `{ name, fiscalYear, status? }` |
| PATCH | `/budgets/:id` | Update |
| DELETE | `/budgets/:id` | Delete (cascades lines) |
| GET | `/budgets/:id/variance` | Variance report per line |
| POST | `/budgets/:id/lines` | Add line `{ accountId, analyticAccountId?, periodMonth, plannedAmount, currency? }` |
| PATCH | `/budgets/:id/lines/:lineId` | Update line |
| DELETE | `/budgets/:id/lines/:lineId` | Delete line |

#### Budget Revisions

| Method | Path | Description |
|--------|------|-------------|
| GET | `/budgets/:budgetId/revisions` | List revisions |
| POST | `/budgets/:budgetId/revisions` | Create revision (snapshots + applies line changes) |

#### Recurring Entries

| Method | Path | Description |
|--------|------|-------------|
| GET | `/recurring-entries` | List (paginated) |
| GET | `/recurring-entries/:id` | Get one |
| GET | `/recurring-entries/:id/schedule` | Next 12 scheduled dates |
| POST | `/recurring-entries` | Create `{ name, description?, frequency, dayOfMonth, nextRunDate, endDate?, currency?, totalAmount, journalLines }` |
| PATCH | `/recurring-entries/:id` | Update |
| DELETE | `/recurring-entries/:id` | Soft-delete (set inactive) |
| POST | `/recurring-entries/:id/execute` | Manually execute now |

#### Payments

| Method | Path | Description |
|--------|------|-------------|
| GET | `/payments` | List all |
| GET | `/payments/:id` | Get with allocations |
| POST | `/payments` | Create payment with allocations + optional auto-JE |

#### GL Postings

| Method | Path | Description |
|--------|------|-------------|
| GET | `/gl-postings` | List (filter: `accountId`, `partyType`, `partyId`, `startDate`, `endDate`) |
| POST | `/gl-postings` | Create manual GL posting |

#### Dunning / Collections

| Method | Path | Description |
|--------|------|-------------|
| GET | `/dunning` | List all dunning runs |
| GET | `/dunning/overdue-summary` | Invoices eligible for dunning |
| POST | `/dunning/run` | Trigger dunning for overdue invoices (creates runs + notifications) |
| POST | `/dunning/:id/send` | Mark run as sent |
| POST | `/dunning/:id/resolve` | Mark run as resolved |

#### Audit Log

| Method | Path | Description |
|--------|------|-------------|
| GET | `/audit-log` | List (filter: `entityType`, `entityId`, `userId`, `from`, `to`) |
| POST | `/audit-log` | Write audit entry |

#### CSV Import

| Method | Path | Description |
|--------|------|-------------|
| POST | `/csv-import/chart-of-accounts` | Import GL accounts from CSV or JSON |

#### Search

| Method | Path | Description |
|--------|------|-------------|
| GET | `/search` | Unified search across accounts, customer invoices, vendor invoices |

#### DLQ Management

| Method | Path | Description |
|--------|------|-------------|
| GET | `/internal/events/dlq` | List DLQ entries |
| POST | `/internal/events/dlq/:id/replay` | Replay failed event |
| DELETE | `/internal/events/dlq/:id` | Discard DLQ entry |

#### Internal Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/internal/journal-entries` | Create posted JE (from commerce/hr) |
| POST | `/internal/process-recurring-entries` | Monthly worker — process due recurring entries |
| POST | `/internal/cogs-recorded` | COGS JE from procurement inventory consumption |
| GET | `/internal/accounts/:accountId/payment-stats` | Payment stats for CRM health score |
| POST | `/internal/coa/seed-pcg` | Seed Moroccan PCG chart of accounts (idempotent) |
| GET | `/internal/transactions/weekly-summary` | 52-week cash flow summary |
| POST | `/internal/ai/cash-flow-forecast` | AI-generated 13-week cash flow forecast |
| POST | `/internal/cash-flow-forecasts` | Persist AI forecast result |

#### Stats (Dashboard Widgets)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/stats/current-ratio` | Current ratio |
| GET | `/stats/cashflow` | Cash flow summary |
| GET | `/stats/cash-flow-trend` | Monthly inflow/outflow trend |
| GET | `/stats/revenue` | Revenue total + monthly |
| GET | `/stats/revenue-trend` | 12-month revenue trend |
| GET | `/stats/revenue-by-region` | Revenue by currency-region |
| GET | `/stats/expenses` | Total expenses |
| GET | `/stats/expense-trend` | 12-month expense trend |
| GET | `/stats/expense-categories` | Expenses by category |
| GET | `/stats/expense-by-category` | Alias for expense-categories |
| GET | `/stats/expense-breakdown` | Detailed expense category breakdown |
| GET | `/stats/gross-margin` | Gross margin % |
| GET | `/stats/net-income` | Net income |
| GET | `/stats/net-income-trend` | 12-month net income trend |
| GET | `/stats/ar-aging` | AR aging buckets |
| GET | `/stats/outstanding-ar` | Total outstanding AR |
| GET | `/stats/budget-by-department` | Budget by department |

---

### Procurement Routes (`/api/procurement`)

#### Widget Endpoints (inlined)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/stats` | PO count by status (active/open) |
| GET | `/stats/spend` | Total spend (non-cancelled POs) |
| GET | `/stats/savings` | Static — returns `{ savings: 0 }` |
| GET | `/stats/cycle-time` | Avg PO cycle time in days |
| GET | `/stats/supplier-on-time` | Static — returns `{ rate: 95 }` |
| GET | `/stats/top-suppliers` | Top 5 by spend |
| GET | `/orders/pending-approval` | Draft POs |
| GET | `/orders/overdue` | Overdue POs |

#### Mounted Routers

| Mount Path | Source Router |
|-----------|--------------|
| `/purchase-requests` | purchaseRequestsRouter |
| `/purchase-orders` | procurementPurchaseOrdersRouter |
| `/purchase-orders/:id/goods-receipts` | goodsReceiptsRouter |
| `/inventory` | inventoryRouter |
| `/demand-forecasts` | demandForecastsRouter |
| `/shipments` | shipmentsRouter |
| `/vendor-pricelists` | vendorPricelistsRouter |
| `/warehouses` | warehousesRouter |
| `/rfq` / `/rfqs` | rfqRouter |
| `/vendors/:id/evaluations` | vendorEvaluationsRouter |
| `/landed-costs` | landedCostsRouter |
| `/three-way-match` | threeWayMatchRouter |
| `/traceability` | traceabilityRouter |
| `/internal` | procurementInternalRouter + internalStatsRouter |
| `/internal/events/dlq` | procurementDlqRouter |

---

## Database Schema (35+ tables)

All tables live under the `finance_` prefix (or `kafka_` for event infrastructure). They are defined in `lib/db/src/schema` (single source of truth) and re-exported via `src/vendored/finance-service/schema/index.ts` + `src/schema/index.ts`.

### Core Accounting

| Table | Description | Key Columns |
|-------|-------------|-------------|
| `finance_accounts` | Chart of accounts (COA) | `id, tenant_id, code, name, type` (asset/liability/equity/revenue/expense), `is_active, parent_id, running_balance` |
| `finance_journal_entries` | Journal entry headers | `id, tenant_id, entry_number, status` (draft/pending_approval/posted/voided), `period_year, period_month, posted_by_id, branch_id, intercompany_ref` |
| `finance_journal_lines` | Debit/credit lines | `id, journal_entry_id, account_id, debit, credit, analytic_account_id` |
| `finance_fiscal_periods` | Lockable fiscal periods | `id, tenant_id, name, start_date, end_date, is_closed, fiscal_year, period_month` |
| `finance_gl_postings` | General ledger postings (raw) | `journal_entry_id, account_id, posting_date, debit, credit, party_type, party_id` |

### Accounts Receivable

| Table | Description |
|-------|-------------|
| `finance_customer_invoices` | Customer invoices (AR) — `status` issued/paid/voided/overdue/open, `commerce_invoice_id` for commerce sync |
| `finance_customer_invoice_lines` | Line items for customer invoices |

### Accounts Payable

| Table | Description |
|-------|-------------|
| `finance_vendor_invoices` | Vendor invoices (AP) — `status` pending/approved/paid |
| `finance_vendor_invoice_lines` | Line items for vendor invoices |

### Payments

| Table | Description |
|-------|-------------|
| `finance_payments` | Unified payment ledger — `direction` inbound/outbound, `method` bank_transfer/check/cash/card/other |
| `finance_payment_allocations` | Links payments to one or more invoices (partial payment support) |

### Procurement

| Table | Description |
|-------|-------------|
| `finance_purchase_orders` | PO headers — `status` draft/sent/partially_received/received/invoiced/cancelled |
| `finance_purchase_order_lines` | PO line items with `received_quantity` tracking |
| `finance_goods_receipts` | Goods receipt headers |
| `finance_goods_receipt_lines` | Goods receipt line items |

### Fixed Assets

| Table | Description |
|-------|-------------|
| `finance_fixed_assets` | Fixed asset register — `depreciation_method` straight_line/declining_balance, `accumulated_depreciation` |
| `finance_depreciation_runs` | Idempotency tracking for depreciation runs |

### Bank & Reconciliation

| Table | Description |
|-------|-------------|
| `finance_bank_accounts` | Bank account register |
| `finance_bank_statement_lines` | Imported bank statement lines with `is_reconciled` flag |

### Tax & Exchange

| Table | Description |
|-------|-------------|
| `finance_tax_rates` | Tax rates — `tax_type` vat/sales_tax/withholding/custom |
| `finance_fiscal_positions` | Tax substitution rules per country/region |
| `finance_exchange_rates` | Currency exchange rates with `effective_date` |

### Budgeting

| Table | Description |
|-------|-------------|
| `finance_budgets` | Budget headers — `status` draft/confirmed/closed |
| `finance_budget_lines` | Budget line items — `account_id`, `period_month`, `planned_amount` |
| `finance_budget_revisions` | Budget revision snapshots |

### Analytics

| Table | Description |
|-------|-------------|
| `finance_analytic_accounts` | Cost/profit centers — `type` cost_center/profit_center/project |
| `finance_account_cf_class` | Cash flow classification (operating/investing/financing) |

### Expense Reports

| Table | Description |
|-------|-------------|
| `finance_expense_reports` | Expense report headers with approval workflow |
| `finance_expense_line_items` | Expense line items with optional `receipt_file_id` |

### Dunning

| Table | Description |
|-------|-------------|
| `finance_dunning_runs` | Dunning/collections runs — `level` reminder/warning/final_notice/collections |

### Recurring Entries

| Table | Description |
|-------|-------------|
| `finance_recurring_entries` | Scheduled recurring journal entries — `frequency` monthly/quarterly/annually/weekly, `journal_lines` stored as JSONB |

### Audit & Infrastructure

| Table | Description |
|-------|-------------|
| `finance_audit_log` | Audit trail — `action, entity_type, entity_id, changes` |
| `kafka_dlq` | Dead letter queue for failed Kafka events |
| `kafka_processed_events` | Consumer idempotency tracking |

### PostgreSQL Enums

- `finance_account_type` — asset, liability, equity, revenue, expense
- `finance_journal_status` — draft, pending_approval, posted, voided
- `finance_asset_status` — active, disposed, fully_depreciated
- `finance_depreciation_method` — straight_line, declining_balance
- `finance_expense_report_status` — draft, submitted, pending_approval, approved, rejected, paid
- `finance_payment_direction` — inbound, outbound
- `finance_payment_method` — bank_transfer, check, cash, card, other
- `finance_po_status` — draft, sent, partially_received, received, invoiced, cancelled
- `finance_dunning_level` — reminder, warning, final_notice, collections
- `finance_dunning_status` — pending, sent, resolved, escalated

---

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `FINANCE_DATABASE_URL` | — | PostgreSQL connection string (preferred) |
| `DATABASE_URL` | — | Fallback DB connection string |
| `PORT` | `3015` | HTTP listen port |
| `FINANCE_PORT` | `3015` | Port alias |
| `LOG_LEVEL` | `info` | Pino log level |
| `KAFKA_BROKERS` | `localhost:9092` | Comma-separated Kafka brokers |
| `APPROVALS_SERVICE_URL` | `http://localhost:3035` | Approvals service for JE thresholds |
| `AUTH_SERVICE_URL` | `http://localhost:3001` | Auth service for tenant config + permissions |
| `NOTIFICATION_SERVICE_URL` | `http://localhost:3011` | Notification service for alerts |
| `WORKFLOW_SERVICE_URL` | `http://localhost:3012` | Workflow triggers (expense reports) |
| `COPILOT_SERVICE_URL` | `http://copilot-service:3029` | AI copilot for cash flow forecasting |
| `CONFIG_SERVICE_URL` | `http://config-service:3026` | Settings persistence |
| `EXCHANGE_RATE_API_KEY` | — | API key for exchangerate-api.com |

---

## Authentication & Authorization

- **Tenant isolation**: Every query includes `WHERE tenant_id = $1` using the `x-tenant-id` header.
- **Permission guard**: `requirePermission` middleware from `@Opseron/shared` enforces RBAC:
  - `finance_invoices:write` — POST/PATCH on all non-internal routes
  - `finance_invoices:delete` — DELETE on all non-internal routes
  - `finance:post_journal` — POST `/journal-entries/:id/post`
- Internal routes (`/internal/*`) bypass the permission guard.

---

## Middleware Stack

Applied in `src/server.ts` (via `createServiceApp`), inherited by all mounted routes:

1. `pino-http` — HTTP request logging
2. `cors` — Cross-origin (credentials: true)
3. `express.json()` — JSON body parsing
4. `express.urlencoded({ extended: true })` — URL-encoded body parsing
5. OpenTelemetry observability router
6. `requestMetricsMiddleware` — Prometheus-style request metrics
7. Health check registration (DB via `createDatabaseHealthCheck`)
8. Permission guard (write/delete on state-changing methods)

---

## Local Development

```bash
# Install dependencies (from monorepo root)
pnpm install

# Run in dev mode with hot-reload
cd services/finance-svc
pnpm dev                  # tsx watch src/server.ts

# Or directly from the legacy service
cd services/finance-service
pnpm dev                  # tsx watch src/index.ts

# Type checking
pnpm typecheck

# Build
pnpm build                # esbuild via shared/build.mjs

# DB schema push (finance-service only)
cd services/finance-service
pnpm db:push
```

### Prerequisites

- PostgreSQL 16 with a database configured
- Kafka broker (optional — consumers skip if `KAFKA_BROKERS` is not set)
- Other services for full integration: auth-svc (:3001), notifications (:3011), workflow (:3012), approvals (:3035)

---

## Dependencies

### Production

| Package | Purpose |
|---------|---------|
| `@Opseron/shared` | Tracing, createService, observability, errorResponse, middleware, utils |
| `@Opseron/kafka-client` | Kafka producer/consumer wrapper |
| `@Opseron/schema-registry` | Schema registry for event validation |
| `express` ^5 | HTTP framework |
| `pg` ^8.20 | PostgreSQL driver |
| `drizzle-orm` ^0.45 | ORM with PostgreSQL dialect |
| `zod` ^3.25 + `drizzle-zod` | Schema validation |
| `pino` ^9 | Structured logging |
| `csv-parse` ^5 | CSV parsing for bank statements |
| OpenTelemetry suite | Distributed tracing |

### Dev

| Package | Purpose |
|---------|---------|
| `esbuild` ^0.27 | Bundler |
| `tsx` ^4.21 | TypeScript execution + watch mode |
| `typescript` ~5.9 | Type checking |
| `drizzle-kit` ^0.31 | DB migrations (`db:push`) |
| `pino-pretty` | Pretty-print logs in dev |

---

## Kafka Consumers

Three background consumers start when `KAFKA_BROKERS` is configured:

| Consumer | Topic | Group ID | Handles |
|----------|-------|----------|---------|
| Payments | `payments` | `finance-service-payments-group` | `payment.succeeded` → auto-create JE (debit bank, credit AR) |
| Invoices | `invoices` | `finance-service-invoices-group` | `commerce.invoice_created` → create AR invoice record |
| Payroll | `hr-events` | `finance-service-hr-events-group` | `payroll.finalized` → create salary expense + employer tax JEs |

All consumers use the `withDlqFallback` helper — events that fail 3 times are moved to the `kafka_dlq` table and can be replayed via the DLQ management endpoints.
