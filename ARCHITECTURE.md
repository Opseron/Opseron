<div align="center">

# Opseron — Architecture & Technical Depth

**One platform. Every operation. Zero re-entry.**

*9 consolidated services · 25 frontend packages · event-driven by Kafka · micro-frontend shell*

</div>

---

## Design Principles

<div align="center">

| | |
|---|---|
| <b>Monorepo (pnpm workspaces)</b><br/>Single repo, independent deployable units, zero duplication. | <b>Consolidated domain services</b><br/>9 production services, each owning its schema, routes, and logic. |
| <b>Event-driven via Kafka</b><br/>Domain events with a versioned envelope (ADR-003), idempotent consumers, replayable streams. | <b>Micro-frontend shell</b><br/>One shell app bundles all modules into a single Vite build; modules share tokens, queries, and i18n. |
| <b>Least-privilege databases</b><br/>One PostgreSQL instance, one role per service, only its own tables. | <b>Security-first containers</b><br/>Distroless runtime for auth, read-only filesystems, dropped Linux capabilities. |

</div>

---

## Platform Map

```
┌─────────────────────────────────────────────────────────────────────────┐
│FRONTEND LAYER  —  React 19 + Vite 7  ·  shell bundles 22 modules        │
│Shell │ Leads │ CRM │ Projects │ Tickets │ Finance │ MRP │ Reports       │
└────────────────────────────────────┴────────────────────────────────────┘
                                     │
┌────────────────────────────────────┬────────────────────────────────────┐
│API GATEWAY  :3000  —  JWT · tenant isolation · branch access · CSRF     │
└────────────────────────────────────┴────────────────────────────────────┘
                                     │
┌────────────────────────────────────┬────────────────────────────────────┐
│CONSOLIDATED SERVICES MESH  —  9 services (backend-net)                  │
│auth:3001 · sales:3003 · operations:3007 · platform:3009                 │
│people:3010 · finance:3015 · launcher:3027 · service:3028                │
└────────────────────────────────────┴────────────────────────────────────┘
                                     │
┌────────────────────────────────────┬────────────────────────────────────┐
│INFRASTRUCTURE (infra-net)  —  PostgreSQL 16 · Redis 7 · Kafka 3.7       │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Consolidated Service Map

The legacy microservice fleet (30+ packages) was decommissioned; its routes were absorbed into 9 production services under `src/vendored/<module>/`.

<div align="center">

| Service | Port | Absorbed legacy services |
|---------|:----:|--------------------------|
| `api-gateway` | 3000 | Gateway (proxy, auth, tenant, branch, rate-limit, CSRF) |
| `auth-service-go` | 3001 | Auth (Go/Gin, JWT, sessions, MFA, Stripe billing) |
| `sales-svc` | 3003 | Leads, Presales, Quotations, CRM, Vendors, Marketing, Commerce, Catalog |
| `operations-svc` | 3007 | Projects, Tickets, Workflows, MRP |
| `platform-svc` | 3009 | Config, Developer, Integration, Compliance, Copilot, Jobs/Scheduler |
| `people-svc` | 3010 | HR, Collab, Notifications, Knowledge, Files |
| `finance-svc` | 3015 | Finance, Procurement |
| `launcher-service` | 3027 | Business packs, onboarding |
| `service-service` | 3028 | Service catalog |

</div>

---

## Event-Driven Integration

Services communicate through Kafka domain events wrapped in a versioned envelope (`eventVersion`, `schemaVersion`, `eventId`, `tenantId`). Consumers are idempotent via a `kafka_processed_events` ledger, so replays are safe.

<div align="center">

| Owner | Role |
|-------|------|
| `sales-svc` | Publishes sales / catalog / commerce / marketing events |
| `people-svc` | Publishes HR / collab events |
| `finance-svc` | Consumes payments, payroll, invoices, work-orders, inventory |
| `operations-svc` | Consumes workflow, HR-events, orders, inventory, procurement |
| `platform-svc` | Schedules BullMQ jobs, audit topic `platform.audit` |

</div>

---

## Technology Stack

<div align="center">

`React 19` `Vite 7` `Express 5` `Go 1.25 / Gin` `PostgreSQL 16` `Redis 7` `Apache Kafka 3.7` `BullMQ` `Drizzle ORM` `Zod` `OpenAPI` `Tailwind CSS 4` `Framer Motion` `Lucide` `Docker Compose` `k3s / Helm` `Terraform` `GitHub Actions`

</div>

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, Vite 7, React Router, TanStack Query, Tailwind CSS 4, Framer Motion, Lucide |
| Backend (Node) | Express 5, Drizzle ORM, Zod |
| Backend (Auth) | Go 1.25 / Gin (distroless runtime) |
| Database | PostgreSQL 16 (single instance, per-service roles) |
| Cache / Queue | Redis 7, Apache Kafka 3.7, BullMQ |
| Data validation | Zod (API schemas) + OpenAPI (single spec) |
| AI | Gemini, OpenAI, Anthropic, OpenRouter, Ollama |
| Infra | Docker Compose, Dockerfile multi-stage, k3s/Helm, Terraform |
| CI/CD | GitHub Actions (lint, typecheck, build, tests, Trivy, secret scan) |

---

## Repository Structure

```
opseron/                                                         ← Monorepo root
├── services/                                                    ← 9 backend services + shared
│   ├── api-gateway/                                             ← :3000  Proxy, auth, tenant, branch, CSRF
│   ├── auth-service-go/                                         ← :3001  Go/Gin auth (distroless runtime)
│   ├── sales-svc/                                               ← :3003  Sales domain (vendored: crm, quotations, …)
│   ├── operations-svc/                                          ← :3007  Operations domain (vendored: projects, tickets, …)
│   ├── platform-svc/                                            ← :3009  Platform domain (vendored: config, copilot, …)
│   ├── people-svc/                                              ← :3010  People domain (vendored: hr, collab, …)
│   ├── finance-svc/                                             ← :3015  Finance domain (vendored: finance, procurement)
│   ├── launcher-service/                                        ← :3027  Business packs & onboarding
│   ├── service-service/                                         ← :3028  Service catalog
│   ├── shared/                                                  ← Shared service utilities (RBAC, Repository, imports)
│   └── scripts/                                                 ← Seed data & dev tooling
├── frontend/                                                    ← 25 frontend packages
│   ├── shell/                                                   ← Main app shell (Vite, bundles all modules)
│   ├── shared/                                                  ← Shared components, hooks, utils, ui-kit
│   ├── website/                                                 ← Public Astro marketing site (6 locales)
│   ├── auth/                                                    ← Authentication UI
│   ├── leads/ crm/ presales/ quotations/ vendors/               ← Sales
│   ├── projects/ tickets/ collaboration/ knowledge/             ← Operations
│   ├── finance/ commerce/ catalog/                              ← Finance
│   ├── procurement/ mrp/                                        ← Supply chain
│   ├── hr/                                                      ← People
│   ├── marketing/ reports/                                      ← Growth
│   └── config/ developer/ compliance/ service/ notifications/   ← Platform
├── lib/                                                         ← Shared TypeScript libraries
│   ├── api-client-react/                                        ← Generated React API hooks
│   ├── api-spec/                                                ← OpenAPI specification (source of truth)
│   ├── api-zod/                                                 ← Generated Zod validation schemas
│   └── db/                                                      ← Shared database schema (single source of truth)
├── docker/                                                      ← Docker build files + PostgreSQL init/migrations
├── scripts/                                                     ← Developer tooling & migration runner
├── infra/                                                       ← Infrastructure as Code (Helm, k3s, Terraform)
├── docs/                                                        ← Architecture decisions, runbooks, onboarding
├── .github/workflows/                                           ← CI/CD
├── docker-compose.yml                                           ← Full stack orchestration (production)
└── .env.example                                                 ← Environment template
```

---

## CI/CD

Five GitHub Actions workflows run on push/PR to `main`:

- **ci.yml** — lint → typecheck → build → design-token check → tests → build/push images.
- **cd.yml** — matrix build+push of all 9 services + shell to GHCR on push to `main`.
- **enterprise-checks.yml** — token-usage guard, shared-lib build, API codegen drift, frontend typechecks, DDL index uniqueness.
- **security-scans.yml** — Trivy FS scan, `pnpm audit`, tracked-secrets scan, `govulncheck` (Go).
- **deploy.yml** — manual deploy via SSH (workflow_dispatch).

---

## Security

- **Authentication:** JWT (RS256/HS256), cross-subdomain cookies, MFA, IP allowlists.
- **Authorization:** role-based + ABAC (`requirePermission`), branch-level access control (`x-branch-id`).
- **Data isolation:** multi-tenant via tenant middleware (fails closed), branch filtering, optional PostgreSQL RLS backstop.
- **Containers:** distroless auth runtime, `cap_drop: ALL`, read-only filesystems, no-new-privileges.
- **Network:** 3 isolated Docker networks; only the gateway is exposed to the host.
- **Audit:** immutable audit trail on Kafka with merkle-root anchoring.
- **Compliance:** GDPR + CNDP (Loi 09-08), DSAR, data-processing register.

If you find a vulnerability, **do not open a public issue** — report it privately. See [`SECURITY.md`](./SECURITY.md).

---

## Quick Start

**Prerequisites:** Node.js 22, pnpm 10.30+, Docker + Docker Compose v2.

> pnpm is enforced — the `preinstall` script rejects `npm install` / `yarn`.

```bash
# 1. Clone and install
git clone https://github.com/Init-Abdellm/Opseron.git
cd opseron
cp .env.example .env          # then fill in the CHANGE_ME values
pnpm install

