# ADR-009: Tenant Isolation Architecture

**Status**: PROPOSED  
**Date**: 2026-07-30  
**Author**: Agent 2.1 — Tenant Architecture  

## Context

Current tenant isolation uses a single PostgreSQL database (`vadflow`) with `tenant_id` column filtering on every query. This is manual, error-prone, and does not scale for enterprise customers who require data sovereignty.

Current tenant model:
- **Free/Starter**: Shared schema, row-level tenant_id
- **Business**: Shared schema, row-level tenant_id (target: dedicated schema)
- **Enterprise**: Shared schema, row-level tenant_id (target: dedicated database)

The hybrid tier-based strategy is designed but not implemented.

## Decisions

### 1. Tenant Isolation Model (Finalized)

```
┌────────────────────────────────────────────────────────────────┐
│                    TENANT TIER ARCHITECTURE                      │
│                                                                │
│  FREE / STARTER              BUSINESS              ENTERPRISE  │
│  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────┐ │
│  │ Shared PostgreSQL│  │ Shared PostgreSQL│  │ Dedicated DB │ │
│  │                  │  │                  │  │              │ │
│  │ vadflow (public) │  │ vadflow          │  │ tenant_{id}  │ │
│  │                  │  │                  │  │              │ │
│  │ tenant_id filter │  │ schema_{tenant}  │  │ Full isolation│ │
│  │ tenant_a.row     │  │ tenant_a.tables  │  │ No sharing   │ │
│  │ tenant_b.row     │  │ tenant_b.tables  │  │              │ │
│  └──────────────────┘  └──────────────────┘  └──────────────┘ │
│                                                                │
│  Isolation: Row-level    Isolation: Schema-level   Isolation:  │
│  Enforcement: RLS        Enforcement: Schema       Database    │
│  + App Code              + search_path            + Network    │
└────────────────────────────────────────────────────────────────┘
```

### 2. Tenant Data Domain

**Decision**: Every tenant MUST have exactly one **primary data domain** (e.g., `acme.ma` → `acme.opseron.com`). Custom domains are supported as aliases.

```
Tenant {
  id: UUID
  slug: string              // "acme"
  name: string              // "Acme"
  tier: "free" | "starter" | "growth" | "enterprise"
  primaryDomain: string     // "acme.opseron.com" 
  customDomains: string[]   // ["acme.ma", "app.acme.ma"]
  dbSchema: string | null   // null for shared, "tenant_{slug}" for Business
  dbHost: string | null     // null for shared, "pg-{id}.internal" for Enterprise
  status: "active" | "suspended" | "provisioning" | "migrating"
  created_at: timestamp
}
```

### 3. Tenant Resolution Flow

```
Request → nginx → api-gateway
  ↓
GET /api/auth/resolve-host
  ├── Extract host from x-forwarded-host / Host header
  ├── Lookup tenant by primaryDomain or customDomain in auth_tenant_domains
  ├── Cache result in Redis (TTL: 300s, key: "tenant:domain:{domain}")
  ├── Return x-tenant-id + x-tenant-slug + x-tenant-tier headers
  │
  └── Subsequent requests include x-tenant-id header
       ↓
  authMiddleware attaches tenant context to request
       ↓
  Service proxy forwards x-tenant-id + x-tenant-tier to upstream
       ↓
  Service uses tenant context for:
    ├── DB connection (Enterprise → dedicated pool)
    ├── Schema resolution (Business → schema search_path)
    └── Row filtering (Free/Starter → tenant_id WHERE clause)
```

### 4. Tenant Provisioning

**Decision**: Tenant creation triggers a provisioning workflow.

```
POST /tenants → auth-service-go
  │
  ├── 1. Create tenant record (status: provisioning)
  ├── 2. Determine tier → isolation level
  │       ├── Free/Starter: shared schema, no DB changes
  │       ├── Business: CREATE SCHEMA tenant_{slug}; run migrations
  │       └── Enterprise: provision DB instance, run migrations, update connection pool
  ├── 3. Create admin user
  ├── 4. Seed role-module scopes
  ├── 5. Create default domain
  ├── 6. Provision file storage bucket (S3 prefix per tenant)
  ├── 7. Initialize Kafka consumer group for tenant
  ├── 8. Send welcome notification
  └── 9. Set status → active
```

