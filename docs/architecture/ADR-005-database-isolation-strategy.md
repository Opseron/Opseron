# ADR-005: Database Isolation Strategy

**Status**: ACCEPTED (Frozen)  
**Date**: 2026-07-30  
**Author**: Agent 0.1 — Enterprise Architecture  

## Context

All 30+ services share a single PostgreSQL 16 database (`vadflow`). Tenant isolation is achieved via `tenant_id` column filtering on every query. This is manual, error-prone, and has no enforcement mechanism.

## Decision

### Current Architecture (Frozen)

For Phase 0, we freeze the current approach:
- Single PostgreSQL database `vadflow`
- **34 service-specific roles** with least-privilege (`svc_auth`, `svc_sales`, `svc_operations`, etc.)
- **Row-level tenant isolation** via `tenant_id` column on every multi-tenant table
- **No PostgreSQL Row-Level Security (RLS)** — currently all filtering is manual in application code
- **Shared schema** across all tenants (no schema-per-tenant)

### Target Architecture (Planned for Phase 2)

The hybrid tier-based strategy is designed but not yet implemented:
- **Free / Starter tiers**: Shared schema with RLS enforced at database level
- **Business tier**: Dedicated schema per tenant (same database instance)
- **Enterprise tier**: Dedicated database per tenant

### Enforcement Rules

1. Every multi-tenant table MUST have a `tenant_id` column (UUID, NOT NULL)
2. Every repository query MUST filter by `tenant_id`
3. The `requireTenant` middleware MUST extract `x-tenant-id` from the request and inject into service context
4. Direct database access bypassing the service layer is FORBIDDEN
5. Cache keys MUST include `tenant_id` to prevent cross-tenant cache leaks
6. Backup and restore must support single-tenant restore (via `tenant_id` filter)

## Consequences

- +Simple operational model (one database to manage)
- +Cross-tenant analytics possible (with tenant_id filter)
- -No database-level enforcement until RLS is implemented
- -Risk of developer error (forgetting tenant_id filter)
- -Migration to schema-per-tenant for Business/Enterprise tiers will be complex
- -Caching layer must be tenant-aware
