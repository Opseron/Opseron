# @Opseron/api-gateway

**Port:** 3000 (default) | **Database:** PostgreSQL (optional — audit logs) | **Cache:** Redis (optional — BFF caching)

The single HTTP entry point for all Opseron client traffic. Authenticates requests, enforces rate limits, injects tenant/user context, and reverse-proxies to 30 downstream microservices. Also serves as a Backend-for-Frontend (BFF) that aggregates dashboard data from multiple services with Redis caching.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Node.js (ESM, `"type": "module"`) |
| Framework | Express 5 |
| Language | TypeScript 5.9 |
| Bundler | esbuild (via `build.mjs`) |
| Auth | jsonwebtoken (JWT verification) |
| Proxy | http-proxy-middleware, express-http-proxy |
| Rate Limiting | express-rate-limit |
| Security | helmet, cors |
| Logging | pino + pino-http |
| Cache | ioredis (optional Redis client) |
| Metrics | prom-client (via `@Opseron/shared`) |
| Cookies | cookie-parser |
| Dev Runner | tsx (watch mode) |

---

## Architecture Overview

```
                         ┌──────────────┐
                         │   nginx      │
                         │ auth_request │
                         │  → /api/auth │
                         │  /validate   │
                         └──────┬───────┘
                                │
                         ┌──────▼───────┐
                         │  API Gateway │  ← port 3000
                         │  (Express 5) │
                         └──┬───┬───┬───┘
                            │   │   │
               ┌────────────┘   │   └────────────┐
               ▼                ▼                 ▼
        ┌──────────┐    ┌────────────┐    ┌──────────────┐
        │ Auth     │    │ BFF Router │    │ Proxy Router │
        │ Service  │    │ (aggregated│    │ (30 services)│
        │ (3001)   │    │  dashboard)│    │              │
        └──────────┘    └────────────┘    └──────────────┘
```

### Request Lifecycle

1. **nginx** sends an internal `auth_request` to `GET /api/auth/validate` with the `rc_rt` cookie
2. **Gateway** validates the refresh token against auth-service, caches the resulting access token (in-memory, first-16-chars-of-refresh-token keyed), and returns `X-Access-Token`
3. **Browser** sends all subsequent requests with `Authorization: Bearer <accessToken>`
4. **Gateway** receives request → helmet → cors → cookie-parser → body parser → **global rate limiter** → observability/metrics
5. **Authentication middleware** (`authMiddleware`) verifies JWT, injects `x-user-id`, `x-tenant-id`, `x-user-role`, `x-user-email`, `x-selected-modules`, `x-module-roles` headers
6. **Sandbox isolation middleware** rejects cross-workspace requests between sandbox and production tenants
7. **Tenant middleware** fetches tenant details (tier, status) from tenant-service, rejects suspended tenants
8. **Cache invalidation middleware** purges BFF Redis cache on successful writes
9. **Proxy router** forwards to the appropriate downstream service, preserving the upstream mount path

### Public (Unauthenticated) Paths

- `GET /api/healthz`
- `GET /healthz` (observability router)
- `POST /auth/login`
- `POST /auth/register`
- `POST /auth/refresh`
- `GET /auth/validate`
- `POST /auth/forgot-password`
- `POST /auth/reset-password`
- `GET /auth/reset-password/validate`
- `POST /auth/tenants`
- `GET /auth/tenants/available*`
- `POST /invites/accept`
- `GET /auth/dev/*` (development only)

---

## Folder Structure

