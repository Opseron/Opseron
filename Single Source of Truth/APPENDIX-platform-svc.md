# Appendix — platform-svc (port 3009)

Mounts: `/api/knowledge`, `/api/files`, `/api/reports`, `/api/reports/internal`, `/api/developer`,
`/api/integrations`, `/api/compliance`, `/api/config`, `/api/copilot`, `/api/jobs`, `/api/tenants`,
`/api/relationships`, `/api/dynamic-objects`, `/api/import`, `/api/lifecycle`.

## `/api/compliance` — src/routes/compliance/
### mounts
/dsar · /dsar-requests · /erasure-requests · /consent-records · /risk-assessments · /checklists · /audit-log · /internal
### direct
GET /stats · GET /stats/issues · /stats/audits · /stats/risk · /stats/open-findings · /stats/overdue-controls
GET /stats/compliance-score · /stats/audits-this-quarter · /stats/risk-exposure · /stats/findings-by-severity
GET /stats/control-status · /stats/score-trend · GET /findings · GET /controls/overdue · GET /stats/score
GET /audits/this-quarter · GET /findings/by-severity · GET /controls/by-status · GET /audits/upcoming · GET /controls/owners
### vendored (dsar/erasure/consent/risk-assessments/checklists/audit-log)
GET/POST /dsar · GET /dsar/:id/service-responses · GET /dsar/:id/download · GET /dsar/:id
PATCH /dsar/:id/status
POST/GET /erasure-requests · GET /erasure-requests/:id/service-responses · PATCH/DELETE/GET /erasure-requests/:id
GET/POST /consent-records · DELETE /consent-records/:id
GET/POST /risk-assessments · GET/PATCH/DELETE/PUT /risk-assessments/:id
GET/POST /checklists · GET /checklists/:id · POST /checklists/:id/items · PATCH /checklists/:id/items/:itemId · DELETE /checklists/:id
GET /audit-log · GET /audit-log/export
POST /internal/register-service

## `/api/config` — src/routes/config/ (absorbed from config-service, ADR-001)
/ (approvalsRouter) · /approvals · /approval-workflows · /approval-instances · /custom-fields · /custom-field-values
/custom-objects · /forms · /forms/:formId/field-groups · /internal · /feature-flags · /settings
POST /custom-fields/evaluate · GET /tier · GET /system/health · GET /modules · GET /modules/adoption
GET /users · GET /users/by-role · GET /onboarding/pending · GET /api-keys · GET /storage · GET /integrations · GET /audit-log
vendored:
- approvals: GET/POST /chains · PATCH/DELETE /chains/:id
- approvalWorkflows: GET /stats · GET/POST / · PATCH/DELETE /:id · POST /instances · GET /instances · GET /instances/:id
  GET /instances/pending/mine · GET /pending · POST /instances/:id/approve|reject|escalate
- customFields: GET/POST / (POST admin) · POST /evaluate ⚠ (dup of direct) · GET/PATCH/DELETE /:id · GET/POST /:id/permissions
- customFieldValues: POST/GET / · GET/PUT /:entityType/:entityId
- featureFlags: GET/GET /:key/POST/PATCH :key/DELETE :key
- fieldGroups: GET/POST / · PUT/DELETE /:groupId
- forms: GET/POST / · GET/PUT/PATCH/DELETE /:id · POST /:id/publish
- settings: GET/PUT /:module · GET /
- internalCustomFieldsSeed: POST/DELETE /custom-fields/seed

## `/api/copilot` — src/routes/copilot/
/ (chatRouter) · /agents · /crm · /erp
chat: POST /action · POST /chat · POST /internal/insights/upsert · GET /insights · POST /insights/:id/dismiss · GET /skills
agents: POST /execute · GET /registry · GET /registry/:id · POST /fallback · GET /health
crmAgents: POST /qualify · /score · /autonomous-sell · /process-pipeline · /generate-recommendation
erpAgents: POST /process-invoice · /reconcile · /budget-alert · /collect · /audit-expense

## `/api/jobs` — src/routes/jobs/
GET /admin/jobs · (jobsRouter: BullMQ job CRUD) — note: gateway `/api/admin/jobs` now proxies to `/api/jobs`

## `/api/developer` — src/routes/developer/
/api-keys · /webhooks · /plugins · /oauth · /extensions · /connectors · /etl-pipelines
GET /stats · /stats/errors · /stats/latency · /errors/recent · /stats/usage · /stats/api-calls-24h
GET /stats/api-calls · /stats/error-rate · /stats/avg-latency · /stats/active-webhooks · /stats/sdk-downloads
GET /stats/call-volume-trend · /stats/error-rate-trend · /stats/endpoint-usage · /events
api-keys: GET/POST / · GET/:id · POST /:id/revoke · GET /:id/usage · GET/PUT /:id/rate-limit
webhooks: GET/POST · GET /deliveries · GET /dlq · GET/:id · DELETE /:id · POST /:id/test · GET /:id/deliveries
POST /:id/deliveries/:deliveryId/replay · POST /:id/replay-from-event/:eventId · POST /dlq/:id/resolve
plugins: GET / · GET /marketplace · GET /sdk · GET /events/stream · GET /:id · POST / · POST /:id/install|disable|uninstall|deactivate
GET /:id/events
oauth: POST/GET /apps · POST /authorize · POST /token · POST /token/refresh · GET /marketplace
extensions: GET/POST / · DELETE/PATCH /:id
connectors: GET/GET :id/POST/PATCH :id/DELETE :id
etl-pipelines: GET/GET :id/POST/PATCH :id/DELETE :id

