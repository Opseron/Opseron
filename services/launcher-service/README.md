# Launcher Service

**Package:** `@Opseron/launcher-service`  
**Port:** `3027` (default, configurable via `PORT` or `LAUNCHER_PORT`)  
**Database:** PostgreSQL (via Drizzle ORM)  
**Messaging:** Kafka (business pack domain events)  
**Observability:** OpenTelemetry, Pino logger, shared observability middleware

---

## Purpose

The Launcher Service provides the user-facing application shell experience across the Opseron platform. It manages:

- **Quick Links** — per-user bookmarks displayed on the homepage
- **Recent Items** — cross-module recently visited records (last 50 per user)
- **Pinned Actions** — per-user shortcut actions (navigate, create, follow, custom)
- **Business Packs** — industry-specific configuration bundles (chart of accounts, tax rules, workflows, custom fields, dashboards) that can be applied to tenant workspaces
- **Offline Sync** — conflict-detecting batch processing of queued offline mutations
- **Sandbox Workspaces** — create/reset/promote isolated tenant environments for testing
- **Command Palette** — searchable platform-wide command registry (static definition)
- **Onboarding** — seed sample data across services and trigger completion emails

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js (TypeScript, ESM `"type": "module"`) |
| Framework | Express 5 |
| Database ORM | Drizzle ORM 0.45 + `node-postgres` (pg 8.20) |
| Database | PostgreSQL (Neon-compatible with `sslmode=verify-full`) |
| Validation | Zod 3.25 |
| Logging | Pino 9 + pino-http 10 + pino-pretty (dev) |
| Messaging | Kafka via `@Opseron/kafka-client` (workspace dependency) |
| Observability | OpenTelemetry API 1.9 + `@Opseron/shared/observability.js` |
| Migrations | Drizzle Kit 0.31 |
| Dev Runner | tsx 4.21 (watch mode) |
| TypeScript | 5.9 |

---

## Architecture

```
┌──────────────┐       ┌─────────────────────────────────┐
│   Frontend   │──────▶│      Launcher Service (3027)      │
│  (Browser)   │       │                                   │
└──────────────┘       │  ┌─────────────────────────────┐  │
                       │  │  Express Router              │  │
                       │  │  ├── / (launcher.ts)         │  │
                       │  │  ├── /business-packs/*       │  │
                       │  │  ├── /offline-sync           │  │
                       │  │  ├── /sandbox/*              │  │
                       │  │  └── /launcher/commands      │  │
                       │  └─────────────────────────────┘  │
                       │                                   │
                       │  ┌─────────────────────────────┐  │
                       │  │  Drizzle ORM ──▶ PostgreSQL  │  │
                       │  └─────────────────────────────┘  │
                       │                                   │
                       │  ┌─────────────────────────────┐  │
                       │  │  Kafka Producer              │  │
                       │  │  (business_pack.apply_failed)│  │
                       │  └─────────────────────────────┘  │
                       └──────────────────────────────────┘
                                   │
                    ┌──────────────┼──────────────────┐
                    ▼              ▼                   ▼
              ┌──────────┐  ┌──────────┐      ┌──────────────┐
              │  CRM     │  │ Finance  │      │ Notification │
              │ Service  │  │ Service  │ ...  │ Service      │
              └──────────┘  └──────────┘      └──────────────┘
```

Authentication context is propagated via request headers (`x-user-id`, `x-tenant-id`). Downstream service calls forward these headers. The service publishes Kafka events for failed business pack applications and writes audit events via the shared `emitAuditEvent` utility.

---

## Folder Tree

```
services/launcher-service/
├── dist/                          # Compiled output (build artifact)
├── node_modules/
├── src/
│   ├── index.ts                   # Entry point — starts Express on configured port
│   ├── app.ts                     # Express app setup (middleware + route mounting)
│   ├── db.ts                      # Drizzle + pg Pool initialization
│   ├── schema.ts                  # Drizzle ORM table definitions & TS types
│   ├── routes/
│   │   ├── launcher.ts            # Quick Links, Recent Items, Pinned Actions, Onboarding
│   │   ├── businessPacks.ts       # Business pack listing, fetching, and orchestrating apply
│   │   ├── offlineSync.ts         # Offline mutation conflict detection & processing
│   │   ├── sandbox.ts             # Sandbox workspace create/reset/promote
│   │   └── commands.ts            # Command palette static registry + search
│   ├── kafka/
│   │   └── producer.ts            # Kafka producer (business_pack.apply_failed events)
│   └── fixtures/
│       ├── index.ts               # Business pack fixture loader & type definitions
│       ├── morocco-sme.json       # Morocco SME business pack
│       ├── saas-company.json      # SaaS company business pack
│       ├── manufacturing.json     # Manufacturing business pack
│       ├── retail.json            # Retail business pack
│       └── professional-services.json  # Professional services business pack
├── drizzle.config.ts              # Drizzle Kit configuration
├── schema.sql                     # Idempotent DDL for manual SQL deployment
├── package.json
├── tsconfig.json
└── README.md
```

