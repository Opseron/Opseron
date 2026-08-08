-- =============================================================================
-- Migration 002: Branch Resource Sharing & Department-Level Access
--
-- ADR-010: Cross-branch resource sharing and department-level access control.
-- Creates branch_resource_sharing, branch_departments and
-- branch_department_members (written by auth-service-go).
--
-- Owner:    Platform team — shared platform migrations, frozen per
--           enterprise-architecture-freeze.md 2026-07-30
-- Purpose:  Cross-branch resource sharing + department-level access tables.
-- Rollback: node scripts/apply-db-migrations.mjs --down 002
-- =============================================================================

-- ── 1. Branch Resource Sharing ────────────────────────────────────────────────
-- Allows resources owned by one branch to be shared with another branch
-- at a specific permission level (read / write / admin).

CREATE TABLE IF NOT EXISTS branch_resource_sharing (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES auth_tenants(id),
  source_branch_id UUID NOT NULL REFERENCES auth_tenant_branches(id),
  target_branch_id UUID NOT NULL REFERENCES auth_tenant_branches(id),
  resource_type VARCHAR(100) NOT NULL,
  resource_id UUID NOT NULL,
  permission_level VARCHAR(20) NOT NULL DEFAULT 'read',
  shared_by UUID NOT NULL REFERENCES auth_users(id),
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, resource_type, resource_id, target_branch_id)
);

CREATE INDEX IF NOT EXISTS idx_brs_target
  ON branch_resource_sharing(tenant_id, target_branch_id, resource_type);

CREATE INDEX IF NOT EXISTS idx_brs_source
  ON branch_resource_sharing(tenant_id, source_branch_id);

CREATE INDEX IF NOT EXISTS idx_brs_resource
  ON branch_resource_sharing(tenant_id, resource_type, resource_id);

-- ── 2. Departments Within Branches ────────────────────────────────────────────
-- Each branch can have multiple departments with named heads.
-- Members belong to departments and inherit department-level resource access.

CREATE TABLE IF NOT EXISTS branch_departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES auth_tenants(id),
  branch_id UUID NOT NULL REFERENCES auth_tenant_branches(id),
  name VARCHAR(100) NOT NULL,
  description TEXT,
  head_user_id UUID REFERENCES auth_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, branch_id, name)
);

CREATE INDEX IF NOT EXISTS idx_branch_dept_branch
  ON branch_departments(tenant_id, branch_id);

CREATE TABLE IF NOT EXISTS branch_department_members (
  department_id UUID NOT NULL REFERENCES branch_departments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  role VARCHAR(20) NOT NULL DEFAULT 'member',
  PRIMARY KEY (department_id, user_id)
);

-- =============================================================================
-- DOWN
-- =============================================================================

DROP TABLE IF EXISTS branch_department_members;
DROP TABLE IF EXISTS branch_departments;
DROP TABLE IF EXISTS branch_resource_sharing;
