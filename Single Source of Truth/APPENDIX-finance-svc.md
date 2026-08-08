# Appendix — finance-svc (port 3007)

Mounts: `/api/finance`, `/api/payments`, `/api/payroll`, `/api/invoices`, `/api/procurement`, `/api/inventory`, `/api/material-costs` (mirror alias from operations-svc callers), `/api/internal/payments` + `/api/internal/agency-invoices`.

## `/api/finance`
### generalLedger (fin-sequenced, namespaced before sub-routers)
GET /journal-entries · GET /journal-entries/chart-of-accounts/import · GET /journal-entries/custom-fields
GET /journal-entries/:id · POST /journal-entries · PATCH /journal-entries/:id · DELETE /journal-entries/:id
GET /journal-entries/recurring · POST /journal-entries/:id/recurring/stop · POST /journal-entries/:id/approve|post|revert|close
POST /journal-entries/:id/audit-parity · GET /journal-entries/report/trial-balance · GET /journal-entries/report/ledger-summary
GET /journal-entries/report/gl-summary · GET /journal-entries/report/balance-sheet · GET /journal-entries/report/cash-flow
### budget
GET/POST /budgets · GET/PATCH/DELETE /budgets/:id
GET /budgets/analysis · POST /budgets/:id/revisions · PATCH /budgets/:id/revisions/:revisionId
POST /budgets/:id/approve · GET /budgets/:id/transactions · GET /budgets/categories · POST /budgets/check
### payables / receivables / expenses
payables: GET /payables/summary · GET /payables · GET /payables/:id · POST /payables · PATCH /payables/:id · DELETE /payables/:id
receivables: GET /receivables/summary · GET /receivables · GET /receivables/:id · POST /receivables
  PATCH /receivables/:id · DELETE /receivables/:id
expenses: GET /expenses · GET /expenses/monthly-trend · GET /expenses/stats · GET /expenses/:id · POST /expenses
  PATCH /expenses/:id · DELETE /expenses/:id · POST /expenses/:id/reimburse · POST /expenses/:id/approve · POST /expenses/:id/reject
### payment runs / approvals / dunning
POST /payments/run · GET /payments/runs · GET /payments/runs/:id · POST /payments/runs/:id/approve
POST /payments/runs/:id/execute · POST /payments/runs/:id/reject · GET /payments/runs/:id/output
GET /payments/runs/:id/output/:channel · POST /payments/runs/:id/retry
GET/POST /payments/approvals · GET /payments/approvals/:id · POST /payments/approvals/:id/approve|reject
GET /payments/summary · GET /payments/export
GET /dunning-runs · POST /dunning-runs · GET /dunning-runs/:id · POST /dunning-runs/:id/execute
GET /dunning-runs/:id/preview · POST /dunning-runs/:id/pause|resume|cancel
GET /dunning-rules · POST /dunning-rules · GET/PATCH/DELETE /dunning-rules/:id
### analytics (stats before :id)
GET /stats/total-revenue · GET /stats/expense · GET /stats/expenses-mtd · GET /stats/net-income · GET /stats/total-assets
GET /stats/total-liabilities · GET /stats/current-ratio · GET /stats/debt-to-equity · GET /stats/profit-margin
GET /stats/revenue-trend · GET /stats/expense-trend · GET /stats/cash-flow · GET /stats/geo-revenue · GET /stats/revenue-projection
GET /stats/financial-health · GET /stats/working-capital.trend · GET /stats/data-freshness · GET /stats/cash-flow-trend
GET /stats/pipeline-value · GET /stats/expense-by-category · GET /stats/cash-burn · GET /stats/runway
GET /reports/profit-loss · GET /reports/balance-sheet · GET /reports/cash-flow · GET /reports/internal/gl-parity
GET /analytics/balance-sheet · GET /analytics/trial-balance · GET /analytics/payment-status · GET /filter-options · GET /payments
### fixed assets
GET /fixed-assets · GET /fixed-assets/analytics/residual · GET /fixed-assets/analytics/recovery
GET /fixed-assets/analytics/investment · GET /fixed-assets/analytics/depreciation · GET /fixed-assets/:id
POST /fixed-assets · PATCH /fixed-assets/:id · DELETE /fixed-assets/:id · GET /fixed-assets/:id/depreciation-entries
POST /fixed-assets/:id/status · POST /fixed-assets/:id/reclassify · POST /fixed-assets/:id/impairment
### loan accounts / accounting periods
GET /loan-accounts · GET /loan-accounts/:id · POST /loan-accounts · PATCH /loan-accounts/:id · DELETE /loan-accounts/:id
GET /loan-accounts/:id/deposit-schedules · POST /loan-accounts/:id/deposit-schedule
GET /accounting-periods · POST /accounting-periods · GET/PATCH /accounting-periods/:id · POST /accounting-periods/:id/close
GET /accounting-periods/:id/custom-schedule
### analytic accounts / categories (mirrored "crm" aliases)
GET /analytic-accounts · GET /analytic-accounts/:id · POST /analytic-accounts · PATCH/DELETE /analytic-accounts/:id
GET/POST /analytic-categories · GET/PATCH/DELETE /analytic-categories/:id
GET /machines · GET /machines/:id · POST /machines · PATCH/DELETE /machines/:id
### controllers / branches / settings
GET /branches/:branchId/payroll · GET /branches/:branchId/financial-summary
GET /branches/:branchId/purchase-orders · GET /branches/:branchId/inventory
GET /branches/:branchId/loan-accounts · GET /branches/:branchId/gl-accounts
GET /settings · PATCH /settings

