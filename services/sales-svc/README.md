# @Opseron/sales-svc

## 1. Service Name & Purpose

**sales-svc** (port **3003**) is the consolidated Sales & CRM backend for the Opseron platform. It merges what were previously eight separate microservices into a single service:

| Domain            | Former Service       | Base Path              |
|-------------------|----------------------|------------------------|
| **Leads**         | `lead-service`       | `/api/leads` (opportunities at `/api/leads/opportunities/*`) |
| **Presales**      | `presales-service`   | `/api/presales`        |
| **Vendors**       | `vendor-service`     | `/api/vendors`         |
| **Quotations**    | `quotation-service`  | `/api/quotations`, `/api/quotes` |
| **CRM**           | `crm-service`        | `/api/crm`             |
| **Marketing**     | `marketing-service`  | `/api/marketing`       |
| **Commerce**      | `commerce-service`   | `/api/commerce`        |
| **Catalog**       | `catalog-service`    | `/api/catalog`         |

Additional subpaths:
- `/api/automation` — marketing automation router
- `/api/attribution` — marketing attribution router
- `/api/leads/assignment-rules` — lead assignment rules
- `/api/crm` — CRM sub-routes (accounts, contacts, deals, activities, playbooks, etc.)

## 2. Tech Stack

| Layer          | Technology                                                                 |
|----------------|---------------------------------------------------------------------------|
| **Runtime**    | Node.js 20+ (ESM, `"type": "module"`)                                     |
| **Framework**  | Express 5                                                                 |
| **Language**   | TypeScript 5.9                                                            |
| **Database**   | PostgreSQL 15+ (via `pg` + `drizzle-orm`)                                 |
| **ORM**        | Drizzle ORM 0.45                                                          |
| **Validation** | Zod 3.25 + `drizzle-zod`                                                  |
| **Messaging**  | Apache Kafka (`@Opseron/kafka-client` workspace package)                  |
| **PDF**        | PDFKit 0.18                                                               |
| **Auth**       | JWT (`jsonwebtoken` 9) for e-signatures, header-based for internal auth   |
| **File Upload**| Multer 2 (memory storage, CSV import)                                     |
| **CSV Parsing**| `csv-parse` 6                                                             |
| **IDs**        | `nanoid` 5, `crypto.randomUUID`                                           |
| **Logging**    | Pino 9                                                                    |
| **Tracing**    | OpenTelemetry (HTTP, Express, pg, ioredis, kafkajs)                       |
| **Build**      | esbuild (via `@Opseron/shared/build.mjs`)                                 |
| **Dev Server** | `tsx watch`                                                               |

## 3. Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    API Gateway (ingress)                      │
├─────────────────────────────────────────────────────────────┤
│                       sales-svc :3003                         │
│                                                              │
│  ┌──────┬────────┬──────────┬──────────┬──────┬──────────┐  │
│  │Leads │Presales│ Vendors  │Quotations│ CRM  │Marketing │  │
│  │      │        │          │  + CPQ   │      │          │  │
│  ├──────┴────────┴──────────┴──────────┴──────┴──────────┤  │
│  │  Commerce (Orders, Invoices, Contracts, Subscriptions) │  │
│  ├───────────────────────────────────────────────────────┤  │
│  │  Catalog (Products, SKUs, Pricing, Bundles, BOM)      │  │
│  └───────────────────────────────────────────────────────┘  │
│                                                              │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  Kafka Producers & Consumers                          │  │
│  │  Topics: opportunities, leads, quotes, orders,        │  │
│  │          invoices, contracts, payments,               │  │
│  │          lead.score.updated                           │  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

- All domain routes are registered on a single Express app created via `createServiceApp('sales-svc')`.
- `requestMetricsMiddleware('sales-svc')` measures and exposes request metrics.
- Kafka producers publish domain events (opportunity closed_won, quote accepted, order confirmed, invoice created/paid, contract expiring, lead score updates).
- Kafka consumers handle cross-domain side effects (opportunity upsert from project-service, payment reconciliation, quote-to-order auto-conversion with project auto-provisioning).
- OpenTelemetry tracing is initialized on startup via `initTracing('sales-svc')`.
- `startConsumers()` runs asynchronously after route registration.

### External Dependencies

| Service              | Env Variable               | Default                |
|----------------------|----------------------------|------------------------|
| Notification Service | `NOTIFICATION_SERVICE_URL` | `http://localhost:3011` |
| CRM Service          | `CRM_SERVICE_URL`          | `http://localhost:3019` |
| Catalog Service      | `CATALOG_SERVICE_URL`      | `http://localhost:3022` |
| Project Service      | `PROJECT_SERVICE_URL`      | `http://project-service:3000` |
| Procurement Service  | `PROCUREMENT_SERVICE_URL`  | `http://localhost:3017` |
| Marketing Service    | `MARKETING_SERVICE_URL`    | `http://localhost:3020` |
| Quotation Service    | `QUOTATION_SERVICE_URL`    | `http://localhost:3007` |
| Commerce Service     | `COMMERCE_SERVICE_URL`     | `http://localhost:3021` |
| Lead Service         | `LEAD_SERVICE_URL`         | `http://localhost:3003` |
| Workflow Service     | `WORKFLOW_SERVICE_URL`     | `http://localhost:3012` |
| Kafka Brokers        | `KAFKA_BROKERS`            | `localhost:9092`        |
| JWT Secret           | `JWT_SECRET`               | (required in production — ≥32 chars, not a shipped default) |

## 4. Folder Structure

