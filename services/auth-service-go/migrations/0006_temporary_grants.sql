-- Migration: temporary permission grants with expiration
-- Allows admins and branch-managers to grant time-bound permissions
-- to specific users, overriding role-based denies per ADR-007.

CREATE TABLE IF NOT EXISTS auth_temporary_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES auth_tenants(id),
  grantor_id UUID NOT NULL REFERENCES auth_users(id),
  grantee_id UUID NOT NULL REFERENCES auth_users(id),
  module VARCHAR(50) NOT NULL,
  resource_type VARCHAR(50),
  resource_id UUID,
  action VARCHAR(50),
  role VARCHAR(50),
  valid_from TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_until TIMESTAMPTZ NOT NULL,
  max_uses INT DEFAULT NULL,
  use_count INT DEFAULT 0,
  reason TEXT NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_temp_grants_tenant
  ON auth_temporary_grants(tenant_id);

CREATE INDEX IF NOT EXISTS idx_temp_grants_grantee
  ON auth_temporary_grants(grantee_id);

CREATE INDEX IF NOT EXISTS idx_temp_grants_active
  ON auth_temporary_grants(tenant_id, grantee_id)
  WHERE revoked_at IS NULL AND valid_until > now();

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS idx_temp_grants_active;
DROP INDEX IF EXISTS idx_temp_grants_grantee;
DROP INDEX IF EXISTS idx_temp_grants_tenant;
DROP TABLE IF EXISTS auth_temporary_grants;
