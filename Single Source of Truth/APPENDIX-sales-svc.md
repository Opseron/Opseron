# Appendix — sales-svc (port 3003)

Every method+path below is served by `services/sales-svc` (authoritative mount table in `ENDPOINTS.md §2`).
`/api/quotes` mirrors `/api/quotations`; `/crm` mirrors `/api/crm`.
**Opportunity routes are canonical at `/api/leads/opportunities/*`** — the old `/api/opportunities`
lead-router alias was removed (2026-08-05); it served lead rows as "opportunities".

## `/api/leads` — src/routes/leads/leads.ts (opportunity routes under `/api/leads/opportunities/*`)
GET / · POST / · GET /search · POST /import · GET /conversions · GET /opportunities
GET /opportunities/kanban · GET /opportunities/forecast · GET /opportunities/forecast/analytics
GET /opportunities/forecast/prediction · POST /opportunities/forecast/freeze
GET /opportunities/forecast/history · GET /opportunities/forecast/history/:id
POST /opportunities/forecast/history/:id/approve · POST /opportunities/forecast/history/:id/reject
GET /opportunities/forecast-manager · GET /opportunities/win-loss · GET /opportunities/cycle-time
GET /opportunities/risk-summary · GET /opportunities/next-action/top · GET /opportunities/top-deal/stage
GET /opportunities/contacts/summary · GET /opportunities/team/summary · POST /opportunities
GET /opportunities/:id · PUT /opportunities/:id · PATCH /opportunities/:id · DELETE /opportunities/:id
GET /opportunities/:id/risk-score · GET /opportunities/:id/next-action · GET /opportunities/:id/contacts
POST /opportunities/:id/contacts · DELETE /opportunities/:id/contacts/:contactId
GET /opportunities/:id/team · POST /opportunities/:id/team · DELETE /opportunities/:id/team/:userId
PATCH /opportunities/:id/forecast-override
GET /pipeline/kanban · GET /forecast · PATCH /bulk · GET /pipeline/summary
GET /metrics/conversion-rate · GET /metrics/new-this-month · GET /score-distribution
GET /opportunities/:id/stage-history · POST /opportunities/:id/reopen · GET /stage-history
GET /duplicates · POST /merge · GET /export · GET /territories · POST /territories · DELETE /territories/:id
GET /activities/recent · GET /history/recent · GET /attachments/recent · GET /metrics/score-overview
GET /:id/score-history · POST /:id/score-history · GET /:id/history · GET /stats
POST /:id/archive · POST /:id/restore · POST /:id/enroll-nurture
GET /:id · PUT /:id · PATCH /:id · DELETE /:id · POST /:id/convert
GET /opportunities/:id/activities · POST /opportunities/:id/activities
GET /:id/activities · POST /:id/activities
GET /contacts/:contactId/opportunity-roles
GET /stats/by-source · GET /stats/by-status · GET /stats/score-distribution · GET /stats/qualified
GET /metrics/trend · GET /metrics/avg-response-time · GET /metrics/avg-await-size
GET /metrics/quota-attainment · GET /metrics/rep-performance · GET /metrics/win-loss-trend
GET /scoring-rules · POST /scoring-rules · PATCH /scoring-rules/:id · DELETE /scoring-rules/:id

## `/api/leads/assignment-rules` — src/routes/leads/assignmentRules.ts
GET / · POST / · POST /evaluate · PATCH /:id · DELETE /:id