---

## API Endpoints

### `GET /` — Full launcher data (aggregate)

Returns all three launcher sections in a single request.

**Headers:** `x-user-id`, `x-tenant-id`

**Response `200`:**
```json
{
  "quickLinks": [ { ... } ],
  "recentItems": [ { ... } ],
  "pinnedActions": [ { ... } ]
}
```

- Quick links: active only, sorted by `sortOrder`
- Recent items: last 10, sorted by `visitedAt DESC`
- Pinned actions: active only, sorted by `sortOrder`

---

### Quick Links

#### `GET /quick-links`

List active quick links for the current user/tenant.

**Headers:** `x-user-id`, `x-tenant-id`

**Response `200`:** `QuickLink[]`

#### `POST /quick-links`

Create a new quick link.

**Headers:** `x-user-id`, `x-tenant-id`

**Request body:**
```json
{
  "label": "string (1-80 chars, required)",
  "url": "string (1-500 chars, required)",
  "icon": "string (max 10, optional)",
  "color": "string (max 20, optional)",
  "sortOrder": "number (int, optional)"
}
```

**Response `201`:** `QuickLink`

#### `PATCH /quick-links/:id`

Update a quick link (partial). Scoped to the current user/tenant.

**Headers:** `x-user-id`, `x-tenant-id`

**Request body:** Same shape as POST, all fields optional.

**Response `200`:** `QuickLink` | **`404`:** `{ error: "Not found" }`

#### `DELETE /quick-links/:id`

Soft-delete a quick link (sets `isActive = false`). Scoped to the current user/tenant.

**Headers:** `x-user-id`, `x-tenant-id`

**Response `204`** (no content)

#### `POST /quick-links/reorder`

Bulk-reorder quick links by supplying an ordered array of IDs.

**Headers:** `x-user-id`, `x-tenant-id`

**Request body:**
```json
{
  "ids": ["uuid", "uuid", ...]
}
```

**Response `200`:** `{ ok: true }`

---

### Recent Items

#### `GET /recent`

List recently visited items for the current user/tenant.

**Headers:** `x-user-id`, `x-tenant-id`

**Query params:** `limit` (default 20, max 50)

**Response `200`:** `RecentItem[]`

#### `POST /recent`

Track a visited item (upserts by `userId + tenantId + recordType + recordId`). Automatically enforces a maximum of 50 recent items per user by pruning the oldest beyond the limit.

**Headers:** `x-user-id`, `x-tenant-id`

**Request body:**
```json
{
  "recordType": "string (required)",
  "recordId": "string (required)",
  "title": "string (1-200 chars, required)",
  "subtitle": "string (max 200, optional)",
  "url": "string (1-500 chars, required)"
}
```

**Response `201`:** `RecentItem`

---

### Pinned Actions

#### `GET /pinned-actions`

List active pinned actions for the current user/tenant.

**Headers:** `x-user-id`, `x-tenant-id`

**Response `200`:** `PinnedAction[]`

#### `POST /pinned-actions`

Create a new pinned action.

**Headers:** `x-user-id`, `x-tenant-id`

**Request body:**
```json
{
  "label": "string (1-80 chars, required)",
  "actionType": "'navigate' | 'create' | 'follow' | 'custom' (required)",
  "actionPayload": "Record<string, unknown> (optional)",
  "icon": "string (max 10, optional)",
  "color": "string (max 20, optional)",
  "sortOrder": "number (int, optional)"
}
```

**Response `201`:** `PinnedAction`

#### `PATCH /pinned-actions/:id`

Update a pinned action (partial). Scoped to the current user/tenant.

**Headers:** `x-user-id`, `x-tenant-id`

