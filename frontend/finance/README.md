# @Opseron/frontend-finance

Finance microfrontend for the Opseron ERP platform. Provides double-entry accounting, general ledger, accounts payable/receivable, financial reporting, fixed assets, bank reconciliation, budgeting, tax configuration, exchange rate management, expense reports, dunning/collections, and an audit trail.

---

## Tech Stack

| Layer         | Technology                                                          |
|---------------|---------------------------------------------------------------------|
| Framework     | React 18.3                                                          |
| Language      | TypeScript 5.6                                                      |
| Build         | Vite 5.4                                                            |
| Routing       | react-router-dom v6 (lazy-loaded routes)                            |
| Data Fetching | @tanstack/react-query v5 (queries, mutations, optimistic updates)   |
| i18n          | react-i18next (shared `@shared/src/i18n`)                           |
| API Client    | `@workspace/api-client-react` (workspace monorepo package)          |
| HTTP          | Axios (shared `@shared/lib/apiClient`)                              |
| Icons         | lucide-react                                                        |
| Dates         | date-fns                                                            |
| Notifications | sonner                                                              |

---

## Architecture Overview

The finance microfrontend runs inside the Opseron **shell** application. It:

- **Registers its navigation** via `useRegisterModuleNav("finance", ...)` — 17 sidebar tabs appear in the shell's navigation.
- **Registers commands** in `commands.ts` — exposes 10 finance commands to the shell's **Command Palette** (`Ctrl+K`).
- **Registers dashboard widgets** via two mechanisms:
  - **Legacy**: `widgets/index.ts` — manually registered with an in-memory `WidgetRegistryLike` (6 widgets: monthly revenue, AP/AR outstanding, budget variance, cash position, expense breakdown, net revenue).
  - **Decision-engine**: `widgets.ts` — uses `registerModuleWidgets` from the shell with 4 insight widgets (revenue health, cash risk, receivables risk, budget control) and 7 visual widgets (area chart, donut, bar chart, gauge, progress list, KPI cards).
- **Uses lazy loading** — every page is loaded via `React.lazy()` and wrapped in `<React.Suspense>`.
- **Shares UI Kit components** from `@shared/*` (DataTable, ListPageLayout, ModuleDashboard, SidePanel, etc.).
- **Query Client** is created locally with `staleTime: 30_000` and `retry: 1`.

---

## Folder Structure

```
frontend/finance/
├── dist/                            # Build output
├── node_modules/
├── src/
│   ├── pages/                       # Route page components (18 pages)
│   │   ├── AccountsList.tsx
│   │   ├── AccountsPayable.tsx
│   │   ├── AccountsReceivable.tsx
│   │   ├── AnalyticAccounts.tsx
│   │   ├── AuditLog.tsx
│   │   ├── BankReconciliation.tsx
│   │   ├── Budgets.tsx
│   │   ├── Dashboard.tsx
│   │   ├── Dunning.tsx
│   │   ├── ExchangeRates.tsx
│   │   ├── ExpenseReports.tsx
│   │   ├── FinancialReports.tsx
│   │   ├── FixedAssets.tsx
│   │   ├── GeneralLedger.tsx
│   │   ├── InvoiceDetail.tsx
│   │   ├── JournalEntriesList.tsx
│   │   ├── Payments.tsx
│   │   ├── RecurringEntries.tsx
│   │   └── TaxConfiguration.tsx
│   ├── widgets/                     # Dashboard widget components (13 files)
│   │   ├── index.ts                 # Legacy widget registration
│   │   ├── AccountsReceivableAgingWidget.tsx
│   │   ├── APOutstandingWidget.tsx
│   │   ├── AROutstandingWidget.tsx
│   │   ├── BudgetVarianceWidget.tsx
│   │   ├── BudgetVsActualsWidget.tsx
│   │   ├── CashPositionWidget.tsx
│   │   ├── ExpenseBreakdownWidget.tsx
│   │   ├── ExpenseCategoriesWidget.tsx
│   │   ├── MonthlyRevenueWidget.tsx
│   │   ├── NetIncomeTrendWidget.tsx
│   │   ├── NetIncomeWidget.tsx
│   │   ├── RevenueByRegionWidget.tsx
│   │   └── TopOverdueInvoicesWidget.tsx
│   ├── App.tsx                      # Root component: routes, providers, keyboard shortcuts
│   ├── commands.ts                  # Command palette registrations
│   ├── index.css                    # Module-specific CSS (minimal)
│   ├── main.tsx                     # Entry point (BrowserRouter + styles)
│   └── widgets.ts                   # Decision-engine widget definitions (shell-based)
├── index.html                       # HTML entry
├── nginx.conf                       # Nginx config for SPA fallback
├── package.json
├── tsconfig.json
├── tsconfig.node.json
└── vite.config.ts                   # Vite config with proxy, aliases
```

