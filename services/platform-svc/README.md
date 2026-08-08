# Platform Service (`platform-svc`)

Multi-module Express service powering the core platform features: knowledge base, file storage, reporting, developer portal (API keys, webhooks, plugins, OAuth), integrations, compliance (GDPR), configuration (custom fields, forms, approval workflows), Copilot AI, job scheduling, and tenant provisioning.

**Port:** 3009

---

## Architecture

### Entry Point
`src/server.ts` — creates the Express app, mounts all route modules under `/api/*`, and starts the BullMQ job scheduler.

### Database
- **PostgreSQL** via Drizzle ORM + `node-postgres` pool
- `PLATFORM_DATABASE_URL` or `DATABASE_URL` env var
- Schema: `src/schema/` — 13 modules, ~60 tables

### Redis
- BullMQ job queues + workers
- `REDIS_URL` env var (default `redis://localhost:6379`)

### Object Storage
- **S3-compatible** (AWS S3, Cloudflare R2, MinIO, Oracle S3-compat) or **Oracle PAR**
- `src/s3.ts` — auto-detects mode via `OCI_PAR_URL` or `S3_ENDPOINT` env vars

### Encryption
- **AES-256-GCM** for integration credentials (`src/crypto.ts`)
- `INTEGRATION_ENCRYPTION_KEY` env var (32 bytes or 64-char hex)

### Observability
- **OpenTelemetry** tracing (OTLP HTTP exporter)
- **Pino** structured logging (`src/logger.ts`)
- Request metrics middleware from `@Opseron/shared`

---

## Route Modules

All mounted under `/api/`:

### `GET /api/config/system/health`
Probes auth-service, user-service, workflow-service, notification-service, job-service.

### Knowledge (`/api/knowledge`)
| Route | Description |
|---|---|
| `GET /api/knowledge/articles` | Cursor-paginated list + full-text search |
| `GET /api/knowledge/articles/search` | Full-text search endpoint |
| `GET /api/knowledge/articles/public` | Public published articles (no auth) |
| `GET /api/knowledge/articles/suggestions` | Related article suggestions |
| `GET /api/knowledge/articles/:id` | Get article (increments view count) |
| `POST /api/knowledge/articles` | Create article |
| `PATCH /api/knowledge/articles/:id` | Update article (auto-versioning on content change) |
| `PUT /api/knowledge/articles/:id` | Full update (auto-versioning) |
| `DELETE /api/knowledge/articles/:id` | Soft-delete (status → archived) |
| `GET /api/knowledge/articles/:id/versions` | List version history |
| `POST /api/knowledge/articles/:id/versions/:vid/restore` | Restore version |
| `POST /api/knowledge/articles/:id/feedback` | Submit feedback |
| `POST /api/knowledge/articles/:id/rate` | Thumbs up/down rating |
| `GET /api/knowledge/articles/:id/related` | Related articles (tag-based) |
| `GET /api/knowledge/categories` | List categories (tree) |
| `POST /api/knowledge/categories` | Create category |
| `PATCH /api/knowledge/categories/:id` | Update category |
| `DELETE /api/knowledge/categories/:id` | Delete category (checks dependencies) |
| `GET /api/knowledge/tags` | List tags |
| `POST /api/knowledge/tags` | Create tag |
| `GET /api/knowledge/stats`, `/stats/views`, `/popular`, `/articles/stale`, `/articles/most-viewed`, `/articles/recently-published` | Dashboard widget endpoints |

**Schema:** `src/schema/knowledge.ts` — `knowledge_categories`, `knowledge_articles`, `knowledge_article_versions`, `knowledge_feedback`, `knowledge_tags`, `knowledge_article_feedback`  
Uses PostgreSQL full-text search (`search_vector`, `ts_rank`, `to_tsquery`).

