# Endpoint Map — Single Source of Truth

Date: 2026-08-04 · Repo: `C:\Users\abdel\OneDrive\Desktop\Opseron`
Scope: every endpoint from **gateway → active service → frontend**, plus widgets, BFF, and the fixes applied this wave.

> Architecture freeze (2026-08-01): only the following services are ACTIVE and may boot/own routes —
> **sales-svc (3003), operations-svc (3007), platform-svc (3009), people-svc (3010), finance-svc (3015),
> api-gateway, auth-service-go (3001), launcher-service (3027), service-service (3028), shared, lib.**
> The other 22 service dirs are decommissioned stubs (comment-only) / empty; none boots an HTTP server or Kafka consumer.

---

## 1. Request flow

```
Browser frontend
  │  call via frontend/shared/lib/apiClient (customFetch → CSRF token + bearer + x-tenant-id + x-branch-id)
  ▼
api-gateway :3000  /api/*   ── authMiddleware → tenantMiddleware → branchAccess → proxyRouter
        │                        makeProxy()/makeProxy-preserve() rewrites prefix → upstream base URL
        ▼
mouth service (sales/operations/platform/people/finance)  → drizzle/Postgres
```

- **Gateway prefix → upstream mount** map lives in `services/api-gateway/src/routes/proxy.ts`.
- **BFF (dashboard aggregation)** lives in `services/api-gateway/src/routes/bff.ts` (circuit-breaker guarded).
- Internal-only endpoints are guarded by `requireInternalToken` (`/internal`, `/api/*/internal/*`).

---

## 2. Active services — upstream mount tables (source of truth)

### sales-svc — `services/sales-svc/src/server.ts` (port 3003)
| mount | file:line | notes |
|---|---|---|
| `/api/leads` | server.ts:27 | |
| ~~`/api/opportunities`~~ | ~~server.ts:28~~ | **alias REMOVED 2026-08-05** — it silently served the *lead* router; opportunity routes live at `/api/leads/opportunities/*` |
| `/api/presales` | server.ts:30 | |
| `/api/vendors` | server.ts:31 | |
| `/api/quotations` | server.ts:32 | |
| `/api/quotes` | server.ts:33 | **alias** of `/api/quotations` |
| `/internal` | server.ts:34 | internal-only win-rate stat |
| `/internal/events/dlq` | server.ts:35 | internal-only quotations DLQ |
| `/api/crm` | server.ts:36 | |
| `/crm` | server.ts:37 | **alias** for BFF internal-summary URLs |
| `/api/marketing` | server.ts:38 | |
| `/api/automation` | server.ts:39 | |
| `/api/attribution` | server.ts:40 | |
| `/api/commerce` | server.ts:41 | |
| `/api/catalog` | server.ts:42 | |
| `/api/leads/assignment-rules` | server.ts:43 | |
| `/healthz` | shared/createService.ts:87 | |

### operations-svc — `services/operations-svc/src/server.ts` (port 3007)
| mount | base:line |
|---|---|
| `/api/projects` | server.ts:16 |
| `/api/tickets` | server.ts:17 |
| `/api/workflows` | server.ts:18 |
| `/api/mrp` | server.ts:19 |
| `/healthz` | shared/createService.ts:87 |

> There is **no `/api/service`** in operations-svc (legacy service-service not mounted here).

### platform-svc — `services/platform-svc/src/server.ts` (port 3009)
| Mount | base:line |
|---|---|
| `/api/knowledge` | server.ts:36 |
| `/api/files` | server.ts:37 |
| `/api/reports` | server.ts:38 |
| `/api/reports/internal` | server.ts:39 |
| `/api/developer` | server.ts:40 |
| `/api/integrations` | server.ts:41 |
| `/api/compliance` | server.ts:42 |
| `/api/config` | server.ts:43 (absorbed from config-service, ADR-001) |
| `/api/copilot` | server.ts:44 |
| `/api/jobs` | server.ts:45 |
| `/api/tenants` | server.ts:46 |
| `/api/relationships` | server.ts:47 |
| `/api/dynamic-objects` | server.ts:48 |
| `/api/import` | server.ts:49 |
| `/api/lifecycle` | server.ts:50 |

### people-svc — `services/people-svc/src/server.ts` (port 3010)
| Mount | base:line |
|---|---|
| `/api/collaboration` | server.ts:17 |
| `/api/collab` | server.ts:18 (alias) |
| `/api/notifications` | server.ts:19 |
| `/api/hr` | server.ts:20 |
| `/api/users` | server.ts:21 |