---

## Routes / Pages

All routes are prefixed under `/finance` and rendered via `<App />` inside a `<QueryClientProvider>`.

### Dashboard

| Path | Component | Description |
|------|-----------|-------------|
| `/finance` | `Dashboard` | Finance Overview dashboard with 5 KPI cards (Revenue, OPEX, Gross Margin, Cash on Hand, Current Ratio), 2 quick actions, and 6 widget panels (Revenue by Region, Net Income Trend, Expense Categories, Top Overdue Invoices, Budget vs Actuals, AR Aging). |

### General Ledger & Journals

| Path | Component | Description |
|------|-----------|-------------|
| `/finance/ledger` | `GeneralLedger` | Three sections: Chart of Accounts (list + create), Journal Entries (list + create with debit/credit balancing), Fiscal Periods (list + add current + lock). |
| `/finance/journal-entries` | `JournalEntriesList` | Paginated journal entry list with search, status/year/month filters, inline line-item expand, create form, post/void actions. |

### Chart of Accounts

| Path | Component | Description |
|------|-----------|-------------|
| `/finance/accounts` | `AccountsList` | Hierarchical tree view of GL accounts, stats (totals by type), type/status filters, search, create/edit/deactivate, detail panel with recent journal lines. |
| `/finance/analytic-accounts` | `AnalyticAccounts` | Cost centers, profit centers, and project accounts. Tree view, create/edit/delete, P&L summary tab, account report detail panel. |

### Accounts Payable & Receivable

| Path | Component | Description |
|------|-----------|-------------|
| `/finance/payable` | `AccountsPayable` | Vendor invoices list + create, approve/pay actions, payment modal. Expense reports sub-section (list + create). |
| `/finance/receivable` | `AccountsReceivable` | Customer invoices list + create, pay/credit actions, aging summary (5-bucket overview). |
| `/finance/receivable/new` | Redirect → `/finance/receivable?new=1` | Opens the new invoice form via query param. |

### Invoice Detail (Nested Routes)

| Path | Component | Description |
|------|-----------|-------------|
| `/finance/invoices/:id` | `InvoiceDetail` | Detail shell with tabs. Uses `RecordDetailShell`, `useCollabStream`, `useOptimisticSave`, `ConflictResolutionModal`. |
| `/finance/invoices/:id/overview` | `InvoiceOverviewTab` | Line items table, totals, sidebar with invoice metadata. |
| `/finance/invoices/:id/payments` | `InvoicePaymentsTab` | Related payment records list. |
| `/finance/invoices/:id/journal` | `InvoiceJournalTab` | Related journal entries table. |
| `/finance/invoices/:id/activity` | `InvoiceActivityTab` | Activity timeline via `ActivityTimeline`. |

### Payments

| Path | Component | Description |
|------|-----------|-------------|
| `/finance/payments` | `Payments` | Payment register with inbound/outbound filter, create form with invoice allocations, detail modal. |

### Dunning / Collections