## `/api/presales` — src/routes/presales/presales.ts
GET /metrics/win-rate · GET /metrics/stage-distribution · GET /assessments · GET /demos
GET / · POST / · GET /proposals · PUT /proposals/:proposalId/approve
GET /proposals/:proposalId/bom · POST /proposals/:proposalId/bom · DELETE /proposals/:proposalId/bom/:itemId
GET /:id/bom · POST /:id/bom · PATCH /:id/bom/:itemId · DELETE /:id/bom/:itemId
POST /:id/submit · POST /:id/approve · POST /:id/reject
GET /engagements · GET /engagements/kanban · POST /engagements · GET /engagements/:id · PATCH /engagements/:id
POST /engagements/:id/approve · GET /engagements/:id/linked-opportunity · GET /engagements/:id/linked-quotes
GET /engagements/:id/assessment · POST /engagements/:id/assessment
GET /engagements/:id/solution-design · POST /engagements/:id/solution-design
GET /engagements/:id/solution-components · POST /engagements/:id/solution-components
GET /engagements/:id/effort-estimates · POST /engagements/:id/effort-estimates
GET /engagements/:id/proposal-versions · POST /engagements/:id/proposal-versions
GET /engagements/:id/competitor-analysis · POST /engagements/:id/competitor-analysis
GET /engagements/:id/win-themes · POST /engagements/:id/win-themes
GET /engagements/:id/bom/cost · GET /engagements/:id/bom · POST /engagements/:id/bom · DELETE /engagements/:id/bom/:itemId
POST /engagements/:id/convert-to-quote · POST /engagements/:id/advance · POST /engagements/:id/lost
GET /rfps · GET /pocs · GET /se-workload
GET /stats · GET /stats/active-demos · GET /stats/avg-business-duration · GET /stats/win-rate-by-product
GET /stats/technical-win-rate · GET /stats/bom-value · GET /stats/by-stage · GET /stats/se-workload
GET /proposals/recent · GET /proposals/stats/sent
GET /stats/demo-to-opportunity-rate · GET /stats/demo-activity-trend · GET /stats/demo-pipeline
GET /stats/poc-success-rate · GET /demos/upcoming
GET /:id · PUT /:id · PATCH /:id · DELETE /:id · GET /:requestId/proposals · POST /:requestId/proposals

## `/api/vendors` — src/routes/vendors/vendors.ts
GET /:id/eventcards · POST /:id/scorecards · GET /products/search
GET /deal-registrations · POST /deal-registrations · PUT /deal-registrations/:id
GET /contracts · POST /contracts · PUT /contracts/:contractId · DELETE /contracts/:contractId
GET /contracts/products · GET /contracts/contacts
**GET /contracts/expiring-soon**  ← ADDED this wave
GET /evaluations · POST /evaluations · GET /evaluations/contacts · GET /evaluations/products
GET /evaluations/:id/scorecard
GET / · POST / · GET /search · GET /performance
GET /stats/active · GET /stats/avg-lead-time · GET /stats/on-time-delivery · GET /stats/quality-score
GET /stats/contracts-expiring · GET /stats/performance · GET /stats/spend-by-vendor
GET /stats/delivery-trend · GET /list · GET /invoices
GET /:id · PUT /:id · PATCH /:id · DELETE /:id
GET /:id/contacts · POST /:id/contacts · PATCH /:id/contacts/:contactId · DELETE /:id/contacts/:contactId
GET /:id/products · POST /:id/products · PATCH /:id/products/:productId · DELETE /:id/products/:productId
GET /:id/evaluations · POST /:id/evaluations · GET /:id/deal-registrations · POST /:id/deal-registrations
PATCH /:id/deal-registrations/:regId

## `/api/quotations` (+ `/api/quotes` mirror) — src/routes/quotations/
### root quot/quotations.ts
GET /metrics/win-rate · GET /metrics/average-value · GET /metrics/status-distribution
GET / · POST / · PUT /approvals/:approvalId/decide · PUT /quotations/approvals/:approvalId/decide (dup)
POST /:id/submit · POST /:id/approve · POST /:id/reject · POST /:id/send
POST /internal/check-expiry · POST /internal/check-expiry-reminders · POST /:id/convert-to-order
POST /:id/extend-expiry · PATCH /:id/extend-expiry · PATCH /:id/customer-response
GET /:id/pdf · GET /search · GET /expiring · **GET /recently-closed**  ← ADDED this wave
POST /:id/duplicate · POST /:id/configure
GET /discount-rules · POST /discount-rules · PATCH /discount-rules/:ruleId · DELETE /discount-rules/:ruleId
POST /:id/apply-discount · GET /approvals · GET /capq-rules · POST /cpq-rules
POST /:id/send-for-signature · POST /:id/esign/send · POST /sign/:token
GET /:id/versions · POST /:id/versions · POST /:id/versions/:versionId/restore · GET /:id/activity
GET /:id · PUT /:id/status · DELETE /:id · PATCH /:id
GET /:id/line-items · POST /:id/line-items · DELETE /:id/line-items/:lineItemId
POST /:id/items · PATCH /:id/items/:itemId · DELETE /:id/items/:itemId
POST /:id/approvals · GET /:id/approvals · POST /:id/calculate-tax · POST /:id/convert-currency
### /stats quot/stats.ts
GET /stats/open · /stats/sent-today · /stats/avg-value · /stats/by-stage · /stats/win-rate · /stats/value-trend · /stats/expiring-soon
### /currencies, /quote-templates, /analytics, /cpq-rules, /tax-rates, /search, /:id/comments, view tracking
GET /currencies
GET /quote-templates · POST /quote-templates · GET /quote-templates/:id · PATCH /quote-templates/:id · DELETE /quote-templates/:id · POST /quote-templates/:id/apply/:quoteId
GET /analytics/win-loss · GET /analytics/cycle-time · GET /analytics/discount · GET /analytics/conversion-rate
GET /cpq-rules/analytics · POST /cpq-rules/simulate · GET /cpq-rules/:id · PATCH /cpq-rules/:id · DELETE /cpq-rules/:id
GET /tax-rates · POST /tax-rates · GET /tax-rates/:id · PATCH /tax-rates/:id · DELETE /tax-rates/:id
GET /search
GET /:id/comments · POST /:id/comments · DELETE /:id/comments/:commentId
POST /:id/track-view · GET /:id/view-events

