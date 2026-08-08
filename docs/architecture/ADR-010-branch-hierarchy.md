# ADR-010: Branch Hierarchy Architecture

**Status**: PROPOSED  
**Date**: 2026-07-30  
**Author**: Agent 2.2 — Branch Hierarchy  

## Context

Opseron serves multi-location organizations (e.g., a tenant with branches in Casablanca, Rabat, Marrakech). Current branch model exists in `auth_tenant_branches` and `auth_tenant_branch_users` tables but without hierarchy.

**Current**:
- Branches exist as flat tenant sub-units
- Users can be assigned to branches
- Branch-level role overrides exist
- No parent-child hierarchy
- No resource sharing between branches
- No temporary cross-branch access

## Decisions

### 1. Branch Hierarchy Model

**Decision**: Implement a tree-based branch hierarchy with parent-child relationships.

```
Tenant: Acme (root branch)
├── HQ / Casablanca (parent: root)
│   ├── Sales (parent: HQ)
│   ├── Support (parent: HQ)
│   └── Finance (parent: HQ)
├── Rabat (parent: root)
│   ├── Sales (parent: Rabat)
│   └── Support (parent: Rabat)
└── Marrakech (parent: root)
    └── Sales (parent: Marrakech)
```

**Schema extension** (`auth_tenant_branches`):
```sql
ALTER TABLE auth_tenant_branches ADD COLUMN parent_id UUID REFERENCES auth_tenant_branches(id);
ALTER TABLE auth_tenant_branches ADD COLUMN path LTREE;  -- Materialized path for fast subtree queries
ALTER TABLE auth_tenant_branches ADD COLUMN level INT;    -- Depth level (root=0)
ALTER TABLE auth_tenant_branches ADD COLUMN type VARCHAR; -- "region" | "city" | "office" | "department"
```

- **Root branch**: Auto-created on tenant registration, represents the entire organization
- **Child branches**: Can have parent branches (unlimited depth, but typically 2-3 levels)
- **Path**: LTREE type enables `WHERE path @> 'CASABLANCA'` (all descendants of Casablanca) and `WHERE path <@ 'root.HQ'` (ancestors of HQ)
- **Level**: Denormalized for fast "branches at level 2" queries

### 2. Visibility Rules

| User Context | Can See | Can Modify | Example |
|-------------|---------|------------|---------|
| Root branch (HQ) user | ALL branches | Global scope | HQ manager sees Rabat + Marrakech data |
| Branch user (no override) | Own branch only | Own branch scope | Casablanca Sales sees only Casablanca |
| Branch manager | Own branch + descendants | Within scope | Casablanca manager sees Casablanca + Sales |
| Cross-branch grant | Specific branch(es) | Temporary scope | Auditor accesses Rabat for 1 week |

**Implementation in middleware**:
```typescript
function requireBranchAccess(branchId: string, userBranches: Branch[]): boolean {
  // User's assigned branches
  const userBranchIds = userBranches.map(b => b.id);
  
  // Check direct assignment
  if (userBranchIds.includes(branchId)) return true;
  
  // Check descendant access (HQ sees all)
  for (const userBranch of userBranches) {
    if (userBranch.type === 'root') return true; // HQ sees everything
    if (isAncestor(userBranch.id, branchId)) return true; // Branch manager sees descendants
  }
  
  // Check temporary cross-branch grant
  if (hasActiveCrossBranchGrant(userId, branchId)) return true;
  
  return false;
}
```

### 3. Resource Sharing Between Branches

**Decision**: Resources can be shared across branches via explicit sharing rules.

```typescript
interface BranchShareRule {
  id: UUID;
  tenantId: UUID;
  sourceBranchId: UUID;       // Branch that owns the resource
  targetBranchId: UUID;       // Branch that gets access
  resourceType: string;       // "inventory", "knowledge_article", "template", etc.
  resourceId?: UUID;          // Specific resource (null = all of type)
  access: "read" | "write";
  expiresAt?: Timestamp;
  createdBy: UUID;
}
```

**Use cases**:
- Rabat Support can view Casablanca's knowledge articles
- HQ Finance can modify all branches' budgets
- Marrakech can use Rabat's inventory for urgent orders
- Shared templates across all branches

### 4. Temporary Cross-Branch Access

**Decision**: Managers can grant temporary access to a different branch.

- **Grantor**: Branch manager or above
- **Grantee**: Any user within the same tenant
- **Duration**: Hours, days, or weeks (max 30 days)
- **Scope**: Read or write access to a specific branch
- **Reason required**: Mandatory for audit trail
- **Auto-expire**: Cron job checks and revokes expired grants daily
- **Audit**: Every grant, use, and revocation is logged

```sql
CREATE TABLE auth_cross_branch_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES auth_tenants(id),
  grantor_id UUID NOT NULL REFERENCES auth_users(id),
  grantee_id UUID NOT NULL REFERENCES auth_users(id),
  branch_id UUID NOT NULL REFERENCES auth_tenant_branches(id),
  access_level VARCHAR NOT NULL CHECK (access_level IN ('read', 'write')),
  reason TEXT NOT NULL,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_until TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### 5. Department Resource Sharing

**Decision**: Departments within a branch can share resources with configurable visibility.

- **Department isolation**: By default, departments are isolated (Sales cannot see HR data)
- **Cross-department sharing**: Configured at branch level
  - "All departments can view shared knowledge base"
  - "HR and Finance can view employee data"
  - "Sales and Marketing can view campaign performance"
- **Implementation**: Add `department_share_policies` table with source/target department pairs

### 6. Branch Data Filtering

**Decision**: All queries must filter by the user's effective branch scope.

**Implementation**:
```typescript
// Repository helper
function withBranchFilter<T extends { branchId: string }>(
  query: SelectQuery,
  userBranchIds: string[],
  branchColumn: string = 'branch_id'
): SelectQuery {
  if (userBranchIds.includes(ROOT_BRANCH_ID)) {
    return query; // HQ sees all
  }
  return query.where(inArray(getTableColumn(table, branchColumn), userBranchIds));
}
```

**Entity rules**:
- Some entities are **tenant-scoped only** (no branch filter): settings, custom fields, approval workflows
- Some entities are **branch-scoped**: leads, opportunities, tickets, projects, employees
- Some entities are **branch-aware but shared**: inventory, knowledge articles, templates

## Implementation Plan

| Step | Time | Description |
|------|------|-------------|
| 1. Add hierarchy columns + LTREE extension | 1 day | Schema migration |
| 2. Branch CRUD with parent assignment | 1 day | API endpoints |
| 3. Branch visibility middleware | 2 days | requireBranchAccess |
| 4. Branch-aware query filtering in services | 3 days | Per-service repository updates |
| 5. Cross-branch grants API + auto-expiry job | 2 days | New feature |
| 6. Resource sharing rules API | 2 days | New feature |
| 7. Branch hierarchy UI (tree view) | 3 days | frontend |
| 8. Cross-branch access request UI | 2 days | frontend |
| 9. Branch-switcher in top bar | 1 day | frontend (exists, enhance) |

## Consequences

- +Multi-location organizations can manage permissions naturally
- +Temporary cross-branch access supports auditing, emergency, and project scenarios
- +Resource sharing prevents data duplication across branches
- -LTREE adds PostgreSQL extension dependency
- -Branch-aware queries increase complexity in repository layer
- -Cross-branch grants add surface area for permission escalation (mitigated by audit)