### finance-svc — `services/finance-svc/src/server.ts` (port 3015)
| Mount | base:line |
|---|---|
| `/api/finance` | server.ts:14 |
| `/api/procurement` | server.ts:15 |

### auth-service-go — `services/auth-service-go/internal/server/server.go` (port 3001)
Gin router, 199 registrations, all reachable via gateway `/api/auth/*` and `/invites/*`. Principal
groups: tenants/branches, auth core, SSO/OAuth2, users/sessions/module-roles, MFA, admin roles, ABAC,
audit, dashboard layout, billing, grants/cross-branch, departments, provisioning, impersonation.

### launcher-service :3027 · service-service :3028
Standalone shells reachable via gateway `/launcher` and `/service` (makeProxy to roots).

---

## 3. Gateway proxy map — external prefix → upstream

`services/api-gateway/src/routes/proxy.ts` (all verified mounted upstream unless marked):

| External prefix | Upstream target |
|---|---|
| `GET /api/search` | fan-out aggregator (17 providers, module-gated) |
| `GET /api/nav/registry` | platform-svc |
| `GET /api/nav/create-actions` | platform-svc |
| `GET/`POST`/DELETE` /api/nav/favorites... | auth-service |
| `GET /api/admin/jobs` | platform-svc `/api/jobs` **(fixed — was fetching wrong path)** |
| `POST /api/copilot/chat` | SSE pass-through |
| `/invites`, `/auth` | auth-service root |
| `/users` | people-svc `/api/users` |
| `/leads`, `/opportunities` | sales-svc `/api/leads` (opportunity proxy → `/api/leads/opportunities`) |
| `/presales` | sales-svc `/api/presales` |
| `/vendors` | sales-svc `/api/vendors` |
| `/quotations`, `/quotes/analytics`, `/quotes` | sales-svc `/api/quotations*` |
| `/currencies`, `/tax-rates`, `/quote-templates`, `/cpq-rules` | sales-svc `/api/quotations/*` |
| `/projects` | operations-svc `/api/projects` |
| `/tickets` | operations-svc `/api/tickets` |
| `/knowledge` | platform-svc `/api/knowledge` |
| `/collaboration`, `/collab` | people-svc `/api/collaboration` |
| `/notifications` | people-svc `/api/notifications` |
| `/workflows` | operations-svc `/api/workflows` |
| `/jobs` | platform-svc `/api/jobs` |
| `/relationships`, `/dynamic-objects`, `/import`, `/lifecycle` | platform-svc `*.all` |
| `/files`, `/reports` | platform-svc `/api/files` `/api/reports` |
| `/finance` | finance-svc `/api/finance` |
| `/hr` | people-svc `/api/hr` (requireModuleRole hr) |
| `/procurement` | finance-svc `/api/procurement` |
| `/mrp` | operations-svc `/api/mrp` |
| `/crm`, `/accounts`, `/contacts`, `/activities` | sales-svc `/api/crm` |
| `/marketing`, `/automation`, `/attribution`, `/email-templates`, `/lead-scores`, `/scoring-models`, `/deliverability` | sales-svc `/api/marketing*` |
| `/commerce` | sales-svc `/api/commerce` |
| `/catalog` | sales-svc `/api/catalog` |
| `/developer`, `/integrations`, `/compliance`, `/config`, `/approvals` | platform-svc `/api/*` |
| `/launcher`, `/service` | launcher/service-service roots |
| `/ai`, `/copilot`, `/copilot/crm`, `/copilot/erp` | platform-svc `/api/copilot*` |

### Gateway-local (NOT proxied) — `app.ts`
`GET /api/healthz` · `GET /api/auth/resolve-host` · `GET /api/auth/validate` · `GET /api/auth/csrf-token`.
Middleware: `pinoHttp → helmet → cors → cookieParser → json(15mb) → csrf → rateLimit → observability → metrics`,
then `/api/bff` (`auth→branchAccess→validate→bffRouter`), then `/api` (`auth→sandboxIsolation→tenant→branchAccess→cacheInvalidation→proxyRouter`).

---

## 4. Widget registry → endpoint resolution

- Widgets registered via `registerModuleWidgets()` from `frontend/<module>/src/widgets.ts`,
  booted by `frontend/shell/src/lib/registerAllWidgets.ts`, rendered by `WidgetContainer.tsx`.