### Files (`/api/files`)
| Route | Description |
|---|---|
| `POST /api/files/upload` | Upload file (presigned URL or server-side via `fileContent`) |
| `POST /api/files/:id/confirm` | Confirm upload (used after presigned upload) |
| `GET /api/files` | List attachments by `entityType` + `entityId` |
| `GET /api/files/:id/download` | Generate presigned download URL |
| `DELETE /api/files/:id` | Delete attachment (checks RBAC) |
| `POST /api/files/documents` | Create document (returns presigned PUT URL for v1) |
| `GET /api/files/documents` | List documents |
| `GET /api/files/documents/:id` | Get document |
| `PATCH /api/files/documents/:id/metadata` | Update metadata |
| `POST /api/files/documents/:id/permissions` | Set visibility (private/team/tenant) |
| `POST /api/files/documents/:id/versions` | Upload new version |
| `GET /api/files/documents/:id/versions/:ver` | Download version |

`POST /upload` validates storage quota and emits threshold alerts (80%/95%) via notification-service.

**Schema:** `src/schema/file.ts` — `files_attachments`, `files_documents`, `files_document_versions`, `files_document_permissions`

### Reports (`/api/reports`)
| Route | Description |
|---|---|
| `GET /api/reports/lead-conversion` | Lead conversion funnel rates |
| `GET /api/reports/pipeline-value` | Pipeline value by stage |
| `GET /api/reports/ticket-sla` | Ticket SLA compliance |
| `GET /api/reports/quote-win-rate` | Quote win/loss rates |
| `GET /api/reports/project-delivery` | Project on-time delivery |
| `GET /api/reports/revenue-forecast` | Revenue forecast (open pipeline + awarded) |
| `GET /api/reports/revenue-forecast-v2` | Probability-weighted revenue forecast |
| `GET /api/reports/kpi-dashboard` | Aggregated KPI dashboard (pipeline, SLA, win rate, inventory turnover). Supports `?format=csv` |
| `GET /api/reports/customer-health-scores` | Composite health score per customer (tickets, contracts, engagement). Supports `?format=csv` |
| `GET /api/reports/schema-registry` | Available metrics + dimensions |
| `POST /api/reports/reports/query` | Query metrics (15s timeout) |
| `GET /api/reports/reports` | List saved report definitions |
| `POST /api/reports/reports` | Save report definition |
| `GET /api/reports/reports/:id` | Get report definition |
| `POST /api/reports/reports/:id/export` | Export as CSV or PDF |
| `GET /api/reports/reports/:id/drilldown` | Drill-down into underlying records |
| `POST /api/reports/reports/custom` | Custom SQL query builder (whitelisted fields, filtered, aggregated) |
| `GET /api/reports/reports/custom/schema` | Available source objects, fields, operators, aggregates |
| `POST /api/reports/reports/custom/save` | Persist custom report definition |
| `POST /api/reports/reports/custom/:id/schedule` | Schedule custom report |
| `POST /api/reports/reports/custom/export` | Export as CSV/XLSX/PDF |
| `GET /api/reports/schedules` | List schedules |
| `POST /api/reports/schedules` | Create schedule |
| `PUT /api/reports/schedules/:id` | Update schedule |
| `POST /api/reports/schedules/:id/run` | Trigger scheduled run |
| `POST /api/reports/internal/reports/deliver-scheduled` | Job-service: deliver all due schedules |
| `GET /api/reports/branch-summary` | Cross-branch metrics (fetches from auth, commerce, procurement, projects, tickets, CRM) |
| `GET /api/reports/cross-branch` | Consolidated cross-branch report |
| `GET /api/reports/kpi-stream` | **SSE** — real-time KPI streaming via Kafka events (5s push, 30s heartbeat) |
| `GET /api/reports/onboarding/completion-rate` | Tenant onboarding completion stats |

**Schema:** `src/schema/reports.ts` — `reports_dashboards`, `reports_definitions`, `reports_schedules`, `kpi_cache`  
KPI streaming uses Kafka via `@Opseron/kafka-client` and subscribes to topics: invoices, payments, quotes, orders, inventory, leads, tickets.

### Developer (`/api/developer`)
API key authentication middleware (`rateLimitApiKey`) with 60-second sliding window rate limiting.

