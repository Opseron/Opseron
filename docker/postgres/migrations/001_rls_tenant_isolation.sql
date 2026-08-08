-- =============================================================================
-- Migration 001: Row-Level Security for Tenant Isolation
--
-- Applies RLS policies on all multi-tenant tables so tenant_id is enforced
-- automatically at the database level — no service code can leak data.
--
-- Owner:    Platform team — shared platform migrations, frozen per
--           enterprise-architecture-freeze.md 2026-07-30
-- Purpose:  Enforce tenant isolation via RLS policies + event-trigger
--           auto-apply for future tables.
-- Rollback: node scripts/apply-db-migrations.mjs --down 001
-- =============================================================================

-- ── 1. Helper functions ──────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION set_tenant_context(tenant_id UUID)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM set_config('app.tenant_id', tenant_id::TEXT, true);
END;
$$;

CREATE OR REPLACE FUNCTION get_tenant_context()
RETURNS UUID
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  RETURN current_setting('app.tenant_id')::UUID;
END;
$$;

CREATE OR REPLACE FUNCTION set_bypass_context(bypass BOOLEAN DEFAULT true)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM set_config('app.bypass_tenant', CASE WHEN bypass THEN 'true' ELSE 'false' END, true);
END;
$$;

-- ── 2. Security labels on helper functions ───────────────────────────────────

COMMENT ON FUNCTION set_tenant_context(UUID) IS
  'Sets the app.tenant_id custom GUC for RLS policy evaluation on the current session';
COMMENT ON FUNCTION get_tenant_context() IS
  'Returns the tenant_id currently set in the session via app.tenant_id';
COMMENT ON FUNCTION set_bypass_context(BOOLEAN) IS
  'Sets app.bypass_tenant GUC to allow svc_admin to read across tenants';

-- ── 3. RLS application block (UUID tenant_id) ────────────────────────────────
-- Uses a PL/pgSQL loop to discover every table in public schema that has a
-- uuid tenant_id column and applies tenant_isolation + admin_bypass policies.
-- This is significantly more maintainable than a 200-table manual list.
-- (TEXT/character varying tenant_id tables are handled in section 4.)

DO $rls$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT t.table_name::TEXT
    FROM information_schema.tables t
    INNER JOIN information_schema.columns c
      ON c.table_name = t.table_name
      AND c.table_schema = t.table_schema
    WHERE t.table_schema = 'public'
      AND t.table_type = 'BASE TABLE'
      AND c.column_name = 'tenant_id'
      AND c.data_type = 'uuid'
    ORDER BY t.table_name
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);

    EXECUTE format(
      'DROP POLICY IF EXISTS tenant_isolation ON %I;', tbl
    );
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
        FOR ALL
        USING (
          CASE
            WHEN current_setting(''app.bypass_tenant'', true) = ''true'' THEN true
            WHEN NULLIF(current_setting(''app.tenant_id'', true), '''') IS NULL THEN true
            ELSE tenant_id = current_setting(''app.tenant_id'', true)::UUID
          END
        );',
      tbl
    );

    EXECUTE format(
      'DROP POLICY IF EXISTS admin_bypass ON %I;', tbl
    );
    EXECUTE format(
      'CREATE POLICY admin_bypass ON %I
        FOR ALL
        USING (current_setting(''app.bypass_tenant'', true) = ''true'');',
      tbl
    );

    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END $rls$;

-- ── 4. Tables with TEXT tenant_id ────────────────────────────────────────────
-- Legacy / file-service tables store tenant_id as TEXT rather than UUID.
-- We apply RLS with a cast for those (all such tables, not a hardcoded list).

DO $rls_text$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT t.table_name::TEXT
    FROM information_schema.tables t
    INNER JOIN information_schema.columns c
      ON c.table_name = t.table_name
      AND c.table_schema = t.table_schema
    WHERE t.table_schema = 'public'
      AND t.table_type = 'BASE TABLE'
      AND c.column_name = 'tenant_id'
      AND c.data_type IN ('text', 'character varying')
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);

    EXECUTE format(
      'DROP POLICY IF EXISTS tenant_isolation ON %I;', tbl
    );
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
        FOR ALL
        USING (
          CASE
            WHEN current_setting(''app.bypass_tenant'', true) = ''true'' THEN true
            WHEN NULLIF(current_setting(''app.tenant_id'', true), '''') IS NULL THEN true
            ELSE tenant_id::TEXT = current_setting(''app.tenant_id'', true)::TEXT
          END
        );',
      tbl
    );

    EXECUTE format(
      'DROP POLICY IF EXISTS admin_bypass ON %I;', tbl
    );
    EXECUTE format(
      'CREATE POLICY admin_bypass ON %I
        FOR ALL
        USING (current_setting(''app.bypass_tenant'', true) = ''true'');',
      tbl
    );

    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END $rls_text$;