## `/api/crm` — src/routes/crm/
### /accounts
GET /accounts/duplicates · POST /accounts/merge · GET /accounts · POST /accounts
GET /accounts/:id · GET /accounts/pipeline/summary · GET /accounts/360/summary
POST /accounts/:id/compute-health · GET /accounts/:id/health-score · GET /accounts/:id/health-history
GET /accounts/:id/nps-history · GET /accounts/:id/children · POST /accounts/:id/parent
POST /accounts/bulk-delete · DELETE /accounts/:id/parent · GET /accounts/:id/hierarchy · GET /accounts/:id/360
DELETE /accounts/:id · PATCH /accounts/:id
GET /accounts/:id/team · POST /accounts/:id/team · DELETE /accounts/:id/team/:userId
GET /accounts/:id/contacts · GET /accounts/:id/metrics
### /activities · /activity-log · /ai-recommendations · /contacts · /csv-import · /deals
GET /activities/recent · GET /activities · GET /activities/overdue · GET /activities/:id
POST /activities · PATCH /activities/:id · PATCH /activities/:id/outcome · DELETE /activities/:id
GET /activity-log · POST /activity-log
POST /ai-recommendations/:id/ai-recommend · GET /ai-recommendations/:id/ai-recommendations
PATCH /ai-recommendations/:id/ai-recommendations/:recId/read
GET /contacts/duplicates · POST /contacts/merge · GET /contacts · POST /contacts
GET /contacts/:id · PATCH /contacts/:id · DELETE /contacts/:id · POST /contacts/:id/accounts · GET /contacts/:id/accounts
GET /contacts/:id/owner-history · GET /contacts/:id/gdpr-consent · PATCH /contacts/:id/gdpr-consent
GET /contacts/:id/opportunity-roles · GET /contacts/:id/engagement
POST /csv-import/customers · POST /csv-import/contacts
GET /deals/kanban · GET /deals/by-account · GET /deals · POST /deals · GET /deals/:id · PATCH /deals/:id
GET /deals/:id/risk-score · GET /deals/:id/next-action
### /email-signatures · /emails · /favorites · /internal · /leads · /lost-reasons
GET /email-signatures · GET /email-signatures/:id · POST /email-signatures · PATCH /email-signatures/:id · DELETE /email-signatures/:id
POST /emails · GET /emails/:id/tracking · GET /emails/:entityType/:entityId
GET /favorites · POST /favorites · DELETE /favorites/:id
POST /internal/convert · POST /internal/activities/check-due · POST /internal/accounts/recompute-health
POST /internal/playbooks/trigger · GET /internal/summary/opportunities
POST /internal/views/refresh/pipeline-value · POST /internal/opportunities/refresh-ai-recommendations
GET /leads · GET /leads/:id · POST /leads · PATCH /leads/:id
GET /lost-reasons · POST /lost-reasons · PATCH /lost-reasons/:id
### /meetings · /notes · /nps-surveys · /playbooks · /saved-views · /search · /segments
GET /meetings/availability · GET /meetings · POST /meetings · GET /meetings/:id
PATCH /meetings/:id · PATCH /meetings/:id/status · POST /meetings/:id/invite · DELETE /meetings/:id
GET /notes · POST /notes · PATCH /notes/:id · DELETE /notes/:id
POST /nps-surveys/send · POST /nps-surveys · POST /nps-surveys/:id/respond · GET /nps-surveys · GET /nps-surveys/summary
GET /playbooks · GET /playbooks/:id · POST /playbooks · PATCH /playbooks/:id · DELETE /playbooks/:id
GET /saved-views · POST /saved-views · PATCH /saved-views/:id · DELETE /saved-views/:id
GET /search
GET /segments · GET /segments/:id · POST /segments · PATCH /segments/:id · DELETE /segments/:id
### /tasks · /territories · /stats · /opportunities/top (NEW)
GET /tasks · POST /tasks · PATCH /tasks/:id · DELETE /tasks/:id
GET /territories · POST /territories · PATCH /territories/:id · DELETE /territories/:id · POST /territories/assign
GET /stats/revenue · GET /stats/closed-deals · GET /stats/pipeline · GET /stats/revenue-forecast
GET /stats/win-rate · GET /stats/deal-stages · GET /stats/lead-sources · GET /stats/revenue-trend
**GET /opportunities/top**  ← ADDED this wave