```
sales-svc/
├── package.json
├── tsconfig.json
├── src/
│   ├── server.ts                  # Express app bootstrap, route mounting, consumer start
│   ├── db.ts                      # Drizzle + pg Pool (SALES_DATABASE_URL)
│   ├── schema/
│   │   └── index.ts               # All Drizzle ORM table definitions, enums, Zod schemas, types
│   ├── utils/
│   │   └── levenshtein.ts         # Levenshtein distance helper (lead dedup)
│   ├── kafka/
│   │   ├── index.ts               # Re-exports
│   │   ├── producer.ts            # Consolidated producer: all domain event publishers
│   │   ├── consumer.ts            # Consolidated consumer: opportunity, payment, commerce side-effects
│   │   ├── leadProducer.ts        # Re-exports from producer.ts
│   │   ├── opportunitiesProducer.ts # Re-exports from producer.ts
│   │   └── contractProducer.ts    # Re-exports from producer.ts
│   └── routes/
│       ├── leads/
│       │   ├── index.ts           # Re-exports leads.ts
│       │   ├── leads.ts           # Leads + Opportunities CRUD, search, import, export, merge, duplicates, stats
│       │   ├── internalStats.ts   # /internal/pipeline/value, /internal/stats/conversion
│       │   ├── dlq.ts             # /internal/events/dlq CRUD
│       │   └── assignmentRules.ts # Lead assignment rules CRUD + evaluate endpoint
│       ├── presales/
│       │   ├── index.ts           # Re-exports presales.ts
│       │   ├── presales.ts        # Requests, engagements, proposals, assessments, BOM, solution designs, RFPs, POCs
│       │   └── search.ts          # Universal search for presales requests
│       ├── vendors/
│       │   ├── index.ts           # Re-exports vendors.ts
│       │   ├── vendors.ts         # Vendor CRUD, contacts, products, contracts, deal registrations, scorecards, evaluations
│       │   └── search.ts          # Vendor + contact search
│       ├── quotations/
│       │   ├── index.ts           # Mounts stats, currencies, quoteTemplates, and main router
│       │   ├── quotations.ts      # Quote CRUD, approvals, e-signature, CPQ bundle config, discount rules, versions, PDF, analytics
│       │   ├── stats.ts           # Dashboard stats: open, sent-today, avg-value, by-stage, win-rate, value-trend
│       │   ├── currencies.ts      # Supported currencies list with exchange rates
│       │   ├── quoteTemplates.ts  # Quote template CRUD + apply to quote
│       │   ├── taxRates.ts        # Tax rate CRUD + calculate tax for quote
│       │   ├── cpqRules.ts        # CPQ rules CRUD, simulate, analytics
│       │   ├── quoteComments.ts   # Comments on quotes
│       │   ├── quoteViewTracking.ts # Token-based quote view tracking
│       │   ├── quoteAnalytics.ts  # Win/loss, cycle-time, discount, conversion-rate analytics
│       │   ├── internalStats.ts   # /internal/stats/win-rate for reports-service
│       │   ├── dlq.ts             # /internal/events/dlq CRUD
│       │   └── search.ts          # Quote search
│       ├── crm/
│       │   ├── index.ts           # Mounts all CRM sub-routers
│       │   ├── accounts.ts        # Account CRUD, team, health scores, activities, contacts
│       │   ├── contacts.ts        # Contact CRUD, merge, GDPR, account links
│       │   ├── deals.ts           # Deal CRUD, stage advancement, team, forecast overrides, contacts
│       │   ├── leads.ts           # CRM leads CRUD, activities, history
│       │   ├── activities.ts      # Activity CRUD
│       │   ├── activityLog.ts     # Activity log (paginated, filtered)
│       │   ├── aiRecommendations.ts # AI recommendations CRUD
│       │   ├── tasks.ts           # Task CRUD
│       │   ├── notes.ts           # Notes CRUD
│       │   ├── segments.ts        # Segment CRUD
│       │   ├── territories.ts     # Territory CRUD
│       │   ├── search.ts          # Global search across CRM entities
│       │   ├── stats.ts           # CRM dashboard stats
│       │   ├── favorites.ts       # Favorite accounts/contacts
│       │   ├── savedViews.ts      # Saved view CRUD
│       │   ├── playbooks.ts       # Playbook CRUD + trigger
│       │   ├── npsSurveys.ts      # NPS survey CRUD
│       │   ├── lostReasons.ts     # Lost reason management
│       │   ├── csvImport.ts       # CSV import for contacts/accounts
│       │   ├── internal.ts        # Internal endpoints for cross-service
│       │   └── dlq.ts             # DLQ management
│       ├── marketing/
│       │   ├── index.ts           # Mounts all marketing sub-routers
│       │   ├── marketing.ts       # Base marketing routes
│       │   ├── campaigns.ts       # Campaign CRUD, members, A/B tests, send queue
│       │   ├── scoring.ts         # Lead scoring (rules, compute, history)
│       │   ├── scoringModels.ts   # Scoring model CRUD
│       │   ├── emailTemplates.ts  # Email template CRUD
│       │   ├── emailEvents.ts     # Email event ingestion + stats
│       │   ├── internal.ts        # Internal endpoints
│       │   ├── automation.ts      # Automation sequences + runs
│       │   ├── attribution.ts     # Attribution models + results
│       │   ├── deliverability.ts  # Deliverability + suppression list
│       │   ├── search.ts          # Marketing search
│       │   └── stats.ts           # Marketing dashboard stats
│       ├── commerce/
│       │   ├── index.ts           # Mounts all commerce sub-routers
│       │   ├── commerce.ts        # Base commerce routes
│       │   ├── orders.ts          # Order CRUD, line items, fulfillment
│       │   ├── invoices.ts        # Invoice CRUD, payments
│       │   ├── contracts.ts       # Contract CRUD, billing schedules
│       │   ├── returnOrders.ts    # Return order CRUD
│       │   ├── subscriptions.ts   # Subscription CRUD, usage events
│       │   ├── internal.ts        # Internal order creation
│       │   ├── internalStats.ts   # Internal stats endpoints
│       │   ├── search.ts          # Commerce search
│       │   └── stats.ts           # Commerce dashboard stats
│       └── catalog/
│           ├── index.ts           # Mounts all catalog sub-routers
│           ├── products.ts        # Product CRUD
│           ├── skus.ts            # SKU CRUD
│           ├── variants.ts        # Variant CRUD
│           ├── pricingTiers.ts    # Pricing tier CRUD
│           ├── pricingHistory.ts  # Pricing history
│           ├── volumePricing.ts   # Volume pricing CRUD
│           ├── bundles.ts         # Bundle + component CRUD
│           ├── bulkImport.ts      # Bulk import via CSV
│           ├── bulkExport.ts      # Bulk export
│           ├── search.ts          # Catalog search
│           └── stats.ts           # Catalog stats
```

## 5. API Endpoints

All endpoints are prefixed with the paths shown below. Every request (unless noted) requires `x-tenant-id` header. Most also use `x-user-id` for audit trail.

### 5.1 Leads `/api/leads` (opportunity routes canonical at `/api/leads/opportunities/*`)