- 22 modules register widgets; 215 unique widget endpoints extracted.
- Confirmed healthy target surfaces (widget → backend): projects, tickets, MRP, HR, notifications,
  catalog, marketing, presales, vendors, finance, procurement, developer, compliance, reports.

### Broken widget endpoints — all FIXED this wave
| Widget | Old path | Fix |
|---|---|---|
| crm-pipeline-velocity | `/api/crm/opportunities/top` | **added** `GET /api/crm/opportunities/top` (crm/index.ts) |
| quotations-win-rate | `/api/quotations/recently-closed` | **added** `GET /api/quotations/recently-closed` (quotations.ts) |
| vendors-contract-risk | `/api/vendors/contracts/expiring-soon` | **added** `GET /api/vendors/contracts/expiring-soon` (vendors.ts) |
| tickets-agent-workload-list | `/api/tickets/stats/agent-workload` | **retargeted** → `/api/tickets/agent-workload` (exists at api.ts:343) |
| presales-pipeline-health | `/api/presales/stats` | **added** bare `GET /api/presales/stats` (presales.ts) |

All new endpoints typecheck clean.

---

## 5. Frontend shell routes & nav

- Shell `App.tsx` registers module routes from `moduleRegistry.ts` (`moduleRouteElements`), plus
  always-on routes: `/`, `/approvals`, `/workflows*`, `/work`, `/settings/*`, `/403`, `/403-module`,
  **`/search` (added this wave)**, and `*` → NotFound.
- SubdomainGuard restricts to allowed routes; ALWAYS_ALLOWED prefixes cover `/settings`, `/notifications`,
  `/activity`, `/workflows`, `/approvals`, `/work`, `/403`, `/403-module`.

### Nav/route defects fixed this wave
| Defect | Fix |
|---|---|
| `CommandPalette` navigated to `/search` (no route) | added SearchPage + `/search` route |
| OnboardingWizard "Explore all modules" → `/modules` (dead) | retargeted → `/settings/modules` |
| `/tickets/agent-workload` command href | verified reachable via TicketsApp subroute — OK |
| vendors `/contracts/*` duplicate module mount | documented (intentional bookmark alias) |

---

## 6. BFF endpoints — `bff.ts` (all fan out through circuit breakers)
`GET /api/bff/dashboard` (TTL 60s) · `/api/bff/crm-pipeline` (30s) · `/api/bff/finance-overview` (120s) ·
`/api/bff/procurement-dashboard` (60s) · `/api/bff/project-board` (60s).

> **Fixed this wave (2026-08-04):** all 16 broken fan-out targets rewired from non-existent
> `/internal/summary/*` routes to the **real, tenant/branch-scoped public stat endpoints**:
>
> | BFF key | Old (missing) target | New target |
> |---|---|---|
> | dashboard.finance.revenue | `finance/internal/summary/revenue` | `finance/stats/revenue` |
> | dashboard.finance.arAp | `finance/internal/summary/ar-ap` | `finance/stats/current-ratio` |
> | dashboard.crm.opportunities | ✅ existed | unchanged |
> | dashboard.tickets.summary | `tickets/internal/summary/tickets` | `tickets/stats` |
> | dashboard.projects.summary | `projects/internal/summary/projects` | `projects/stats` |
> | dashboard.presales.winRate | `presales/stats/win-rate` | `presales/metrics/win-rate` |
> | crm-pipeline.pipeline.stages | `crm/internal/pipeline/stages` | `crm/internal/summary/opportunities` (byStage) |
> | crm-pipeline.dealStats | `crm/internal/pipeline/deal-stats` | `crm/opportunities/top?limit=5` |
> | finance-overview.* | 4× `finance/internal/summary/*` | `finance/stats/outstanding-ar`, `current-ratio`, `cashflow`, `ar-aging` |
> | procurement-dashboard.* | 3× `procurement/internal/summary/*` | `procurement/inventory/valuation`, `procurement/stats`, `procurement/demand-forecasts` |
> | project-board.* | 3× `projects/internal/summary/*` | `projects/health-distribution`, `projects/stats/task-trend`, `projects/stats/resource-utilization` |
>
> **Consumer added:** `frontend/shell/src/components/dashboard/BffSnapshot.tsx` renders `/api/bff/dashboard`
> as an "Executive snapshot" KPI strip on the home dashboard (`Dashboard.tsx`, module-less only). All
> 20 fan-out targets now resolve. Gateway + shell typecheck clean; token guard clean.

---

## 7. Endpoint inventories by area