**Request body:** Same shape as POST, all fields optional.

**Response `200`:** `PinnedAction` | **`404`:** `{ error: "Not found" }`

#### `DELETE /pinned-actions/:id`

Soft-delete a pinned action (sets `isActive = false`). Scoped to current user/tenant.

**Headers:** `x-user-id`, `x-tenant-id`

**Response `204`** (no content)

---

### Business Packs

#### `GET /business-packs`

List all available business packs (from DB or bundled fixtures).

**Response `200`:**
```json
[
  {
    "packId": "morocco-sme",
    "version": "1.0.0",
    "name": "Morocco SME Pack",
    "industry": "morocco-sme"
  },
  ...
]
```

#### `GET /business-packs/:packId`

Get a single business pack (full definition).

**Response `200`:** Full pack object including `definition` | **`404`**

#### `POST /business-packs/:packId/apply`

Orchestrate applying a business pack to the current tenant workspace. Performs sequential seeding of chart of accounts, workflow rules, custom fields, and dashboards across downstream services. On failure, executes compensating deletes in reverse order and publishes a Kafka failure event and audit log.

**Headers:** `x-tenant-id` (required), `x-user-id` (optional)

**Request body:**
```json
{
  "confirmed": false
}
```
Set `confirmed: true` to re-apply a pack that was already applied.

**Response `200` (success):**
```json
{
  "ok": true,
  "packId": "morocco-sme",
  "packVersion": "1.0.0",
  "packName": "Morocco SME Pack",
  "appliedAt": "2026-07-30T12:00:00.000Z",
  "completedSteps": ["coa", "workflow_rules", "custom_fields", "dashboards"]
}
```

**Response `409` (already applied):**
```json
{
  "error": "conflict",
  "message": "Pack 'morocco-sme' has already been applied...",
  "appliedAt": "..."
}
```

**Response `502` (failure with rollback):**
```json
{
  "error": "business_pack_apply_failed",
  "message": "Pack application failed at step 'workflow_rules'...",
  "failedStep": "workflow_rules",
  "completedSteps": ["coa"]
}
```

---

### Onboarding

#### `POST /onboarding/seed-sample-data`

Seeds sample data across all platform services (customers, invoices, payments, leads, tickets, projects). Each seed call is best-effort; partial success is reported in the response counts.

**Headers:** `x-tenant-id`, `x-user-id`

**Response `200`:**
```json
{
  "seeded": true,
  "counts": {
    "customers": 3,
    "invoices": 3,
    "payments": 3,
    "leads": 2,
    "tickets": 2,
    "projects": 1
  }
}
```

Downstream URLs resolved via env vars: `CRM_SERVICE_URL`, `FINANCE_SERVICE_URL`, `LEAD_SERVICE_URL`, `TICKET_SERVICE_URL`, `PROJECT_SERVICE_URL`.

#### `POST /onboarding/complete`

Sends a "your workspace is ready" email via the notification service.

**Headers:** `x-tenant-id` (optional), `x-user-id` (optional)

**Request body:**
```json
{
  "tenantId": "uuid (optional)",
  "userId": "uuid (optional)",
  "orgName": "string (required)",
  "firstName": "string (optional)",
  "email": "string (required)",
  "industryPack": "string (optional)",
  "moduleCount": "number (optional)",
  "inviteCount": "number (optional)"
}
```

**Response `200`:** `{ ok: true }`

---

### Offline Sync

#### `POST /offline-sync`

Processes a batch of queued offline actions in chronological order. For update/patch actions, checks if the server-side record was modified after the action was queued (conflict detection). Returns counts of successfully processed actions and any conflicts.

**Headers:** `x-tenant-id`, `x-user-id`

**Request body:**
```json
{
  "actions": [
    {
      "id": "client-generated-id",
      "type": "create | update | patch | delete",
      "entity": "ticket | lead | account | contact | invoice | project | workorder | timeentry",
      "entityId": "optional-id",
      "payload": {},
      "queuedAt": "2026-07-30T11:00:00.000Z"
    }
  ]
}
```

**Response `200`:**
```json
{
  "processed": 5,
  "conflicts": [
    {
      "actionId": "...",
      "serverVersion": { "updatedAt": "...", ... },
      "clientVersion": { ... }
    }
  ]
}
```

