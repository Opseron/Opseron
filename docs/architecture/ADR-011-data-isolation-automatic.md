# ADR-011: Automatic Data Isolation

**Status**: PROPOSED  
**Date**: 2026-07-30  
**Author**: Agent 2.3 — Data Isolation  

## Context

Data isolation is currently **manual** — every developer must remember to add `WHERE tenant_id = ?` to every query. This is fragile and has already caused bugs. PostgreSQL Row-Level Security (RLS) is designed to solve exactly this problem but has not been implemented.

The `requireTenant` middleware extracts `x-tenant-id` from requests, but the extracted value is only used if the application code explicitly references it. There is no enforcement mechanism.

## Decisions

### 1. PostgreSQL Row-Level Security (RLS)

**Decision**: Implement RLS on ALL multi-tenant tables as the primary enforcement mechanism.

**Implementation**:

```sql
-- 1. Set tenant context at connection pool level
-- Each request: SET app.tenant_id = '<tenant-id>';

-- 2. Enable RLS on all multi-tenant tables
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads FORCE ROW LEVEL SECURITY;

-- 3. Create a single unified policy per table
CREATE POLICY tenant_isolation ON leads
  FOR ALL
  USING (tenant_id = current_setting('app.tenant_id')::UUID);

-- 4. Create admin bypass policy (for cross-tenant operations with audit)
CREATE POLICY admin_bypass ON leads
  FOR ALL
  USING (current_setting('app.bypass_tenant') = 'true')
  WITH CHECK (true);
```

**Key points**:
- `FORCE ROW LEVEL SECURITY` ensures even table owners are subject to RLS
- `app.tenant_id` is set at connection check-out time (not per-query)
- Admin bypass requires explicit `SET app.bypass_tenant = 'true'` which is audit-logged
- RLS applies to SELECT, INSERT, UPDATE, DELETE — all DML operations
- RLS does NOT apply to TRUNCATE or DDL — these are admin-only operations

### 2. Connection Pool Integration

**Decision**: Set tenant context when checking out connections from the pool.

```typescript
// Drizzle ORM + pg-pool integration
class TenantAwarePool {
  private pool: Pool;
  
  async getConnection(tenantId: string): Promise<PoolClient> {
    const client = await this.pool.connect();
    await client.query(`SELECT set_config('app.tenant_id', $1, true)`, [tenantId]);
    return client;
  }
}
```

- `set_config` third parameter `true` = session-local (not transaction-local, so it persists across queries within the same connection use)
- Reset on return to pool: `SELECT set_config('app.tenant_id', '', true)`
- **Alternative**: Use `SET LOCAL app.tenant_id = '...'` within a transaction for tighter scoping

### 3. Repository-Level Tenant Injection

**Decision**: In addition to RLS, inject tenant_id into INSERT/UPDATE queries automatically.

```typescript
class BaseRepository {
  protected async insert<T extends { tenantId: string }>(
    table: Table,
    data: Omit<T, 'tenantId'>,
    tenantId: string
  ): Promise<T> {
    return db.insert(table).values({
      ...data,
      tenantId, // Always injected
    }).returning();
  }
}
```

- RLS is the **last line of defense**, not the primary mechanism
- Application code should still include `tenant_id` in queries
- RLS catches cases where the developer forgets — it's the safety net
- Dual enforcement: application layer + database layer

### 4. Indexing Strategy

**Decision**: Index tenant_id on all multi-tenant tables.

```sql
CREATE INDEX idx_leads_tenant_id ON leads(tenant_id);
CREATE INDEX idx_projects_tenant_id ON projects(tenant_id);
-- (repeat for all multi-tenant tables)
```

- B-tree index on `tenant_id` is sufficient for equality lookups
- Composite indexes where tenant_id + another column is frequently queried together:
  ```sql
  CREATE INDEX idx_leads_tenant_status ON leads(tenant_id, status);
  CREATE INDEX idx_tickets_tenant_priority ON tickets(tenant_id, priority);
  ```