### Endpoint counts (static scan, before alias-dedup)
| Area | Count |
|---|---|
| sales-svc (leads/opps/presales/vendors/quotes/quotations/crm/marketing/automation/attribution/commerce/catalog) | ~680 method registrations |
| operations-svc (projects/tickets/workflows/mrp) | ~378 |
| people-svc (users/hr/notifications/collaboration) | ~444 (220 GET · 119 POST · 8 PUT · 54 PATCH · 43 DEL) |
| auth-service-go | 199 |
| finance-svc (finance + procurement) | ~350 (finance ~240, procurement ~110) |
| platform-svc (knowledge/files/reports/developer/integrations/compliance/config/copilot/jobs/tenants/relationships/dynamic-objects/import/lifecycle) | ~600 |

Aliases inflate the effective surface: `/quotes`≍`/quotations`, `/crm`≙`/api/crm`,
`/automation`+/attribution = marketing sub-mounts, `/collab`=`/collaboration`, `/payroll`=`/payroll-runs`,
`/rfqs`=`/rfq`, `/capacity`=`/materials`, `/costing`=`/analytics`.

### Full endpoint inventories (per service)
| File | Scope |
|---|---|
| `APPENDIX-sales-svc.md` | ~680 registrations (leads/opps/presales/vendors/quotations/crm/marketing/commerce/catalog) |
| `APPENDIX-operations-svc.md` | ~378 registrations (projects/tickets/workflows/mrp) |
| `APPENDIX-people-auth.md` | people-svc ~444 (users/hr/notifications/collaboration) + auth-service-go 199 |
| `APPENDIX-platform-svc.md` | ~600 registrations (knowledge/files/reports/developer/integrations/compliance/config/copilot/jobs/tenants/relationships/dynamic-objects/import/lifecycle) |
| `APPENDIX-finance-svc.md` | ~350 registrations (finance + procurement + internal) |

---

## 8. Route-ordering & mirror notes (verified)
- **No `/:id` swallowing** any named route in sales-svc, operations-svc, people-svc, auth-service (Gin radix tree),
  or the gateway proxy.
- Known shadow/duplicate fore relationships (intentional or benign): `GET /marketing/automation`
  (marketing.ts wins over automation.ts), `/projects/milestones/upcoming` (index vs vendored), `GET /tickets/search`
  (api.ts over search.ts), `GET/PUT/PATCH/DELETE /tickets/sla-policies` (apiRouter over slaPolicies.ts),
  `PUT /quotations/quotations/approvals/:id/decide` (extra-prefixed duplicate).

### Internal-only (not UI-facing)
`/internal/*` in sales, operations workflows/projects/tickets, notifications, collaboration, crm/marketing/commerce/catalog, finance/procurement; `/api/mrp/dlq/*`, `/internal/events/dlq/*`, `copilot internal*.` All gate on internal token.

### Support domain (tickets) — verified live 2026-08-05 (22/22 probe)
- `POST /api/tickets` (create) + `POST /api/tickets/:id/comments` + SLA-policy /
  escalation-rule / template / canned-response creates **now succeed** for the
  default tenant (`00000000-…-000000000001`). Previously 400 "Invalid UUID" —
  drizzle-zod's strict RFC-4122 uuid regex rejects version/variant-0 ids; the
  server-derived `tenantId` is no longer validated through the client schema.
- `POST /api/tickets/:id/portal-reply` (public) **now 201** (was 500);
  `author_id` nullable (migration 043).
- `POST /api/tickets/portal/deflect`, `POST /api/tickets/portal/:slug`,
  `GET /api/tickets/portal/:slug/:token` (public) reachable + working.
- Migrations applied: `042_ops_svc_user_profiles_grant.sql`,
  `043_ops_ticket_comments_author_nullable.sql`.
- Shared `requireAudit` null-safety fix prevents the operations-svc crash-loop
  the create unblock exposed (see `APPENDIX-operations-svc.md` → Tickets notes).

---

## 9. Fixes applied this wave (verified tsc-clean)
1. `proxy.ts` `/admin/jobs` → `${JOB_SERVICE_URL}/api/jobs`.
2. `bff.ts` all fan-out URLs gained `/api` prefix.
3. `quotations.ts` added `GET /recently-closed`.
4. `crm/index.ts` added `GET /opportunities/top` (+ `sql` import).
5. `presales.ts` added bare `GET /stats`.
6. `vendors.ts` added `GET /contracts/expiring-soon` (+ `gte`,`lte`).
7. `frontend/tickets/src/widgets.ts` retargeted agent-workload fetch.
8. `frontend/shell` new `pages/SearchPage.tsx` + `/search` route.
9. `OnboardingWizard.tsx` `/modules` → `/settings/modules`.
10. `ModuleNavSlot.tsx` + `GlobalSearch.tsx` + `crm/Dashboard.tsx` gained `data-tour` attrs (crm tour selectors).
11. Removed 4 dead shell dashboard imports/entries (`CRMDashboard`, `ITDashboard`, `NotificationsDashboard`,
    `CollaborationDashboard`) + deleted the page files.