```
services/api-gateway/
├── build.mjs                      # esbuild bundler script (ESM output)
├── package.json                   # Dependencies and scripts
├── tsconfig.json                  # TypeScript config (extends tsconfig.base.json)
├── schema.sql                     # Optional PostgreSQL schema (audit logs + rate limit overrides)
├── README.md                      # This file
├── dist/                          # Compiled output (esbuild)
│   ├── index.mjs
│   ├── index.mjs.map
│   ├── pino-file.mjs
│   ├── pino-file.mjs.map
│   ├── pino-pretty.mjs
│   ├── pino-pretty.mjs.map
│   ├── pino-worker.mjs
│   ├── pino-worker.mjs.map
│   ├── thread-stream-worker.mjs
│   └── thread-stream-worker.mjs.map
└── src/
    ├── index.ts                   # Entry point — starts Express server, connects Redis
    ├── app.ts                     # Express app setup — middleware stack + route mounting
    ├── jwt.ts                     # JWT verification (HS256 HMAC + RS256 JWKS)
    ├── logger.ts                  # Pino logger (redacts secrets, pretty-prints in dev)
    ├── redis.ts                   # Redis client (ioredis, non-fatal connection)
    ├── middleware/
    │   ├── auth.ts                # JWT verification + user context injection
    │   ├── cache.ts               # Redis caching middleware + cache invalidation helpers
    │   ├── cacheInvalidation.ts   # BFF cache invalidation on write operations
    │   ├── csrf.ts                # Double-submit CSRF protection (fail-fast in prod)
    │   ├── rateLimit.ts           # Global, auth, and login rate limiters
    │   ├── sandboxIsolation.ts    # Sandbox ↔ production tenant isolation (R9.9, fail-closed)
    │   ├── tenant.ts              # Tenant resolution + JWT↔header binding enforcement
    │   └── validate.ts            # Zod body validation for auth endpoints
    ├── routes/
    │   ├── bff.ts                 # Backend-for-Frontend aggregated dashboard endpoints
    │   └── proxy.ts               # All proxy route definitions + search + nav + admin
    └── tests/                     # node:test unit tests (pnpm test)
```

---

## API Endpoints

### Health & Observability

| Method | Path | Description | Auth | Source |
|--------|------|-------------|------|--------|
| GET | `/api/healthz` | Gateway health check | No | `app.ts:54` |
| GET | `/healthz` | Full health check (aggregates registered health checks) | No | `@Opseron/shared/observability.ts` |
| GET | `/metrics` | Prometheus metrics scrape endpoint | No | `@Opseron/shared/observability.ts` |

### Authentication (nginx auth_request)

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| GET | `/api/auth/validate` | Validate refresh token cookie (`rc_rt`), return `X-Access-Token` header. Uses in-memory cache (first 16 chars of refresh token as key) + in-flight dedup to prevent thundering herd on parallel requests | No (cookie-based) |
| GET | `/api/auth/resolve-host` | Resolve tenant ID from host header → calls `auth-service/tenants/resolve-by-host`. Returns `204` with `X-Tenant-Id` header or `401` | No |
| ALL | `/api/auth/*` | HTTP → HTTPS redirect for non-Opseron domains. Checks `x-forwarded-proto`, resolves tenant, logs insecure domain audit, redirects `301` | No |

### BFF (Backend-for-Frontend) — Aggregated Dashboards

All BFF endpoints require authentication (`authMiddleware`) and are mounted at `/api/bff`.

| Method | Path | TTL | Description |
|--------|------|-----|-------------|
| GET | `/api/bff/dashboard` | 60s | Aggregates: finance revenue, AR/AP, CRM opportunities, ticket stats, project stats, presales stats, presales win rate |
| GET | `/api/bff/crm-pipeline` | 30s | Aggregates: pipeline stages, deal stats, AI insights from copilot-service |
| GET | `/api/bff/finance-overview` | 120s | Aggregates: AR outstanding, AP outstanding, cash flow, invoice aging |
| GET | `/api/bff/procurement-dashboard` | 60s | Aggregates: inventory levels, open purchase orders, demand forecasts |
| GET | `/api/bff/project-board` | 60s | Aggregates: health distribution, task counts, resource utilization |

**Response shape** (all BFF endpoints):
```json
{
  "<module>": {
    "data": { ... },
    "_errors": []
  },
  "_generatedAt": "2026-07-30T..."
}
```

### Navigation Registry

All nav endpoints require authentication.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/nav/registry` | Returns filtered navigation items based on tenant's selected modules (from JWT `x-selected-modules` or auth-service fallback) |
| GET | `/api/nav/create-actions` | Returns available "create" action buttons |
| GET | `/api/nav/favorites` | Get user's favorite nav items (proxied to auth-service) |
| POST | `/api/nav/favorites` | Add favorite item (`{ itemId: string }`) |
| DELETE | `/api/nav/favorites/:itemId` | Remove favorite item |

### Universal Search

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/search?q=<term>&limit=<N>` | Searches 17 downstream services in parallel (leads, knowledge, presales, users, vendors, quotations, projects, tickets, crm, finance, hr, procurement, catalog, marketing, commerce, mrp, service). Returns grouped results by `type`. Default limit 5, max 20 |

**Response shape:**
```json
{
  "results": {
    "lead": [ ... ],
    "article": [ ... ],
    "user": [ ... ]
  }
}
```