### 5. Cross-Tenant Safety

**Current risks**:
- Database query missing `tenant_id` filter → data leak (CRITICAL)
- Cache without tenant prefix → cross-tenant cache hit (CRITICAL)
- Direct DB access by developer → bypasses tenant isolation (CRITICAL)
- Backup/restore of entire DB includes all tenants (MEDIUM)

**Decision**: Implement the following safety mechanisms:

#### 5.1 Database-Level: PostgreSQL Row-Level Security (RLS)

```sql
-- Enable on all multi-tenant tables
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads FORCE ROW LEVEL SECURITY;

-- Policy: current_setting('app.tenant_id') must match row
CREATE POLICY tenant_isolation ON leads
  FOR ALL
  USING (tenant_id = current_setting('app.tenant_id')::UUID);
```

- **RLS is always ON** for shared-schema tables
- `current_setting('app.tenant_id')` is set at connection pool level per request
- Even if a query omits the WHERE clause, RLS enforces the filter
- **Bypass**: Only the `svc_admin` role can bypass RLS (used for cross-tenant operations with explicit audit)

#### 5.2 Application-Level: Repository Template

```typescript
// All repositories must extend BaseRepository
class BaseRepository {
  protected tenantId: string;
  
  constructor(tenantId: string) {
    this.tenantId = tenantId;
  }
  
  protected addTenantFilter(query: SelectQuery): SelectQuery {
    return query.where(eq(table.tenantId, this.tenantId));
  }
}
```

- All repository classes must call `addTenantFilter` on every SELECT/UPDATE/DELETE
- CI enforces: grep for `FROM ` in SQL queries → verify tenant_id filter is present
- Code review checklist: "Is this query tenant-scoped?"

#### 5.3 Cache-Level: Tenant-Prefixed Keys

```typescript
const CACHE_KEY_PREFIX = `tenant:${tenantId}:`;

function cacheKey(key: string): string {
  return `${CACHE_KEY_PREFIX}${key}`;
}
```

- Every cache key MUST be prefixed with `tenant:{tenantId}:`
- Redis `keys *` command is forbidden in application code
- Cache invalidation by tenant prefix: `redis.scan('tenant:' + tenantId + ':*')`

#### 5.4 File Storage-Level: S3 Tenant Prefix

```typescript
const TENANT_PREFIX = `tenants/${tenantSlug}/`;
```

- Every file upload path is prefixed with `tenants/{tenantSlug}/`
- S3 bucket policy restricts access by prefix based on `x-tenant-id`
- Presigned URLs are generated with tenant-scoped IAM credentials

### 6. Tenant Impersonation (Admin Safe Mode)

**Decision**: Platform admins can impersonate tenants for support purposes, with full audit trail.

- **Endpoint**: `POST /admin/impersonate` (requires `admin` role + MFA re-verification)
- **Flow**: Generates a special JWT with `impersonating: true`, `originalUserId`, `originalTenantId`
- **Audit**: Every action during impersonation is logged with both `userId` (impersonated) and `originalUserId` (admin)
- **Session**: Impersonation sessions expire after 15 minutes (configurable)
- **Dashboard indicator**: Red banner "Impersonating {tenantName} — Exit" always visible

### 7. Single-Tenant Backup/Restore

**Decision**: Support per-tenant backup and restore.

| Tier | Backup Strategy | Restore Granularity |
|------|----------------|---------------------|
| Free/Starter | Full DB daily | Cannot restore single tenant |
| Business | Schema-level pg_dump | Can restore single schema |
| Enterprise | Per-DB pg_dump | Can restore whole DB or single table |

- **Free/Starter**: Use `tenant_id` filter for data export (not true backup)
- **Business**: `pg_dump --schema=tenant_{slug}` for schema-level backup
- **Enterprise**: `pg_dump` on dedicated database
- **Restore testing**: Monthly automated restore test for Business+Enterprise tiers

## Consequences

- +RLS provides last-line defense against accidental data leaks
- +Clear tier-based isolation model matches customer expectations
- +Tenant impersonation with audit enables safe support access
- -RLS adds overhead to every query (PostgreSQL evaluates row-level security policies)
- -Business tier schema-per-tenant requires migration from current shared schema
- -Enterprise tier dedicated databases increase operational complexity
- -Backup strategy differs by tier, complicating DR planning