| Path | Component | Description |
|------|-----------|-------------|
| `/finance/dunning` | `Dunning` | Two tabs: Overdue Invoices (summary + list) and Dunning Runs. Trigger dunning run, mark sent, resolve. |

### Bank & Reconciliation

| Path | Component | Description |
|------|-----------|-------------|
| `/finance/bank-reconciliation` | `BankReconciliation` | Bank accounts list + create. Interactive reconciliation workspace with drag-and-drop matching, CSV import, auto-suggestions, match confirmation. |

### Recurring Entries

| Path | Component | Description |
|------|-----------|-------------|
| `/finance/recurring-entries` | `RecurringEntries` | Automated recurring journal entries. Create/edit form with frequency (monthly/quarterly/yearly), day-of-month, journal lines editor, schedule preview (next 12 dates), manual execute. |

### Budgets

| Path | Component | Description |
|------|-----------|-------------|
| `/finance/budgets` | `Budgets` | Budget list with create/edit/delete, inline detail panel with variance report (planned vs actual) and budget lines (add/delete lines). |

### Expense Reports

| Path | Component | Description |
|------|-----------|-------------|
| `/finance/expense-reports` | `ExpenseReports` | Expense report list with status filter (draft/pending/approved/rejected), stats, create form with line items, submit/approve/reject actions, reject modal. |
| `/finance/expense-reports/new` | Redirect → `/finance/expense-reports?new=1` | Opens the new expense report form. |

### Fixed Assets

| Path | Component | Description |
|------|-----------|-------------|
| `/finance/fixed-assets` | `FixedAssets` | Asset register with create form, run-depreciation panel, depreciation run history, schedule modal. |

### Reports

| Path | Component | Description |
|------|-----------|-------------|
| `/finance/reports` | `FinancialReports` | 6 report tabs: Balance Sheet (with drill-down side panel), Trial Balance, P&L, Income Statement (French chart format), Cash Flow, VAT Return. CSV export on most tabs. |

### Configuration

| Path | Component | Description |
|------|-----------|-------------|
| `/finance/tax-configuration` | `TaxConfiguration` | Tax rates (CRUD with rate preview) and fiscal positions (list + create/delete). |
| `/finance/exchange-rates` | `ExchangeRates` | Exchange rates list with manual add, fetch live rates (API-backed), filter by currency pair, SVG line chart of rate history. |
| `/finance/audit-log` | `AuditLog` | Audit trail with entity type filter, date range, expandable change detail JSON viewer. |

---

## Components

### Page Components (exported as default)

All pages are exported as `default` from their respective files in `src/pages/`. They are lazy-loaded in `App.tsx`.

### Widget Components (src/widgets/)

| Component | Props | Description |
|-----------|-------|-------------|
| `MonthlyRevenueWidget` | `{ data, isLoading, error }` | Horizontal bar chart of monthly revenue. |
| `APOutstandingWidget` | `{ data, isLoading, error }` | KPI card showing AP outstanding total + invoice count. |
| `AROutstandingWidget` | `{ data, isLoading, error }` | KPI card showing AR outstanding total + invoice count. |
| `BudgetVarianceWidget` | `{ data, isLoading, error }` | Dual bar comparison of budget vs actual amounts. |
| `CashPositionWidget` | `{ data, isLoading, error }` | KPI card showing net cash flow with inflows/outflows breakdown. |
| `ExpenseBreakdownWidget` | `{ data, isLoading, error }` | Bullet list of expense categories with percentages. |
| `NetIncomeWidget` | `{ data, isLoading, error }` | KPI card showing YTD net revenue with month-over-month trend. |
| `NetIncomeTrendWidget` | `{ data, isLoading, error }` | SVG line chart of net income trend with optional projection. |
| `ExpenseCategoriesWidget` | `{ data, isLoading, error }` | SVG donut chart of expense categories with legend. |
| `TopOverdueInvoicesWidget` | `{ data, isLoading, error, onCreateInvoice?, onViewAll? }` | Table of top overdue invoices with days-badge, create/view buttons. |
| `BudgetVsActualsWidget` | `{ data, isLoading, error, onRunReport? }` | Table comparing planned vs actual spending by department with level badges. |
| `AccountsReceivableAgingWidget` | `{ data, isLoading, error }` | Table of AR items with days-overdue coloring and total outstanding footer. |
| `RevenueByRegionWidget` | `{ data, isLoading, error }` | Stacked bar chart of revenue by region (NA/EMEA/APAC/LATAM segments). |