## `/api/marketing` — src/routes/marketing/
### root (vendored widgetStats) + settings + marketingRouter
GET /stats/win-rate · GET /stats/conversion-rate · GET /stats/funnel · GET /stats/campaign-roi
GET /stats/top-ads · GET /metrics/email · GET /leads/score-distribution · GET /ads/top-performing
GET /settings · PATCH /settings
GET /campaigns/:id/email-template · POST /campaigns/:id/email-template · POST /campaigns/:id/schedule
GET /automation · GET /automation/:id · DELETE /automation/:id · POST /automation · PATCH /automation/:id
POST /automation/:id/trigger · GET /campaigns/:id/analytics
### /campaigns
GET /campaigns · POST /campaigns · GET /campaigns/calendar · GET /campaigns/comparison · GET /campaigns/roi
GET /campaigns/membership-summary · GET /campaigns/activity · GET /campaigns/:id · PATCH /campaigns/:id
DELETE /campaigns/:id · POST /campaigns/:id/launch · POST /campaigns/:id/duplicate · GET /campaigns/:id/budget
PATCH /campaigns/:id/budget · GET /campaigns/:id/members · POST /campaigns/:id/members
POST /campaigns/:id/submit-for-approval · POST /campaigns/:id/approve · POST /campaigns/:id/reject
POST /campaigns/:id/members/:memberId/unsubscribe · POST /campaigns/:id/ab-test · GET /campaigns/:id/ab-test
POST /campaigns/:id/ab-test/pick-winner · GET /campaigns/:id/recipients · GET /campaigns/:id/children · GET /campaigns/:id/roi
### /search · /scoring-models · /scoring(+rules) · /internal · /email-templates · /email-events · /deliverability · /automation · /attribution · /stats
GET /search
GET /scoring-models · POST /scoring-models · PATCH /scoring-models/:id · DELETE /scoring-models/:id
GET /scoring-models/:id/rules · POST /scoring-models/:id/rules · PATCH /scoring-models/:id/rules/:ruleId
DELETE /scoring-models/:id/rules/:ruleId · GET /scoring-models/:id/analytics · POST /scoring-models/:id/simulate
GET /scoring · POST /scoring · POST /scoring/compute/:leadId · POST /scoring/compute
GET /scoring/:leadId/history · GET /scoring/:leadId
GET /internal/accounts/:accountId/engagement-stats · POST /internal/campaigns/process-send-queue
GET /internal/campaigns/:campaignId/send-progress · POST /internal/ab-tests/pick-winners
GET /email-templates · POST /email-templates · GET /email-templates/:id · PATCH /email-templates/:id
DELETE /email-templates/:id · POST /email-templates/:id/duplicate · GET /email-templates/:id/preview
POST /email-events · GET /email-events
GET /deliverability/stats · GET /deliverability/suppression-list · POST /deliverability/suppression-list
DELETE /deliverability/suppression-list/:email
GET /automation · GET /automation/:id/analytics · POST /automation/:id/pause · POST /automation/:id/resume · POST /automation/:id/enroll
GET /attribution/report · GET /attribution/campaign/:id
GET /stats/roas · GET /stats/cpa · GET /stats/ · GET /stats/leads · GET /stats/mql-sql-ratio
GET /stats/email · GET /stats/spend-vs-revenue · GET /stats/channels · GET /stats/lead-sources

## `/api/automation` & `/api/attribution` (server-level aliases of the marketing sub-routers)
GET /automation · GET /automation/:id/analytics · POST /automation/:id/pause|resume|enroll
GET /attribution/report · GET /attribution/campaign/:id