| Method | Path | Description | Request Body / Query | Response |
|--------|------|-------------|---------------------|----------|
| `GET` | `/` | List leads (cursor pagination, filters) | `?status=&source=&minScore=&createdThisMonth=&cursor=&limit=` | `{ items: Lead[], nextCursor }` |
| `POST` | `/` | Create a lead | `{ companyName, contactName, contactEmail?, contactPhone?, jobTitle?, status?, source?, estimatedValue?, currency?, description?, notes? }` | `Lead` (201) |
| `GET` | `/search` | Universal lead search | `?q=&limit=` | `Array<{ id, type, title, subtitle, status, url }>` |
| `POST` | `/import` | Import leads CSV (multipart) | `file` (CSV, max 5000 rows) | `{ message, total, imported, skipped }` (201) |
| `GET` | `/conversions` | Lead conversion history | `?limit=` | `LeadConversion[]` |
| `POST` | `/merge` | Merge duplicate leads | `{ primaryId, duplicateId, fieldChoices? }` | `{ survivorId }` |
| `GET` | `/duplicates` | Find duplicate leads | — | `{ pairs: [{ a, b, similarity }] }` |
| `GET` | `/export` | Export leads as CSV | `?format=csv` | CSV file download |
| `PATCH` | `/bulk` | Bulk operation | `{ ids, action: "stage"\|"owner"\|"delete", value? }` | `{ updated }` |
| `GET` | `/territories` | List territories | — | `Territory[]` |
| `POST` | `/territories` | Create territory | `{ name, description?, region? }` | `Territory` (201) |
| `DELETE` | `/territories/:id` | Delete territory | — | `{ ok }` |
| `GET` | `/stats` | Lead stats | — | `{ total, totalLeads, thisMonth, growthRate }` |
| `GET` | `/stats/by-source` | Leads grouped by source | — | `[{ source, count }]` |
| `GET` | `/stats/by-status` | Leads grouped by status | — | `[{ status, count }]` |
| `GET` | `/stats/score-distribution` | Score buckets | — | `[{ range, count }]` |
| `GET` | `/stats/qualified` | Qualified lead count | — | `{ count, qualified }` |
| `GET` | `/pipeline/kanban` | Leads grouped by stage (Kanban) | — | `Record<stage, Lead[]>` |
| `GET` | `/pipeline/summary` | Pipeline summary by stage | — | `{ totalValue, pipelineValue, stages }` |
| `GET` | `/forecast` | Forecast by close month | — | `[{ month, totalValue, weightedValue, count }]` |
| `GET` | `/metrics/conversion-rate` | Lead → opp conversion rate | — | `{ rate, conversionRate, percentage }` |
| `GET` | `/metrics/new-this-month` | Leads created this month | — | `{ count, total }` |
| `GET` | `/metrics/score-overview` | Score overview (hot/warm/cold) | — | `{ avgScore, hotCount, warmCount, coldCount }` |
| `GET` | `/metrics/trend` | Monthly trend (12 months) | — | `[{ month, label, count, value, converted }]` |
| `GET` | `/metrics/avg-response-time` | Avg response time | — | `{ avgMinutes, minutes, avgHours, hours, label, value }` |
| `GET` | `/metrics/avg-deal-size` | Avg opportunity value | — | `{ avgDealSize, average }` |
| `GET` | `/metrics/quota-attainment` | Quota attainment % | — | `{ attainment, pct, dealsWonMtd, quotaDeals, reps }` |
| `GET` | `/score-distribution` | Score distribution | — | `{ buckets, distribution }` |
| `GET` | `/stage-history` | Recent stage changes | `?limit=` | `[{ id, leadName, fromStage, toStage, changedAt }]` |
| `GET` | `/activities/recent` | Recent activities | `?limit=` | `{ items }` |
| `GET` | `/history/recent` | Recent field history | `?limit=` | `{ history }` |
| `GET` | `/attachments/recent` | Recent attachments | — | `{ files, totalCount }` |
| `GET` | `/:id` | Get lead by ID | — | `Lead & { activities }` |
| `PUT/PATCH` | `/:id` | Update lead | `{ status?, estimatedValue?, notes?, description?, ownerId? }` | `Lead` |
| `DELETE` | `/:id` | Delete lead | — | 204 |
| `POST` | `/:id/convert` | Convert lead to opportunity | `{ opportunityName?, stage?, estimatedValue?, probability?, closeDate? }` | `{ message, opportunity }` (201) |
| `GET` | `/:id/activities` | List lead activities | — | `LeadActivity[]` |
| `POST` | `/:id/activities` | Log activity | `{ type, description }` | `LeadActivity` (201) |
| `GET` | `/:id/score-history` | Score history | — | `[{ score, computedAt, breakdown }]` |
| `POST` | `/:id/score-history` | Record score entry | `{ score, breakdown? }` | `LeadScoreHistory` (201) |
| `GET` | `/:id/history` | Field history | — | `[{ field, oldValue, newValue, changedBy, changedAt }]` |
| `GET` | `/opportunities` | List opportunities | `?stage=&cursor=&limit=` | `{ items, nextCursor }` |
| `POST` | `/opportunities` | Create opportunity | `{ name, companyName, stage?, estimatedValue?, closeDate?, ... }` | `Opportunity` (201) |
| `GET` | `/opportunities/kanban` | Opportunities by stage | — | `Record<stage, Opportunity[]>` |
| `GET` | `/opportunities/forecast` | Forecast totals by category | — | `{ totals, currency }` |
| `GET` | `/opportunities/win-loss` | Win/loss analysis | `?period=&repId=` | `{ won, lost, byReason, byRep, byProduct, byCompetitor }` |
| `GET` | `/opportunities/cycle-time` | Cycle time analysis | — | `{ avgDays, byStage }` |
| `GET` | `/opportunities/risk-summary` | At-risk summary | — | `{ atRiskCount, avgRiskScore }` |
| `GET` | `/opportunities/next-action/top` | Next action for top deal | — | `{ action, reason, dueDate, opportunityName }` |
| `GET` | `/opportunities/top-deal/stage` | Top deal stage progress | — | `{ opportunityName, currentStage, stages, allStages }` |
| `GET` | `/opportunities/contacts/summary` | Contact role summary | — | `{ contacts }` |
| `GET` | `/opportunities/team/summary` | Deal team summary | — | `{ members }` |
| `GET` | `/opportunities/:id` | Get opportunity | — | `Opportunity` |
| `PUT/PATCH` | `/opportunities/:id` | Update opportunity | `{ stage?, forecastCategory?, closeProbability?, estimatedValue?, closeDate?, lostReason?, ... }` | `Opportunity` |
| `DELETE` | `/opportunities/:id` | Delete opportunity | — | 204 |
| `GET` | `/opportunities/:id/risk-score` | Risk score calculation | — | `{ score, factors }` |
| `GET` | `/opportunities/:id/next-action` | Next action recommedation | — | `{ action, reason, dueDate }` |
| `GET` | `/opportunities/:id/contacts` | List opportunity contacts | — | `[{ contactId, role }]` |
| `POST` | `/opportunities/:id/contacts` | Add contact to opportunity | `{ contactId, role }` | `OpportunityContact` (201) |
| `DELETE` | `/opportunities/:id/contacts/:contactId` | Remove contact | — | 204 |
| `GET` | `/opportunities/:id/team` | List deal team | — | `[{ userId, name, role }]` |
| `POST` | `/opportunities/:id/team` | Add team member | `{ userId, role }` | `DealTeamMember` (201) |
| `DELETE` | `/opportunities/:id/team/:userId` | Remove team member | — | 204 |
| `PATCH` | `/opportunities/:id/forecast-override` | Manager forecast override | `{ forecastCategory, overrideNote? }` | `Opportunity` |
| `GET` | `/opportunities/:id/stage-history` | Stage history (per opp) | — | `[]` (placeholder) |
| `GET` | `/contacts/:contactId/opportunity-roles` | Contact's opp roles | — | `[{ opportunityId, opportunityName, role }]` |
| `GET` | `/assignment-rules` | List assignment rules | — | `LeadAssignmentRule[]` |
| `POST` | `/assignment-rules` | Create assignment rule | `{ name, conditions[], assignTo?, method, priority?, isActive? }` | `LeadAssignmentRule` (201) |
| `POST` | `/assignment-rules/evaluate` | Dry-run evaluation | `{ lead attributes }` | `{ matched, rule, assignment }` |
| `PATCH` | `/assignment-rules/:id` | Update rule | `{ name?, conditions?, assignTo?, method?, priority?, isActive? }` | `LeadAssignmentRule` |
| `DELETE` | `/assignment-rules/:id` | Delete rule | — | 204 |

**Internal stats** (mounted at `/internal` on leads, for reports-service):
- `GET /internal/pipeline/value?tenantId=` → `{ value, currency }`
- `GET /internal/stats/conversion?tenantId=` → `{ value }`

**DLQ** (mounted at `/internal/events/dlq` on leads):
- `GET /internal/events/dlq` → `{ data, limit, offset }`
- `POST /internal/events/dlq/:id/replay` → `{ success, id, replayedAt }`
- `DELETE /internal/events/dlq/:id` → `{ success, id }`

### 5.2 Presales `/api/presales`

