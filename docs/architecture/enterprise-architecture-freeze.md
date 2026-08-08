# Enterprise Architecture Freeze

**Date**: 2026-07-30  
**Author**: Agent 0.1 — Enterprise Architecture  
**Status**: 🔴 FROZEN — No architecture changes without Architecture Review Board approval

---

## 1. Executive Summary

This document freezes the Opseron platform architecture as of July 30, 2026. All engineering work must comply with the boundaries defined herein. Any proposed deviation requires an Architecture Decision Record (ADR) reviewed by the Architecture Review Board.

### Platform At a Glance

| Metric | Value |
|--------|-------|
| Backend services | 30+ legacy → 9 production (5 domain + 4 standalone) |
| Frontend packages | 21 domain apps + 1 shell + 1 shared |
| Database | 1x PostgreSQL 16 (single instance) |
| Cache | 1x Redis 7 |
| Event bus | 1x Kafka 3.7 (single node, KRaft) |
| API gateway | 1x Express 5 proxy |
| Auth | Go service (JWT + RBAC + ABAC) |
| Frontend framework | React 19, Vite 7, Tailwind v4 |
| Languages | TypeScript (Node.js), Go (auth) |
| Package manager | pnpm 10 (workspace monorepo) |
| Deployment | Docker Compose + k3s (Kubernetes) |
| CI/CD | GitHub Actions |
| Cloud | OCI (Oracle Cloud, Morocco) |

---

## 2. Architecture Principles

These principles are frozen and must not be violated:

1. **Single Source of Truth.** Every business entity has exactly one owning service. No two services write the same entity type.

2. **Gateway as Edge.** All external traffic enters through the API Gateway. No service is directly exposed.

3. **Least Privilege.** Every service has its own database role with minimum required permissions. Every container runs as non-root.

4. **Isolation by Default.** Tenant isolation is enforced at the service layer. Every query includes `tenant_id`. Cache keys include `tenant_id`.

5. **Event-Driven Integration.** Cross-service communication is asynchronous via Kafka for business events. Synchronous calls are for UI-facing reads only.

6. **Shell Ownership.** The frontend shell owns all cross-cutting concerns (auth, theme, navigation, AI conduit, global search). Modules never reimplement shell concerns.

7. **Build-Time Composition.** Frontend modules are composed at build time via Vite aliases. No runtime module federation.

8. **Freeze Before Migrate.** No new features on legacy services. Migrate first, then innovate.

---

## 3. Service Architecture

### 3.1 Target Service Map (Frozen)

```
┌─────────────────────────────────────────────────────────────────┐
│                    API GATEWAY (port 3000)                       │
│  Auth validation │ Rate limiting │ Proxy │ BFF │ Search │ Nav   │
└──────┬──────────────────────────────────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────────────────────────────────┐
│                    AUTH SERVICE (port 3001)                       │
│  JWT │ RBAC │ ABAC │ Tenant │ Billing │ SSO │ Audit │ Branches  │
│  Language: Go │ DB: auth_* tables                                │
└──────┬──────────────────────────────────────────────────────────┘
       │
       ├─────────────────────┬──────────────────┬──────────────────┐
       ▼                     ▼                  ▼                  ▼
┌───────────────┐   ┌───────────────┐   ┌──────────────┐   ┌──────────────┐
│  SALES-SVC    │   │ OPERATIONS-SVC│   │ PLATFORM-SVC │   │ PEOPLE-SVC   │
│  Port 3003    │   │ Port 3007     │   │ Port 3009     │   │ Port 3010    │
│               │   │               │   │               │   │              │
│ CRM           │   │ Projects      │   │ Knowledge     │   │ Users        │
│ Leads         │   │ Tickets       │   │ Reports       │   │ Employees    │
│ Opportunities │   │ Workflows     │   │ Developer     │   │ HR           │
│ Accounts      │   │ MRP           │   │ Integrations  │   │ Payroll      │
│ Contacts      │   │ BOM           │   │ Compliance    │   │ Collab       │
│ Marketing     │   │ Work Orders   │   │ Config        │   │ Notifications│
│ Quotations    │   │ Quality       │   │ Files         │   │ Teams        │
│ Catalog       │   │               │   │ Copilot/AI    │   │              │
│ Commerce      │   │               │   │ Jobs          │   │              │
│ Presales      │   │               │   │ Custom Fields │   │              │
│ Vendors       │   │               │   │ Approvals     │   │              │
└───────────────┘   └───────────────┘   └──────────────┘   └──────────────┘

┌───────────────┐   ┌───────────────┐
│  FINANCE-SVC  │   │ STANDALONE    │
│  Port 3015    │   │               │
│               │   │ Launcher:3027 │
│ GL/AP/AR      │   │ Service: 3028 │
│ Invoicing     │   │               │
│ Fixed Assets  │   │               │
│ Procurement   │   │               │
│ Inventory     │   │               │
│ Budget        │   │               │
│ Bank Rec      │   │               │
└───────────────┘   └───────────────┘
```