### SSE Streams (proxy pass-through, no body buffering)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/collaboration/stream` | Server-Sent Events stream for real-time collaboration |
| GET | `/api/notifications/stream` | Server-Sent Events stream for real-time notifications. Supports `?token=` query param for EventSource |
| POST | `/api/copilot/chat` | Copilot chat SSE stream (AI streaming response) |

### Admin

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/admin/jobs` | List background jobs (admin role only) |

### Proxied Service Routes

All routes below are mounted at `/api/<prefix>` and require authentication. They proxy to the respective downstream service, forwarding `x-tenant-id`, `x-user-id`, `x-user-role`, `x-user-email`, `x-branch-id`, `x-module-roles`, and `authorization` headers. POST/PUT/PATCH/DELETE body is re-serialized to the proxy request.

| Path Prefix | Upstream Service | Upstream Mount | Port | Notes |
|-------------|------------------|----------------|------|-------|
| `/invites` | auth-service | `/invites` | 3001 | Preserves prefix |
| `/auth` | auth-service | — | 3001 | Uses `authRateLimit` middleware; no mount rewrite |
| `/users` | user-service | `/api/users` | 3002 | |
| `/leads` | lead-service | `/api/leads` | 3003 | |
| `/opportunities` | lead-service | `/api/leads/opportunities` | 3003 | Canonical path — the `/api/opportunities` alias was removed 2026-08-05 |
| `/presales` | presales-service | `/api/presales` | 3004 | |
| `/vendors` | vendor-service | `/api/vendors` | 3005 | |
| `/quotations` | quotation-service | `/api/quotations` | 3006 | |
| `/quotes/analytics` | quotation-service | `/api/quotations/analytics` | 3006 | Custom path rewrite |
| `/currencies` | quotation-service | `/api/quotations/currencies` | 3006 | Multi-currency (Task 44) |
| `/tax-rates` | quotation-service | `/api/tax-rates` | 3006 | Tax rate endpoints (Task 45) |
| `/quote-templates` | quotation-service | `/api/quotations/quote-templates` | 3006 | Quote templates (Task 46) |
| `/cpq-rules` | quotation-service | `/api/quotations/cpq-rules` | 3006 | CPQ rule engine (Task 46) |
| `/quotes` | quotation-service | `/api/quotes` | 3006 | |
| `/projects` | project-service | `/api/projects` | 3007 | |
| `/tickets` | ticket-service | `/api/tickets` | 3008 | |
| `/knowledge` | knowledge-service | `/api/knowledge` | 3009 | |
| `/collaboration` | collab-service | `/api/collaboration` | 3010 | |
| `/collab` | collab-service | `/api/collab` | 3010 | Short alias |
| `/notifications` | notification-service | `/api/notifications` | 3010 | |
| `/notification-preferences` | notification-service | `/api/notifications/notification-preferences/` | 3010 | Custom path rewrite |
| `/workflows` | workflow-service | `/workflows` | 3012 | |
| `/jobs` | job-service | `/api/jobs` | 3030 | |
| `/files` | file-service | `/api/files` | 3013 | |
| `/reports` | reports-service | `/api/reports` | 3014 | |
| `/finance` | finance-service | `/api/finance` | 3015 | |
| `/hr` | hr-service | `/api/hr` | 3016 | |
| `/procurement` | procurement-service | `/api/procurement` | 3017 | |
| `/mrp` | mrp-service | `/api/mrp` | 3018 | |
| `/crm` | crm-service | `/api/crm` | 3019 | |
| `/accounts` | crm-service | `/api/crm/accounts` | 3019 | Sub-resource (Task 46) |
| `/contacts` | crm-service | `/api/crm/contacts` | 3019 | Sub-resource (Task 46) |
| `/activities` | crm-service | `/api/crm/activities` | 3019 | Sub-resource (Task 46) |
| `/marketing` | marketing-service | `/api/marketing` | 3020 | |
| `/automation` | marketing-service | `/api/automation` | 3020 | |
| `/attribution` | marketing-service | `/api/attribution` | 3020 | |
| `/email-templates` | marketing-service | `/api/email-templates` | 3020 | |
| `/lead-scores` | marketing-service | `/api/lead-scores` | 3020 | |
| `/scoring-models` | marketing-service | `/api/scoring-models` | 3020 | (Task 46) |
| `/deliverability` | marketing-service | `/api/deliverability` | 3020 | (Task 46) |
| `/commerce` | commerce-service | `/api/commerce` | 3021 | |
| `/catalog` | catalog-service | `/api/catalog` | 3022 | |
| `/developer` | developer-service | `/api/developer` | 3023 | |
| `/integrations` | integration-service | `/api/integrations` | 3024 | |
| `/compliance` | compliance-service | `/api/compliance` | 3025 | |
| `/config` | config-service | `/api/config` | 3026 | |
| `/approvals` | config-service | `/api/config/approvals` | 3026 | |
| `/launcher` | launcher-service | — | 3027 | Direct proxy |
| `/service` | service-service | — | 3028 | Direct proxy |
| `/copilot/crm` | copilot-service | `/api/copilot/crm` | 3029 | |
| `/copilot/erp` | copilot-service | `/api/copilot/erp` | 3029 | |
| `/copilot` | copilot-service | `/api/copilot` | 3029 | |

### Error Responses

All proxy errors return sanitized structured JSON (internal detail never exposed):

- **502 / 503** — upstream error → `{ "error": "UPSTREAM_ERROR", "status": 502|503 }`
- **404 Not Found** — no matching route (app-level catch-all)
- **403 TENANT_MISMATCH** — client tenant ≠ JWT tenant
- **503 SANDBOX_CHECK_UNAVAILABLE / TENANT_SERVICE_UNAVAILABLE / TENANT_RESOLUTION_UNAVAILABLE** — fail-closed isolation/resolution failures
- **403 MODULE_ACCESS_DENIED** — search with absent/malformed module roles
- **400 INVALID_REQUEST** — malformed auth request bodies (validation)

---

## Database Schema

The API Gateway is **stateless** — it does not own persistent data. The optional PostgreSQL schema (`schema.sql`) supports audit logging and rate-limit configuration:

### `gateway_request_logs`

| Column | Type | Description |
|--------|------|-------------|
| `id` | UUID (PK, `gen_random_uuid()`) | Primary key |
| `tenant_id` | UUID | Tenant identifier |
| `user_id` | UUID | User identifier |
| `method` | TEXT (NOT NULL) | HTTP method |
| `path` | TEXT (NOT NULL) | Request path |
| `status_code` | INTEGER (NOT NULL) | HTTP response status |
| `upstream` | TEXT | Target upstream service URL |
| `duration_ms` | INTEGER | Request duration |
| `ip_address` | TEXT | Client IP |
| `user_agent` | TEXT | User agent string |
| `request_id` | TEXT | Request tracing ID |
| `created_at` | TIMESTAMPTZ (NOT NULL, DEFAULT NOW()) | Log timestamp |

**Indexes:**
- `ix_gateway_request_logs_tenant` — `(tenant_id, created_at DESC)`
- `ix_gateway_request_logs_status` — `(status_code, created_at DESC)`

### `gateway_rate_limit_overrides`

| Column | Type | Description |
|--------|------|-------------|
| `id` | UUID (PK, `gen_random_uuid()`) | Primary key |
| `tenant_id` | UUID | Tenant identifier (nullable) |
| `user_id` | UUID | User identifier (nullable) |
| `endpoint` | TEXT | Endpoint pattern |
| `requests_per_minute` | INTEGER (NOT NULL, DEFAULT 60) | Custom rate limit |
| `is_active` | BOOLEAN (NOT NULL, DEFAULT TRUE) | Whether the override is active |
| `created_at` | TIMESTAMPTZ (NOT NULL, DEFAULT NOW()) | Creation timestamp |
| `updated_at` | TIMESTAMPTZ (NOT NULL, DEFAULT NOW()) | Last update timestamp |

---

## In-Memory Caches

| Cache | Key | Value | TTL | Purpose |
|-------|-----|-------|-----|---------|
| Token cache | First 16 chars of `rc_rt` cookie | `{ accessToken, expiresAt, setCookie, tenantId }` | JWT expiry − 30s | Avoid repeated `/verify` calls from nginx auth_request |
| Host→tenant cache | Host header value | `{ tenantId, expiresAt }` | 60s | Avoid repeated tenant resolution |
| User context cache | `user-context:{userId}:{tenantId}` | `{ teamId, territoryId }` | 5 min | Avoid repeated auth-service calls for team/territory context |
| Tenant info cache | Tenant ID | `{ isSandbox, productionTenantId, expiresAt }` | 5 min | Sandbox isolation checks |
| Tenant context cache | Tenant ID | `{ id, slug, tier, status, schemaName, ... }` | 60s | Tenant status/tier checks |
| In-flight requests | First 16 chars of `rc_rt` | `Promise<TokenCacheEntry>` | Until resolved | Deduplicate parallel refresh token verification |

---

## Redis Caching (BFF)

Redis is used **optionally** for BFF dashboard aggregation caching. If Redis is unavailable, the gateway falls back to no-caching transparently.

| Endpoint | Cache Key Pattern | TTL |
|----------|-------------------|-----|
| `/api/bff/dashboard` | `bff:{tenantId}:/bff/dashboard?...` | 60s |
| `/api/bff/crm-pipeline` | `bff:{tenantId}:/bff/crm-pipeline?...` | 30s |
| `/api/bff/finance-overview` | `bff:{tenantId}:/bff/finance-overview?...` | 120s |
| `/api/bff/procurement-dashboard` | `bff:{tenantId}:/bff/procurement-dashboard?...` | 60s |
| `/api/bff/project-board` | `bff:{tenantId}:/bff/project-board?...` | 60s |

Cache invalidation patterns per resource type:
- **finance**: `bff:*:/bff/finance-overview*`, `bff:*:/bff/dashboard*`
- **crm**: `bff:*:/bff/crm-pipeline*`, `bff:*:/bff/dashboard*`
- **ticket**: `bff:*:/bff/dashboard*`
- **project**: `bff:*:/bff/project-board*`, `bff:*:/bff/dashboard*`
- **procurement**: `bff:*:/bff/procurement-dashboard*`

---

## Configuration

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `PORT` / `GATEWAY_PORT` | No | `3000` | HTTP listen port |
| `JWT_SECRET` | **Yes*** | — | HMAC secret for JWT verification (HS256). Not required when RS256 mode is active |
| `JWT_SIGNING_METHOD` | No | `HS256` | `RS256` switches verification to asymmetric JWKS-based verification (must also set `JWT_JWKS_URL`) |
| `JWT_JWKS_URL` | No | — | JWKS endpoint URL for RS256 verification (e.g. `https://auth.example.com/.well-known/jwks.json`). Keys are cached 1h and re-fetched once on unknown `kid` |
| `JWT_ISSUER` | No | `opseron-auth` | Expected JWT `iss` claim |
| `JWT_AUDIENCE` | No | `opseron-api` | Expected JWT `aud` claim |
| `JWT_CLOCK_SKEW_SECONDS` | No | `30` | Clock tolerance for JWT verification (seconds) |
| `ALLOWED_ORIGINS` | **Yes in prod** | `http://localhost:5173,http://localhost:8080` (dev) | Comma-separated CORS allowed origins. In production the gateway **fails to start** if unset/empty (never allows all origins with credentials) |
| `CSRF_SECRET` | **Yes in prod** | random per-process (dev) | CSRF double-submit secret. In production the gateway **fails to start** if neither `CSRF_SECRET` nor `SESSION_SECRET` is set (no known-default fallback) |
| `SESSION_SECRET` | prod fallback | — | Used as `CSRF_SECRET` fallback |
| `AUTH_DEV_ROUTES_ENABLED` | No | `false` | `true` enables `/auth/dev/*` routes — only honored outside production (never in prod) |
| `TRUST_PROXY` | No | unset | Number of trusted reverse-proxy hops (e.g. `1`) or `true`. Enables `app.set("trust proxy")` and X-Forwarded-For validation so rate limits key on the real client IP behind nginx |
| `NODE_ENV` | No | — | Set to `production` to disable pino-pretty, enable fail-fast config checks, hide `/docs`, serve Swagger docs nowhere |
| `LOG_LEVEL` | No | `info` | Pino log level |
| `REDIS_URL` | No | `redis://localhost:6379` | Redis connection URL |
| `AUTH_SERVICE_URL` | No | `http://localhost:3001` | Auth service internal URL |
| `USER_SERVICE_URL` | No | `http://localhost:3002` | User service internal URL |
| `LEAD_SERVICE_URL` | No | `http://localhost:3003` | Lead service internal URL |
| `PRESALES_SERVICE_URL` | No | `http://localhost:3004` | Pre-sales service internal URL |
| `VENDOR_SERVICE_URL` | No | `http://localhost:3005` | Vendor service internal URL |
| `QUOTATION_SERVICE_URL` | No | `http://localhost:3006` | Quotation service internal URL |
| `PROJECT_SERVICE_URL` | No | `http://localhost:3007` | Project service internal URL |
| `TICKET_SERVICE_URL` | No | `http://localhost:3008` | Ticket service internal URL |
| `KNOWLEDGE_SERVICE_URL` | No | `http://localhost:3009` | Knowledge base service URL |
| `COLLAB_SERVICE_URL` | No | `http://localhost:3010` | Collaboration service URL |
| `NOTIFICATION_SERVICE_URL` | No | `http://localhost:3010` | Notification service URL |
| `WORKFLOW_SERVICE_URL` | No | `http://localhost:3012` | Workflow service URL |
| `FILE_SERVICE_URL` | No | `http://localhost:3013` | File service URL |
| `REPORTS_SERVICE_URL` | No | `http://localhost:3014` | Reports service URL |
| `FINANCE_SERVICE_URL` | No | `http://localhost:3015` | Finance service URL |
| `HR_SERVICE_URL` | No | `http://localhost:3016` | HR service URL |
| `PROCUREMENT_SERVICE_URL` | No | `http://localhost:3017` | Procurement service URL |
| `MRP_SERVICE_URL` | No | `http://localhost:3018` | MRP service URL |
| `CRM_SERVICE_URL` | No | `http://localhost:3019` | CRM service URL |
| `MARKETING_SERVICE_URL` | No | `http://localhost:3020` | Marketing service URL |
| `COMMERCE_SERVICE_URL` | No | `http://localhost:3021` | Commerce service URL |
| `CATALOG_SERVICE_URL` | No | `http://localhost:3022` | Catalog service URL |
| `DEVELOPER_SERVICE_URL` | No | `http://localhost:3023` | Developer service URL |
| `INTEGRATION_SERVICE_URL` | No | `http://localhost:3024` | Integration service URL |
| `COMPLIANCE_SERVICE_URL` | No | `http://localhost:3025` | Compliance service URL |
| `CONFIG_SERVICE_URL` | No | `http://localhost:3026` | Config service URL |
| `LAUNCHER_SERVICE_URL` | No | `http://localhost:3027` | Launcher service URL |
| `SERVICE_SERVICE_URL` | No | `http://localhost:3028` | Service desk URL |
| `COPILOT_SERVICE_URL` | No | `http://localhost:3029` | AI Copilot service URL |
| `JOB_SERVICE_URL` | No | `http://localhost:3030` | Background job service URL |
| `TENANT_SERVICE_URL` | No | `http://localhost:3031` | Tenant management service URL |

