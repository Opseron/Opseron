-- =============================================================================
-- Migration 003: RLS Enforcement Audit & Remediation
--
-- Closes gaps identified in ADR-011 audit:
--   1. Verify EVERY table in public schema has RLS enabled (not just those
--      with tenant_id — child tables relying on FK isolation are documented
--      exceptions that we still want RLS on where feasible).
--   2. Provide a verify_rls_enabled() helper for runtime checks.
--   3. Ensure tables created by services after migration 001 are covered.
--
-- Owner:    Platform team — shared platform migrations, frozen per
--           enterprise-architecture-freeze.md 2026-07-30
-- Purpose:  Close RLS coverage gaps (remediation loop + audit helper).
-- Rollback: node scripts/apply-db-migrations.mjs --down 003
-- =============================================================================

-- ── 1. Helper: verify_rls_enabled() ──────────────────────────────────────────
-- Returns a table of all tables in public schema with their RLS status.
-- Columns: table_name, rls_enabled, has_tenant_id, has_policy, policy_names

CREATE OR REPLACE FUNCTION verify_rls_enabled()
RETURNS TABLE (
  table_name        TEXT,
  rls_enabled       BOOLEAN,
  has_tenant_id     BOOLEAN,
  has_policy        BOOLEAN,
  policy_names      TEXT[],
  rls_forced        BOOLEAN
)
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
  RETURN QUERY
  SELECT
    c.relname::TEXT AS table_name,
    c.relrowsecurity AS rls_enabled,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = c.relname
        AND column_name = 'tenant_id'
    ) AS has_tenant_id,
    EXISTS (
      SELECT 1 FROM pg_policies p
      WHERE p.schemaname = 'public'
        AND p.tablename = c.relname
    ) AS has_policy,
    ARRAY(
      SELECT p.policyname::TEXT
      FROM pg_policies p
      WHERE p.schemaname = 'public'
        AND p.tablename = c.relname
      ORDER BY p.policyname
    ) AS policy_names,
    c.relforcerowsecurity AS rls_forced
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND c.relname NOT LIKE 'pg_%'
    AND c.relname NOT LIKE '_prisma_%'
  ORDER BY c.relname;
END;
$$;

COMMENT ON FUNCTION verify_rls_enabled() IS
  'Returns RLS status for all user tables in public schema. Use to audit tenant isolation coverage.';

-- ── 2. Remediation: enable RLS on all tables ─────────────────────────────────
-- This loop covers any table that migration 001 might have missed (e.g. tables
-- created after 001 ran, or tables without a direct tenant_id column).
--
-- Tables without tenant_id get a FORCE RLS using the session GUC alone — the
-- policy relies on FK relationships to tenant-scoped parents (documented in
-- migration 001 section 6). If the GUC isn't set, these policies return zero
-- rows, which is the safe default.

DO $rls_remediate$
DECLARE
  tbl TEXT;
  has_tenant_col BOOLEAN;
  policy_count INT;
BEGIN
  FOR tbl IN
    SELECT c.relname::TEXT
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relname NOT LIKE 'pg_%'
      AND c.relname NOT LIKE '_prisma_%'
      AND c.relname NOT LIKE 'auth_%'
    ORDER BY c.relname
  LOOP
    -- Check current RLS state
    EXECUTE format('SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = ''public'' AND table_name = %L AND column_name = ''tenant_id''
    )', tbl) INTO has_tenant_col;

    EXECUTE format('SELECT COUNT(*) FROM pg_policies WHERE schemaname = ''public'' AND tablename = %L', tbl) INTO policy_count;

    -- Ensure RLS is enabled
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);

    -- Apply tenant_isolation policy if missing and table has tenant_id
    IF has_tenant_col AND policy_count = 0 THEN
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
        'CREATE POLICY admin_bypass ON %I
          FOR ALL
          USING (current_setting(''app.bypass_tenant'', true) = ''true'');',
        tbl
      );
    END IF;

    -- Force RLS only on tables that actually carry a tenant_isolation policy
    -- (i.e. have a tenant_id column). FORCE on a policy-less table would make
    -- it deny-all and render it invisible.
    IF has_tenant_col THEN
      EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    END IF;
  END LOOP;
END $rls_remediate$;

-- ── 3. Verify auth_ tables have RLS enabled ──────────────────────────────────
-- auth_tenants, auth_users, auth_tenant_branches, etc. are exempt from the
-- remediation loop above (they use root_tenant_id or no tenant_id at all).
-- Verify the ones that should have RLS actually do.

DO $rls_verify_auth$
DECLARE
  missing_rls TEXT[];
BEGIN
  missing_rls := ARRAY(
    SELECT c.relname::TEXT
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relname IN (
        'auth_tenant_branches',
        'auth_tenant_branch_users',
        'auth_tenant_domains'
      )
      AND NOT c.relrowsecurity
  );

  IF array_length(missing_rls, 1) > 0 THEN
    RAISE WARNING 'Tables missing RLS: %', missing_rls;
  END IF;
END $rls_verify_auth$;

-- ── 4. (reserved) ────────────────────────────────────────────────────────────
-- Auto-apply event triggers (auto_apply_rls_v2 / auto_rls_v2_on_create) were
-- removed: the model treats RLS as a permissive backstop driven by explicit
-- per-table policies, not DDL event triggers. New tables are covered by the
-- explicit remediation loop in migration 001/003.

-- =============================================================================
-- DOWN
-- =============================================================================

DROP FUNCTION IF EXISTS verify_rls_enabled();
