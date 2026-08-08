-- Migration: Role inheritance hierarchy (ADR-007)
-- Allows roles to inherit permissions from parent roles via a DAG.
-- The getEffectiveRoles() function walks the chain up to 10 levels.

CREATE TABLE IF NOT EXISTS auth_role_hierarchy (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES auth_tenants(id),
  role_name VARCHAR(50) NOT NULL,
  inherits_from VARCHAR(50),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, role_name)
);

CREATE INDEX IF NOT EXISTS idx_role_hierarchy_tenant
  ON auth_role_hierarchy(tenant_id);

-- Seed default hierarchy entry for admin (root role)
INSERT INTO auth_role_hierarchy (tenant_id, role_name, inherits_from)
SELECT id, 'admin', NULL FROM auth_tenants
ON CONFLICT DO NOTHING;

-- (other roles seeded by application at tenant setup time)

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS idx_role_hierarchy_tenant;
DROP TABLE IF EXISTS auth_role_hierarchy;