| Method | Path | Description | Request Body / Query | Response |
|--------|------|-------------|---------------------|----------|
| `GET` | `/` | List requests | `?status=&priority=` | `PresalesRequest[]` |
| `POST` | `/` | Create request | `{ title, description, priority?, targetDate?, ... }` | `PresalesRequest` (201) |
| `GET` | `/search` | Search requests | `?q=&limit=` | `Array<{ id, type, title, subtitle, status, url }>` |
| `GET` | `/metrics/win-rate` | Win rate metric | — | `{ rate, won, closed }` |
| `GET` | `/metrics/stage-distribution` | Stage distribution | — | `[{ stage, count }]` |
| `GET` | `/proposals` | List proposals | `?limit=` | `ArchitectureProposal[]` |
| `GET` | `/proposals/recent` | Recent proposals | `?limit=` | `ArchitectureProposal[]` |
| `GET` | `/proposals/stats/sent` | Proposals sent count | — | `{ count, total }` |
| `PUT` | `/proposals/:proposalId/approve` | Approve proposal | — | `ArchitectureProposal` |
| `GET` | `/proposals/:proposalId/bom` | List BOM items for proposal | — | `BomItem[]` |
| `POST` | `/proposals/:proposalId/bom` | Add BOM item | `{ description, partNumber?, quantity?, unitCost?, ... }` | `BomItem` (201) |
| `DELETE` | `/proposals/:proposalId/bom/:itemId` | Delete BOM item | — | 204 |
| `GET` | `/:id/bom` | BOM via first proposal | — | `BomItem[]` |
| `POST` | `/:id/bom` | Add BOM item (auto-create proposal) | `{ description, ... }` | `BomItem` (201) |
| `PATCH` | `/:id/bom/:itemId` | Update BOM item | `{ quantity?, unitCost? }` | `BomItem` |
| `DELETE` | `/:id/bom/:itemId` | Delete BOM item | — | 204 |
| `POST` | `/:id/submit` | Submit for review | — | `PresalesRequest` |
| `POST` | `/:id/approve` | Approve request | — | `PresalesRequest` |
| `POST` | `/:id/reject` | Reject request | `{ reason? }` | `PresalesRequest` |
| `GET` | `/engagements` | List engagements | `?stage=` | `PresalesEngagement[]` |
| `GET` | `/engagements/kanban` | Engagements by stage | — | `Record<stage, Engagement[]>` |
| `POST` | `/engagements` | Create engagement | `{ title, customerName?, type?, stage?, ... }` | `PresalesEngagement` (201) |
| `GET` | `/engagements/:id` | Get engagement | — | `PresalesEngagement` |
| `PATCH` | `/engagements/:id` | Update engagement | — | `PresalesEngagement` |
| `POST` | `/engagements/:id/approve` | Approve engagement | — | `PresalesEngagement` |
| `GET` | `/engagements/:id/linked-opportunity` | Linked opportunity | — | `Opportunity` (proxied) |
| `GET` | `/engagements/:id/linked-quotes` | Linked quotes | — | `Quotation[]` (proxied) |
| `GET` | `/engagements/:id/assessment` | Get assessment | — | `PresalesAssessment` |
| `POST` | `/engagements/:id/assessment` | Upsert assessment | — | `PresalesAssessment` |
| `GET` | `/engagements/:id/solution-design` | Get solution design | — | `PresalesSolutionDesign` |
| `POST` | `/engagements/:id/solution-design` | Upsert solution design | — | `PresalesSolutionDesign` |
| `GET` | `/engagements/:id/solution-components` | List components | — | `SolutionComponent[]` |
| `POST` | `/engagements/:id/solution-components` | Add component | `{ name, category?, description?, ... }` | `SolutionComponent` (201) |
| `GET` | `/engagements/:id/effort-estimates` | List effort estimates | — | `EffortEstimate[]` |
| `POST` | `/engagements/:id/effort-estimates` | Add effort estimate | `{ role, phase, hours, rate?, ... }` | `EffortEstimate` (201) |
| `GET` | `/engagements/:id/proposal-versions` | List proposal versions | — | `ProposalVersion[]` |
| `POST` | `/engagements/:id/proposal-versions` | Add version | `{ version, title, summary?, ... }` | `ProposalVersion` (201) |
| `GET` | `/engagements/:id/competitor-analysis` | List competitor analysis | — | `CompetitorAnalysis[]` |
| `POST` | `/engagements/:id/competitor-analysis` | Add analysis | `{ competitorName, strengths?, ... }` | `CompetitorAnalysis` (201) |
| `GET` | `/engagements/:id/win-themes` | List win themes | — | `WinTheme[]` |
| `POST` | `/engagements/:id/win-themes` | Add win theme | `{ theme, proofPoints?, priority? }` | `WinTheme` (201) |
| `GET` | `/engagements/:id/bom/cost` | BOM total cost | — | `{ engagementId, totalCost, currency, itemCount }` |
| `GET` | `/engagements/:id/bom` | List engagement BOM | — | `EngagementBomItem[]` |
| `POST` | `/engagements/:id/bom` | Add BOM item | — | `EngagementBomItem` (201) |
| `DELETE` | `/engagements/:id/bom/:itemId` | Delete BOM item | — | 204 |
| `POST` | `/engagements/:id/convert-to-quote` | Convert to quote | — | `{ message, engagement, event }` |
| `POST` | `/engagements/:id/advance` | Advance to next stage | — | `PresalesEngagement` |
| `POST` | `/engagements/:id/lost` | Mark as lost | `{ reason? }` | `PresalesEngagement` |
| `GET` | `/assessments` | List all assessments | `?cursor=&limit=` | `{ items, nextCursor }` |
| `GET` | `/demos` | Upcoming demos | `?limit=` | `PresalesEngagement[]` |
| `GET` | `/rfps` | RFP engagements | — | `PresalesEngagement[]` |
| `GET` | `/pocs` | POC engagements | — | `PresalesEngagement[]` |
| `GET` | `/se-workload` | SE workload | — | `{ engineers, total }` |
| `GET` | `/stats/active-demos` | Active demo count | — | `{ count, total, label, value }` |
| `GET` | `/stats/avg-demo-duration` | Avg demo duration | — | `{ hours, minutes, avgDuration, label, value }` |
| `GET` | `/stats/win-rate-by-product` | Win rate by product | — | `{ products }` |
| `GET` | `/stats/technical-win-rate` | Technical win rate | — | `{ rate, won, lost, total, label, value }` |
| `GET` | `/stats/bom-value` | Total BOM value | — | `{ total, label, value }` |
| `GET` | `/stats/by-stage` | Engagements by stage | — | `{ stages, bars }` |
| `GET` | `/stats/se-workload` | SE workload stats | — | `{ engineers, avgLoad }` |
| `GET` | `/stats/demo-to-opportunity-rate` | Demo → opp rate | — | `{ rate, ... }` |