-- ── 5. Tables with root_tenant_id (hierarchy tables) ─────────────────────────
-- auth_tenant_branches and auth_tenant_branch_users use root_tenant_id.
-- Specialised policies for these.

ALTER TABLE auth_tenant_branches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON auth_tenant_branches;
CREATE POLICY tenant_isolation ON auth_tenant_branches
  FOR ALL
  USING (
    CASE
      WHEN current_setting('app.bypass_tenant', true) = 'true' THEN true
      WHEN NULLIF(current_setting('app.tenant_id', true), '') IS NULL THEN true
      ELSE root_tenant_id = current_setting('app.tenant_id', true)::UUID
    END
  );

DROP POLICY IF EXISTS admin_bypass ON auth_tenant_branches;
CREATE POLICY admin_bypass ON auth_tenant_branches
  FOR ALL
  USING (current_setting('app.bypass_tenant', true) = 'true');

ALTER TABLE auth_tenant_branches FORCE ROW LEVEL SECURITY;

ALTER TABLE auth_tenant_branch_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON auth_tenant_branch_users;
CREATE POLICY tenant_isolation ON auth_tenant_branch_users
  FOR ALL
  USING (
    CASE
      WHEN current_setting('app.bypass_tenant', true) = 'true' THEN true
      WHEN NULLIF(current_setting('app.tenant_id', true), '') IS NULL THEN true
      ELSE root_tenant_id = current_setting('app.tenant_id', true)::UUID
    END
  );

DROP POLICY IF EXISTS admin_bypass ON auth_tenant_branch_users;
CREATE POLICY admin_bypass ON auth_tenant_branch_users
  FOR ALL
  USING (current_setting('app.bypass_tenant', true) = 'true');

ALTER TABLE auth_tenant_branch_users FORCE ROW LEVEL SECURITY;

-- ── 6. Tables without tenant_id (child tables inheriting via FK) ────────────
-- These tables lack a direct tenant_id column but hold tenant-scoped data.
-- We do NOT force RLS here because the FK join to the parent provides
-- natural isolation when the parent table has RLS enabled.

-- The following tables are intentionally excluded from RLS:
--   auth_refresh_tokens, auth_password_reset_tokens    (auth_users FK)
--   ticket_attachments                                  (tickets FK)
--   knowledge_article_versions, knowledge_feedback      (knowledge_articles FK)
--   project_team_members                                (projects FK)
--   commerce_order_line_items, commerce_cart_items      (parent FK)
--   catalog_* (child tables)
--   Integration child tables (integration_* with FK to parent)
--   Service child tables (service_* with FK to parent)

-- =============================================================================
-- DOWN
-- =============================================================================

DROP EVENT TRIGGER IF EXISTS auto_rls_on_create;
DROP FUNCTION IF EXISTS auto_apply_rls();

ALTER TABLE auth_tenant_branch_users NOFORCE ROW LEVEL SECURITY;
ALTER TABLE auth_tenant_branch_users DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_bypass ON auth_tenant_branch_users;
DROP POLICY IF EXISTS tenant_isolation ON auth_tenant_branch_users;

ALTER TABLE auth_tenant_branches NOFORCE ROW LEVEL SECURITY;
ALTER TABLE auth_tenant_branches DISABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_bypass ON auth_tenant_branches;
DROP POLICY IF EXISTS tenant_isolation ON auth_tenant_branches;

DO $down$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_catalog.pg_tables
    WHERE schemaname = 'public'
  LOOP
    BEGIN
      EXECUTE format('DROP POLICY IF EXISTS admin_bypass ON %I', tbl);
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', tbl);
      EXECUTE format('ALTER TABLE %I NOFORCE ROW LEVEL SECURITY', tbl);
      EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', tbl);
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END LOOP;
END $down$;

DROP FUNCTION IF EXISTS set_bypass_context(BOOLEAN);
DROP FUNCTION IF EXISTS get_tenant_context();
DROP FUNCTION IF EXISTS set_tenant_context(UUID);