| Route | Description |
|---|---|
| `GET /api/developer/api-keys` | List API keys |
| `POST /api/developer/api-keys` | Create API key (returns full key once) |
| `GET /api/developer/api-keys/:id` | Get API key |
| `POST /api/developer/api-keys/:id/revoke` | Revoke API key |
| `GET /api/developer/api-keys/:id/usage` | Sliding window (60s) usage count |
| `GET /api/developer/api-keys/:id/rate-limit` | Get rate limit config |
| `PUT /api/developer/api-keys/:id/rate-limit` | Set rate limit |
| `GET /api/developer/webhooks` | List webhooks |
| `POST /api/developer/webhooks` | Create webhook |
| `GET /api/developer/webhooks/deliveries` | Global delivery list |
| `GET /api/developer/webhooks/dlq` | Dead letter queue |
| `GET /api/developer/webhooks/:id` | Get webhook |
| `DELETE /api/developer/webhooks/:id` | Delete webhook |
| `POST /api/developer/webhooks/:id/test` | Test delivery |
| `GET /api/developer/webhooks/:id/deliveries` | Per-webhook deliveries |
| `POST /api/developer/webhooks/:id/deliveries/:did/replay` | Replay delivery |
| `POST /api/developer/webhooks/:id/replay-from-event/:eid` | Replay from platform event |
| `POST /api/developer/webhooks/dlq/:id/resolve` | Resolve DLQ entry |
| `GET /api/developer/plugins` | List plugins |
| `GET /api/developer/plugins/marketplace` | Marketplace listing |
| `GET /api/developer/plugins/sdk` | SDK info |
| `GET /api/developer/plugins/:id` | Get plugin |
| `POST /api/developer/plugins` | Register plugin |
| `POST /api/developer/plugins/:id/install` | Install plugin (scope validation, version check) |
| `POST /api/developer/plugins/:id/disable` | Disable plugin |
| `POST /api/developer/plugins/:id/uninstall` | Uninstall plugin |
| `POST /api/developer/plugins/:id/deactivate` | Deactivate plugin (suspends webhooks + revokes overlapping API keys) |
| `GET /api/developer/plugins/:id/events` | Plugin lifecycle events |
| `GET /api/developer/plugins/events/stream` | **SSE** — plugin lifecycle events |
| `GET /api/developer/extensions` | List installed extensions |
| `POST /api/developer/extensions` | Install extension |
| `DELETE /api/developer/extensions/:id` | Uninstall extension |
| `PATCH /api/developer/extensions/:id` | Toggle/update config |
| `POST /api/developer/oauth/apps` | Register OAuth app |
| `GET /api/developer/oauth/apps` | List OAuth apps |
| `POST /api/developer/oauth/authorize` | Issue authorization code |
| `POST /api/developer/oauth/token` | Exchange code for tokens (authorization_code grant) |
| `POST /api/developer/oauth/token/refresh` | Refresh access token |
| `GET /api/developer/oauth/marketplace` | Public OAuth apps |
| `GET /api/developer/events` | Proxy to auth-service events |
| `GET /api/developer/stats/*` | Dashboard widget endpoints (api-calls, error-rate, latency, active-webhooks, sdk-downloads, call-volume-trend, etc.) |

Webhook delivery engine: up to 5 retries with exponential backoff, auto-disables after 10 consecutive failures, writes to DLQ, notifies admins.

**Schema:** `src/schema/developer.ts` — `developer_api_keys`, `developer_api_key_usage`, `developer_webhooks`, `developer_webhook_deliveries`, `developer_webhook_dlq`, `developer_plugins`, `developer_api_key_rate_limits`, `developer_plugin_events`, `developer_oauth_apps`, `developer_oauth_tokens`, `developer_extensions`, `developer_oauth_auth_codes`

### Integrations (`/api/integrations`)
| Route | Description |
|---|---|
| `GET /api/integrations/connectors` | List connectors |
| `POST /api/integrations/connectors` | Create connector (encrypted credentials) |
| `POST /api/integrations/connectors/:id/sync` | Trigger sync run |
| `DELETE /api/integrations/connectors/:id` | Delete connector |
| `GET /api/integrations/pipelines` | List pipeline definitions |
| `GET /api/integrations/pipelines/:id` | Get pipeline |
| `POST /api/integrations/pipelines` | Create pipeline |
| `PATCH /api/integrations/pipelines/:id` | Update pipeline |
| `DELETE /api/integrations/pipelines/:id` | Delete pipeline |
| `POST /api/integrations/pipelines/:id/run` | Execute pipeline (topological sort, node execution) |
| `POST /api/integrations/stripe/webhook` | Stripe webhook (raw body, signature validation) |
| `GET /api/integrations/salesforce/:cid/accounts`, `/contacts`, `/opportunities`, `/cases`, `/tasks`, `/users` | Salesforce data sync |
| `POST /api/integrations/salesforce/:cid/test` | Test Salesforce connection |
| `GET /api/integrations/delivery-logs` | Delivery logs |