### 5.3 Vendors `/api/vendors`

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/` | List vendors (cursor pagination) |
| `POST` | `/` | Create vendor |
| `GET` | `/search` | Search vendors |
| `GET` | `/list` | Simple sorted list |
| `GET` | `/performance` | Aggregate performance scores |
| `GET` | `/invoices` | Vendor invoices (proxied to procurement) |
| `GET` | `/products/search` | Cross-vendor product search |
| `GET` | `/deal-registrations` | List all deal registrations |
| `POST` | `/deal-registrations` | Create deal registration |
| `PUT` | `/deal-registrations/:id` | Update deal registration |
| `GET` | `/contracts` | List vendor contracts |
| `POST` | `/contracts` | Create contract |
| `PUT` | `/contracts/:contractId` | Update contract |
| `DELETE` | `/contracts/:contractId` | Delete contract |
| `GET` | `/contracts/products` | Products under active contracts |
| `GET` | `/contracts/contacts` | Contacts under active contracts |
| `GET` | `/evaluations` | List evaluations (proxied) |
| `POST` | `/evaluations` | Create evaluation (proxied) |
| `GET` | `/evaluations/contacts` | Eval contacts (proxied) |
| `GET` | `/evaluations/products` | Eval products (proxied) |
| `GET` | `/evaluations/:id/scorecard` | Eval scorecard (proxied) |
| `GET` | `/stats/active` | Active vendor count |
| `GET` | `/stats/avg-lead-time` | Avg lead time (proxied) |
| `GET` | `/stats/on-time-delivery` | On-time delivery rate (proxied) |
| `GET` | `/stats/quality-score` | Avg quality score (proxied) |
| `GET` | `/stats/contracts-expiring` | Contracts expiring within 30 days |
| `GET` | `/stats/performance` | Vendor performance ranking |
| `GET` | `/stats/spend-by-vendor` | Spend by vendor (proxied) |
| `GET` | `/stats/delivery-trend` | Delivery trend (proxied) |
| `GET` | `/:id` | Get vendor (with contacts) |
| `PUT/PATCH` | `/:id` | Update vendor |
| `DELETE` | `/:id` | Delete vendor |
| `GET` | `/:id/scorecards` | List vendor scorecards |
| `POST` | `/:id/scorecards` | Create scorecard |
| `GET` | `/:id/contacts` | List vendor contacts |
| `POST` | `/:id/contacts` | Create contact |
| `PATCH` | `/:id/contacts/:contactId` | Update contact |
| `DELETE` | `/:id/contacts/:contactId` | Delete contact |
| `GET` | `/:id/products` | List vendor products |
| `POST` | `/:id/products` | Create product |
| `PATCH` | `/:id/products/:productId` | Update product |
| `DELETE` | `/:id/products/:productId` | Delete product |
| `GET` | `/:id/evaluations` | Vendor evaluations (proxied) |
| `POST` | `/:id/evaluations` | Create evaluation (proxied) |
| `GET` | `/:id/deal-registrations` | Per-vendor deal registrations |
| `POST` | `/:id/deal-registrations` | Create per-vendor deal registration |
| `PATCH` | `/:id/deal-registrations/:regId` | Update per-vendor deal registration |

### 5.4 Quotations `/api/quotations` (also `/api/quotes`)

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/` | List quotations (cursor pagination, filters) |
| `POST` | `/` | Create quotation |
| `GET` | `/search` | Search quotations |
| `GET` | `/expiring` | Quotes expiring in 7 days |
| `GET` | `/approvals` | Pending approval queue |
| `GET` | `/metrics/win-rate` | Quote win rate |
| `GET` | `/metrics/average-value` | Avg quote value |
| `GET` | `/metrics/status-distribution` | Status distribution |
| `GET` | `/discount-rules` | List discount rules |
| `POST` | `/discount-rules` | Create discount rule |
| `PATCH` | `/discount-rules/:ruleId` | Update discount rule |
| `DELETE` | `/discount-rules/:ruleId` | Delete discount rule |
| `GET` | `/cpq-rules` | List CPQ rules |
| `POST` | `/cpq-rules` | Create CPQ rule |
| `GET` | `/cpq-rules/analytics` | CPQ analytics |
| `POST` | `/cpq-rules/simulate` | Simulate CPQ rules |
| `GET` | `/cpq-rules/:id` | Get CPQ rule |
| `PATCH` | `/cpq-rules/:id` | Update CPQ rule |
| `DELETE` | `/cpq-rules/:id` | Delete CPQ rule (soft) |
| `GET` | `/stats/open` | Open quotes count |
| `GET` | `/stats/sent-today` | Sent today count |
| `GET` | `/stats/avg-value` | Average quote value |
| `GET` | `/stats/by-stage` | Quotes by status |
| `GET` | `/stats/win-rate` | Win rate |
| `GET` | `/stats/value-trend` | Value trend by month |
| `GET` | `/stats/expiring-soon` | Expiring soon count |
| `GET` | `/currencies` | Supported currencies |
| `GET` | `/quote-templates` | List templates |
| `POST` | `/quote-templates` | Create template |
| `GET` | `/quote-templates/:id` | Get template |
| `PATCH` | `/quote-templates/:id` | Update template |
| `DELETE` | `/quote-templates/:id` | Delete template |
| `POST` | `/quote-templates/:id/apply/:quoteId` | Apply template to quote |
| `GET` | `/tax-rates` | List tax rates |
| `POST` | `/tax-rates` | Create tax rate |
| `GET` | `/tax-rates/:id` | Get tax rate |
| `PATCH` | `/tax-rates/:id` | Update tax rate |
| `DELETE` | `/tax-rates/:id` | Delete tax rate |
| `GET` | `/analytics/win-loss` | Win/loss analysis |
| `GET` | `/analytics/cycle-time` | Cycle time analysis |
| `GET` | `/analytics/discount` | Discount analytics |
| `GET` | `/analytics/conversion-rate` | Conversion rate analysis |
| `GET` | `/:id` | Get quote (with line items + approvals) |
| `PATCH` | `/:id` | Update quote fields |
| `DELETE` | `/:id` | Delete quote (draft/rejected only) |
| `PUT` | `/:id/status` | Update status |
| `POST` | `/:id/submit` | Submit for approval |
| `POST` | `/:id/approve` | Approve quote |
| `POST` | `/:id/reject` | Reject quote |
| `POST` | `/:id/send` | Send quote |
| `POST` | `/:id/convert-to-order` | Convert to order |
| `POST` | `/:id/extend-expiry` | Extend expiry date |
| `PATCH` | `/:id/customer-response` | Customer accept/reject |
| `GET` | `/:id/pdf` | Export as PDF |
| `POST` | `/:id/duplicate` | Duplicate quote |
| `POST` | `/:id/configure` | Configure bundle (CPQ) |
| `POST` | `/:id/apply-discount` | Apply discount to line item |
| `POST` | `/:id/send-for-signature` | Request e-signature |
| `POST` | `/sign/:token` | E-signature callback |
| `GET` | `/:id/versions` | List versions |
| `POST` | `/:id/versions` | Create version snapshot |
| `POST` | `/:id/versions/:versionId/restore` | Restore version |
| `GET` | `/:id/line-items` | List line items |
| `POST` | `/:id/line-items` | Add line item |
| `DELETE` | `/:id/line-items/:lineItemId` | Delete line item |
| `POST` | `/:id/items` | Add item (alias) |
| `PATCH` | `/:id/items/:itemId` | Update item (alias) |
| `DELETE` | `/:id/items/:itemId` | Delete item (alias) |
| `GET` | `/:id/comments` | List comments |
| `POST` | `/:id/comments` | Add comment |
| `DELETE` | `/:id/comments/:commentId` | Delete comment |
| `POST` | `/:id/track-view` | Track public view (token-based) |
| `GET` | `/:id/view-events` | View events |
| `PUT` | `/approvals/:approvalId/decide` | Decide approval |
| `PUT` | `/quotations/approvals/:approvalId/decide` | Decide approval (alias) |
| `POST` | `/:id/calculate-tax` | Calculate tax |

**Internal** (for reports-service):
- `GET /internal/stats/win-rate?tenantId=` → `{ value }`

**DLQ** (mounted at `/internal/events/dlq` on quotations):
- `GET /internal/events/dlq` → `{ data, limit, offset }`
- `POST /internal/events/dlq/:id/replay` → `{ success, id, replayedAt }`
- `DELETE /internal/events/dlq/:id` → `{ success, id }`

### 5.5 CRM `/api/crm`

Mounted sub-routers with their CRUD patterns:

| Mount | Router | Key Endpoints |
|-------|--------|---------------|
| `/accounts` | `accountsRouter` | CRUD, team, health scores, activities, contacts |
| `/contacts` | `contactsRouter` | CRUD, merge, GDPR, account links |
| `/deals` | `dealsRouter` | CRUD, stage, team, forecast override |
| `/leads` | `leadsRouter` | CRM-specific leads CRUD |
| `/activities` | `activitiesRouter` | Activity CRUD |
| `/activity-log` | `activityLogRouter` | Activity log (paginated, filtered) |
| `/ai-recommendations` | `aiRecommendationsRouter` | AI recommendations CRUD |
| `/tasks` | `tasksRouter` | Task CRUD |
| `/notes` | `notesRouter` | Notes CRUD |
| `/segments` | `segmentsRouter` | Segment CRUD |
| `/territories` | `territoriesRouter` | Territory CRUD |
| `/search` | `searchRouter` | Global CRM search |
| `/stats` | `statsRouter` | CRM dashboard stats |
| `/favorites` | `favoritesRouter` | Favorite management |
| `/saved-views` | `savedViewsRouter` | Saved view CRUD |
| `/playbooks` | `playbooksRouter` | Playbook CRUD + trigger |
| `/nps-surveys` | `npsSurveysRouter` | NPS survey CRUD |
| `/lost-reasons` | `lostReasonsRouter` | Lost reason management |
| `/csv-import` | `csvImportRouter` | CSV import |
| `/internal` | `internalRouter` | Cross-service internal endpoints |
| `/dlq` | `dlqRouter` | DLQ management |

### 5.6 Marketing `/api/marketing`

| Mount | Router | Key Endpoints |
|-------|--------|---------------|
| `/` | `marketingRouter` | Base routes |
| `/campaigns` | `campaignsRouter` | Campaign CRUD, members, A/B tests, send queue |
| `/scoring` | `scoringRouter` | Lead scoring compute, rules, history |
| `/scoring-rules` | `scoringRouter` | Same router as scoring |
| `/scoring-models` | `scoringModelsRouter` | Scoring model CRUD |
| `/email-templates` | `emailTemplatesRouter` | Email template CRUD |
| `/email-events` | `emailEventsRouter` | Email event ingestion + stats |
| `/deliverability` | `deliverabilityRouter` | Deliverability + suppression list |
| `/automation` | `automationRouter` (also at `/api/automation`) | Sequences + runs |
| `/attribution` | `attributionRouter` (also at `/api/attribution`) | Attribution models + results |
| `/search` | `searchRouter` | Marketing search |
| `/internal` | `internalRouter` | Internal endpoints |
| `/stats` | `statsRouter` | Marketing dashboard stats |

