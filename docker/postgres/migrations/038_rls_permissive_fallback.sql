-- Migration 038: RLS permissive-default policies for non-tenant_id tables
--
-- Migration 003 added RLS to the entire public schema but only created a
-- tenant_isolation policy for tables carrying a tenant_id column. Tables that
-- are FK/join-scoped or infra/global (no tenant_id column) were left
-- RLS-enabled with ZERO policies, which Postgres treats as deny-all for
-- non-owner roles. That made tenant_registry, kafka_processed_events,
-- schema_migrations and many join tables invisible to all svc_* roles, which
-- is what broke platform-svc tenant lookup (404) and caused cascade 503s.
--
-- This backfills a permissive default-use-when-unset policy on every public
-- table that is RLS-enabled but has no policies. RLS stays enabled (tenant
-- isolation enforced once app.tenant_id is set by service code), but without
-- a tenant context the tables behave exactly as pre-003 (readable), restoring
-- FK-scoped and global data to all roles.
--
-- Rollback: node scripts/apply-db-migrations.mjs --down 038

DO $rls_038$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT c.relname::TEXT
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relname NOT LIKE 'pg_%'
      AND c.relrowsecurity = true
      AND NOT EXISTS (
        SELECT 1 FROM pg_policies p
        WHERE p.schemaname = 'public' AND p.tablename = c.relname
      )
    ORDER BY c.relname
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS rls_permissive_default ON %s;', tbl);
    EXECUTE format(
        'CREATE POLICY rls_permissive_default ON %s
           FOR ALL
           USING (
             CASE
               WHEN current_setting(''app.bypass_tenant'', true) = ''true'' THEN true
               WHEN NULLIF(current_setting(''app.tenant_id'', true), '''') IS NULL THEN true
               ELSE false
             END
           );',
      tbl
    );
  END LOOP;
END $rls_038$;

-- -- DOWN -------------------------------------------------------------
-- DROP POLICY IF EXISTS rls_permissive_default ON tables_that_had_it;

-- -- DOWN (dynamic)
-- DO $rls_038_down$
-- DECLARE
--   tbl TEXT;
-- BEGIN
--   FOR tbl IN SELECT tablename FROM pg_policies
--       WHERE schemaname='public' AND policyname='rls_permissive_default'
--   LOOP
--     EXECUTE format('DROP POLICY IF EXISTS rls_permissive_default ON %s;', tbl);
--   END LOOP;
-- END $rls_038_down$;