### Internal Sub-components (not exported)

These exist within page modules:

| Component | Location | Props | Description |
|-----------|----------|-------|-------------|
| `AccountForm` | `AccountsList.tsx` | `{ initial?, accounts, onSave, onCancel, isPending }` | Create/edit GL account form. |
| `AccountDetailPanel` | `AccountsList.tsx` | `{ accountId, onClose }` | Account detail with running balance + recent journal lines. |
| `ChartOfAccounts` | `GeneralLedger.tsx` | (none) | GL account list with create form. |
| `JournalEntries` | `GeneralLedger.tsx` | (none) | Journal entry list with inline create form + balance indicator. |
| `FiscalPeriods` | `GeneralLedger.tsx` | (none) | Fiscal period list, add current period, lock action. |
| `VendorInvoices` | `AccountsPayable.tsx` | (none) | Vendor invoices list with filters, create, approve, pay actions. |
| `ExpenseReports` (sub) | `AccountsPayable.tsx` | (none) | Expense reports sub-section within AP. |
| `CustomerInvoices` | `AccountsReceivable.tsx` | (none) | Customer invoices list with create, pay, credit note actions. |
| `AgingSummary` | `AccountsReceivable.tsx` | `{ invoices }` | 5-bucket aging summary stat cards. |
| `BSSection` | `FinancialReports.tsx` | `{ title, rows, total, onRowClick? }` | Balance sheet section (assets/liabilities/equity). |
| `BalanceSheetTab` | `FinancialReports.tsx` | (none) | Balance sheet with drill-down. |
| `PnLTab` | `FinancialReports.tsx` | (none) | P&L monthly revenue table. |
| `TrialBalanceTab` | `FinancialReports.tsx` | (none) | Trial balance table with balance check. |
| `CashFlowTab` | `FinancialReports.tsx` | (none) | Cash flow summary + detail entries. |
| `VatReturnTab` | `FinancialReports.tsx` | (none) | VAT return XML download. |
| `IncomeStatementTab` | `FinancialReports.tsx` | (none) | Income statement in French format. |
| `ISSection` | `FinancialReports.tsx` | `{ title, rows }` | Income statement section. |
| `ScheduleModal` | `FixedAssets.tsx` | `{ asset, onClose }` | Depreciation schedule modal. |
| `ReconciliationWorkspace` | `BankReconciliation.tsx` | `{ account, onClose }` | Full reconciliation workspace with drag-and-drop, CSV import, suggestions. |
| `TaxRateForm` | `TaxConfiguration.tsx` | `{ initial?, onSave, onCancel, isPending }` | Tax rate create/edit form. |
| `FiscalPositionForm` | `TaxConfiguration.tsx` | `{ onSave, onCancel, isPending }` | Fiscal position create form. |
| `RateHistoryChart` | `ExchangeRates.tsx` | `{ rates, fromCurrency, toCurrency }` | SVG line chart of exchange rate history. |
| `AddRateForm` | `ExchangeRates.tsx` | `{ onSave, onCancel, isPending }` | Manual exchange rate add form. |
| `FetchLiveRatesForm` | `ExchangeRates.tsx` | `{ onFetch, isPending }` | Fetch live rates form. |
| `AccountForm` (analytic) | `AnalyticAccounts.tsx` | `{ initial?, accounts, onSave, onCancel, isPending }` | Analytic account create/edit form. |
| `ProfitLossTable` | `AnalyticAccounts.tsx` | `{ rows }` | P&L summary table for analytic accounts. |
| `AccountDetailPanel` (analytic) | `AnalyticAccounts.tsx` | `{ accountId, onClose }` | Analytic account report with debits/credits/net. |
| `BudgetForm` | `Budgets.tsx` | `{ initial?, onSave, onCancel, isPending }` | Budget create/edit form. |
| `AddLineForm` | `Budgets.tsx` | `{ budgetId, onSaved, onCancel }` | Add budget line form. |
| `VarianceTable` | `Budgets.tsx` | `{ lines, accountMap? }` | Budget variance table with overrun highlighting. |
| `BudgetDetailPanel` | `Budgets.tsx` | `{ budgetId, onClose }` | Budget detail with variance report + budget lines tabs. |
| `JournalLinesEditor` | `RecurringEntries.tsx` | `{ lines, onChange }` | Multi-line journal entry editor for recurring entries. |
| `SchedulePreview` | `RecurringEntries.tsx` | `{ entryId }` | Upcoming schedule dates as badges. |
| `RecurringEntryForm` | `RecurringEntries.tsx` | `{ initial?, onSave, onCancel, isPending }` | Recurring entry create/edit form. |
| `CreateReportForm` | `ExpenseReports.tsx` | `{ onSuccess, onCancel }` | Expense report create form with line items. |
| `RejectModal` | `ExpenseReports.tsx` | `{ reportId, onClose, onSuccess }` | Rejection reason modal. |
| `NewEntryForm` | `JournalEntriesList.tsx` | `{ accounts, onSave, onCancel, isPending }` | Journal entry create form. |
| `EntryLinesPanel` | `JournalEntriesList.tsx` | `{ entry, onClose }` | Expandable journal entry line items detail. |
| `PaymentDetail` | `Payments.tsx` | `{ id, onClose }` | Payment detail modal with allocations. |
| `CreatePaymentForm` | `Payments.tsx` | `{ onClose, onCreated }` | Payment record form with allocations. |
| `StatusBadge` | `BankReconciliation.tsx` | `{ isReconciled }` | Badge for reconciled/unmatched status. |

