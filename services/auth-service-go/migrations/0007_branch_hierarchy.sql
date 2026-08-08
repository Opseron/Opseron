-- Migration: LTREE-based branch hierarchy with cross-branch grants
-- Adds hierarchy columns, trigger-based path auto-calculation, and
-- cross-branch temporary access grants table.

-- Enable LTREE extension
CREATE EXTENSION IF NOT EXISTS ltree;

-- Add hierarchy columns to auth_tenant_branches
ALTER TABLE auth_tenant_branches ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES auth_tenant_branches(id);
ALTER TABLE auth_tenant_branches ADD COLUMN IF NOT EXISTS path LTREE;
ALTER TABLE auth_tenant_branches ADD COLUMN IF NOT EXISTS level INT DEFAULT 0;
ALTER TABLE auth_tenant_branches ADD COLUMN IF NOT EXISTS branch_type VARCHAR(50) DEFAULT 'office';

-- Create index on LTREE path for fast subtree queries
CREATE INDEX IF NOT EXISTS idx_branches_path ON auth_tenant_branches USING GIST(path);
CREATE INDEX IF NOT EXISTS idx_branches_parent ON auth_tenant_branches(parent_id);

-- Function to update branch path on insert/update
CREATE OR REPLACE FUNCTION update_branch_path() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.parent_id IS NULL THEN
    NEW.path := text2ltap(NEW.id::text);
    NEW.level := 0;
  ELSE
    SELECT path || text2ltap(NEW.id::text) INTO NEW.path FROM auth_tenant_branches WHERE id = NEW.parent_id;
    NEW.level := (SELECT level + 1 FROM auth_tenant_branches WHERE id = NEW.parent_id);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_branches_path BEFORE INSERT OR UPDATE OF parent_id ON auth_tenant_branches
  FOR EACH ROW EXECUTE FUNCTION update_branch_path();

-- Backfill path for existing branches that have parent_branch_id populated
-- Uses parent_branch_id as the legacy parent reference
UPDATE auth_tenant_branches SET parent_id = parent_branch_id WHERE parent_branch_id IS NOT NULL AND parent_id IS NULL;

-- Cross-branch grants table
CREATE TABLE IF NOT EXISTS auth_cross_branch_grants (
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

CREATE INDEX IF NOT EXISTS idx_cross_branch_active ON auth_cross_branch_grants(tenant_id, grantee_id)
  WHERE revoked_at IS NULL AND valid_until > now();

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS idx_cross_branch_active;
DROP TABLE IF EXISTS auth_cross_branch_grants;

DROP TRIGGER IF EXISTS trg_branches_path ON auth_tenant_branches;
DROP FUNCTION IF EXISTS update_branch_path();

DROP INDEX IF EXISTS idx_branches_parent;
DROP INDEX IF EXISTS idx_branches_path;

ALTER TABLE auth_tenant_branches DROP COLUMN IF EXISTS branch_type;
ALTER TABLE auth_tenant_branches DROP COLUMN IF EXISTS level;
ALTER TABLE auth_tenant_branches DROP COLUMN IF EXISTS path;
ALTER TABLE auth_tenant_branches DROP COLUMN IF EXISTS parent_id;