## `/api/payroll` (people-svc mirror; finance-svc treasury/gl integration)
GET /summary · GET /payroll-runs (list) · GET /runs/:id · POST /runs/:id/submit|approve|lock|unlock|void|reprocess
POST /runs/:id/process · POST /runs/:id/mark-paid · GET /payslips · GET /payslips/:id · GET /payslips/:id/pdf
GET /payroll-runs/:id/bank-file

## `/api/payments` (finance-svc treasury)
Treasury payment routes (stripe/POS/agency payments, mirrored CMS routes)
### /statistics + /:id scoped payments

## `/api/invoices` (finance-svc invoicing via vendored finance fee/internal)
Invoice CRUD + recurring + approval workflow + payment linking

## `/api/procurement`
### rfq / vendor / purchase-order / inventory (absorbed from procurement-service)
- rfqs: GET/POST /rfq · GET/PATCH/DELETE /rfq/:id · POST /rfq/:id/send|submit|award|close|reopen
  GET/POST /rfq/:id/proposals · PUT/DELETE /rfq/:id/proposals/:proposalId · POST /rfq/:id/award/:proposalId
- purchaseOrders: GET /stats · GET /purchase-orders · POST /purchase-orders · GET/PATCH/DELETE /purchase-orders/:id
  POST /purchase-orders/:id/approve|reject|send|receive|close · POST /purchase-orders/:id/line-items
  GET /purchase-orders/:id/tracking · GET /purchase-orders/export
- inventory: GET /inventory · GET /inventory/transfer-options · GET /inventory/:id · POST /inventory
  PATCH /inventory/:id · DELETE /inventory/:id · POST /inventory/:id/adjust|transfer|reserve|restock
  GET /lots/:id · GET /inventory/stats · GET /inventory/stock-levels · GET /inventory/slocage
  GET /warehouses · POST /warehouses · GET /warehouses/:id · PATCH/DELETE /warehouses/:id
  GET /stock-transfers · POST /stock-transfers · GET/PATCH/DELETE /stock-transfers/:id · POST /stock-transfers/:id/complet
  GET /inventory/stats-summary · GET /inventory/valuation · GET /inventory/movement/history · get /inventory/categories
  GET /inventory/lots · GET /inventory/serials · GET /inventory/batches · POST /inventory/categories
- vendors (vendor router / rfp): GET/POST /vendors · GET/PATCH/DELETE /vendors/:id · GET /vendors/:id/profiles
  GET/POST /vendors/:id/documents · GET/POST /rfps · GET /rfps/:id · PATCH/DELETE /rfps/:id · POST /rfps/:id/award
- material / consignment / deficiency notes: CRUD + status transitions

## `/api/internal/*` (finance consolidated consumers + internal helpers)
- **internal**: POST /internal/posts (GL posting) · /internal/cost-materials · /internal/material-costs (finance-svc copy kept for operations-svc mirror calls)
- **kafka**: src/kafka/index.ts consumer group (payments/payroll/invoices/work-orders/inventory) gated on KAFKA_BROKERS