### Shared Components Used

| Component | Source | Usage |
|-----------|--------|-------|
| `ModuleDashboard` | `@shared/components/ModuleDashboard` | Dashboard layout (KPIs, quick actions, widget grid) |
| `DataTable` | `@shared/components/data/DataTable` | Tabular data across almost all pages |
| `ListPageLayout` | `@shared/components/ListPageLayout` | Standard list page layout wrapper |
| `SidePanel` | `@shared/components/SidePanel` | Drill-down side panel in Financial Reports |
| `RecordDetailShell` | `@shared/components/RecordDetailShell` | Invoice detail shell |
| `ActivityTimeline` | `@shared/components/ActivityTimeline` | Invoice activity timeline |
| `RelatedRecordList` | `@shared/components/RelatedRecordList` | Invoice payments list |
| `QueryStaleBanner` | `@shared/components/QueryStaleBanner` | Stale data indicator |
| `ConflictResolutionModal` | `@shared/components/ConflictResolutionModal` | Optimistic save conflict UI |
| `KeyboardShortcutsPanel` | `@shared/components/KeyboardShortcutsPanel` | Keyboard shortcuts help |

---

## Contexts / Providers

This microfrontend does **not** define custom contexts. It consumes providers and hooks from the shared shell:

| Provider | Source | Description |
|----------|--------|-------------|
| `QueryClientProvider` | `@tanstack/react-query` | Created locally in `App.tsx` with `staleTime: 30000`, wraps all routes |
| `BrowserRouter` | `react-router-dom` | Set up in `main.tsx` |