### 5. Cache Tenant Isolation

**Decision**: Enforce tenant isolation in cache layer.

```typescript
class TenantAwareCache {
  private redis: Redis;
  private tenantId: string;
  
  constructor(redis: Redis, tenantId: string) {
    this.redis = redis;
    this.tenantId = tenantId;
  }
  
  async get(key: string): Promise<string | null> {
    return this.redis.get(`tenant:${this.tenantId}:${key}`);
  }
  
  async set(key: string, value: string, ttl?: number): Promise<void> {
    await this.redis.set(`tenant:${this.tenantId}:${key}`, value, { EX: ttl ?? 300 });
  }
  
  async invalidateTenant(): Promise<void> {
    // Scan and delete all keys for this tenant
    let cursor = '0';
    do {
      const [nextCursor, keys] = await this.redis.scan(cursor, {
        MATCH: `tenant:${this.tenantId}:*`,
        COUNT: 100
      });
      if (keys.length > 0) {
        await this.redis.del(keys);
      }
      cursor = nextCursor;
    } while (cursor !== '0');
  }
}
```

**Rules**:
- Every cache key is prefixed with `tenant:{tenantId}:` — enforced by the `TenantAwareCache` class
- Cache invalidation is scoped to a single tenant
- No shared caches between tenants (no `global:` prefixed keys except for system-level config)

### 6. Kafka Event Tenant Isolation

**Decision**: All Kafka events include `tenantId` in the envelope, and consumers filter by tenant.

```typescript
interface KafkaEventEnvelope {
  eventId: string;
  eventType: string;
  eventVersion: string;
  producer: string;
  timestamp: string;
  tenantId: string;       // Always present
  branchId?: string;      // Optional branch context
  payload: unknown;
}
```

- Consumers MUST filter by `tenantId` when processing events
- Consumers MUST NOT process events for tenants that are suspended/deleted
- Dead letter queue entries include `tenantId` for tenant-scoped DLQ management

### 7. Testing Tenant Isolation

**Decision**: Automated tests must verify tenant isolation.

**Test cases**:
```
1. Tenant A creates a record → Tenant B cannot read it
2. Tenant A updates a record → Tenant B sees old data (or nothing)
3. Tenant A deletes a record → Tenant B is unaffected
4. Query without tenant_id filter → RLS returns empty result (not error)
5. Cache key for Tenant A → Tenant B gets cache miss (not Tenant A's data)
6. Bulk operation in Tenant A → Tenant B records untouched
7. Cross-tenant admin operation → audit-logged with both tenant IDs
```

**Implementation**: Integration test fixture that creates two tenants with overlapping data, then verifies isolation.

### 8. Migration from Manual to Automatic

**Decision**: Phased migration over 4 weeks.

| Week | Activity | Validation |
|------|----------|------------|
| 1 | Add RLS policies to all tables (staging) | Test isolation with integration tests |
| 2 | Deploy RLS to production without `FORCE` | Monitor query performance, no behavior change |
| 3 | Enable `FORCE ROW LEVEL SECURITY` on low-risk tables first | Watch for errors in logs |
| 4 | Enable `FORCE` on all tables, remove manual tenant_id filters | Verify with test suite |

**Rollback plan**: Disable RLS on a per-table basis:
```sql
ALTER TABLE leads NO FORCE ROW LEVEL SECURITY;
ALTER TABLE leads DISABLE ROW LEVEL SECURITY;
```

## Consequences

- +RLS provides automatic enforcement — a developer cannot accidentally leak data by forgetting a WHERE clause
- +Dual enforcement (app + DB) ensures defense in depth
- +Cached data is tenant-isolated by key prefix
- -RLS adds ~2-5% overhead per query (PostgreSQL evaluates policies on every row)
- -Connection pool must set tenant context on checkout (adds one query per connection use)
- -Admin bypass adds complexity (audit requirement ensures it's not used casually)
- -Migration requires careful staging to avoid production incidents