Pipeline node types: source REST API, CSV upload, platform entity; transform field mapping, filter, aggregate, formula, deduplication; destination platform entity, REST API, CSV export.

**Schema:** `src/schema/integration.ts` — `integration_connectors`, `integration_pipelines`, `integration_pipeline_runs`, `integration_pipeline_errors`, `integration_delivery_logs`, `integration_kafka_events`

### Compliance (`/api/compliance`)
GDPR/DPA tooling:

| Route | Description |
|---|---|
| `GET /api/compliance/dsar-requests` | List DSAR requests (filterable by status) |
| `POST /api/compliance/dsar-requests` | Create DSAR (72h due, async fan-out to registered services) |
| `GET /api/compliance/dsar-requests/:id` | Get DSAR |
| `GET /api/compliance/dsar-requests/:id/service-responses` | Per-service responses |
| `GET /api/compliance/dsar-requests/:id/download` | Download export package (logs audit) |
| `PATCH /api/compliance/dsar-requests/:id/status` | Update DSAR status |
| `GET /api/compliance/erasure-requests` | List erasure requests |
| `POST /api/compliance/erasure-requests` | Create erasure (async fan-out with retry + backoff) |
| `GET /api/compliance/erasure-requests/:id` | Get erasure |
| `GET /api/compliance/erasure-requests/:id/service-responses` | Per-service responses |
| `GET /api/compliance/consent-records` | List consent records (filterable by userId) |
| `POST /api/compliance/consent-records` | Record consent/withdrawal |
| `GET /api/compliance/risk-assessments` | List risk assessments |
| `POST /api/compliance/risk-assessments` | Create assessment (riskScore = likelihood × impact) |
| `GET /api/compliance/risk-assessments/:id` | Get assessment |
| `PUT /api/compliance/risk-assessments/:id` | Full update (snapshots previous state to audit log) |
| `GET /api/compliance/checklists` | List checklists |
| `POST /api/compliance/checklists` | Create checklist |
| `GET /api/compliance/checklists/:id` | Get checklist with items |
| `POST /api/compliance/checklists/:id/items` | Add item |
| `PATCH /api/compliance/checklists/:id/items/:iid` | Update item |
| `GET /api/compliance/audit-log` | Paginated audit log (filterable by actionType, actorId, date, outcome) |
| `GET /api/compliance/audit-log/export` | Export audit log as CSV |
| `POST /api/compliance/internal/register-service` | Register a service for DSAR/erasure fan-out |

The `compliance_audit_log` table is **append-only** (DB trigger prevents UPDATE/DELETE).

**Schema:** `src/schema/compliance.ts` — 10 tables including `compliance_dsar_requests`, `compliance_erasure_requests`, `compliance_consent_records`, `compliance_risk_assessments`, `compliance_checklists`, `compliance_checklist_items`, `compliance_audit_log`, `compliance_service_registry`, `compliance_dsar_service_responses`, `compliance_erasure_service_responses`

### Config (`/api/config`)
| Route | Description |
|---|---|
| `GET /api/config/tier` | Tenant tier + allowed modules + feature flags |
| `GET /api/config/system/health` | Dependency health check |
| `GET /api/config/modules` | Allowed modules for tenant |
| `GET /api/config/users` | User count vs limit |
| `GET /api/config/storage` | Storage used vs quota |
| `GET /api/config/custom-fields` | CRUD custom fields |
| `GET /api/config/custom-field-values` | CRUD custom field values |
| `GET /api/config/custom-objects` | CRUD custom object schemas + instances |
| `GET /api/config/forms` | Form builder CRUD |
| `GET /api/config/approval-workflows` | CRUD approval workflows + instances + step actions |
| `GET /api/config/feature-flags` | Tenant feature flags |
| `GET /api/config/settings` | Module settings (key-value) |

