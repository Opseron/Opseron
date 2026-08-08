# Developer Onboarding (1 Day)

Get productive on the frozen Opseron platform. Architecture decisions are frozen — read `docs/architecture/enterprise-architecture-freeze.md` before changing anything architectural.

---

## 1. Repository Map

| Path | What it is |
|------|------------|
| `services/` | Backend workspace. **9 running services** (5 consolidated + gateway + auth + launcher + service) + `shared` + `scripts` + 28 decommissioned legacy packages (comment-only stubs / `src/` removed — do not extend) |
| `services/<consolidated>/src/vendored/` | Absorbed legacy route trees (ADR-001). **Never re-create a legacy package** |
| `frontend/` | React 19 + Vite 7 modules: `shell` (SPA container), `shared` (UI kit, contexts, bridges), 22 domain modules |
| `lib/` | Cross-cutting packages: `lib/db` (single schema source of truth), `lib/api-spec` (OpenAPI) |
| `docker/` | Compose, `postgres/init.sql`, `postgres/per-service-grants.sql`, `postgres/migrations/`, `service.Dockerfile`, `bake.hcl` |
| `scripts/` | Dev/CI guards: migration runner, typecheck-frontend, token guard, schema drift, API coverage |
| `infra/helm/` | k3s Helm chart (`revocharts/`) |
| `docs/` | Architecture ADRs (001–020), runbooks, deployment guide, local-setup, secrets-management |

## 2. pnpm Workspace & Canonical Build

pnpm 10 workspace monorepo (`packageManager: pnpm@10.30.1`). Install once at the root:

```bash
pnpm install
```

Canonical build (CI runs this):

```bash
pnpm build        # = pnpm run typecheck:libs && pnpm -r --if-present run build
```

- `typecheck:libs` = `tsc --build` over shared libraries (`@Opseron/shared`, `@workspace/db`, api-spec)
- `pnpm -r --if-present run build` = esbuild bundle for every package that declares a build
- Standalone guards: `node scripts/typecheck-frontend.mjs` (all 25 frontend packages), `node scripts/check-token-usage.mjs` (design tokens)

## 3. Running the Stack

Full stack: `docker compose up -d` (infra + 9 consolidated services + gateway + auth + frontend nginx). See `docs/local-setup.md` — always enter via `http://auth.opseron.test` (hosts entries required; the Vite dev server on :5173 is not the user entry point).

Single-service dev (against docker infra):

```bash
pnpm dev:leads        # sales-svc
pnpm dev:projects     # operations-svc
pnpm dev:finance      # finance-svc
pnpm dev:developer    # platform-svc
pnpm dev:gateway      # api-gateway
```

Seeds: `node services/scripts/opseron-demo.mjs` (wipes + full demo tenant). See `services/scripts/README.md`.

## 4. Service Ownership Map

Frozen target: gateway (3000) → auth-service-go (3001), sales-svc (3003), operations-svc (3007), platform-svc (3009), people-svc (3010), finance-svc (3015), launcher-service (3027), service-service (3028).

| Consolidated service | Owns (incl. `src/vendored/` absorbed trees) |
|----------------------|---------------------------------------------|
| **sales-svc** (3003) | leads, crm, presales, quotations, vendors, marketing, commerce, catalog (`vendored/catalog-service`, `commerce-service`, `marketing-service`) |
| **operations-svc** (3007) | projects, tickets, workflows, mrp (`vendored/project-service`, `ticket-service`, `workflow-service`, `mrp-service`); background consumers in `src/background.ts` |
| **platform-svc** (3009) | knowledge, reports, files, developer (connectors + etl-pipelines), integrations, compliance, config, copilot, jobs, tenants (`vendored/config-service`, `developer-service`, `integration-service`, `compliance-service`, `copilot-service`, `job-service`); BullMQ scheduler in `src/scheduler.ts` |
| **people-svc** (3010) | users, employees/HR, payroll, collab, notifications (absorbed nothing new this wave) |
| **finance-svc** (3015) | GL/AP/AR, invoicing, fixed assets, procurement, inventory (`vendored/finance-service`, `procurement-service`); Kafka consumers in `src/kafka/index.ts` |
| **auth-service-go** (3001) | JWT, RBAC/ABAC, tenants, branches, audit (Go) |
| **api-gateway** (3000) | Proxy, tenant/branch middleware, BFF, search aggregator, observability |
| **launcher-service** (3027), **service-service** (3028) | Standalone shells kept per the frozen map |

Every `*-service` package NOT in the table above is a decommissioned stub — the code that used to live there is under the owning consolidated service's `src/vendored/` (e.g. `lead-service` routes → `sales-svc/src/routes/leads/`).

## 5. Frontend Module Registration Contract

Every module registers in `frontend/shell/src/modules/moduleRegistry.ts` via `assertModuleDefinition` (contract in `moduleContract.ts`): `id`, `nav` (label/href/priority/focusTier), `permissions`, `routes` (lazy-loaded, alias/dashboard kinds supported). 22 modules are registered; the shell owns auth, theme, nav, command palette, global search, AI conduit, notifications, layout, permission evaluation — modules never reimplement shell concerns. Build-time composition via Vite aliases (no runtime federation).

## 6. Where to Add an API

1. Find the owning consolidated service (table above; the gateway route map is `services/api-gateway/src/routes/proxy.ts` — service aliases like `LEAD_SERVICE_URL` are backward-compat env names only).
2. Add the route under `src/routes/<module>/` in that service (module routers are mounted in `src/server.ts`, e.g. `/api/leads`).
3. Add zod validation, tenant + branch scoping (`branch_id` filter pattern), and `requirePermission` where needed — see `docs/coding-standards.md`.
4. Update `lib/api-spec/openapi.yaml` (Swagger at `GET /docs`); regenerate API clients with `pnpm codegen`; the codegen-drift CI will verify.
5. Named routes must be registered before `GET /:id` catch-alls (see AGENTS.md "Route Ordering Bug Fix").
6. For cross-service business events, publish to Kafka with the standard envelope (`schemaVersion`, `eventId`, `tenantId`); consumers start only from consolidated owners (§4).

## 7. ADR Process

Per `enterprise-architecture-freeze.md` §9.2: create `docs/architecture/ADR-NNN-title.md` (next number free — currently 021), Status `PROPOSED`, Date + Author; ARB reviews → `ACCEPTED`/`REJECTED`. Numbering must stay sequential and unique (001–020 exist; ADR-018 = circuit breaker, ADR-020 = business modules assessment).

## 8. Coding Standards & Freeze Rules

- `docs/coding-standards.md` — TS/Go/API/DB/testing conventions, AppError codes, correlation IDs
- `docs/architecture/enterprise-architecture-freeze.md` — frozen principles (§2): single owner per entity, gateway as edge, least privilege, isolation by default, event-driven integration, shell ownership, build-time composition, freeze-before-migrate
- `AGENTS.md` — token system (`--op-*`), responsive grid utilities, key bridge files/contexts, current work state
- Freeze exemptions (no ARB review needed): bug fixes without contract changes, UI improvements, perf work, tests, documentation — `enterprise-architecture-freeze.md` §9.3
- DB schema changes: `lib/db` is the single source of truth (no `pgTable` in services); runtime changes go through `docker/postgres/migrations/` + `node scripts/apply-db-migrations.mjs`
- Never touch a decommissioned `*-service` package; never start a consumer from a legacy tree