### 5.7 Commerce `/api/commerce`

| Mount | Router | Key Endpoints |
|-------|--------|---------------|
| `/` | `commerceRouter` | Base routes |
| `/orders` | `ordersRouter` | Order CRUD, line items, fulfillment |
| `/invoices` | `invoicesRouter` | Invoice CRUD, payments |
| `/contracts` | `contractsRouter` | Contract CRUD, billing schedules |
| `/return-orders` | `returnOrdersRouter` | Return order CRUD |
| `/search` | `searchRouter` | Commerce search |
| `/internal` | `internalRouter` | Internal order creation |
| `/internal-stats` | `internalStatsRouter` | Internal stats |
| `/stats` | `statsRouter` | Commerce dashboard stats |

### 5.8 Catalog `/api/catalog`

| Mount | Router | Key Endpoints |
|-------|--------|---------------|
| `/products` | `productsRouter` | Product CRUD |
| `/skus` | `skusRouter` | SKU CRUD |
| `/variants` | `variantsRouter` | Variant CRUD |
| `/pricing-tiers` | `pricingTiersRouter` | Pricing tier CRUD |
| `/pricing-history` | `pricingHistoryRouter` | Pricing history |
| `/volume-pricing` | `volumePricingRouter` | Volume pricing CRUD |
| `/bundles` | `bundlesRouter` | Bundle + component CRUD |
| `/bulk-import` | `bulkImportRouter` | Bulk import CSV |
| `/bulk-export` | `bulkExportRouter` | Bulk export |
| `/search` | `searchRouter` | Catalog search |
| `/stats` | `statsRouter` | Catalog stats |

## 6. Database Schema

The service uses a **single PostgreSQL database** with all tables sharing the same connection via Drizzle ORM. All tables use UUID primary keys (`gen_random_uuid()`) and are multi-tenant via `tenant_id` column.

### 6.1 Leads / Opportunities Domain

| Table | Type | Key Columns |
|-------|------|-------------|
| `leads` | Main | `id, tenant_id, owner_id, company_name, contact_name, status` (enum: new/contacted/qualified/unqualified/converted), `source` (enum), `estimated_value, lead_score, merged_into, branch_id` |
| `lead_stage_history` | History | `lead_id → leads, from_stage, to_stage, changed_by_id` |
| `lead_field_history` | Audit | `lead_id → leads, field, old_value, new_value, changed_by` |
| `lead_score_history` | Score | `lead_id → leads, score, breakdown (jsonb)` |
| `lead_activities` | Activity | `lead_id → leads, opportunity_id → opportunities, user_id, type, description` |
| `lead_conversions` | Audit | `lead_id, opportunity_id, converted_by_id` (raw SQL table) |
| `lead_territories` | Config | `name, description, region` |
| `lead_assignment_rules` | Config | `conditions (jsonb), assign_to, method` (round_robin/specific), `priority, is_active` |
| `opportunities` | Main | `id, tenant_id, owner_id, lead_id → leads, name, stage` (enum), `forecast_category` (enum), `close_probability, estimated_value, close_date, lost_reason, converted_to_project_at, converted_project_id, forecast_override*, branch_id` |
| `opportunity_contacts` | Junction | `opportunity_id, contact_id` (PK), `role` |
| `deal_team` | Junction | `opportunity_id, user_id` (PK), `role` |

### 6.2 Presales Domain

| Table | Key Columns |
|-------|-------------|
| `presales_requests` | `status` (enum), `priority` (enum), `assigned_to_id, opportunity_id, title, technical_requirements, customer_environment, competitor_info, branch_id` |
| `presales_architecture_proposals` | `request_id → requests, title, architecture_notes, vendor_ids[], is_approved, approved_by_id, version` |
| `presales_bom_items` | `proposal_id → proposals, part_number, description, vendor_id, quantity, unit_cost` |
| `presales_engagements` | `type, stage` (enum), `owner_id, se_id, pm_id, opportunity_id, estimated_value, scheduled_at, rfp_deadline, demo_notes, outcome, competitor_info, branch_id` |
| `presales_assessments` | `engagement_id → engagements, customer_requirements, technical_constraints, recommended_solution` |
| `presales_engagement_bom_items` | `engagement_id → engagements, sku_id, sku_code, quantity, unit_price` |
| `presales_solution_designs` | `engagement_id → engagements, solution_overview, architecture_notes, implementation_plan, linked_articles, diagram_refs` |

Additional raw SQL tables: `presales_solution_components`, `presales_effort_estimates`, `presales_proposal_versions`, `presales_competitor_analysis`, `presales_win_themes`

### 6.3 Vendors Domain

| Table | Key Columns |
|-------|-------------|
| `vendors` | `tier` (enum), `partner_number, website, is_active` |
| `vendor_contacts` | `vendor_id → vendors, first_name, last_name, email, phone, role, is_primary` |
| `vendor_products` | `vendor_id → vendors, name, sku, category, licensing_model` (enum), `unit_cost, currency` |
| `vendor_deal_registrations` | `vendor_id → vendors, opportunity_id, registration_number, status, expires_at` |
| `vendor_contracts` | `vendor_id → vendors, title, status` (enum), `start_date, end_date, value` |
| `vendor_scorecards` | Raw SQL table: `period_start/end, on_time_delivery_pct, quality_pct, price_competitiveness, responsiveness, overall_score, grade` |

### 6.4 Quotations Domain

| Table | Key Columns |
|-------|-------------|
| `quotations` | `opportunity_id, created_by_id, quote_number` (unique), `title, status` (enum), `currency, subtotal, discount_amount, tax_amount, total, margin_percent, valid_until, sent_at, accepted_at, approval_status, approval_threshold, esig_status` (enum), `esig_provider_id, esig_signed_at, branch_id, template_id, exchange_rate, tax_rate_id, shipping_amount, view_token` (unique), `first_viewed_at, rejection_reason, payment_terms` |
| `quote_line_items` | `quotation_id → quotes, product_id, vendor_id, description, quantity, unit_cost, unit_price, discount_percent, line_total, sort_order, sku` |
| `quote_approvals` | `quotation_id → quotes, requested_by_id, approved_by_id, status` (enum), `reason` |
| `quote_discount_rules` | `name, discount_type, discount_value, min_quantity, max_discount_percent, requires_approval, approval_threshold_percent` |
| `quotation_versions` | `quotation_id → quotes, version_number, snapshot` (jsonb), `created_by_id` |
| `cpq_rules` | `product_id, rule_type, source_option_id, target_option_id, condition` (jsonb), `price_adjustment, price_adjustment_type, error_message, trigger_count` |
| `quote_templates` | `name, layout, logo_url, primary_color, sections` (jsonb), `is_default` |
| `tax_rates` | `name, rate, region, is_default` |
| `quote_comments` | `quotation_id → quotes, user_id, text` |
| `quote_view_events` | `quotation_id → quotes, viewed_at, ip_country, duration_sec, token` |

### 6.5 CRM Domain