---

## Authentication & Authorization

### JWT Token Verification

The `authMiddleware` (`src/middleware/auth.ts`) verifies the JWT on every request (except public paths):

1. **Token sources** (checked in order):
   - `Authorization: Bearer <token>` header
   - `X-Access-Token` header (injected by nginx after successful `/api/auth/validate`)
   - `token` query parameter (for SSE EventSource connections)
   - `access_token` cookie

2. **Signing modes** (`src/jwt.ts`):
   - **HMAC (default)**: verifies with `JWT_SECRET` (HS256).
   - **RS256**: set `JWT_SIGNING_METHOD=RS256` + `JWT_JWKS_URL`. Public keys are
     resolved from the JWKS endpoint by `kid` (cached 1h; re-fetched once when a
     token references an unknown `kid` — key rotation safe). If the JWKS
     endpoint is unreachable, verification fails with 503 (fail-closed).
   - Both modes enforce `iss` (`JWT_ISSUER`), `aud` (`JWT_AUDIENCE`) and a clock
     tolerance of `JWT_CLOCK_SKEW_SECONDS` (default 30s).

3. **Decoded JWT payload** (expected shape):
   ```typescript
   {
     sub: string;           // User ID
     tenantId: string;      // Tenant UUID
     role: string;          // User role
     email: string;         // User email
     selectedModules?: string[];  // Tier-filtered module access
     moduleRoles?: Record<string, string>;  // Per-module role overrides
   }
   ```