# 2. Start the full stack
docker compose up -d --build

# 3. Apply database migrations
pnpm db:apply-schemas

# 4. Open the app
# Navigate to: http://auth.opseron.test
```

**Add hosts entries** (Windows: `C:\Windows\System32\drivers\etc\hosts`, Mac/Linux: `/etc/hosts`):

```
127.0.0.1  opseron.test
127.0.0.1  auth.opseron.test
127.0.0.1  app.opseron.test
127.0.0.1  leads.opseron.test
127.0.0.1  crm.opseron.test
127.0.0.1  marketing.opseron.test
127.0.0.1  vendors.opseron.test
127.0.0.1  projects.opseron.test
127.0.0.1  tickets.opseron.test
127.0.0.1  service.opseron.test
127.0.0.1  finance.opseron.test
127.0.0.1  hr.opseron.test
127.0.0.1  reports.opseron.test
127.0.0.1  config.opseron.test
127.0.0.1  onboarding.opseron.test
```

> Use `.test`, not `.local` — `.local` is reserved for mDNS and causes cookie issues.

### Frontend-only development (hot reload)

```bash
pnpm dev            # shell on :8080 (Vite HMR)
pnpm dev:gateway    # API Gateway :3000
pnpm dev:leads      # Sales Service :3003 (all sales modules)
pnpm dev:projects   # Operations :3007
pnpm dev:config     # Platform :3009
pnpm dev:finance    # Finance :3015
```

> Don't use `localhost:5173` as your entry point — it bypasses the nginx auth flow and breaks cookie scoping.

**Seeds** (demo data): `node services/scripts/opseron-demo.mjs` (full demo tenant). See `services/scripts/README.md`.

---

## Local Development

**Tool versions:** Node.js 22 · pnpm 10.30+ · Docker latest.

**Useful scripts:**

| Script | Description |
|--------|-------------|
| `pnpm dev` | Frontend shell (Vite HMR, :8080) |
| `pnpm build` | Typecheck libs + build all packages |
| `pnpm typecheck` | Full TypeScript check |
| `pnpm lint` | ESLint (flat config) |
| `pnpm test:unit` | Unit tests (Go + vitest) |
| `pnpm codegen` | Regenerate API clients + Zod from OpenAPI spec |
| `pnpm design:check` | Design-token guard (no legacy tokens / hardcoded hex) |
| `pnpm db:apply-schemas` | Apply DB schemas |
| `pnpm deploy` | Interactive deploy CLI |

---

## Documentation

- [`docs/local-setup.md`](./docs/local-setup.md) — local environment setup in depth.
- [`docs/architecture/developer-onboarding.md`](./docs/architecture/developer-onboarding.md) — 1-day onboarding for contributors.
- [`docs/architecture/`](./docs/architecture) — ADRs (architecture decision records), dependency maps, runbooks, deployment guide.
- [`docs/coding-standards.md`](./docs/coding-standards.md) — TS/Go/API/DB conventions.
- [`services/scripts/README.md`](./services/scripts/README.md) — seed & DB utility scripts.

---

<div align="center">

**Opseron** — built for the businesses that power the world's economy.

*Casablanca · Morocco · 2026*

</div>