| Table | Key Columns |
|-------|-------------|
| `crm_segments` | `name, description, color` |
| `crm_territories` | `name, assigned_user_id, rules` (jsonb) |
| `crm_accounts` | `company_name, industry, size_tier` (enum), `website, billing_address, owner_id, segments[]`, `converted_from_lead_id, territory_id → territories, parent_account_id, branch_id` |
| `crm_contacts` | `first_name, last_name, email, phone, job_title, relationship_type` (enum), `is_deleted, engagement_score, last_contacted_at, opted_out, gdpr_consent_date/source/scope` |
| `crm_contact_accounts` | `contact_id → contacts, account_id → accounts, relationship_type` |
| `crm_activities` | `entity_type, entity_id, activity_type, subject, due_date, completed_at, assigned_to_user_id, outcome, status` |
| `crm_playbooks` | `name, linked_stage, is_active, steps` (jsonb) |
| `crm_account_health_scores` | `account_id → accounts, health_score, churn_risk, components` (jsonb) |
| `crm_ai_recommendations` | `opportunity_id, skill_type, recommendation, reasoning, confidence, actions` (jsonb) |
| `crm_nps_surveys` | `account_id, contact_id, score, comment, category, survey_token` (unique) |
| `account_team` | Junction: `account_id, user_id, role` |
| `account_health_history` | `account_id → accounts, score, components` (jsonb) |

### 6.6 Marketing Domain

| Table | Key Columns |
|-------|-------------|
| `marketing_campaigns` | `type` (enum), `start_date, end_date, budget, spent, approval_status, approved_by, approved_at, template_id, status` (enum), `branch_id` |
| `marketing_campaign_members` | `campaign_id → campaigns, member_id, member_type` (enum) |
| `marketing_email_events` | `campaign_id → campaigns, recipient_id, event_type` (enum), `metadata` (jsonb) |
| `marketing_lead_scores` | `lead_id, score, qualification_threshold, is_qualified` |
| `marketing_email_sends` | `campaign_id → campaigns, subject, html_body, text_body, recipient_list_ids` (jsonb), `status` |
| `marketing_automation_sequences` | `trigger_type, trigger_config` (jsonb), `steps/nodes/edges` (jsonb), `is_active` |
| `marketing_automation_runs` | `sequence_id → sequences, contact_id, current_step, status` |
| `marketing_scoring_rules` | `signal_type` (enum), `condition` (jsonb), `points, is_active, model_id, rule_category, decay_pct` |
| `marketing_scoring_models` | `name, description, is_default` |
| `marketing_email_templates` | `name, category, html, text_content, merge_fields` (jsonb), `is_system` |
| `marketing_campaign_ab_tests` | `campaign_id → campaigns, variants` (jsonb), `split_pct, winner_metric, winner_after_h, winner_variant, status` |
| `marketing_campaign_send_queue` | `campaign_id → campaigns, recipient_id, recipient_type, recipient_email, template_id, status` |
| `marketing_suppression_list` | `email, reason` |

### 6.7 Commerce Domain

| Table | Key Columns |
|-------|-------------|
| `commerce_orders` | `quotation_id, customer_id, auto_project_id, order_number, status` (enum), `currency, subtotal, tax_amount, total, confirmed_at, cancelled_at, cancellation_reason, branch_id` |
| `commerce_order_line_items` | `order_id → orders, sku_id, description, quantity, shipped_quantity, unit_price, line_total` |
| `commerce_invoices` | `order_id, contract_id, credit_note_for_id, invoice_number, invoice_date, due_date, total, outstanding_balance, status, paid_at, payment_method` |
| `commerce_contracts` | `customer_id, predecessor_contract_id, start_date, end_date, value, payment_terms, billing_frequency` (enum), `status` (enum), `renewal_notice_days, branch_id` |
| `commerce_billing_schedules` | `contract_id → contracts, frequency, next_billing_date, is_active` |
| `commerce_return_orders` | `original_order_id → orders, return_number, status, reason, notes, credit_note_id, branch_id` |
| `commerce_subscriptions` | `customer_id, contract_id, plan_name, seats, mrr, billing_cycle` (enum), `status, current_period_start/end, trial_ends_at, metadata` (jsonb) |
| `commerce_usage_events` | `subscription_id → subscriptions, metric_name, quantity, unit_price, billing_period_start/end, metadata` (jsonb) |
| `commerce_deferred_revenue_schedules` | `contract_id → contracts, invoice_id, total/recognized/deferred_amount, start_date, end_date, status` |
| `commerce_revenue_recognition_entries` | `schedule_id → schedules, period_start/end, amount, status, journal_entry_id` |
| `commerce_return_order_lines` | `return_order_id → return_orders, original_order_line_id, sku_id, quantity, unit_price, condition, restock_location` |

### 6.8 Catalog Domain

| Table | Key Columns |
|-------|-------------|
| `catalog_products` | `name, description, category, unit_of_measure, lifecycle_status` (enum), `is_active` |
| `catalog_skus` | `product_id → products, sku_code, variant_attributes` (jsonb), `stock_status` (enum), `tracking_type, is_active` |
| `catalog_pricing_tiers` | `sku_id → skus, tier_name` (enum), `unit_price, currency, effective_from, effective_to` |
| `catalog_pricing_history` | `sku_id, previous_price, new_price, currency, changed_by_id` |
| `catalog_volume_pricing` | `product_id → products, min_qty, max_qty, price_per_unit, currency, label` |
| `catalog_product_bundles` | `name, sku_code, base_price, currency, is_active` |
| `catalog_bundle_components` | `bundle_id → bundles, sku_id → skus, component_name, default_quantity, is_optional, price_contribution, sort_order` |
| `catalog_bulk_import_jobs` | `status, total_records, created/updated_count, error_report` (jsonb) |

### 6.9 Infrastructure

| Table | Key Columns |
|-------|-------------|
| `kafka_processed_events` | `event_id, consumer_id` — idempotency tracking |
| `kafka_dlq` | `topic, event_id, payload, error_message, retry_count, replayed_at` |

### Relationships

```
leads ──→ lead_stage_history (1:N)
leads ──→ lead_field_history (1:N)
leads ──→ lead_score_history (1:N)
leads ──→ lead_activities (1:N)
leads ──→ opportunities (1:N via lead_id)
opportunities ──→ opportunity_contacts (1:N, junction to contacts)
opportunities ──→ deal_team (1:N)
presales_requests ──→ architecture_proposals (1:N)
architecture_proposals ──→ bom_items (1:N)
presales_engagements ──→ presales_assessments (1:1)
presales_engagements ──→ presales_engagement_bom_items (1:N)
presales_engagements ──→ presales_solution_designs (1:1)
vendors ──→ vendor_contacts (1:N)
vendors ──→ vendor_products (1:N)
vendors ──→ vendor_contracts (1:N)
vendors ──→ deal_registrations (1:N)
quotations ──→ quote_line_items (1:N)
quotations ──→ quote_approvals (1:N)
quotations ──→ quotation_versions (1:N)
quotations ──→ quote_comments (1:N)
quotations ──→ quote_view_events (1:N)
crm_accounts ──→ crm_account_health_scores (1:1)
crm_accounts ──→ account_team (1:N)
crm_accounts ──→ account_health_history (1:N)
crm_contacts ──→ crm_contact_accounts (1:N)
commerce_orders ──→ commerce_order_line_items (1:N)
commerce_contracts ──→ commerce_billing_schedules (1:N)
commerce_contracts ──→ commerce_deferred_revenue_schedules (1:N)
commerce_subscriptions ──→ commerce_usage_events (1:N)
commerce_return_orders ──→ commerce_return_order_lines (1:N)
catalog_products ──→ catalog_skus (1:N)
catalog_skus ──→ catalog_pricing_tiers (1:N)
catalog_products ──→ catalog_volume_pricing (1:N)
catalog_product_bundles ──→ catalog_bundle_components (1:N)
```

### Indexes

All `id` columns have primary key indexes. `tenant_id` is the sharding key on every multi-tenant table. Unique indexes exist on:
- `quotations(quote_number)`, `quotations(view_token)`
- `crm_nps_surveys(survey_token)`
- Composite primary keys on junction tables: `opportunity_contacts(opportunity_id, contact_id)`, `deal_team(opportunity_id, user_id)`, `account_team(account_id, user_id)`
- `kafka_processed_events(event_id, consumer_id)` — no explicit unique, but `ON CONFLICT DO NOTHING` in INSERT

## 7. Configuration