### 3.2 Legacy Services to Decommission

| Legacy Service | Absorbed By | Migration Status | Priority |
|---------------|-------------|-----------------|----------|
| `lead-service` (port 3003) | sales-svc | ✅ Done (routes active) | 🟢 |
| `crm-service` (port 3019) | sales-svc | ✅ Done (routes active) | 🟢 |
| `presales-service` (port 3004) | sales-svc | ✅ Done (routes active) | 🟢 |
| `vendor-service` (port 3005) | sales-svc | ✅ Done (routes active) | 🟢 |
| `quotation-service` (port 3006) | sales-svc | ✅ Done (routes active) | 🟢 |
| `marketing-service` (port 3020) | sales-svc | ⚠️ Pending | 🟡 |
| `commerce-service` (port 3021) | sales-svc | ⚠️ Pending | 🟡 |
| `catalog-service` (port 3022) | sales-svc | ⚠️ Pending | 🟡 |
| `project-service` (port 3007) | operations-svc | ⚠️ In Progress (same port) | 🔴 |
| `ticket-service` (port 3008) | operations-svc | ⚠️ In Progress | 🔴 |
| `workflow-service` (port 3012) | operations-svc | ⚠️ Pending | 🟡 |
| `mrp-service` (port 3018) | operations-svc | ⚠️ Pending | 🟡 |
| `finance-service` (port 3015) | finance-svc | ⚠️ In Progress (same port) | 🔴 |
| `procurement-service` (port 3017) | finance-svc | ⚠️ Pending | 🟡 |
| `hr-service` (port 3016) | people-svc | ⚠️ In Progress (same port) | 🔴 |
| `user-service` (port 3002) | people-svc | ⚠️ Pending | 🟡 |
| `collab-service` (port 3010) | people-svc | ⚠️ Pending | 🟡 |
| `notification-service` (port 3011) | people-svc | ⚠️ Pending | 🟡 |
| `knowledge-service` (port 3009) | platform-svc | ✅ Done (routes active) | 🟢 |
| `reports-service` (port 3014) | platform-svc | ✅ Done (routes active) | 🟢 |
| `file-service` (port 3013) | platform-svc | ✅ Done (routes active) | 🟢 |
| `developer-service` (port 3023) | platform-svc | ✅ Done (routes active) | 🟢 |
| `integration-service` (port 3024) | platform-svc | ⚠️ Pending | 🟡 |
| `compliance-service` (port 3025) | platform-svc | ⚠️ Pending | 🟡 |
| `config-service` (port 3026) | platform-svc | ⚠️ Pending | 🟡 |
| `copilot-service` (port 3029) | platform-svc | ⚠️ Pending | 🟡 |
| `job-service` (port 3030) | platform-svc | ⚠️ Pending | 🟡 |
| `tenant-service` (port 3031) | auth-service-go | ✅ Done | 🟢 |

---

## 4. Frontend Architecture

### 4.1 Module Composition (Frozen)

```
shell (SPA container)
│
├── shared (UI kit, contexts, styles, hooks, bridges)
├── auth           (login, register, password)
├── leads          (leads, opportunities, pipeline, forecast)
├── crm            (accounts, contacts, activities, deals)
├── presales       (engagements, BOM, RFP)
├── quotations     (quotes, CPQ, templates)
├── vendors        (vendor management)
├── marketing      (campaigns, automation, scoring)
├── commerce       (orders, subscriptions, billing)
├── catalog        (products, SKUs, pricing)
├── projects       (projects, tasks, Gantt, resources)
├── tickets        (tickets, SLA, portal, canned responses)
├── service        (field service, dispatch, maintenance)
├── knowledge      (articles, categories, portal)
├── reports        (reports, dashboards, KPI)
├── finance        (GL, AP/AR, budget, fixed assets)
├── hr             (employees, payroll, recruitment, performance)
├── procurement    (PO, RFQ, inventory, warehouse)
├── mrp            (BOMs, work orders, quality, capacity)
├── collaboration  (feed, mentions, presence)
├── notifications  (in-app, email, preferences)
├── developer      (API keys, webhooks, OAuth)
├── config         (custom fields, forms, approvals)
├── compliance     (DSAR, consent, risk checks)
└── (module composition: build-time via Vite aliases)
```