Entity-to-service URL mapping:
| Entity | Service | Path |
|---|---|---|
| ticket | ticket-service | `/tickets` |
| lead | lead-service | `/leads` |
| account | crm-service | `/accounts` |
| contact | crm-service | `/contacts` |
| invoice | finance-service | `/invoices` |
| project | project-service | `/projects` |
| workorder | service-service | `/work-orders` |
| timeentry | project-service | `/time-logs` |

---

### Sandbox Workspaces

#### `POST /sandbox/create`

Creates a sandbox tenant (via auth-service), then clones workflows, custom fields, and chart of accounts from the production tenant. Clone failures are non-fatal and reported in `cloneErrors`.

**Headers:** `x-tenant-id`, `x-user-id`

**Request body:**
```json
{
  "sandboxName": "My Sandbox (optional)"
}
```

**Response `201`:**
```json
{
  "sandboxTenantId": "uuid",
  "sandboxSlug": "slug",
  "sandboxName": "My Sandbox",
  "productionTenantId": "uuid",
  "cloneErrors": ["workflows: error message"]
}
```

#### `POST /sandbox/reset`

Truncates all transactional data in a sandbox tenant across finance, workflow, and config services. Only callable from a sandbox tenant (validated via auth-service).

**Headers:** `x-tenant-id`, `x-user-id`

**Response `200`:**
```json
{
  "ok": true,
  "tenantId": "uuid",
  "resetAt": "2026-07-30T12:00:00.000Z",
  "errors": ["finance: error message"]
}
```

#### `POST /sandbox/promote/:workflowId`

Initiates a 2-admin approval flow to promote a workflow from sandbox to production. Creates an approval instance in config-service requiring two sequential admin approvals.

**Headers:** `x-tenant-id`, `x-user-id`

**Request body:**
```json
{
  "targetProductionTenantId": "uuid (optional, defaults to sandbox's linked production tenant)",
  "notes": "string (max 1000, optional)"
}
```

**Response `202`:**
```json
{
  "approvalInstanceId": "uuid",
  "workflowId": "...",
  "sandboxTenantId": "uuid",
  "productionTenantId": "uuid",
  "status": "pending_approval",
  "message": "Promotion requires approval from 2 administrators..."
}
```

---

### Command Palette

#### `GET /launcher/commands?q=`

Search the static platform-wide command registry. Returns up to 20 results matching label or keywords. Without `q`, returns the top 20 commands.

**Response `200`:**
```json
{
  "commands": [
    {
      "id": "crm-accounts",
      "module": "crm",
      "label": "CRM: View Accounts",
      "href": "/crm",
      "icon": "users",
      "keywords": ["accounts", "customers", "crm"]
    },
    ...
  ]
}
```

Registered modules: CRM, Finance, HR, Projects, Tickets, Procurement, MRP, Commerce, Knowledge, Quotations, Shell (Settings/Workflows/Reports/Approvals), Marketing.

---

## Database Schema

All tables use the `public` schema.

### `launcher_quick_links`

Per-user bookmark links displayed on the launcher homepage.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | |
| `user_id` | `UUID` | `NOT NULL` | |
| `tenant_id` | `UUID` | `NOT NULL` | |
| `label` | `TEXT` | `NOT NULL` | |
| `url` | `TEXT` | `NOT NULL` | |
| `icon` | `TEXT` | nullable | Short identifier (e.g. emoji or icon name) |
| `color` | `TEXT` | nullable | Hex or named color |
| `sort_order` | `INTEGER` | `NOT NULL DEFAULT 0` | Display ordering |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Soft delete flag |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes:**
- `launcher_quick_links_user_idx` on `(user_id, tenant_id)`

---

### `launcher_recent_items`