**Schema:** `src/schema/configDb.ts` — 12 tables including `config_custom_fields`, `config_custom_field_values`, `config_custom_object_schemas`, `config_custom_object_instances`, `config_forms`, `config_field_groups`, `config_field_group_members`, `config_approval_chains`, `config_approval_workflows`, `config_approval_instances`, `config_approval_step_actions`, `config_feature_flags`, `config_settings`, `config_field_permissions`

### Copilot (`/api/copilot`)
| Route | Description |
|---|---|
| `POST /api/copilot` | Chat completion (streaming via SSE) |
| `GET /api/copilot/agents` | List available AI agents |
| `GET /api/copilot/crm/*` | CRM AI agents (lead qualification, opportunity scoring, autonomous selling, AI caller) |
| `GET /api/copilot/erp/*` | ERP AI agents (invoice processing, payment reconciliation, expense audit, budget alert, collections) |

**Schema:** `src/schema/copilot.ts` — `copilot_interactions`, `copilot_insight_cards`

### Jobs (`/api/jobs`)
| Route | Description |
|---|---|
| `POST /api/jobs/schedule` | Register dynamic scheduled job |
| `GET /api/jobs` | List all jobs (enriched with BullMQ queue stats) |
| `GET /api/jobs/stats` | Aggregate job stats |
| `GET /api/jobs/:id` | Get job with execution history |
| `DELETE /api/jobs/:id` | Delete dynamic job (prevents builtin deletion) |
| `POST /api/jobs/:id/run` | Trigger immediate run |
| `GET /api/jobs/admin/jobs` | Admin: per-queue BullMQ stats |

**Schema:** `src/schema/jobsDb.ts` — `scheduled_jobs`, `job_executions`

### Tenants (`/api/tenants`)
| Route | Description |
|---|---|
| `POST /api/tenants` | Create tenant (with tier-based provisioning) |
| `GET /api/tenants/:id` | Get tenant |
| `GET /api/tenants/slug/:slug` | Get tenant by slug |
| `POST /api/tenants/:id/provision` | Provision tenant (schema or dedicated DB) |
| `GET /api/tenants/:id/connection` | Get database connection details |
| `POST /api/tenants/:id/suspend` | Suspend tenant |
| `POST /api/tenants/:id/activate` | Activate tenant |
| `DELETE /api/tenants/:id` | Terminate tenant (drops schema/DB) |

Provisioning tiers:
- **Free/Starter:** shared schema (`tenant_{slug}`)
- **Business:** dedicated schema (`business_{slug}`)
- **Enterprise:** dedicated database + user

**Schema:** `src/schema/tenant.ts` — `tenant_registry`

---

## Job Scheduler (`src/scheduler.ts`)

28 built-in BullMQ workers with cron schedules:

| Worker | Schedule | Description |
|---|---|---|
| `depreciation-monthly` | 1st of month 02:00 | Fixed asset depreciation |
| `contract-renewal-check` | Daily 06:00 | Contract renewal detection |
| `invoice-overdue-check` | Daily 07:00 | Overdue invoice alerts |
| `lead-score-recompute` | Every 4h | Lead scoring recalculation |
| `report-scheduled-delivery` | Every 15min | Deliver due scheduled reports |
| `mrp-demand-refresh` | Every 6h | MRP demand plan refresh |
| `leave-accrual` | 1st of month 03:00 | Leave accrual calculation |
| `recurring-entries` | Daily 04:00 | Recurring journal entries |
| `activity-due-check` | Every 15min | Due activity reminders |
| `account-health-recompute` | Daily 05:00 | Account health scoring |
| `maintenance-schedule-check` | Every 6h | Preventive maintenance alerts |
| `approval-escalation-check` | Every 30min | Escalate stale approvals |
| `ai-recommendation-refresh` | Daily 08:00 | AI recommendation refresh |
| `daily-notification-digest` | Daily 07:00 | Yesterday's notification digest |
| `notification-archive-daily` | Daily 02:00 | Archive old notifications |
| `cash-flow-forecast` | Monday 06:00 | Cash flow projection |
| `anomaly-detection` | Daily 02:00 | Financial anomaly detection |
| `churn-risk-scoring` | Daily 03:00 | Customer churn prediction |
| `inventory-optimization` | Sunday 04:00 | Inventory optimization |
| `sales-performance-analysis` | Friday 18:00 | Weekly sales analysis |
| `exchange-rate-refresh` | Hourly | Currency exchange rates |
| `monthly-revenue-view-refresh` | Daily 02:00 | Monthly revenue materialized view |
| `invoice-aging-view-refresh` | Hourly | Invoice aging materialized view |
| `pipeline-value-view-refresh` | Every 15min | Pipeline value materialized view |
| `stock-valuation-view-refresh` | Daily 03:00 | Stock valuation materialized view |
| `campaign-execution` | Every 2min | Marketing campaign sends |
| `ab-test-winner-picker` | Every 15min | A/B test winner selection |
| `billing-schedule-process` | Hourly | Billing schedule → invoice generation |