4. **Injected headers** on the proxied request:
   - `x-user-id` — `decoded.sub`
   - `x-tenant-id` — `decoded.tenantId`
   - `x-user-role` — `decoded.role`
   - `x-user-email` — `decoded.email`
   - `x-selected-modules` — comma-joined `decoded.selectedModules`
   - `x-module-roles` — JSON-encoded `decoded.moduleRoles`
   - `x-branch-id` — propagated from original request
   - `x-user-team-id` — fetched from auth-service (cached 5 min)
   - `x-user-territory-id` — fetched from auth-service (cached 5 min)

   The original client-provided `x-tenant-id` is preserved as `req.clientTenantId`
   so the tenant middleware can enforce JWT↔header binding (below).

### Tenant Binding (`src/middleware/tenant.ts`)

The tenant is resolved fail-closed, with the JWT tenant claim as the source of
truth:

- Header `x-tenant-id` ≠ JWT `tenantId` → **403 `TENANT_MISMATCH`** — except
  `super_admin`, who may explicitly target another tenant (cross-tenant admin);
  the header then becomes the effective tenant.
- No header and no JWT claim → **401 `TENANT_REQUIRED`** (ambiguity never passes).
- Header absent, JWT claim present → effective tenant = JWT claim.
- Tenant resolution failures (tenant-service unreachable/unknown) → **503**
  (never swallowed — requests are rejected).