### 4.2 Module Registration Contract

Every module must register via `moduleRegistry.ts` with:
- `id` — unique key
- `nav` — sidebar label, href, priority, focusTier
- `permissions` — required roles/permissions
- `routes` — lazy-loaded route definitions

### 4.3 Shell Ownership (Non-Negotiable)

The shell exclusively owns:
- Authentication and session management
- Theme computation and CSS layer stack
- Navigation graph (sidebar, module nav)
- Command palette (Ctrl+K)
- Global search (TopBar)
- AI conduit (CopilotPanel)
- Notification hub
- Layout engine
- Workspace topology
- Permission evaluation

---

## 5. Data Architecture

### 5.1 Database Topology (Frozen)

```
Single PostgreSQL 16 instance: vadflow (port 5432)
├── schema: public (shared across all services)
├── 34 service-specific database roles
├── tenant_id column on all multi-tenant tables
└── Tenant isolation: app-level filtering (PRIMARY) + PostgreSQL RLS (active backstop)
```

**Tenant isolation model (P1, implemented — replaces the earlier "No RLS" stance):**

1. **Primary enforcement is application-layer**: every tenant-scoped query filters
   on `tenant_id` (and `branch_id`), set by `requireTenant` middleware
   (`services/shared/src/middleware/requireTenant.ts`).
2. **RLS is an ACTIVE BACKSTOP keyed on the `app.tenant_id` GUC** (migrations
   `001_rls_tenant_isolation.sql` / `003_rls_enforcement.sql`):
   - Every pooled connection defaults `app.tenant_id` to `''` via
     `createTenantConnectionHook()` — policies treat `''`/unset as *permissive*
     ("no tenant scope"), so untracked reads keep working.
   - Transactional writes set `SET LOCAL app.tenant_id = $1` via
     `withTenantRlsContext(pool, tenantId, cb)` or
     `Repository.transaction(tenantId, fn)` — inside those transactions the
     policies become an *enforced filter* (deny rows from other tenants).
   - `app.bypass_tenant` (admin/background) is the explicit escape hatch.
3. This gives a last-line defense for transactional tenant-scoped writes
   without breaking background workers, which keep their own explicit
   `tenant_id` predicates and run under the permissive default.

### 5.2 Tenant Isolation Model

| Aspect | Current (Frozen) | Target (Phase 2) |
|--------|-----------------|-------------------|
| Isolation level | Row-level (tenant_id column) | Row-level + Schema-level + DB-level |
| Enforcement | App-layer filtering + RLS backstop (GUC `app.tenant_id`, permissive-when-unset, `SET LOCAL` on transactional writes) | Same + schema/DB isolation for business/enterprise tiers |
| Free/Starter tier | Shared schema | Shared schema + RLS |
| Business tier | Shared schema | Dedicated schema |
| Enterprise tier | Shared schema | Dedicated database |
| Backup/restore | Full DB only | Per-tenant capable |

### 5.3 Caching Rules

1. Every cache key MUST include `tenant_id` prefix (`{tenantId}:{key}`)
2. Cache TTL must be configured per use case (default: 300s)
3. Cache invalidation must include tenant context
4. Redis `noeviction` policy — no automatic eviction

---

## 6. Integration Architecture

### 6.1 Synchronous vs. Async Decision (Frozen)

| Pattern | Use Case | Examples |
|---------|----------|---------|
| **Synchronous (API)** | UI-facing reads, user-initiated writes | GET leads, POST create account |
| **Synchronous (API)** | Auth validation | Token verification, permission check |
| **Async (Kafka)** | Cross-service business events | Lead converted → notify, create opp |
| **Async (Kafka)** | Workflow triggers | Status change → workflow evaluation |
| **Async (Kafka)** | Notifications | SLA breach → email alert |
| **Async (BullMQ)** | Scheduled/background jobs | Report generation, MRP runs |
| **SSE** | Real-time UI updates | Activity feed, notifications, AI streaming |