The shell provides its own providers (per `AGENTS.md` context): `CommandRegistryContext`, `WorkspaceContext`, `AIInteractionContext`, `RelationshipRegistryContext`, `WorkspacePersistenceContext`, etc. — the finance module does not instantiate these but can consume them via hooks.

---

## Hooks

This microfrontend does **not** define custom hooks. It uses hooks from shared libraries:

| Hook | Source | Used In |
|------|--------|---------|
| `useRegisterModuleNav` | `@shared/hooks/useRegisterModuleNav` | `App.tsx` — registers 17 nav items |
| `useKeyboardShortcutsPanel` | `@shared/components/KeyboardShortcutsPanel` | `App.tsx` — keyboard shortcut panel state |
| `useCollabStream` | `@shared/hooks/useCollabStream` | `InvoiceDetail.tsx` — real-time collaboration |
| `useOptimisticSave` | `@shared/hooks/useOptimisticSave` | `InvoiceDetail.tsx` — optimistic conflict resolution |
| `useTranslation` | `react-i18next` | Almost every component |
| `useQuery`, `useQueries` | `@tanstack/react-query` | Data fetching across all pages |
| `useMutation` | `@tanstack/react-query` | Create/update/delete operations |
| `useQueryClient` | `@tanstack/react-query` | Cache invalidation |
| `useNavigate`, `useParams`, `useSearchParams` | `react-router-dom` | Routing |

APIs from `@workspace/api-client-react`:

- `useListFinanceAccounts`, `useListVendorInvoices`, `useListCustomerInvoices`, `useListBankAccounts`, `useListFixedAssets`, `useListTaxRates`, `useListFiscalPositions`, `useListFiscalPeriods`, `useListBudgets`, `useListRecurringEntries`, `useListAnalyticAccounts`, `useListCrmAccounts`, `useListVendors`, `useListExpenseReports`
- `useCreateFinanceAccount`, `useCreateVendorInvoice`, `useCreateCustomerInvoice`, `useCreateBankAccount`, `useCreateFixedAsset`, `useCreateTaxRate`, `useCreateFiscalPeriod`, `useCreateBudget`, `useCreateBudgetLine`, `useCreateRecurringEntry`, `useCreateAnalyticAccount`, `useCreateExpenseReport`, `useCreateJournalEntry`, `useCreateCreditNote`
- `useUpdateTaxRate`, `useUpdateBudget`, `useUpdateRecurringEntry`, `useUpdateAnalyticAccount`
- `useDeleteTaxRate`, `useDeleteFiscalPosition`, `useDeleteBudget`, `useDeleteBudgetLine`, `useDeleteRecurringEntry`, `useDeleteAnalyticAccount`
- `useApproveVendorInvoice`, `useRecordVendorPayment`, `useRecordCustomerPayment`, `useRecordFinancePayment`
- `useRunDepreciationForPeriod`, `useListDepreciationHistory`, `useGetFixedAssetSchedule`
- `useGetBudget`, `useGetBudgetVariance`, `useGetRecurringEntrySchedule`
- `useFinancePayments`, `useFinanceDunning`, `useFinanceInvoice`, `useFinanceInvoicePayments`, `useFinanceInvoiceJournal`, `useFinanceInvoiceTimeline`
- `customFetch` — raw fetch wrapper

---

## State Management

This module uses **TanStack Query (React Query)** as its primary state management strategy:

- **Server state**: All API data is fetched via `useQuery` / `useQueries` with automatic caching, background refetching, and stale management.
- **Mutations**: All creates, updates, deletes use `useMutation` with explicit `onSuccess` callbacks that call `queryClient.invalidateQueries()`.
- **Local UI state**: Managed via `useState` within individual page components (form values, filter selections, expanded panels, modal visibility).
- **No global state library** (no Redux, Zustand, or Context for business data).
- **Optimistic updates**: Used for invoice detail editing via `useOptimisticSave` with `ConflictResolutionModal` for conflict handling.
- **Real-time collaboration**: `useCollabStream` on invoice detail for live updates from other users.

