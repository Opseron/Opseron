# ADR-007: Enterprise Authorization (RBAC + ABAC)

**Status**: PROPOSED  
**Date**: 2026-07-30  
**Author**: Agent 1.2 — Authorization Architect  

## Context

Current authorization has:
- **RBAC**: Role-based module access with 17 roles, per-module role overrides, local permission matrix in `authorization.ts`
- **ABAC**: Policy evaluator in auth-service-go with subject/resource/env attributes
- **Middleware**: `requirePermission` (RBAC) and `requireAuthorization` (ABAC) in `services/shared`

**Gaps identified**:
1. Permission inheritance not formalized (parent role → child role inheritance)
2. Branch-level permission overrides don't exist
3. Temporary permissions cannot be granted
4. Permissions cannot expire
5. Role conflict resolution is undefined (first-match wins, no deny priority)
6. No field-level security
7. SAP and Salesforce patterns not analyzed

## Decisions

### 1. Permission Inheritance Model

**Decision**: Hierarchical role inheritance with **additive** permissions.

```
admin ────────────────────────────────────── (all permissions)
  └── manager ────────────────────────────── (inherits all admin without admin-only actions)
       └── team_lead ─────────────────────── (inherits manager, limited write scope)
            └── user ─────────────────────── (inherits team_lead, role-specific modules)
```

**Inheritance rules**:
- Child roles inherit **all** permissions from parent
- Child roles can **add** permissions (never remove)
- Explicit deny at any level overrides inherited allow (deny-wins)
- Admin role is the root — all permissions, no inheritance chain

**Implementation**: Store `inherits` column in `auth_role_module_scope` or a `auth_roles` hierarchy table. On permission check, walk the chain.

### 2. Branch-Level Permission Overrides

**Decision**: Permissions can be scoped to a specific branch or department.

- **Branch-specific role**: `user → branch → role` mapping in `auth_tenant_branch_users`
- If a user has a branch-level role override, that role applies **only within that branch** (for the branch-scoped module)
- Outside the branch, the user's global role applies
- Branch admins can assign branch-level roles within their branch (cannot affect other branches)

**Use cases**:
- Casablanca branch manager has write access to Casablanca leads, read-only to Rabat leads
- HQ can see all branches; branch users see only their branch
- Temporary cross-branch access (see section 3)

### 3. Temporary Permissions

**Decision**: Time-bound permission grants.

- **Grant types**:
  - **Temporary role**: `user X has role Y in module Z from T1 to T2`
  - **Temporary action**: `user X can perform action A on resource R until T`
  - **One-time access**: `user X can access resource R once` (consumed on first access)
  
- **Storage**: `auth_temporary_grants` table — `tenant_id, grantee_id, grantor_id, module, resource_type, resource_id, action, role, valid_from, valid_until, max_uses, use_count, reason, created_at`
- **Grantors**: Branch admins (within branch), module admins (within module), global admins (anywhere)
- **Revocation**: Grantor can revoke early. Expired grants are auto-cleaned by a daily job.
- **Audit**: Every grant creation, use, and revocation is audit-logged.

### 4. Permission Expiration

**Decision**: All permissions can have an expiration policy.

- **Role-based permissions**: Default: no expiration (unless tied to a contract/term)
- **ABAC policies**: Support `valid_from` / `valid_until` columns (already partially implemented)
- **Explicit permission grants**: Must specify expiration (temporary by default)
- **Hard expiration**: Evaluated at decision time — expired = denied
- **Soft expiration**: Warning sent 7/3/1 day before expiry via notification

### 5. Role Conflict Resolution

**Decision**: Priority-based resolution with explicit deny-wins.

```
Resolution order (highest priority wins):
1. EXPLICIT DENY           (any role, any source)
2. EXPLICIT ALLOW          (enterprise tier policies)
3. ABAC POLICY             (attribute-based, priority-ordered)
4. BRANCH ROLE OVERRIDE    (branch-scoped role)  
5. GLOBAL ROLE             (user's base role)
6. INHERITED ROLE          (parent role chain)
7. DEFAULT DENY            (no rule matches → denied)
```

**Conflict types and resolution**:
- User has role `manager` globally AND role `viewer` in a branch → branch role overrides for that branch
- User has ABAC policy allowing access AND explicit deny → deny wins
- User has temporary "write" AND permanent "read-only" → temporary "write" wins during validity period

### 6. Field-Level Security

**Decision**: Implement field-level access control (FLS).

- **Configuration**: Custom field definitions in `config-service` include `readRoles` and `writeRoles` arrays
- **Enforcement**: 
  - **Backend**: Before returning entity data, filter fields the user cannot read; before updating, reject fields the user cannot write
  - **Frontend**: Hide/disable fields based on user's permissions (declarative via `RequireFieldWrite` component)
- **Schema**: `field_security_policies` table in platform-svc — `tenant_id, module, object_type, field_name, read_roles, write_roles, created_at, updated_at`
- **Default**: No field-level restrictions (all roles can read/write all fields) — opt-in only

### 7. How SAP and Salesforce Solve This

| Pattern | Salesforce | SAP | Opseron (Target) |
|---------|-----------|-----|------------------|
| Role hierarchy | Role → Role (inherits all) | Profile → Position (composite) | Role → Role (additive inheritance) |
| Permission sets | Permission Set (additive) | Authorization Object (complex) | Temporary grants + branch overrides |
| Field security | Field-Level Security (profiles) | Authorization Field | `field_security_policies` table |
| Record access | Sharing rules (owner-based) | Organizational levels | Branch scoping + ABAC |
| Deny precedence | Explicit deny > allow | Separate deny profiles | Deny-wins at all levels |

## Migration Plan

| Step | Time | Impact |
|------|------|--------|
| 1. Role inheritance hierarchy table + migration script | 2 days | Backward-compatible schema addition |
| 2. Branch-level permission resolution | 2 days | New evaluation logic in requirePermission |
| 3. Temporary grants table + CRUD endpoints | 3 days | New feature, no breaking changes |
| 4. Permission expiration check in evaluation path | 1 day | Backward-compatible check |
| 5. Conflict resolution engine (priority-based) | 2 days | Replace current first-match logic |
| 6. Field-level security config + enforcement | 4 days | Phase 1.2 |
| 7. Deny-wins audit & migration of existing rules | 1 day | May uncover current over-permissive rules |

## Consequences

- +Clear permission model that matches enterprise expectations (Salesforce, SAP paritY)
- +Branch-level overrides enable complex org structures without custom code
- +Temporary permissions support contractor, intern, and emergency access scenarios
- -More complex evaluation path (priority resolution, inheritance chain walking)
- -Field-level security adds query overhead (field filtering per request)
- -Training needed for admins to configure inheritance and branch roles properly