Dynamic jobs (registered via `POST /api/jobs/schedule`) use `dynamicJobWorker` to call configurable HTTP callbacks.

All jobs: 3 retries, custom backoff (1min → 5min → 15min), admin notification on dead-letter.

---

## AI Agents (`src/agents/`, `src/crmAgents/`, `src/erpAgents/`)

- **Agent Registry:** plugin-based agent system (`agentRegistry.ts`, `agentExecutor.ts`, `agentSupervisor.ts`, `taskDecomposition.ts`)
- **CRM Agents:** AI caller, autonomous selling, lead qualification, opportunity scoring
- **ERP Agents:** invoice processing, payment reconciliation, expense audit, budget alerts, collections
- **Skills:** 18 markdown skill definitions for agent capabilities (anomaly detection, churn risk, demand forecasting, etc.)

---

## Connectors (`src/connectors/`)
8 integration connectors: Salesforce, Slack, Discord, Telegram, WhatsApp, Microsoft 365, Gmail, Stripe

---

## Middleware

**Rate Limiter** (`src/middleware/rateLimiter.ts`):
- In-memory sliding window (60s)
- API key two-step lookup (prefix match → bcrypt compare)
- Default 60 RPM, configurable per key
- Records usage to `developer_api_key_usage`
- Returns 429 with `Retry-After` header when exceeded

---

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | 3009 | HTTP port |
| `PLATFORM_DATABASE_URL` | — | PostgreSQL connection string |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection |
| `S3_ENDPOINT` | — | S3-compatible endpoint |
| `S3_BUCKET` | `opseron-files` | Storage bucket |
| `S3_REGION` | `auto` | S3 region |
| `S3_ACCESS_KEY_ID` | — | S3 access key |
| `S3_SECRET_ACCESS_KEY` | — | S3 secret key |
| `OCI_PAR_URL` | — | Oracle PAR base URL (overrides S3) |
| `INTEGRATION_ENCRYPTION_KEY` | — | AES-256-GCM key (32 bytes) |
| `KAFKA_BROKERS` | `localhost:9092` | Kafka brokers for KPI streaming |
| `AUTH_SERVICE_URL` | `http://localhost:3001` | Auth service |
| `NOTIFICATION_SERVICE_URL` | `http://localhost:3011` | Notification service |
| `LOG_LEVEL` | `info` | Pino log level |
| `NODE_ENV` | — | Environment (production disables pino-pretty) |

---

## Scripts

```json
{
  "build": "node ../shared/build.mjs",
  "dev": "tsx watch src/server.ts",
  "start": "node --enable-source-maps dist/index.mjs",
  "typecheck": "tsc --noEmit"
}
```

## Dependencies

Key runtime: `express` (v5), `drizzle-orm`, `pg`, `zod`, `bullmq`, `ioredis`, `kafkajs`, `@aws-sdk/*` (S3), `pdfkit`, `xlsx`, `stripe`, `openai`, `@anthropic-ai/sdk`, `@google/generative-ai`, `@opentelemetry/*`, `pino`, `bcryptjs`, `nanoid`