- Subdomain resolution (`resolveTenantBySubdomain`) is fail-closed the same way.

### Sandbox Isolation (`src/middleware/sandboxIsolation.ts`)

Enforces Requirement R9.9 **fail-closed**:
- Cross-tenant targeting is detected via `X-Target-Tenant-Id` OR an explicit
  `super_admin` tenant header — no header required.
- Sandbox tenants may only access their linked production tenant's resources.
- If sandbox status cannot be verified (auth-service unreachable, non-2xx,
  malformed payload) → **503 `SANDBOX_CHECK_UNAVAILABLE`**.
- Tenant sandbox status is cached for 5 minutes.

### Public Paths (no JWT required)

Defined in `src/middleware/auth.ts` `PUBLIC_PATH_EXACT` set:
- `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/validate`
- `/auth/forgot-password`, `/auth/reset-password`, `/auth/reset-password/validate`
- `/healthz`
- `POST /invites/accept`
- `POST /auth/tenants`
- `GET /auth/tenants/available*`
- `GET /auth/dev/*` — **only** when `NODE_ENV !== production` **and** `AUTH_DEV_ROUTES_ENABLED=true` (default off)

### Request Validation (`src/middleware/validate.ts`)

All proxied `POST /api/auth/*`, `/api/invites/*` and BFF writes are guarded:

