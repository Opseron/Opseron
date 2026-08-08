-- =============================================================================
-- Migration 004: Tenant Features & Provisioning Columns
--
-- Adds feature flags, usage limits, and provisioning status to auth_tenants,
-- impersonation support to auth_refresh_tokens, and supporting indexes.
--
-- Owner:    Platform team — shared platform migrations, frozen per
--           enterprise-architecture-freeze.md 2026-07-30
-- Purpose:  Tenant feature flags / usage limits / provisioning + impersonation.
-- Rollback: node scripts/apply-db-migrations.mjs --down 004
-- =============================================================================

-- ── 1. Feature and limit columns ─────────────────────────────────────────────

ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS features JSONB DEFAULT '{}';
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS max_users INTEGER DEFAULT 100;
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS max_storage_mb INTEGER DEFAULT 1024;
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS provisioning_status VARCHAR(20) DEFAULT 'active';

COMMENT ON COLUMN auth_tenants.features IS 'Feature flags and entitlements (JSONB)';
COMMENT ON COLUMN auth_tenants.max_users IS 'Maximum number of active users allowed';
COMMENT ON COLUMN auth_tenants.max_storage_mb IS 'Maximum storage in megabytes';
COMMENT ON COLUMN auth_tenants.provisioning_status IS 'One of: provisioning, active, deprovisioning, deprovisioned, failed';

-- ── 2. Impersonation support ─────────────────────────────────────────────────

ALTER TABLE auth_refresh_tokens ADD COLUMN IF NOT EXISTS impersonated_by UUID REFERENCES auth_refresh_tokens(id) ON DELETE SET NULL;

COMMENT ON COLUMN auth_refresh_tokens.impersonated_by IS
  'When set, this session is an impersonation session created by the referenced admin session. Auto-revoked after 15 minutes.';

-- ── 3. Index for domain resolution (covers ResolveDomain queries) ──────────

CREATE INDEX IF NOT EXISTS idx_tenant_domains_active_domain
  ON auth_tenant_domains (LOWER(domain))
  WHERE domain_status = 'active';

CREATE INDEX IF NOT EXISTS idx_tenants_custom_domain_active
  ON auth_tenants (LOWER(custom_domain))
  WHERE domain_status = 'active' AND is_active = true;

-- ── 4. Index for provisioning status queries ────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_tenants_provisioning_status
  ON auth_tenants (provisioning_status)
  WHERE provisioning_status != 'active';

-- ── 5. Index for impersonation lookups ───────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_impersonated_by
  ON auth_refresh_tokens (impersonated_by)
  WHERE impersonated_by IS NOT NULL AND revoked_at IS NULL;

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS idx_refresh_tokens_impersonated_by;
DROP INDEX IF EXISTS idx_tenants_provisioning_status;
DROP INDEX IF EXISTS idx_tenants_custom_domain_active;
DROP INDEX IF EXISTS idx_tenant_domains_active_domain;

ALTER TABLE auth_refresh_tokens DROP COLUMN IF EXISTS impersonated_by;

ALTER TABLE auth_tenants DROP COLUMN IF EXISTS provisioning_status;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS max_storage_mb;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS max_users;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS features;