## `/api/integrations` — src/routes/integrations/
/connectors · /microsoft365 · /salesforce · /ai · /pipelines · /stripe · /discord · /telegram · /whatsapp · /gmail
GET /delivery-logs
vendored (integration-service): ai POST /chat, /complete · connectors GET/POST · POST /:id/sync · DELETE /:id
microsoft365 GET /:connectorId/organization|users|groups|groups/:groupId/members|teams|teams/:teamId/channels|users/:userId/messages
POST /:connectorId/users/:userId/sendMail · POST /:connectorId/test
discord/telegram/whatsapp/gmail: connector scoped send/test/guilds/channels roles/messages
pipelines: GET/GET :id/POST/PATCH :id/DELETE :id

## `/api/files` — src/routes/files/
POST /upload · POST /:fileId/confirm · GET / · GET /:fileId/download · GET /:fileId/versions · GET /:fileId/versions/:version
POST /:fileId/versions/restore · DELETE /:fileId/versions/:version · GET /:fileId/preview · DELETE /:fileId
documents: POST / · POST /:id/versions · POST /:id/confirm · GET /:id/versions/:version · GET / · GET /:id · DELETE /:id
PATCH /:id/metadata · POST /:id/permissions

## `/api/knowledge` — src/routes/knowledge/
GET /stats · /stats/views · /popular · /articles/stale · /articles/most-viewed · /articles/recently-published
GET /stats/total-articles · /stats/helpfulness-score · /stats/avg-helpfulness · /stats/published-this-month
GET /stats/stale-articles · /stats/search-deflection · /stats/deflection-rate · /stats/views-trend
GET /stats/category-distribution · /stats/by-category · /stats/top-search-terms
articles: GET /metrics/helpfulness-rate · /search/top-terms · GET / · /search · POST / · GET /public · /categories
GET/POST/PATCH/DELETE /categories/:id · GET /suggestions · GET/:id · PATCH/PUT/DELETE /:id · GET /:id/versions
POST /:id/versions/:versionId/restore · POST /:id/feedback · POST /:id/rate · GET /:id/related · POST /:id/votes
GET /portal/:tenantSlug/articles
categories: GET/POST · GET/PATCH/DELETE /:id · tags: GET/POST

## `/api/reports` — src/routes/reports/
GET /scheduled · /recent · /failed · POST /internal/ai-analysis
GET /stats/generated · /stats/scheduled · /stats/volume-trend · /stats/avg-generation-time · /stats/failed
GET /stats/data-freshness · /stats/usage-by-module · /stats/generation-volume-trend
root reports: GET /lead-conversion · /pipeline-value · /ticket-sla · /quote-win-rate · /project-delivery
GET /revenue-forecast · /kpi-dashboard · /revenue-forecast-v2 · /customer-health-scores · /schema-registry
POST /reports/query · GET/POST /reports · GET/POST/PATCH/DELETE /reports/:id · POST /reports/:id/export
GET/POST /reports/:id/drilldown · POST /reports/:id/drilldown/export
schedules: GET/POST /schedules · PUT /schedules/:id · POST /schedules/:id/run · POST /internal/reports/deliver-scheduled
branchReports: GET /branch-summary · GET /cross-branch
customReports: POST /reports/custom · GET /reports/custom/schema · POST /reports/custom/save
POST /reports/custom/:id/schedule · POST /reports/custom/export
dashboards: GET /reports/dashboards/templates · GET/POST /reports/dashboards · GET/PATCH/DELETE /reports/dashboards/:id
POST /reports/dashboards/:id/duplicate|favorite|default · GET/POST /reports/dashboards/:id/versions
POST /reports/dashboards/:id/versions/:version/restore · GET/POST/DELETE /reports/dashboards/:id/shares
POST /reports/dashboards/:id/template · POST /reports/dashboards/templates/:templateId/instantiate
GET/POST/DELETE /reports/widgets · POST/PATCH/DELETE /reports/dashboards/:id/widgets(/widgetInstanceId)
GET /reports/dashboards/:id/layout/export · POST /reports/dashboards/:id/layout/import · GET /reports/audit
exec: GET /reports/exec/kpis · POST /reports/exec/seed · GET /reports/exec/insights
warehouse: GET/POST/PATCH/DELETE /reports/datasets · GET /reports/datasets/:id · GET /reports/warehouse/jobs
POST /internal/warehouse/refresh-all · GET /reports/kpi-stream
onboardingMetrics: GET /onboarding/completion-rate
branchReports · analytics · biSecurity · aiInsights · reportExtensions · kpiEngine (KPI definitions CRUD)
internalDashboardsSeed: POST/DELETE /internal/dashboards/seed

## `/api/tenants`, `/api/relationships`, `/api/dynamic-objects`, `/api/import`, `/api/lifecycle`
- **tenants**: tenant router (tenant admin / selected-modules / storage)
- **relationships**: relationship router (typed relationship CRUD + graph)
- **dynamic-objects**: GET / · GET /registration/manifest · GET/PATCH/DELETE /:objectName
  GET/POST/PATCH/DELETE /:objectName/records · GET /:objectName/records/:id · GET /:objectName/search
  POST /:objectName/formula · POST /:objectName/rollup
- **import**: import engine (CSV/XLSX scheduled jobs, per-row errors, natural-key upsert)
- **lifecycle**: recycle-bin snapshots/restore