- **Content-Type** must be `application/json` (else 400 `INVALID_REQUEST`).
- Bodies must parse as JSON; size capped at 15mb by the global body parser.
- PATCH bodies must be objects (top-level `null` → 400).
- Strict zod schemas for: `/login`, `/register`, `/refresh`, `/forgot-password`,
  `/reset-password`, `/change-password`, `/change-expired-password`,
  `/resend-verification`, `/mfa/challenge`, `/mfa/authenticate`,
  `/passwordless/request`, `/passwordless/verify`, `/oauth/callback`
  (email/password/tenantSlug shapes, max lengths, no unknown keys).
- Rejections are generic 400s — the submitted input is never echoed.

### Upstream Response Sanitization (`src/routes/proxy.ts`)

Applied to every proxied response:
- Implementation-leaking headers are stripped (`x-powered-by`, `server`,
  `x-aspnet-version`, `x-aspnetmvc-version`, `x-backend-server`).
- Upstream `Set-Cookie` headers are **never** forwarded — except the
  auth-service session cookies (`rc_rt`, `rc_td`) on `/api/auth/*` and
  `/api/invites/*` paths. All other upstream cookies are dropped.
- Upstream 5xx errors return a generic `{ "error": "UPSTREAM_ERROR", "status": N }`
  — internal error detail is logged server-side via pino only.

### Universal Search module gate (`src/routes/proxy.ts`)

FAIL-CLOSED: only `admin`/`*` roles or an explicit per-module role grant
(`hasModuleAccess === true`) can search a provider. Absent or malformed
`x-module-roles` → **403 `MODULE_ACCESS_DENIED`**; a module absent from the map
is never searched.

### Tenant Status (`src/middleware/tenant.ts`)

- Fetches tenant details from `tenant-service` (cached 60s)
- Rejects requests with HTTP 403 if tenant status is `suspended`
- Also supports subdomain-based tenant resolution (`resolveTenantBySubdomain`)

---

## Rate Limiting

Three rate limiters defined in `src/middleware/rateLimit.ts`:

| Limiter | Window | Max (prod) | Max (dev) | Applies to |
|---------|--------|-----------|-----------|------------|
| `globalRateLimit` | 15 min | 10,000 | 50,000 | Every route (skips `/auth/validate`) |
| `authRateLimit` | 15 min | 500 | 1,000 | All `/api/auth/*` proxies (skips `/validate`) |
| `loginRateLimit` | 15 min | 30 | 100 | `/auth/login`, `/auth/forgot-password`, `/auth/resend-verification`, `/auth/passwordless/request` |

