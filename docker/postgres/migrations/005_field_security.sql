-- =============================================================================
-- Migration 005: Field-Level Security Policies
--
-- Creates auth_field_security_policies — per-tenant field-level security
-- rules (permission: deny | read-only, with optional condition and priority)
-- evaluated at the service layer per ADR-007.
--
-- Owner:    Platform team — shared platform migrations, frozen per
--           enterprise-architecture-freeze.md 2026-07-30
-- Purpose:  Field-level security policies table (ADR-007).
-- Rollback: node scripts/apply-db-migrations.mjs --down 005
-- =============================================================================

CREATE TABLE IF NOT EXISTS auth_field_security_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES auth_tenants(id),
  object_type VARCHAR(100) NOT NULL,
  field_name VARCHAR(100) NOT NULL,
  roles JSONB NOT NULL DEFAULT '[]',
  permission VARCHAR(20) NOT NULL CHECK (permission IN ('deny', 'read-only')),
  condition JSONB,
  priority INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_fsp_tenant_object ON auth_field_security_policies(tenant_id, object_type);
CREATE INDEX idx_fsp_priority ON auth_field_security_policies(tenant_id, object_type, priority);

COMMENT ON TABLE auth_field_security_policies IS 'Field-level security policies per ADR-007';
COMMENT ON COLUMN auth_field_security_policies.field_name IS 'Field name or * for all fields';
COMMENT ON COLUMN auth_field_security_policies.permission IS 'deny = field hidden, read-only = visible but not editable';
COMMENT ON COLUMN auth_field_security_policies.priority IS 'Lower number = higher priority';

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS idx_fsp_priority;
DROP INDEX IF EXISTS idx_fsp_tenant_object;
DROP TABLE IF EXISTS auth_field_security_policies;