---

## Styling Approach

- **CSS Custom Properties**: Uses `--op-*` design tokens defined in the shared UI Kit (colors, spacing, shadows, chart colors, badges).
- **Shared Stylesheets**: Imports `global.css`, `components.css`, and `utilities.css` from `@shared/styles`.
- **Module-Specific CSS**: Minimal — `src/index.css` contains only a comment placeholder.
- **Inline Styles**: Heavily used for dynamic/props-driven styling (progress bar widths, conditional colors, layout calculations for charts). This is an acknowledged pattern per AGENTS.md.
- **UI Kit Classes**: Uses `op-btn`, `op-btn--primary/ghost/sm/xs`, `op-section-card`, `op-stat-card`, `op-badge`, `op-input`, `op-select`, `op-form-group`, `op-form-grid`, `op-data-table`, `op-page`, `op-page-header`, `op-page-title`, `op-page-subtitle`, `op-spinner`, `op-filter-bar`, `op-section__header/title`, `op-alert`, `op-overlay`, `op-empty-state`, `op-grid--*`, `module-nav-slot`, `module-nav-slot__tab`.
- **No CSS-in-JS** or CSS modules.

---

## Configuration

### Vite Config (`vite.config.ts`)
- **Plugin**: `@vitejs/plugin-react`
- **Aliases**: `@shared` → `../shared`, `@` → `./src`, `@workspace/api-client-react` → `../../lib/api-client-react/src/index.ts`
- **Dedupe**: React, react-dom, react-router-dom, @tanstack/react-query, i18next, react-i18next
- **Proxy**: `/api` → `http://localhost:3000` with `changeOrigin: true`

### TypeScript (`tsconfig.json`)
- Target: ES2020, JSX: react-jsx, Module: ESNext, Strict: true
- Path aliases mirror Vite config

### Nginx (`nginx.conf`)
- SPA fallback: all routes serve `index.html`

### Environment
- Dev server port: **5180**
- Requires a running backend at port 3000 (or via proxy)
- Exchange rate live fetch requires `EXCHANGE_RATE_API_KEY` on the backend

---

## How to Run Locally & Build

```bash
# Install dependencies
npm install

# Start dev server (port 5180)
npm run dev

# TypeScript check + production build
npm run build

# Preview production build (port 5180)
npm run preview
```

Prerequisites:
- Node.js >= 18
- The backend service must be running (or use the Vite proxy to `localhost:3000`)
- The Opseron shell application must be available for full navigation context

---

## Dependencies

### Production
| Package | Version |
|---------|---------|
| react | ^18.3.1 |
| react-dom | ^18.3.1 |
| react-router-dom | ^6.27.0 |
| react-i18next | catalog:* |
| @tanstack/react-query | catalog:* |
| @workspace/api-client-react | workspace:* |
| axios | catalog:* |
| sonner | catalog:* |
| date-fns | catalog:* |
| lucide-react | catalog:* |

### Dev
| Package | Version |
|---------|---------|
| @types/react | ^18.3.12 |
| @types/react-dom | ^18.3.1 |
| @vitejs/plugin-react | ^4.3.3 |
| typescript | ^5.6.3 |
| vite | ^5.4.10 |

---

## Keyboard Shortcuts

Registered in `App.tsx` via `KeyboardShortcutsPanel`:

| Shortcut | Action |
|----------|--------|
| `N` | New Journal Entry |
| `Ctrl+K` | Open Command Palette |
| `?` | Show Keyboard Shortcuts |
| `G` then `L` | Go to General Ledger |
| `G` then `R` | Go to Financial Reports |
| `G` then `P` | Go to Accounts Payable |
| `G` then `A` | Go to Accounts Receivable |
| `G` then `B` | Go to Bank Reconciliation |
| `G` then `T` | Go to Tax Configuration |
| `/` | Focus search |