## `/api/commerce` — src/routes/commerce/
### root (vendored widgetStats) + settings + commerceRouter
GET /stats · GET /stats/revenue · GET /stats/orders-today · GET /stats/avg-order-value
GET /stats/revenue-by-channel · GET /stats/order-volume-trend · GET /stats/product-category-mix
GET /settings · PATCH /settings
GET /checkout-sessions · POST /checkout-sessions · POST /checkout-sessions/:id/complete
GET /subscriptions · POST /subscriptions · POST /subscriptions/:id/upgrade
GET /subscriptions/changes · GET /subscriptions/renewals-due
GET /revenue-recognition/schedules · POST /revenue-recognition/schedules
POST /usage-events · GET /usage-events · POST /billing/close-cycle
GET /metrics/mrr · GET /metrics/arr · GET /metrics/churn · GET /metrics/revenue-by-product
### /orders · /search · /return-orders · /contracts · /invoices · /internal-stats · /internal · /stats
GET /orders · GET /orders/export · POST /orders · POST /orders/:id/confirm · POST /orders/:id/cancel · PATCH /orders/:id
GET /search
GET /return-orders · GET /return-orders/:id · POST /return-orders · PATCH /return-orders/:id
DELETE /return-orders/:id · POST /return-orders/:id/receive
GET /contracts · POST /contracts · POST /contracts/:id/renew · PATCH /contracts/:id
GET /contracts/internal/expiring · POST /contracts/internal/contracts/check-renewals
POST /contracts/internal/billing-schedules/process
GET /invoices · POST /invoices · POST /invoices/:id/pay · POST /invoices/:id/credit-notes
GET /internal-stats/stats/revenue · GET /internal-stats/stats/cashflow · GET /internal-stats/stats/accounts-receivable
POST /internal/orders · GET /internal/invoices/:id/tenant · GET /internal/accounts/:accountId/contract-stats
GET /internal/stats/revenue · GET /internal/stats/cashflow · GET /internal/stats/accounts-receivable
GET /stats/gmv · GET /stats/aov · GET /stats/trend · GET /stats/top-products · GET /stats/cart-abandonment · GET /stats/return-rate

## `/api/catalog` — src/routes/catalog/
### root (vendored widgetStats)
GET /stats · GET /stats/low-stock · GET /stats/categories · GET /stats/avg-rating
GET /stats/products-by-category · GET /stats/listing-status · GET /stats/price-range · GET /stats/by-status
GET /products/stats · GET /products/recently-updated · GET /skus/stats · GET /pricing-tiers/stats · GET /events
### /categories · /products · /skus · /variants · /pricing-tiers · /pricing-history · /volume-pricing · /bulk-import · /bulk-export · /bundles · /search · /stats · /internal
GET /categories · GET /categories/:id · POST /categories · PATCH /categories/:id · DELETE /categories/:id
GET /products · POST /products · GET /products/out-of-stock · GET /products/low-stock · GET /products/top-rated
PATCH /products/:id · DELETE /products/:id
GET /skus · GET /skus/:id · POST /skus/internal/sku-metadata · POST /skus · GET /skus/:id/status · POST /skus/:id/deactivate
GET /variants · POST /variants · PUT /variants/:variantId · DELETE /variants/:variantId
GET /pricing-tiers · POST /pricing-tiers · PATCH /pricing-tiers/:id
GET /pricing-history/skus/:id/pricing-history · GET /pricing-history/products/:id/pricing-history
GET /volume-pricing · POST /volume-pricing · DELETE /volume-pricing/:id
POST /bulk-import
GET /bulk-export
GET /bundles · POST /bundles · GET /bundles/:id · PATCH /bundles/:id · DELETE /bundles/:id
POST /bundles/:id/components · DELETE /bundles/:id/components/:componentId
GET /search
GET /stats/new-this-month · GET /stats/total-products · GET /stats/active-listings · GET /stats/out-of-stock · GET /stats/by-category
POST /internal/sku-metadata

## Internal / aliases
- `/internal/stats/win-rate` · `/internal/events/dlq` GET/POST replay/DELETE (quotations DLQ, internal gate)
- Dead/unwired files (not mounted): `routes/vendors/search.ts`, `routes/presales/search.ts`,
  `routes/leads/dlq.ts`, `routes/marketing/dlq.ts`, `routes/commerce/dlq.ts`, `routes/leads/internalStats.ts`.