Cross-module recently visited records, limited to 50 per user.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | |
| `user_id` | `UUID` | `NOT NULL` | |
| `tenant_id` | `UUID` | `NOT NULL` | |
| `record_type` | `TEXT` | `NOT NULL` | Entity type name (e.g. "account", "ticket") |
| `record_id` | `TEXT` | `NOT NULL` | The record's primary key (string-formatted UUID) |
| `title` | `TEXT` | `NOT NULL` | Display title |
| `subtitle` | `TEXT` | nullable | Secondary display text |
| `url` | `TEXT` | `NOT NULL` | Frontend route path |
| `visited_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes:**
- `launcher_recent_items_user_idx` on `(user_id, tenant_id, visited_at DESC)`
- `launcher_recent_items_unique_idx` — `UNIQUE` on `(user_id, tenant_id, record_type, record_id)` (prevents duplicates)

---

### `launcher_pinned_actions`

Per-user shortcut action buttons.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | |
| `user_id` | `UUID` | `NOT NULL` | |
| `tenant_id` | `UUID` | `NOT NULL` | |
| `label` | `TEXT` | `NOT NULL` | |
| `action_type` | `TEXT` | `NOT NULL` | Enum: `"navigate"`, `"create"`, `"follow"`, `"custom"` |
| `action_payload` | `JSONB` | nullable | Action-specific parameters |
| `icon` | `TEXT` | nullable | |
| `color` | `TEXT` | nullable | |
| `sort_order` | `INTEGER` | `NOT NULL DEFAULT 0` | |
| `is_active` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Soft delete flag |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes:**
- `launcher_pinned_actions_user_idx` on `(user_id, tenant_id)`

---

### `business_packs`

Industry-specific configuration bundles stored in the database (fixtures also bundled in code).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | |
| `pack_id` | `TEXT` | `NOT NULL` | Logical identifier (e.g. `"morocco-sme"`) |
| `version` | `TEXT` | `NOT NULL` | Semver |
| `name` | `TEXT` | `NOT NULL` | Human-readable name |
| `industry` | `TEXT` | `NOT NULL` | Industry segment |
| `definition` | `JSONB` | `NOT NULL` | Pack contents (chartOfAccounts, taxRules, workflowRules, customFields, dashboards, modules) |
| `created_at` | `TIMESTAMPTZ` | `DEFAULT NOW()` | |

No explicit indexes beyond PK.

---

### `tenant_applied_packs`

Tracks which business packs have been applied to which tenants (idempotency guard).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PK DEFAULT gen_random_uuid()` | |
| `tenant_id` | `UUID` | `NOT NULL` | |
| `pack_id` | `TEXT` | `NOT NULL` | |
| `pack_version` | `TEXT` | `NOT NULL` | Version applied |
| `applied_at` | `TIMESTAMPTZ` | `DEFAULT NOW()` | |
| `applied_by_user_id` | `UUID` | nullable | Who triggered the apply |

No explicit indexes beyond PK.

---

### Relationships (Conceptual)

- `launcher_quick_links`, `launcher_recent_items`, `launcher_pinned_actions` are scoped to `(user_id, tenant_id)` — no foreign key constraints (cross-service UUIDs)
- `tenant_applied_packs.tenant_id` references tenant IDs from auth-service (no FK)
- `business_packs.pack_id` is referenced by `tenant_applied_packs.pack_id` (no FK)

---

### Enums

The `action_type` column on `launcher_pinned_actions` accepts one of:
- `navigate` — navigates to a URL
- `create` — opens a creation dialog
- `follow` — follows/unfollows an entity
- `custom` — arbitrary action (payload defined in `action_payload`)

---

## Configuration

### Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` / `LAUNCHER_PORT` | `3027` | HTTP listen port |
| `LOG_LEVEL` | `info` | Pino log level |
| `NODE_ENV` | — | Set to `"production"` to disable pino-pretty |
| `LAUNCHER_DATABASE_URL` | fallback chain | PostgreSQL connection string |
| `NEON_DATABASE_URL` | fallback | Secondary DB URL source |
| `DATABASE_URL` | fallback | Tertiary DB URL source |
| `KAFKA_BROKERS` | `localhost:9092` | Comma-separated Kafka broker addresses |
| `CRM_SERVICE_URL` | `http://sales-svc:3003` | Downstream CRM base URL |
| `FINANCE_SERVICE_URL` | `http://finance-svc:3015` | Downstream finance base URL |
| `LEAD_SERVICE_URL` | `http://sales-svc:3003` | Downstream lead base URL |
| `TICKET_SERVICE_URL` | `http://operations-svc:3007` | Downstream ticket base URL |
| `PROJECT_SERVICE_URL` | `http://operations-svc:3007` | Downstream project base URL |
| `NOTIFICATION_SERVICE_URL` | `http://people-svc:3010` | Downstream notification base URL |
| `WORKFLOW_SERVICE_URL` | `http://operations-svc:3007` | Workflow service base URL |
| `CONFIG_SERVICE_URL` | `http://platform-svc:3009` | Config service base URL |
| `REPORTS_SERVICE_URL` | `http://platform-svc:3009` | Reports service base URL |
| `AUTH_SERVICE_URL` | `http://localhost:3001` | Auth service base URL |
| `SERVICE_SERVICE_URL` | `http://service-service:3028` | Field service base URL |
| `APP_URL` | `https://app.opseron.com/` | Frontend URL (used in onboarding email) |

