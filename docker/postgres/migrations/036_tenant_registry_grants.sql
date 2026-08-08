-- =============================================================================
-- Migration 036: tenant_registry grants + demo registrar row.
--
-- Root cause of the production kick-out (tenant 503 on /api/auth/me):
--   per-service-grants.sql REVOKEs all privileges from svc_platform then
--   re-grants CRUD only on pattern-matched tables, leaving tenant_registry /
--   tenant_branches / tenant_features un-granted -> "permission denied" 500 ->
--   gateway tenant.ts 503 -> app redirects to login.
--
-- Also seeds the demo tenant registrar row idempotently so the registry is
-- queryable (GET /api/tenants/:id) before/independent of the app seed, which
-- currently only writes auth_tenants and never tenant_registry.
--
-- Owner:    Platform — production recovery
-- Purpose:  Restore svc_platform access to tenant domain + provision demo row.
-- Rollback: node scripts/apply-db-migrations.mjs --down 036
-- =============================================================================

-- 1. GRANT CRUD on tenant tables (mirrors per-service-grants.sql svc_platform block)
GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_registry   TO svc_platform;
GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_branches   TO svc_platform;
GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_features   TO svc_platform;

-- 2. Demo tenant registrar row (idempotent, matches opseron-demo.mjs tenant)
INSERT INTO tenant_registry (
  id, name, slug, tier, status, region, provisioning_status, created_at, updated_at
) VALUES (
  '00000000-0000-0000-0000-000000000001',
  'Opseron Demo Corporation',
  'opseron.demo',
  'enterprise',
  'active',
  'af-casablanca-1',
  'active',
  NOW(),
  NOW()
)
ON CONFLICT (id) DO UPDATE
  SET slug = EXCLUDED.slug,
      status = EXCLUDED.status,
      provisioning_status = EXCLUDED.provisioning_status,
      updated_at = NOW();

-- =============================================================================
-- DOWN
-- =============================================================================
-- DELETE FROM tenant_registry WHERE id = '00000000-0000-0000-0000-000000000001';
-- REVOKE ALL PRIVILEGES ON tenant_features FROM svc_platform;
-- REVOKE ALL PRIVILEGES ON tenant_branches FROM svc_platform;
-- REVOKE ALL PRIVILEGES ON tenant_registry FROM svc_platform;