12. Rewired all 16 broken BFF fan-out targets to real stat endpoints (`bff.ts`) + added
    `BffSnapshot.tsx` consumer on the home dashboard.

## 10. Audit-and-fix wave 2026-08-05 (commits d008d035…517aa0d7, live-verified)
- **Opportunity canon enforced** — opportunities live at `/api/leads/opportunities/*` only.
  - Removed the `/api/opportunities` lead-router alias (server.ts) that silently served lead rows as
    "opportunities"; retargeted every consumer: frontend/leads widgets (5) + hooks (4), gateway
    `/opportunities` proxy → `/api/leads/opportunities`, operations-svc `move_lead_stage`, platform-svc
    copilot ENTITY_PATHS + tenant-context fetch.
- **Consolidated-service grants** (svc_sales connects via `SALES_DATABASE_URL`):
  - Migrations 040 (`relationship_definitions`/`object_relationships`/`files_attachments`) + 041
    (`config_custom_field_values`) — all matched no svc_sales pattern after the ADR-002 REVOKE block;
    live deal DELETE, `GET /accounts/360/summary`, and account/contact merge were 500 with SQLSTATE 42501.
    Parity added in `per-service-grants.sql` `$svc_sales_shared$`.
- **zod tenant/owner UUID leniency** — demo zero-tenant `00000000-…0001`/`…0113` rejected by strict
  `.uuid()` (version nibble 0) on creates; `insertLead/insertOpportunitySchema` now use a lenient
  hex-UUID regex built with **`zod/v4`** (drizzle-zod 0.8.3 evaluates `createInsertSchema` against
  zod/v4 at runtime). Entity id columns are NOT touched.
- **Assignment conditions normalization** — `assignmentEngine.normalizeConditions()` coerces JSONB
  object/map-shorthand conditions (`{"territory":"Americas"}`) into condition arrays and normalizes
  operator aliases (`equals/not_equals/greater_than/less_than` → `eq/neq/gt/lt`); the assignment-rules
  zod enum accepts both spellings (UI rule form previously 400'd).
- **Hardening** — deals PATCH coerces numeric `value` → `estimatedValue` string (numeric previously
  400); accounts bulk-delete rejects empty `ids` (400 not 500); integration `transform_filter` guards
  `conditions.every` against non-array node data.

---

## 11. Open / known gaps
- **All appendix inventories complete** — every active service now has a full endpoint inventory in this folder.
- **CRM tour `crm-v1` selectors wired** — `data-tour` attrs added to `ModuleNavSlot.tsx` (`crm-subnav`,
  `crm-pipeline-link`, `crm-ai` on matching routes), `GlobalSearch.tsx` (`global-search`),
  `crm/Dashboard.tsx` (`crm-kpis`). Shell + crm typecheck clean.
- **4 unreachable shell dashboards removed** — `CRMDashboard`/`ITDashboard`/`NotificationsDashboard`/
  `CollaborationDashboard` were redundant (each module app renders its own dashboard: `/crm`→CrmDashboard,
  `/tickets/dashboard`→TicketsDashboard, `/notifications/`→NotificationCenter, `/activity/`→ActivityFeed);
  lazy imports + `moduleRouteElements` entries removed, files deleted.
- BFF `/api/bff/*` now has a consumer: `BffSnapshot.tsx` executive snapshot on the home dashboard
  (rewired to real stat endpoints — see §6).
- Settings "Branches & Regions" page has no backend CRUD owner (only `/api/auth/me/branches` read path).
- Branches/RFQ-gating: gateway `branchAccess` relies on `/grants/cross-branch/effective`; single-branch default.
- Rebuild `@Opseron/shared` before typecheck if `Type ... is not assignable to 'never'` recurs (stale shared output).

## 12. Verifying
```bash
# services
cd services/<svc> && pnpm exec tsc --noEmit
# frontend
cd frontend/<pkg> && pnpm exec tsc --noEmit
# token guard (frontend)
node scripts/check-token-usage.mjs
```