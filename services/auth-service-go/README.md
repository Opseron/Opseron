# Auth Service (Go)

## 1. Service Name & Purpose

**auth-service-go** is the authentication, authorization, tenant management, and billing microservice for the Opseron platform. It handles:

- Multi-tenant registration, login, session management
- JWT access + refresh token rotation
- Role-based access control (RBAC) via `auth_role_module_scope`
- Attribute-based access control (ABAC) via `auth_abac_policies`
- Permission policy evaluation with 30-second in-memory cache
- Tenant onboarding, domain verification, and custom domains
- User invitations, password reset, lock-screen PIN
- SSO (SAML 2.0 / OIDC) configuration and enforcement
- Stripe billing (plans, subscriptions, seats, invoices, webhooks)
- Audit logging with SHA-256 content hash integrity verification
- Internal event publishing/querying (event sourcing support)
- Branch/multi-location (hierarchical org units with user assignment)
- Dashboard layout persistence per user/module/branch
- Rate limiting per plan tier + grace-period read-only enforcement

---

## 2. Tech Stack

| Layer         | Technology                                   |
| ------------- | -------------------------------------------- |
| Language      | Go 1.23                                      |
| HTTP Router   | [Gin](https://github.com/gin-gonic/gin) v1.10 |
| Database      | PostgreSQL via [pgx v5](https://github.com/jackc/pgx) (connection pool) |
| JWT           | [golang-jwt/jwt/v5](https://github.com/golang-jwt/jwt) (HS256) |
| Crypto        | [golang.org/x/crypto](https://pkg.go.dev/golang.org/x/crypto) (bcrypt) |
| Logging       | [rs/zerolog](https://github.com/rs/zerolog)   |
| Payments      | [stripe/stripe-go](https://github.com/stripe/stripe-go) v81 |
| Build         | `go build` with `-ldflags="-s -w" -trimpath` |
| Deployment    | Multi-stage Docker → distroless/static (ARM64) |
| Port          | 3001 (default)                               |

---

## 3. Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                   API Gateway (NGINX / Kong)                 │
│  Strips /auth prefix, injects x-user-id, x-tenant-id, etc.  │
└──────────────┬──────────────────────────────────────────────┘
               │
               ▼
┌──────────────────────────────────────────────────────────────┐
│                  auth-service-go (:3001)                      │
│                                                               │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────┐ │
│  │ Config   │  │ Gin      │  │ pgx Pool │  │ Middleware    │ │
│  │ (env)    │  │ Router   │  │ (20 conn)│  │ - AuditLog   │ │
│  └──────────┘  └────┬─────┘  └──────────┘  │ - SSO Enf.   │ │
│                     │                       │ - PlanLimits │ │
│                     ▼                       │ - ReadOnly   │ │
│              ┌──────────────┐               └──────────────┘ │
│              │ Handlers     │                                 │
│              │ (12 files)   │                                 │
│              └──────┬───────┘                                 │
│                     │                                         │
│              ┌──────┴───────┐                                 │
│              │ Repositories │                                 │
│              │ (5 files)    │                                 │
│              └──────┬───────┘                                 │
│                     │                                         │
│              ┌──────┴───────┐                                 │
│              │ PostgreSQL   │                                 │
│              │ (~25 tables) │                                 │
│              └──────────────┘                                 │
│                                                               │
│  External calls:                                              │
│  → notification-service:3011 (/emit)                         │
│  → user-service:3002 (/me/preferences)                       │
│  → Stripe API (billing)                                      │
└──────────────────────────────────────────────────────────────┘
```

All stateful logic lives in Postgres. The service is stateless itself — no in-memory caches survive restart except the per-tenant rate-limit buckets and permission-check cache (both with short TTLs). Token verification uses symmetric HS256 keys. Refresh tokens are opaque bcrypt-hashed values.

---

## 4. Full Folder Tree

```
auth-service-go/
├── cmd/
│   └── server/
│       └── main.go                  # Entry point: config → DB → HTTP server
├── internal/
│   ├── config/
│   │   └── config.go               # Env-var config loader
│   ├── db/
│   │   └── db.go                   # pgx pool creation (20 max / 2 min conns)
│   ├── handlers/
│   │   ├── auth.go                 # Tenant create, register, login, refresh, logout, password, lock-screen PIN
│   │   ├── user.go                 # /me, preferences, sessions, favorites, security-settings
│   │   ├── tenant.go               # Tenant CRUD, onboarding, domain verification
│   │   ├── user_module_roles.go    # Per-user module role overrides
│   │   ├── abac.go                 # ABAC policy evaluation + CRUD + user attributes
│   │   ├── permissions.go          # Role+permission-policy evaluation (with cache)
│   │   ├── audit.go                # Write, list, verify, export audit logs
│   │   ├── billing.go              # Stripe plans, subscriptions, seats, invoices, webhooks
│   │   ├── invites.go              # Create, list, delete, accept invites
│   │   ├── sso.go                  # Configure, login, callback (SAML/OIDC)
│   │   ├── events.go               # Internal event publishing + querying
│   │   ├── dashboard.go            # User dashboard layout CRUD
│   │   ├── branches.go             # Branch CRUD, tree, user assignment
│   │   └── helpers.go              # buildClaims, emitNotification
│   ├── middleware/
│   │   ├── audit.go                # Auto-audit every non-GET request (async SHA-256 hashed)
│   │   ├── sso_enforcement.go      # Reject non-SSO tokens if tenant has enforce_sso=true
│   │   ├── plan_limits.go          # Rate limiter + seat cap per plan tier
│   │   └── readonly.go             # Block writes when grace period expired
│   ├── models/
│   │   └── models.go               # All domain structs (Tenant, User, RefreshToken, etc.)
│   ├── repository/
│   │   ├── tenant.go               # Tenant + domain CRUD, tier logic, host resolution
│   │   ├── user.go                 # User CRUD, password, preferences, lock-screen PIN
│   │   ├── token.go                # Refresh tokens, password-reset tokens, favorites, role-module scope
│   │   └── user_module_roles.go    # Per-user module role overrides
│   ├── seeder/
│   │   └── role_module.go          # Default role→module permissions for new tenants
│   └── token/
│       └── token.go                # JWT sign/verify (HS256), opaque token generation
├── migrations/
│   ├── 0002_user_module_roles.sql  # auth_user_module_roles table
│   ├── 0003_tier_domain_entitlements.sql  # Tier columns + auth_tenant_domains table
│   └── 0004_ip_allowlist.sql       # ip_whitelist column on auth_tenants
├── Dockerfile                      # Multi-stage ARM64 distroless build
├── go.mod
├── go.sum
└── README.md                       # ← this file
```

> **Note:** Migration `0001` (initial base schema) is not included in this repository. The base tables (`auth_tenants`, `auth_users`, `auth_refresh_tokens`, `auth_password_reset_tokens`, `auth_invite_tokens`, `auth_user_favorites`, `auth_role_module_scope`, `auth_sso_configs`, `auth_abac_policies`, `auth_user_attributes`, `auth_permission_policies`, `auth_audit_logs`, `auth_tenant_branches`, `auth_tenant_branch_users`, `auth_user_dashboard_layouts`, `platform_events`, `user_profiles`, `tickets`) are assumed to exist already.

---

## 5. API Endpoints

### 5.1 Health

| Method | Path       | Description                     |
| ------ | ---------- | ------------------------------- |
| GET    | `/healthz` | Returns `{"ok":true}`           |

### 5.2 Debug

| Method | Path                   | Description                              |
| ------ | ---------------------- | ---------------------------------------- |
| POST   | `/test-case-insensitive` | Verify case-insensitive slug/email lookups |

### 5.3 Tenant Management

| Method | Path                              | Description                                         | Auth       |
| ------ | --------------------------------- | --------------------------------------------------- | ---------- |
| POST   | `/tenants`                        | Create a new tenant with admin user                  | No         |
| POST   | `/tenants/sandbox`                | Create a sandbox tenant linked to a production tenant| `x-tenant-id` |
| GET    | `/tenants/available?slug=`        | Check if a slug is available                         | No         |
| GET    | `/tenants/current`                | Get current tenant details                           | `x-tenant-id` |
| PATCH  | `/tenants/current`                | Update tenant profile (name, timezone, currency...)  | `x-tenant-id` |
| GET    | `/tenants/resolve-by-host`        | Resolve tenant by Host header or `?host=`            | No         |
| GET    | `/tenants/onboarding`             | Get onboarding status + data                         | `x-tenant-id` |
| PATCH  | `/tenants/onboarding`             | Update onboarding (admin only, validates deps)       | `x-tenant-id` + admin |
| GET    | `/tenants/:slug`                  | Get tenant by slug or ID                             | No         |
| GET    | `/internal/tenants/active`        | List all active tenant IDs                           | Internal   |

**Custom Domains:**

| Method | Path                                    | Description                          | Auth       |
| ------ | --------------------------------------- | ------------------------------------ | ---------- |
| GET    | `/tenants/domains`                      | List tenant domains                  | `x-tenant-id` |
| POST   | `/tenants/domains`                      | Add a domain (dns_txt or file method)| `x-tenant-id` + admin |
| PATCH  | `/tenants/domains/:id`                  | Update domain verification method    | `x-tenant-id` + admin |
| DELETE | `/tenants/domains/:id`                  | Delete a domain                      | `x-tenant-id` + admin |
| POST   | `/tenants/domains/:id/reverify`         | Regenerate verification token        | `x-tenant-id` + admin |
| POST   | `/tenants/domains/:id/verify`           | Verify domain ownership (DNS/HTTP)   | `x-tenant-id` + admin |

### 5.4 Branches (multi-location)

| Method | Path                              | Description                       | Auth |
| ------ | --------------------------------- | --------------------------------- | ---- |
| GET    | `/tenants/branches`               | List branches                     | `x-tenant-id` |
| GET    | `/tenants/branches/tree`          | Branch hierarchy tree             | `x-tenant-id` |
| POST   | `/tenants/branches`               | Create a branch                   | `x-tenant-id` |
| PATCH  | `/tenants/branches/:id`           | Update a branch                   | `x-tenant-id` |
| DELETE | `/tenants/branches/:id`           | Delete a branch                   | `x-tenant-id` |
| GET    | `/tenants/branches/:id/users`     | List users assigned to branch     | `x-tenant-id` |
| POST   | `/tenants/branches/:id/users`     | Assign a user to branch           | `x-tenant-id` |
| DELETE | `/tenants/branches/:id/users/:userId` | Remove user from branch       | `x-tenant-id` |
| GET    | `/branches/*`                     | Same as `/tenants/branches/*` (gateway compat) | `x-tenant-id` |

### 5.5 Authentication

| Method | Path                       | Description                                    |
| ------ | -------------------------- | ---------------------------------------------- |
| POST   | `/register`                | Register a new user within a tenant            |
| POST   | `/login`                   | Login → returns accessToken + httpOnly cookie  |
| GET    | `/verify`                  | Verify refresh cookie → new accessToken (no rotation) |
| POST   | `/refresh`                 | Rotate refresh token → new accessToken + cookie|
| DELETE | `/logout`                  | Revoke refresh token + clear cookie            |
| POST   | `/forgot-password`         | Send password reset email                      |
| GET    | `/reset-password/validate`  | Validate a password reset token                |
| POST   | `/reset-password`          | Complete password reset                        |
| POST   | `/change-password`         | Change password (requires current password)    |
| POST   | `/lock-screen/set-pin`     | Set lock screen PIN (4-6 digits)               |
| POST   | `/lock-screen/verify-pin`  | Verify lock screen PIN                         |
| POST   | `/lock-screen/forgot-pin`  | Request PIN reset (admin: clear, others: ticket)|
| POST   | `/lock-screen/clear-pin`   | Admin/manager clears a user's PIN              |

### 5.6 SSO

| Method | Path               | Description                              | Auth       |
| ------ | ------------------ | ---------------------------------------- | ---------- |
| POST   | `/sso/configure`   | Save SAML/OIDC config (admin)            | Admin      |
| GET    | `/sso/configure`   | Get SSO config (OIDC secret redacted)    | Admin      |
| DELETE | `/sso/configure`   | Remove SSO config                        | Admin      |
| GET    | `/sso/metadata`    | SAML SP metadata XML                     | No         |
| GET    | `/sso/login?tenant=` | Initiate SSO login (redirect to IdP)   | No         |
| POST   | `/sso/callback`    | Handle IdP SAMLResponse or OIDC code     | No         |

### 5.7 User

| Method | Path                              | Description                                | Auth |
| ------ | --------------------------------- | ------------------------------------------ | ---- |
| GET    | `/me`                             | Get current user (with tenant name)        | `x-user-id` + `x-tenant-id` |
| GET    | `/users/:userId/context`          | Team/territory context (stub, returns empty)| Gateway |
| PATCH  | `/users/:userId/role`             | Update user role                           | `x-tenant-id` |
| GET    | `/users/me/preferences`           | Get user preferences (theme, density, etc.)| `x-user-id` + `x-tenant-id` |
| PATCH  | `/users/me/preferences`           | Update preferences (whitelist-merged)      | `x-user-id` + `x-tenant-id` |
| PATCH  | `/users/me/language`              | Update preferred language                  | `x-user-id` + `x-tenant-id` |

### 5.8 User Module Roles

| Method | Path                                        | Description                           | Auth |
| ------ | ------------------------------------------- | ------------------------------------- | ---- |
| GET    | `/users/module-roles`                       | List all module role overrides (tenant-wide) | `x-tenant-id` |
| GET    | `/users/:userId/module-roles`               | Get a user's module role overrides    | `x-tenant-id` |
| PUT    | `/users/:userId/module-roles/:moduleId`     | Set module role (admin/manager only)  | `x-tenant-id` + admin/manager |
| DELETE | `/users/:userId/module-roles/:moduleId`     | Remove module role (admin/manager only)| `x-tenant-id` + admin/manager |

### 5.9 Sessions

| Method | Path               | Description                         | Auth |
| ------ | ------------------ | ----------------------------------- | ---- |
| GET    | `/sessions`        | List active sessions                | `x-user-id` |
| DELETE | `/sessions/:id`    | Revoke a specific session           | `x-user-id` |

### 5.10 Favorites

| Method | Path               | Description                   | Auth |
| ------ | ------------------ | ----------------------------- | ---- |
| GET    | `/favorites`       | List favorite item IDs        | `x-user-id` + `x-tenant-id` |
| POST   | `/favorites`       | Add a favorite                | `x-user-id` + `x-tenant-id` |
| DELETE | `/favorites/:itemId` | Remove a favorite           | `x-user-id` + `x-tenant-id` |

### 5.11 Security Settings (Tenant-level)

| Method | Path                 | Description                                        | Auth |
| ------ | -------------------- | -------------------------------------------------- | ---- |
| GET    | `/security-settings` | Get MFA flag, session timeout, IP whitelist        | `x-tenant-id` |
| PATCH  | `/security-settings` | Update session timeout and/or IP whitelist          | `x-tenant-id` |

### 5.12 Invites

| Method | Path             | Description                              | Auth |
| ------ | ---------------- | ---------------------------------------- | ---- |
| POST   | `/invites`       | Create an invitation (email, role)       | `x-tenant-id` |
| GET    | `/invites`       | List pending invites                     | `x-tenant-id` |
| DELETE | `/invites/:id`   | Delete an invite                         | `x-tenant-id` |
| POST   | `/invites/accept`| Accept invite + create account           | No (token) |

### 5.13 ABAC

| Method | Path                                          | Description                                | Auth |
| ------ | --------------------------------------------- | ------------------------------------------ | ---- |
| POST   | `/abac/evaluate`                              | Evaluate ABAC policies (userId, resource, action, context) | `x-tenant-id` |
| GET    | `/abac/policies`                              | List ABAC policies                         | `x-tenant-id` |
| POST   | `/abac/policies`                              | Create ABAC policy                         | `x-tenant-id` |
| PATCH  | `/abac/policies/:id`                          | Update ABAC policy (COALESCE merge)         | `x-tenant-id` |
| DELETE | `/abac/policies/:id`                          | Delete ABAC policy                         | `x-tenant-id` |
| GET    | `/abac/user-attributes/:userId`               | List user ABAC attributes                  | `x-tenant-id` |
| PUT    | `/abac/user-attributes/:userId/:key`          | Set user ABAC attribute (upsert)           | `x-tenant-id` |
| DELETE | `/abac/user-attributes/:userId/:key`          | Delete user ABAC attribute                 | `x-tenant-id` |

### 5.14 Permissions

| Method | Path                                  | Description                                  | Auth |
| ------ | ------------------------------------- | -------------------------------------------- | ---- |
| POST   | `/permissions/check`                  | Check role+action on module (with 30s cache)  | No (requires body) |
| GET    | `/permissions/policies`               | List permission policies                      | `x-tenant-id` |
| POST   | `/permissions/policies`               | Create permission policy                      | `x-tenant-id` |
| PATCH  | `/permissions/policies/:id`           | Update permission policy                      | `x-tenant-id` |
| DELETE | `/permissions/policies/:id`           | Delete permission policy                      | `x-tenant-id` |
| GET    | `/permission-policies`                | Legacy alias (same as above)                  | `x-tenant-id` |
| POST   | `/permission-policies`                | Legacy alias (same as above)                  | `x-tenant-id` |
| PATCH  | `/permission-policies/:id`            | Legacy alias (same as above)                  | `x-tenant-id` |
| DELETE | `/permission-policies/:id`            | Legacy alias (same as above)                  | `x-tenant-id` |

### 5.15 Audit

| Method | Path               | Description                                              | Auth |
| ------ | ------------------ | -------------------------------------------------------- | ---- |
| GET    | `/audit`           | List audit logs (paginated, filterable)                  | `x-tenant-id` |
| GET    | `/audit/verify`    | Verify audit log integrity (cursor-paginated)            | `x-tenant-id` |
| GET    | `/audit/export`    | Export audit root hash + signature                       | `x-tenant-id` |
| POST   | `/internal/audit`  | Write an audit entry from another service                | Internal |

### 5.16 Internal Events

| Method | Path                        | Description                        | Auth |
| ------ | --------------------------- | ---------------------------------- | ---- |
| POST   | `/internal/events/publish`  | Publish a platform event           | Internal |
| GET    | `/internal/events`          | List events (cursor-paginated, filterable) | Internal |
| GET    | `/internal/events/:id`      | Get event by ID                    | Internal |

### 5.17 Dashboard

| Method | Path               | Description                                | Auth |
| ------ | ------------------ | ------------------------------------------ | ---- |
| GET    | `/dashboard/layout`| Get user dashboard layout (by module, branch)| `x-user-id` + `x-tenant-id` |
| PUT    | `/dashboard/layout`| Save user dashboard layout                  | `x-user-id` + `x-tenant-id` |

### 5.18 Billing

| Method | Path                              | Description                           | Auth |
| ------ | --------------------------------- | ------------------------------------- | ---- |
| GET    | `/billing/plans`                  | List available plans (starter/growth/enterprise) | No |
| POST   | `/billing/setup-intent`           | Create Stripe SetupIntent             | `x-tenant-id` |
| POST   | `/billing/create-subscription`    | Create a new subscription             | `x-tenant-id` |
| GET    | `/billing/subscription`           | Get current subscription details      | `x-tenant-id` |
| POST   | `/billing/update-seats`           | Update seat count                     | `x-tenant-id` |
| POST   | `/billing/upgrade-plan`           | Upgrade/downgrade plan                | `x-tenant-id` |
| GET    | `/billing/invoices`               | List recent invoices (up to 12)       | `x-tenant-id` |
| POST   | `/billing/update-payment-method`  | Attach new payment method             | `x-tenant-id` |
| POST   | `/billing/cancel-subscription`    | Cancel at period end                  | `x-tenant-id` |
| POST   | `/billing/webhook`                | Stripe webhook handler                | Stripe-Signature |

### Request/Response Patterns

**Authentication:** Most endpoints require `x-user-id`, `x-tenant-id`, and `x-user-role` headers injected by the API gateway (which validates the JWT). The gateway calls `GET /verify` or `POST /refresh` to validate the refresh cookie and extract user context.

**Standard error response:**
```json
{ "error": "error_code_or_message" }
```

**Validation errors (400):**
```json
{ "error": "Validation Error", "details": "field specific message" }
```

**Paginated list response:**
```json
{ "entries": [...], "total": 123, "page": 1, "limit": 50 }
```

---

## 6. Database Schema

All tables use UUID v4 primary keys (`gen_random_uuid()`) and `TIMESTAMPTZ` timestamps.

### 6.1 `auth_tenants` — Organizations

| Column                        | Type                      | Default              | Notes                                |
| ----------------------------- | ------------------------- | -------------------- | ------------------------------------ |
| `id`                          | UUID PRIMARY KEY          | `gen_random_uuid()`  |                                      |
| `name`                        | TEXT NOT NULL             |                      |                                      |
| `slug`                        | TEXT NOT NULL UNIQUE      |                      | Lowercase, used for subdomain routing |
| `tier`                        | TEXT NOT NULL             | `'free'`             | `'free'` or `'paid'`                 |
| `max_users`                   | INTEGER                   |                      | NULL = unlimited                     |
| `max_storage_bytes`           | BIGINT                    |                      | NULL = unlimited                     |
| `max_automations`             | INTEGER                   |                      | NULL = unlimited                     |
| `storage_used_bytes`          | BIGINT NOT NULL           | `0`                  |                                      |
| `is_active`                   | BOOLEAN NOT NULL          | `true`               |                                      |
| `timezone`                    | TEXT NOT NULL             | `'UTC'`              |                                      |
| `currency`                    | TEXT NOT NULL             | `'USD'`              |                                      |
| `website`                     | TEXT                      |                      |                                      |
| `phone`                       | TEXT                      |                      |                                      |
| `address`                     | TEXT                      |                      |                                      |
| `logo_url`                    | TEXT                      |                      |                                      |
| `brand_colors`                | JSONB                     | `'{}'`               |                                      |
| `ip_whitelist`                | JSONB                     | `'[]'`               | Array of CIDR strings                |
| `custom_domain`               | TEXT                      |                      | Active custom domain                 |
| `domain_status`               | TEXT NOT NULL             | `'none'`             | `none`, `pending_verification`, `active`, `failed` |
| `domain_verified_at`          | TIMESTAMPTZ               |                      |                                      |
| `domain_verification_method`  | TEXT                      |                      | `dns_txt` or `file`                  |
| `domain_verification_token`   | TEXT                      |                      | Random verification token            |
| `domain_verification_expires_at` | TIMESTAMPTZ            |                      | 72h from creation                    |
| `domain_verification_last_error` | TEXT                    |                      |                                      |
| `onboarding_status`           | TEXT NOT NULL             | `'not_started'`      |                                      |
| `onboarding_data`             | JSONB                     |                      | `{selectedModules, completedSteps, ...}` |
| `is_sandbox`                  | BOOLEAN NOT NULL          | `false`              |                                      |
| `production_tenant_id`        | UUID                      |                      | References auth_tenants.id           |
| `stripe_customer_id`          | TEXT                      |                      | Stripe customer ID                   |
| `stripe_subscription_id`      | TEXT                      |                      | Stripe subscription ID               |
| `plan_id`                     | TEXT                      |                      | `starter`, `growth`, `enterprise`    |
| `seat_count`                  | INTEGER                   | `1`                  |                                      |
| `subscription_status`         | TEXT                      |                      | Stripe subscription status           |
| `trial_active`                | BOOLEAN                   | `false`              |                                      |
| `grace_period_ends_at`        | TIMESTAMPTZ               |                      | 7 days after payment failure         |
| `created_at`                  | TIMESTAMPTZ NOT NULL      | `NOW()`              |                                      |
| `updated_at`                  | TIMESTAMPTZ NOT NULL      | `NOW()`              |                                      |

**Indexes:** UNIQUE on `slug` (case-insensitive in queries), `stripe_subscription_id`.

### 6.2 `auth_tenant_domains` — Custom Domain Records

| Column                          | Type                  | Notes                              |
| ------------------------------- | --------------------- | ---------------------------------- |
| `id`                            | UUID PRIMARY KEY      |                                    |
| `tenant_id`                     | UUID NOT NULL FK      | → auth_tenants(id) ON DELETE CASCADE |
| `domain`                        | TEXT NOT NULL         |                                    |
| `domain_status`                 | TEXT NOT NULL         | `pending_verification`, `active`, `failed` |
| `domain_verification_token`     | TEXT                  |                                    |
| `domain_verification_method`    | TEXT NOT NULL         | `dns_txt` or `file`                |
| `domain_verification_expires_at`| TIMESTAMPTZ           |                                    |
| `domain_verified_at`            | TIMESTAMPTZ           |                                    |
| `domain_verification_last_error`| TEXT                  |                                    |
| `created_at`                    | TIMESTAMPTZ NOT NULL  |                                    |

**Indexes:** UNIQUE `(LOWER(domain))`, composite `(tenant_id, domain_status)`.

### 6.3 `auth_users` — User Accounts

| Column              | Type                  | Notes                              |
| ------------------- | --------------------- | ---------------------------------- |
| `id`                | UUID PRIMARY KEY      |                                    |
| `tenant_id`         | UUID NOT NULL FK      | → auth_tenants(id) ON DELETE CASCADE |
| `email`             | TEXT NOT NULL         |                                    |
| `password_hash`     | TEXT NOT NULL         | bcrypt (cost 10-12)                |
| `first_name`        | TEXT NOT NULL         |                                    |
| `last_name`         | TEXT NOT NULL         |                                    |
| `role`              | TEXT NOT NULL         | See roles list below               |
| `is_active`         | BOOLEAN NOT NULL      |                                    |
| `is_email_verified` | BOOLEAN NOT NULL      |                                    |
| `last_login_at`     | TIMESTAMPTZ           |                                    |
| `preferred_language`| TEXT                  |                                    |
| `preferred_locale`  | TEXT                  |                                    |
| `user_preferences`  | JSONB                 | `{theme, accentColor, fontSize, density, lockScreen, lockScreenPinHash}` |
| `created_at`        | TIMESTAMPTZ NOT NULL  |                                    |
| `updated_at`        | TIMESTAMPTZ NOT NULL  |                                    |

**Indexes:** Composite `(tenant_id, LOWER(email))`, `(tenant_id)`.

**Valid roles:** `admin`, `sales`, `presales_engineer`, `project_manager`, `support_engineer`, `manager`, `viewer`, `finance_manager`, `hr_manager`, `procurement_manager`, `mrp_operator`, `compliance_officer`, `marketing_manager`, `developer`, `billing_admin`, `read_only`, `tenant_owner`, `csm`, `field_sales`, `warehouse_operator`, `quality_inspector`, `accountant`, `payroll_admin`, `it_admin`, `api_user`, `report_viewer`.

### 6.4 `auth_refresh_tokens` — Sessions

| Column        | Type                  | Notes                              |
| ------------- | --------------------- | ---------------------------------- |
| `id`          | UUID PRIMARY KEY      |                                    |
| `user_id`     | UUID NOT NULL FK      | → auth_users(id) ON DELETE CASCADE |
| `token_hash`  | TEXT NOT NULL         | bcrypt hash of opaque token        |
| `token_prefix`| TEXT NOT NULL         | First 16 chars for indexed lookup  |
| `expires_at`  | TIMESTAMPTZ NOT NULL   | 30 days                            |
| `revoked_at`  | TIMESTAMPTZ           | Non-null = revoked                 |
| `created_at`  | TIMESTAMPTZ NOT NULL   |                                    |

**Indexes:** On `token_prefix`.

### 6.5 `auth_password_reset_tokens` — Password Reset

| Column        | Type                  | Notes                              |
| ------------- | --------------------- | ---------------------------------- |
| `id`          | UUID PRIMARY KEY      |                                    |
| `user_id`     | UUID NOT NULL FK      | → auth_users(id) ON DELETE CASCADE |
| `token_hash`  | TEXT NOT NULL         | bcrypt hash                        |
| `token_prefix`| TEXT NOT NULL         | First 16 chars for indexed lookup  |
| `expires_at`  | TIMESTAMPTZ NOT NULL   | 1 hour                             |
| `used_at`     | TIMESTAMPTZ           | Non-null = consumed                |
| `created_at`  | TIMESTAMPTZ NOT NULL   |                                    |

### 6.6 `auth_invite_tokens` — User Invitations

| Column       | Type                  | Notes                              |
| ------------ | --------------------- | ---------------------------------- |
| `id`         | UUID PRIMARY KEY      |                                    |
| `tenant_id`  | UUID NOT NULL FK      | → auth_tenants(id) ON DELETE CASCADE |
| `email`      | TEXT NOT NULL         |                                    |
| `role`       | TEXT NOT NULL         |                                    |
| `token`      | TEXT NOT NULL         | Raw opaque token (NOT hashed here) |
| `expires_at` | TIMESTAMPTZ NOT NULL   | 7 days                             |
| `accepted_at`| TIMESTAMPTZ           |                                    |
| `created_at` | TIMESTAMPTZ NOT NULL   |                                    |

### 6.7 `auth_user_favorites` — User Bookmarks

| Column      | Type                  | Notes                              |
| ----------- | --------------------- | ---------------------------------- |
| `id`        | UUID PRIMARY KEY      |                                    |
| `user_id`   | UUID NOT NULL         |                                    |
| `tenant_id` | UUID NOT NULL         |                                    |
| `item_id`   | TEXT NOT NULL         |                                    |
| `created_at`| TIMESTAMPTZ NOT NULL   |                                    |

**Index:** Composite `(user_id, tenant_id)`.

### 6.8 `auth_role_module_scope` — RBAC Permissions

| Column      | Type                  | Notes                              |
| ----------- | --------------------- | ---------------------------------- |
| `id`        | UUID PRIMARY KEY      |                                    |
| `tenant_id` | UUID NOT NULL FK      | → auth_tenants(id) ON DELETE CASCADE |
| `role`      | TEXT NOT NULL         |                                    |
| `module_id` | TEXT NOT NULL         | e.g. `leads`, `crm`, `tickets`     |
| `can_read`  | BOOLEAN NOT NULL      |                                    |
| `can_write` | BOOLEAN NOT NULL      |                                    |
| `can_delete`| BOOLEAN NOT NULL      |                                    |
| `can_admin` | BOOLEAN NOT NULL      |                                    |

**Index:** Composite `(tenant_id, role, module_id)`.

### 6.9 `auth_user_module_roles` — Per-User Module Overrides

| Column      | Type                  | Notes                              |
| ----------- | --------------------- | ---------------------------------- |
| `id`        | UUID PRIMARY KEY      |                                    |
| `tenant_id` | UUID NOT NULL FK      | → auth_tenants(id) ON DELETE CASCADE |
| `user_id`   | UUID NOT NULL FK      | → auth_users(id) ON DELETE CASCADE |
| `module_id` | TEXT NOT NULL         |                                    |
| `role`      | TEXT NOT NULL         | Override role for this module      |
| `created_at`| TIMESTAMPTZ NOT NULL   |                                    |
| `updated_at`| TIMESTAMPTZ NOT NULL   |                                    |

**Unique constraint:** `(tenant_id, user_id, module_id)`.

### 6.10 `auth_sso_configs` — SSO Settings

| Column             | Type                  | Notes                              |
| ------------------ | --------------------- | ---------------------------------- |
| `id`               | UUID PRIMARY KEY      |                                    |
| `tenant_id`        | UUID UNIQUE NOT NULL FK | → auth_tenants(id) ON DELETE CASCADE |
| `protocol`         | TEXT NOT NULL         | `saml` or `oidc`                   |
| `idp_entity_id`    | TEXT                  | SAML IdP entity ID                 |
| `idp_sso_url`      | TEXT                  | SAML IdP SSO URL                   |
| `idp_certificate`  | TEXT                  | SAML IdP certificate               |
| `oidc_client_id`   | TEXT                  | OIDC client ID                     |
| `oidc_client_secret`| TEXT                 | OIDC client secret (redacted on GET)|
| `oidc_discovery_url`| TEXT                 | OIDC discovery URL                 |
| `enforce_sso`      | BOOLEAN NOT NULL      | Reject non-SSO JWTs when true      |
| `created_at`       | TIMESTAMPTZ NOT NULL   |                                    |
| `updated_at`       | TIMESTAMPTZ NOT NULL   |                                    |

**Unique constraint:** `tenant_id`.

### 6.11 `auth_abac_policies` — ABAC Policies

| Column           | Type                  | Notes                              |
| ---------------- | --------------------- | ---------------------------------- |
| `id`             | UUID PRIMARY KEY      |                                    |
| `tenant_id`      | UUID NOT NULL FK      | → auth_tenants(id) ON DELETE CASCADE |
| `name`           | TEXT NOT NULL         |                                    |
| `description`    | TEXT                  |                                    |
| `resource`       | TEXT NOT NULL         |                                    |
| `action`         | TEXT NOT NULL         |                                    |
| `subject_roles`  | JSONB                 | Array of role strings              |
| `subject_attrs`  | JSONB                 | Subject attribute conditions       |
| `resource_attrs` | JSONB                 | Resource attribute conditions      |
| `env_attrs`      | JSONB                 | Environment attribute conditions   |
| `effect`         | TEXT NOT NULL         | `allow` or `deny`                  |
| `priority`       | INTEGER NOT NULL      | Higher = evaluated first           |
| `is_active`      | BOOLEAN NOT NULL      |                                    |
| `created_at`     | TIMESTAMPTZ NOT NULL   |                                    |
| `updated_at`     | TIMESTAMPTZ NOT NULL   |                                    |

### 6.12 `auth_user_attributes` — ABAC User Attributes

| Column           | Type                  | Notes                              |
| ---------------- | --------------------- | ---------------------------------- |
| `id`             | UUID PRIMARY KEY      |                                    |
| `tenant_id`      | UUID NOT NULL         |                                    |
| `user_id`        | UUID NOT NULL         |                                    |
| `attribute_key`  | TEXT NOT NULL         |                                    |
| `attribute_value`| JSONB NOT NULL        |                                    |
| `created_at`     | TIMESTAMPTZ NOT NULL   |                                    |
| `updated_at`     | TIMESTAMPTZ NOT NULL   |                                    |

**Unique constraint:** `(tenant_id, user_id, attribute_key)`.

### 6.13 `auth_permission_policies` — Permission Policies

| Column    | Type                  | Notes                              |
| --------- | --------------------- | ---------------------------------- |
| `id`      | UUID PRIMARY KEY      |                                    |
| `tenant_id`| UUID NOT NULL FK     | → auth_tenants(id) ON DELETE CASCADE |
| `name`    | TEXT NOT NULL         |                                    |
| `resource`| TEXT NOT NULL         |                                    |
| `action`  | TEXT NOT NULL         |                                    |
| `condition`| JSONB                |                                    |
| `roles`   | JSONB NOT NULL        | Array of role strings              |
| `created_at`| TIMESTAMPTZ NOT NULL |                                    |

### 6.14 `auth_audit_logs` — Immutable Audit Trail

| Column        | Type                  | Notes                              |
| ------------- | --------------------- | ---------------------------------- |
| `id`          | UUID PRIMARY KEY      |                                    |
| `tenant_id`   | UUID NOT NULL         |                                    |
| `user_id`     | UUID                  |                                    |
| `action`      | TEXT NOT NULL         | `"POST /register"`, etc.           |
| `resource`    | TEXT NOT NULL         |                                    |
| `resource_id` | TEXT                  |                                    |
| `outcome`     | TEXT NOT NULL         | `success` or `failure`             |
| `service_name`| TEXT NOT NULL         | `auth-service`                     |
| `ip_address`  | TEXT NOT NULL         |                                    |
| `user_agent`  | TEXT                  |                                    |
| `metadata`    | JSONB                 |                                    |
| `content_hash`| TEXT NOT NULL         | SHA-256 of canonical JSON fields   |
| `created_at`  | TIMESTAMPTZ NOT NULL   |                                    |

**Indexes:** Composite `(tenant_id, created_at)`.

### 6.15 `auth_tenant_branches` — Organizational Units

| Column            | Type                  | Notes                              |
| ----------------- | --------------------- | ---------------------------------- |
| `id`              | UUID PRIMARY KEY      |                                    |
| `root_tenant_id`  | UUID NOT NULL FK      | → auth_tenants(id) ON DELETE CASCADE |
| `parent_branch_id`| UUID                  | Self-referential FK (hierarchy)    |
| `name`            | TEXT NOT NULL         |                                    |
| `slug`            | TEXT NOT NULL         | Unique per tenant                  |
| `branch_type`     | TEXT NOT NULL         | `branch`, `region`, `store`, etc.  |
| `region`          | TEXT                  |                                    |
| `branch_code`     | TEXT                  |                                    |
| `domain_hint`     | TEXT                  |                                    |
| `country`         | TEXT                  |                                    |
| `lat`             | DOUBLE PRECISION      |                                    |
| `lng`             | DOUBLE PRECISION      |                                    |
| `is_active`       | BOOLEAN NOT NULL      |                                    |
| `metadata`        | JSONB                 |                                    |
| `created_at`      | TIMESTAMPTZ NOT NULL   |                                    |
| `updated_at`      | TIMESTAMPTZ NOT NULL   |                                    |

**Unique constraint:** `(root_tenant_id, slug)`.

### 6.16 `auth_tenant_branch_users` — Branch-User Assignment

| Column            | Type                  | Notes                              |
| ----------------- | --------------------- | ---------------------------------- |
| `id`              | UUID PRIMARY KEY      |                                    |
| `root_tenant_id`  | UUID NOT NULL FK      |                                    |
| `branch_id`       | UUID NOT NULL FK      | → auth_tenant_branches(id)         |
| `user_id`         | UUID NOT NULL FK      | → auth_users(id)                   |
| `access_level`    | TEXT NOT NULL         | `member`, `manager`, etc.         |
| `can_see_children`| BOOLEAN NOT NULL      |                                    |
| `created_at`      | TIMESTAMPTZ NOT NULL   |                                    |

**Unique constraint:** `(branch_id, user_id)`.

### 6.17 `auth_user_dashboard_layouts` — Dashboard State

| Column      | Type                  | Notes                              |
| ----------- | --------------------- | ---------------------------------- |
| `id`        | UUID PRIMARY KEY      |                                    |
| `user_id`   | UUID NOT NULL         |                                    |
| `tenant_id` | UUID NOT NULL         |                                    |
| `branch_id` | UUID                  | NULL = default layout              |
| `module`    | TEXT NOT NULL         | `main`, `leads`, etc.              |
| `layout`    | JSONB NOT NULL        | react-grid-layout format           |
| `created_at`| TIMESTAMPTZ NOT NULL   |                                    |
| `updated_at`| TIMESTAMPTZ NOT NULL   |                                    |

**Unique constraint:** `(user_id, module, branch_id)`.

### 6.18 `platform_events` — Internal Event Store

| Column           | Type                  | Notes                              |
| ---------------- | --------------------- | ---------------------------------- |
| `id`             | UUID PRIMARY KEY      |                                    |
| `tenant_id`      | UUID NOT NULL         |                                    |
| `event_type`     | TEXT NOT NULL         |                                    |
| `aggregate_type` | TEXT NOT NULL         |                                    |
| `aggregate_id`   | UUID NOT NULL         |                                    |
| `payload`        | JSONB NOT NULL        |                                    |
| `content_hash`   | TEXT NOT NULL         | SHA-256 of payload JSON            |
| `occurred_at`    | TIMESTAMPTZ NOT NULL   |                                    |
| `sequence_number`| BIGSERIAL NOT NULL    | Monotonic per-table                |
| `published_by`   | TEXT NOT NULL         | Service or user ID                 |

**Index:** `(tenant_id, event_type)`, `(aggregate_type, aggregate_id)`, `(sequence_number)`.

### 6.19 Other Tables (referenced but not defined in this service)

- `user_profiles` — Created via `INSERT ... ON CONFLICT DO NOTHING` for People/OrgChart display. Columns: `user_id`, `tenant_id`, `first_name`, `last_name`, `email`, `is_active`.
- `tickets` — Created for lock-screen PIN reset requests. Columns: `id`, `title`, `description`, `status`, `priority`, `tenant_id`, `reported_by_id`, `type`, `source`, `created_at`, `updated_at`.

### Enums / Constraint Values

- **Tier:** `'free'`, `'paid'`
- **Domain status:** `'none'`, `'pending_verification'`, `'active'`, `'failed'`
- **Verification methods:** `'dns_txt'` (default), `'file'`
- **SSO protocol:** `'saml'`, `'oidc'`
- **ABAC effect:** `'allow'`, `'deny'`
- **Onboarding status:** `'not_started'`, `'in_progress'`, `'completed'`
- **Plans:** `'starter'`, `'growth'`, `'enterprise'`
- **Branch types:** `'branch'` (default), `'region'`, `'store'`, etc.

### Entity Relationships

```
auth_tenants ──1:N──→ auth_users
auth_tenants ──1:N──→ auth_tenant_domains
auth_tenants ──1:N──→ auth_invite_tokens
auth_tenants ──1:N──→ auth_role_module_scope
auth_tenants ──1:N──→ auth_abac_policies
auth_tenants ──1:N──→ auth_permission_policies
auth_tenants ──1:N──→ auth_user_attributes
auth_tenants ──1:N──→ auth_audit_logs
auth_tenants ──1:N──→ auth_tenant_branches
auth_tenants ──1:1──→ auth_sso_configs
auth_users    ──1:N──→ auth_refresh_tokens
auth_users    ──1:N──→ auth_password_reset_tokens
auth_users    ──1:N──→ auth_user_favorites
auth_users    ──1:N──→ auth_user_module_roles
auth_users    ──1:N──→ auth_user_attributes
auth_users    ──N:M──→ auth_tenant_branches (via auth_tenant_branch_users)
```

---

## 7. Configuration (Environment Variables)

| Variable                 | Required | Default                       | Description                        |
| ------------------------ | -------- | ----------------------------- | ---------------------------------- |
| `JWT_SECRET`             | **Yes**  | —                             | HMAC-SHA256 signing key            |
| `AUTH_DATABASE_URL`      | **Yes*** | —                             | PostgreSQL connection string       |
| `DATABASE_URL`           | *         | —                             | Fallback if `AUTH_DATABASE_URL` unset |
| `PORT`                   | No       | `3001`                        | HTTP listen port                   |
| `JWT_EXPIRES_IN`         | No       | `15m`                         | Access token TTL (Go duration)     |
| `COOKIE_DOMAIN`          | No       | —                             | Domain for refresh cookie          |
| `NODE_ENV`               | No       | —                             | `production` → release mode + Secure cookies |
| `FRONTEND_URL`           | No       | `http://localhost:5173`       | Frontend origin (for password reset links) |
| `NOTIFICATION_SERVICE_URL`| No      | `http://notification-service:3011` | Notification service for emails |
| `USER_SERVICE_URL`       | No       | `http://user-service:3002`    | User service for PIN sync          |
| `STRIPE_SECRET_KEY`      | No       | —                             | Stripe API key (billing disabled if empty) |
| `STRIPE_WEBHOOK_SECRET`  | No       | —                             | Stripe webhook signing secret      |
| `STRIPE_PRICE_{PLAN}_{CYCLE}` | No  | —                             | Stripe price IDs (e.g. `STRIPE_PRICE_STARTER_MONTHLY`) |
| `LOG_LEVEL`              | No       | `info`                        | zerolog level (`debug`, `info`, `warn`, `error`) |

---

## 8. Auth / Authorization

### 8.1 Token Types

- **Access Token:** Signed JWT (HS256) with 15m TTL. Contains `sub`, `tenantId`, `role`, `email`, `tier`, `tierAllowedModules`, `selectedModules`, `moduleRoles`, `sso`, `ssoProtocol`.
- **Refresh Token:** Opaque 48-byte random base64url token (64 chars). Bcrypt-hashed before storage. 30-day TTL. Rotated on every `POST /refresh`. Stored in httpOnly, SameSite=Lax cookie (`rc_rt`).

### 8.2 JWT Claims

```json
{
  "sub": "user-uuid",
  "tenantId": "tenant-uuid",
  "role": "admin",
  "email": "user@example.com",
  "tier": "paid",
  "tierAllowedModules": ["crm","leads","tickets",...],
  "selectedModules": ["crm","leads"],
  "moduleRoles": {"leads": "sales_rep"},
  "sso": false,
  "ssoProtocol": ""
}
```

### 8.3 Authorization Model (2-layer)

1. **RBAC (Role Module Scope):** Each role has pre-defined read/write/delete/admin permissions per module. Seeded on tenant creation via `seeder.SeedRoleModuleScope`. Can be overridden per user via `auth_user_module_roles`.

2. **ABAC (Attribute-Based Access Control):** Optional fine-grained policies that evaluate user attributes, resource attributes, and environment context. Policies have priority ordering and support `allow`/`deny` effects.

3. **Permission Policies:** Explicit tenant-level override policies that grant a role access to a resource+action combination, checked if RBAC denies.

4. **In-Memory Cache:** Permission check results are cached for 30 seconds.

### 8.4 Gateway Auth Flow

```
Client ──(refresh cookie)──→ API Gateway
Gateway ──GET /verify──→ auth-service
   (cookie → new accessToken or 401)
Gateway injects x-user-id, x-tenant-id, x-user-role, x-branch-id headers
Gateway forwards request to upstream service with headers
```

### 8.5 SSO Enforcement

When a tenant has `auth_sso_configs.enforce_sso = true`, the `SSOEnforcement` middleware rejects any request whose JWT does not have `sso: true`. The middleware skips auth-related paths (`/login`, `/register`, `/refresh`, `/tenants`, `/sso/*`).

---

## 9. Middleware (Applied Globally)

All middleware is registered in `server.go` in this order:

| Middleware         | Description                                                                 | Behavior                                                      |
| ------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `requestLogger`    | Zerolog request logger (method, path, status, latency)                      | Always runs                                                   |
| `gin.Recovery`     | Panic recovery → 500                                                        | Always runs                                                   |
| `corsMiddleware`   | Dynamic `Access-Control-Allow-Origin` from request `Origin` header          | Always runs; handles OPTIONS preflight (204)                  |
| `AuditLog`         | Writes SHA-256-hashed audit entry for every non-GET request (async goroutine)| Skips GET, HEAD, OPTIONS                                     |
| `SSOEnforcement`   | Blocks non-SSO JWTs when tenant has `enforce_sso=true`                      | Skips `/auth/sso/*`, `/login`, `/register`, `/refresh`, `/tenants` |
| `PlanLimits`       | Per-tenant rate limiter (starter: 1000/min, growth: 5000/min, enterprise: unlimited) + seat cap on user creation | Skips tenants without plan_id |
| `ReadOnlyMode`     | Rejects writes for tenants with expired `grace_period_ends_at`              | Exempts billing, login, refresh, logout paths                |

**Rate limiting:** Uses in-memory sliding window (1-minute window). Per-tenant bucket of timestamps.

**Read-only mode:** When Stripe payment fails, a 7-day grace period starts. After expiry, all mutating requests return 402.

---

## 10. How to Run Locally & Tests

### Prerequisites
- Go 1.23+
- PostgreSQL 14+ instance

### Environment Setup

```bash
# Required
export JWT_SECRET="your-256-bit-secret"
export AUTH_DATABASE_URL="postgres://user:pass@localhost:5432/auth_db?sslmode=disable"

# Optional
export PORT="3001"
export JWT_EXPIRES_IN="15m"
export FRONTEND_URL="http://localhost:5173"
export NOTIFICATION_SERVICE_URL="http://localhost:3011"
export STRIPE_SECRET_KEY="sk_test_..."
```

### Run Locally

```bash
cd services/auth-service-go

# Install dependencies
go mod tidy

# Run
go run ./cmd/server

# Or build and run
go build -o auth-service ./cmd/server
./auth-service
```

### Docker

```bash
docker build -t auth-service-go .
docker run -p 3001:3001 \
  -e JWT_SECRET=... \
  -e AUTH_DATABASE_URL=... \
  auth-service-go
```

### Health Check

```bash
curl http://localhost:3001/healthz
# {"ok":true,"service":"auth-service-go"}
```

### Tests

The project does not currently include Go test files (`*_test.go`). Testing is done via:
- Manual integration testing against a running PostgreSQL instance
- Dependent services (shell frontend, API gateway) exercise routes end-to-end

To add tests in the future:
```bash
go test ./...
```

### Database Migrations

Migrations are SQL files in `migrations/` directory (numbered `0002_*.sql` through `0004_*.sql`). Migration `0001` (base schema) is not included. Apply migrations manually or via your migration tool:

```bash
psql $AUTH_DATABASE_URL -f migrations/0002_user_module_roles.sql
psql $AUTH_DATABASE_URL -f migrations/0003_tier_domain_entitlements.sql
psql $AUTH_DATABASE_URL -f migrations/0004_ip_allowlist.sql
```

---

## 11. Dependencies

### Direct Dependencies

| Module                                 | Version | Purpose                              |
| -------------------------------------- | ------- | ------------------------------------ |
| `github.com/gin-gonic/gin`             | v1.10.0 | HTTP router + middleware framework   |
| `github.com/golang-jwt/jwt/v5`         | v5.2.1  | JWT signing and verification (HS256) |
| `github.com/jackc/pgx/v5`             | v5.7.2  | PostgreSQL driver + connection pool  |
| `github.com/rs/zerolog`                | v1.33.0 | Structured JSON logging              |
| `github.com/stripe/stripe-go/v81`      | v81.3.0 | Stripe payment API client            |
| `golang.org/x/crypto`                  | v0.32.0 | bcrypt password hashing              |

### Indirect Dependencies

| Module                                       | Purpose                              |
| -------------------------------------------- | ------------------------------------ |
| `github.com/bytedance/sonic`                 | JSON encoding (Gin dep)              |
| `github.com/gabriel-vasile/mimetype`         | MIME type detection                  |
| `github.com/gin-contrib/sse`                 | Server-sent events                   |
| `github.com/go-playground/validator/v10`     | Request validation                   |
| `github.com/goccy/go-json`                   | JSON encoder (Gin dep)               |
| `github.com/google/uuid`                     | UUID generation                      |
| `github.com/jackc/pgpassfile`                | PostgreSQL password file support     |
| `github.com/jackc/pgservicefile`             | pg_service.conf support              |
| `github.com/jackc/puddle/v2`                 | Generic connection pool              |
| `github.com/json-iterator/go`                | JSON iteration                       |
| `github.com/mattn/go-colorable`              | Terminal color support               |
| `github.com/pelletier/go-toml/v2`            | TOML parsing (indirect)              |
| `golang.org/x/net`                           | HTTP networking                      |
| `golang.org/x/sync`                          | Goroutine synchronization            |
| `google.golang.org/protobuf`                 | Protocol buffers (indirect)          |
| `gopkg.in/yaml.v3`                           | YAML parsing                         |