---

## Authentication & Authorization

This service does **not** implement JWT verification or session management directly. It relies on a trusted-header pattern:

- **`x-user-id`** — UUID identifying the authenticated user (set by an API gateway or auth middleware upstream)
- **`x-tenant-id`** — UUID identifying the tenant context

All protected endpoints return `401 { error: "Unauthorized" }` if either header is missing.

Sandbox endpoints perform additional authorization:
- `POST /sandbox/reset` — verifies the tenant `isSandbox === true` via auth-service
- `POST /sandbox/promote/:workflowId` — verifies the tenant `isSandbox === true` and has a linked `productionTenantId`

Business pack apply uses `onConflictDoNothing` for idempotency and requires `{ confirmed: true }` to re-apply.

---

## Middleware

Applied in `app.ts` in this order:

1. **pino-http** — HTTP request logging
2. **cors** — All origins allowed (`origin: true`), credentials enabled
3. **cookie-parser** — Cookie parsing (available but not actively used by routes)
4. **express.json()** — JSON body parsing
5. **Observability router** (`/metrics`, `/health`, `/ready`) from `@Opseron/shared/observability.js`
6. **Request metrics middleware** — Prometheus-style request duration counters

Route-level auth is handled inline via header checks (see Authentication section).

---

## Local Development

### Prerequisites

- Node.js (workspace root manages versions)
- PostgreSQL instance (local or Neon)
- (Optional) Kafka broker for business pack failure events

### Environment Setup

```bash
# From repo root
cd services/launcher-service

# Create .env or export:
export LAUNCHER_DATABASE_URL="postgres://user:pass@localhost:5432/opseron_launcher"
export CRM_SERVICE_URL="http://localhost:3019"
export FINANCE_SERVICE_URL="http://localhost:3015"
# ... etc
```

### Commands

```bash
# Start dev server with hot reload
pnpm --filter @Opseron/launcher-service run dev
# or: tsx watch src/index.ts

# Push schema to database (creates/updates tables)
pnpm --filter @Opseron/launcher-service run db:push
# or: drizzle-kit push --config drizzle.config.ts --force

# Type check
pnpm --filter @Opseron/launcher-service run typecheck

# Build for production
pnpm --filter @Opseron/launcher-service run build

# Start production build
pnpm --filter @Opseron/launcher-service run start
```

### Database Migrations

Schema is defined in `src/schema.ts` using Drizzle ORM. Run `db:push` to sync the database schema. Manual DDL is available in `schema.sql` for environments that prefer SQL-based deployment.

---

## Dependencies

### Production

| Package | Version | Purpose |
|---|---|---|
| `express` | ^5 | HTTP framework |
| `cors` | ^2 | CORS middleware |
| `cookie-parser` | ^1.4.7 | Cookie parsing |
| `pino` | ^9 | Structured logging |
| `pino-http` | ^10 | HTTP request logging |
| `drizzle-orm` | ^0.45.1 | ORM / query builder |
| `pg` | ^8.20.0 | PostgreSQL driver |
| `zod` | ^3.25.76 | Request validation |
| `@opentelemetry/api` | ^1.9.0 | OpenTelemetry tracing |
| `@Opseron/kafka-client` | workspace:* | Kafka messaging |
| `@Opseron/shared` | workspace:* | Shared utilities (observability, audit, events) |

### Dev

| Package | Version | Purpose |
|---|---|---|
| `typescript` | ~5.9.2 | TypeScript compiler |
| `tsx` | ^4.21.0 | TypeScript execution (dev runner) |
| `drizzle-kit` | ^0.31.9 | Migration generation & push |
| `pino-pretty` | ^13 | Pretty-print logs in dev |
| `@types/express` | ^5.0.6 | Express type definitions |
| `@types/cors` | ^2.8.19 | |
| `@types/node` | ^25.3.3 | |
| `@types/cookie-parser` | ^1.4.10 | |
| `@types/pg` | ^8.18.0 | |