### 6.2 External Integrations (Frozen)

| Integration | Type | Status |
|-------------|------|--------|
| Stripe | Payments / Subscriptions | ✅ Active |
| Brevo SMTP | Email sending | ✅ Active |
| Oracle S3-compatible | File storage | ✅ Active |
| Google Gemini | AI provider | ✅ Active |
| OpenAI | AI provider (backup) | ✅ Active |
| Anthropic | AI provider (backup) | ✅ Active |
| Microsoft 365 | Azure AD OAuth | ⚠️ Partial |
| Salesforce | OAuth integration | ⚠️ Partial |

---

## 7. Observability Architecture (Frozen)

| Component | Status | What It Monitors |
|-----------|--------|-----------------|
| Prometheus | ✅ Active | HTTP metrics, custom business metrics |
| Alertmanager | ✅ Active | Alert routing (email) |
| OpenTelemetry | ✅ Active | Distributed tracing (OTLP HTTP) |
| Pino logging | ✅ Active | Structured JSON logs (stdout) |
| /healthz endpoints | ✅ Active | DB connectivity, service health |
| /metrics endpoints | ✅ Active | Prometheus scrape targets |

**Gaps (Frozen — to be addressed in Phase 4):**
- No centralized log aggregation (Loki/Elasticsearch)
- No Kafka consumer lag dashboards
- No service health dashboard (Grafana)
- No business metrics tracking
- No SLO/SLI definitions

---

## 8. Security Posture (Frozen)

| Control | Status | Notes |
|---------|--------|-------|
| JWT access tokens | ✅ Active | In-memory, 15min TTL |
| HttpOnly refresh cookies | ✅ Active | 7d TTL, secure + samesite |
| RBAC | ✅ Active | Role-based module access |
| ABAC | ✅ Active | Attribute-based policy evaluation |
| Tenant isolation | ✅ Active (app filtering + RLS backstop) | RLS policies permissive when `app.tenant_id` GUC unset; enforced via `SET LOCAL` on transactional writes |
| Audit logging | ✅ Active | SHA-256 hashed immutable logs |
| Rate limiting | ✅ Active | Per-IP + per-endpoint |
| CORS enforcement | ✅ Active | Whitelist-based |
| Helmet security headers | ✅ Active | CSP, XSS, clickjacking |
| MFA/2FA | ❌ Missing | Phase 1 |
| SAML/OIDC SSO | ❌ Missing | Phase 1 |
| Session revocation | ❌ Missing | Phase 1 |
| Field-level security | ❌ Missing | Phase 1 |

---

## 9. Governance

### 9.1 Architecture Review Board

Any change that affects:
- Service boundaries or ownership
- Database isolation strategy
- API gateway routing
- Frontend module composition
- Event schema contracts
- Security controls

...must be approved by the Architecture Review Board via a new ADR.

### 9.2 ADR Process

1. Create ADR in `docs/architecture/ADR-NNN-title.md`
2. Status: `PROPOSED`
3. Review by Architecture Review Board
4. Status: `ACCEPTED` or `REJECTED`
5. Implement if accepted

### 9.3 Freeze Exemptions

The following are exempt from freeze review:
- Bug fixes (no API/contract changes)
- UI component improvements (no new business logic)
- Performance optimizations (no schema changes)
- Test coverage improvements
- Documentation updates

---

## 10. References

| Document | Location |
|----------|----------|
| ADR-001: Service Consolidation | `docs/architecture/ADR-001-service-consolidation.md` |
| ADR-002: Entity Ownership | `docs/architecture/ADR-002-entity-ownership.md` |
| ADR-003: Event Ownership | `docs/architecture/ADR-003-event-ownership.md` |
| ADR-004: API Ownership | `docs/architecture/ADR-004-api-ownership.md` |
| ADR-005: Database Isolation | `docs/architecture/ADR-005-database-isolation-strategy.md` |
| Service Dependency Map | `docs/architecture/service-dependency-map.md` |
| Business Domain Map | `docs/architecture/business-domain-map.md` |
| Technical Debt Register | `docs/architecture/technical-debt-register.md` |
| Experience Architecture Map | `docs/experience-architecture-map.md` |
| Platform Stabilization | `docs/platform-stabilization.md` |
| AGENTS.md | `AGENTS.md` |