All configuration is via environment variables:

| Variable | Default | Description |
|----------|---------|-------------|
| `SALES_DATABASE_URL` | — | PostgreSQL connection string (preferred) |
| `DATABASE_URL` | — | Fallback PostgreSQL connection string |
| `KAFKA_BROKERS` | `localhost:9092` | Comma-separated Kafka broker list |
| `JWT_SECRET` | (required in production) | Secret for e-signature JWT tokens — must be ≥32 chars and not a shipped default (the service refuses to boot in production without it) |
| `NOTIFICATION_SERVICE_URL` | `http://localhost:3011` | Notification service |
| `CRM_SERVICE_URL` | `http://localhost:3019` | CRM service (playbook triggers) |
| `CATALOG_SERVICE_URL` | `http://localhost:3022` | Catalog service (bundle lookup) |
| `PROJECT_SERVICE_URL` | `http://project-service:3000` | Project service (auto-provision) |
| `PROCUREMENT_SERVICE_URL` | `http://localhost:3017` | Procurement service (vendor evals) |
| `MARKETING_SERVICE_URL` | `http://localhost:3020` | Marketing service (score recompute) |
| `QUOTATION_SERVICE_URL` | `http://localhost:3007` | Quotation service (linked quotes) |
| `COMMERCE_SERVICE_URL` | `http://localhost:3021` | Commerce service (order creation) |
| `LEAD_SERVICE_URL` | `http://localhost:3003` | Lead service (self-referencing) |
| `WORKFLOW_SERVICE_URL` | `http://localhost:3012` | Workflow service (events) |
| `APP_BASE_URL` | `https://app.example.com` | App base URL for signing links |
| `LEAD_REP_CLOSED_DEAL_QUOTA` | `10` | Heuristic deal quota per rep |
| `NODE_ENV` | — | Controls debug log output |
| `LOG_LEVEL` | `info` | Pino log level |
| `PORT` | (managed by shared lib) | HTTP listen port (set to 3003) |

## 8. Authentication / Authorization

- **Internal auth**: Requests must include `x-tenant-id` header (UUID). Most endpoints require `x-user-id` (UUID) for audit trail and owner assignment.
- **JWT-based e-signatures**: `/api/quotations/send-for-signature` (alias `/api/quotations/esign/send`) emails the customer a signing link; `POST /api/quotations/sign/:token` verifies the JWT signed with `JWT_SECRET` for secure customer e-signature callbacks.
- **Token-based quote viewing**: `POST /api/quotations/:id/track-view` authenticates via a `?token=` query parameter or body field, checked against `quotations.view_token`.
- **Branch isolation**: Where supported, `x-branch-id` filters data via `auth_tenant_branch_users` join or direct `branch_id` column filtering.
- **Audit**: All create/update/delete/status-change operations emit audit events via `emitAuditEvent()`.

## 9. Middleware

| Middleware | Source | Purpose |
|-----------|--------|---------|
| `initTracing('sales-svc')` | `@Opseron/shared/tracing.js` | OpenTelemetry initialization (run before any imports) |
| `createServiceApp('sales-svc')` | `@Opseron/shared/createService.js` | App factory with JSON parsing, error handling, health check |
| `requestMetricsMiddleware('sales-svc')` | `@Opseron/shared/observability.js` | Request duration/status metrics |
| `multer({ memoryStorage, limits })` | `multer` | CSV file upload handling (10 MB limit) |
| `emitAuditEvent()` | `@Opseron/shared/createService.js` | Audit logging |
| `emitWorkflowEvent()` | `@Opseron/shared/createService.js` | Workflow event emission |
| `publishPlatformEvent()` | `@Opseron/shared/createService.js` | Platform event publishing |
| `errorResponse()` | `@Opseron/shared/errorResponse.js` | Standardized error response helper |
| `checkOptimisticLock()` | `@Opseron/shared/optimisticLock.js` | Optimistic concurrency control (opportunities) |
| `withDlqFallback()` | `@Opseron/shared/kafkaDlqHelper.js` | Kafka consumer error handling with DLQ persistence |

## 10. How to Run Locally

**Prerequisites:** Node.js 20+, PostgreSQL 15+, Kafka (optional for dev)

```bash
# 1. Install dependencies (from monorepo root)
pnpm install

# 2. Set up environment
export SALES_DATABASE_URL="postgresql://user:pass@localhost:5432/sales_svc"
export KAFKA_BROKERS="localhost:9092"

# 3. Run database migrations (using Drizzle Kit from monorepo)
#    (Refer to monorepo root for migration commands)

# 4. Start in development mode (with hot reload)
cd services/sales-svc
pnpm dev                # tsx watch src/server.ts

# 5. Type-check
pnpm typecheck          # tsc --noEmit

# 6. Build for production
pnpm build              # esbuild via shared script

# 7. Start production
pnpm start              # node --enable-source-maps dist/index.mjs
```

### Testing

No test files are present in this service. Testing is handled at the integration/e2e level via the monorepo's test suite. Run from root:

```bash
# (example — verify with monorepo root)
cd ../.. && pnpm test -- --filter sales-svc
```

## 11. Dependencies

### Runtime
| Package | Version | Purpose |
|---------|---------|---------|
| `express` | ^5 | HTTP framework |
| `drizzle-orm` | ^0.45.1 | ORM / query builder |
| `drizzle-zod` | ^0.8.3 | Zod schema generation from Drizzle tables |
| `zod` | ^3.25.76 | Schema validation |
| `pg` | ^8.20.0 | PostgreSQL driver |
| `pino` | ^9 | Structured logging |
| `jsonwebtoken` | ^9 | JWT signing/verification for e-signatures |
| `nanoid` | ^5.1.7 | Unique ID generation |
| `pdfkit` | ^0.18.0 | PDF generation for quote exports |
| `csv-parse` | ^6.2.1 | CSV file parsing |
| `multer` | ^2.1.1 | File upload handling |
| `@Opseron/kafka-client` | workspace:* | Kafka producer/consumer client |
| `@Opseron/schema-registry` | workspace:* | Schema registry client |
| `@Opseron/shared` | workspace:* | Shared utilities (tracing, createService, auth, error handling, observability) |
| `@opentelemetry/api` | ^1.9.0 | OpenTelemetry API |
| `@opentelemetry/sdk-node` | ^0.200.0 | OpenTelemetry Node SDK |
| `@opentelemetry/exporter-trace-otlp-http` | ^0.200.0 | OTLP HTTP trace exporter |
| `@opentelemetry/resources` | ^2.0.0 | Resource detection |
| `@opentelemetry/semantic-conventions` | ^1.32.0 | Semantic convention constants |
| `@opentelemetry/sdk-trace-base` | ^2.0.0 | Base trace SDK |
| `@opentelemetry/instrumentation-express` | ^0.50.0 | Express auto-instrumentation |
| `@opentelemetry/instrumentation-http` | ^0.200.0 | HTTP auto-instrumentation |
| `@opentelemetry/instrumentation-ioredis` | ^0.51.0 | Redis auto-instrumentation |
| `@opentelemetry/instrumentation-kafkajs` | ^0.10.0 | Kafka auto-instrumentation |
| `@opentelemetry/instrumentation-pg` | ^0.54.0 | PostgreSQL auto-instrumentation |

### Dev Dependencies
| Package | Version | Purpose |
|---------|---------|---------|
| `typescript` | ~5.9.2 | TypeScript compiler |
| `tsx` | ^4.21.0 | TypeScript execution engine (dev server) |
| `esbuild` | ^0.27.3 | Bundler for production build |
| `@types/express` | ^5 | Express type definitions |
| `@types/jsonwebtoken` | ^9 | JWT type definitions |
| `@types/multer` | ^1 | Multer type definitions |
| `@types/pdfkit` | ^0.17.5 | PDFKit type definitions |
| `@types/pg` | ^8 | PostgreSQL type definitions |

---

*Generated from source code. Last updated: 2026-07-30*