In production, the global limit allows ~11 req/s. This accounts for dashboards generating 20+ parallel widget requests plus nginx auth_request overhead.

**IP keying behind nginx**: express-rate-limit uses an in-memory store (per-process — acceptable for the current single-replica deployment; document if replicas are added, the store must move to Redis). Set `TRUST_PROXY=1` so limiters key on the real client IP from `X-Forwarded-For`; without it, X-Forwarded-For validation stays off and `req.ip` (socket address) is used.

---

## Logging

Pino logger configured in `src/logger.ts`:
- **Redacted fields**: `authorization`, `cookie`, `x-api-key`, passwords, tokens, accessToken, refreshToken
- **Dev mode** (`NODE_ENV !== production`): pino-pretty with colorized output
- **HTTP logging**: pino-http middleware with scrubbed request URL (query string stripped)
- **Proxy errors**: full detail logged via pino (never exposed to clients — generic `UPSTREAM_ERROR` bodies)

---

## CORS

Configured in `src/app.ts` (FAIL-CLOSED):
- Reads `ALLOWED_ORIGINS` env var (comma-separated)
- Production: unset/empty `ALLOWED_ORIGINS` → gateway refuses to start
- Dev default: `http://localhost:5173,http://localhost:8080`
- Supports credentials (`credentials: true`) against the strict allow-list only
- Rejects requests from non-allowed origins with HTTP error
- `Permissions-Policy: camera=(), microphone=(), geolocation=()` is set on every response

---

## How to Run Locally

### Prerequisites

- Node.js ≥ 20
- pnpm (workspace monorepo)
- Redis (optional — for BFF caching)
- Downstream services must be running for proxied endpoints

### Development

```bash
# From the repository root
pnpm dev:gateway
```

Or directly:

```bash
cd services/api-gateway
pnpm dev
# Uses tsx watch → restarts on file changes
```

### Build

```bash
pnpm build
# Uses esbuild to bundle into dist/index.mjs
```

### Production

```bash
pnpm start
# node --enable-source-maps dist/index.mjs
```

### TypeScript Check

```bash
pnpm typecheck
# tsc -p tsconfig.json --noEmit
```

### Tests

```bash
pnpm test
# node --import tsx --test tests/*.test.ts (node:test — no extra deps)
```

Covers: tenant-binding enforcement, auth body validation schemas, CSRF
exemption consistency, and JWT verification (HS256 + RS256 over a local JWKS).

---

## Dependencies

### Production

| Package | Version | Purpose |
|---------|---------|---------|
| `@Opseron/shared` | workspace:* | Shared observability router, metrics, nav registry |
| `cookie-parser` | ^1.4.7 | Parse cookies from request headers |
| `cors` | ^2 | CORS middleware |
| `express` | ^5 | HTTP framework |
| `express-http-proxy` | ^2.1.1 | HTTP proxy middleware |
| `express-rate-limit` | ^7.5.1 | Rate limiting middleware |
| `helmet` | ^8.1.0 | Security headers middleware |
| `http-proxy-middleware` | ^3.0.5 | Advanced proxy middleware with path rewriting |
| `ioredis` | ^5.10.1 | Redis client for BFF caching |
| `jsonwebtoken` | ^9.0.2 | JWT verification |
| `pino` | ^9 | Structured logging |
| `pino-http` | ^10 | HTTP request/response logging |

### Development

| Package | Version | Purpose |
|---------|---------|---------|
| `@types/cookie-parser` | ^1.4.10 | TypeScript types |
| `@types/cors` | ^2.8.19 | TypeScript types |
| `@types/express` | ^5.0.6 | TypeScript types |
| `@types/express-http-proxy` | ^1.6.6 | TypeScript types |
| `@types/jsonwebtoken` | ^9.0.10 | TypeScript types |
| `@types/node` | ^25.3.3 | TypeScript types |
| `esbuild` | ^0.27.3 | Bundler |
| `esbuild-plugin-pino` | ^2.3.3 | Pino transport bundling |
| `pino-pretty` | ^13 | Pretty-print logs in development |
| `thread-stream` | 3.1.0 | Pino worker thread stream |
| `tsx` | ^4.21.0 | TypeScript execution & watch |
| `typescript` | ~5.9.2 | TypeScript compiler |
