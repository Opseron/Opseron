-- =============================================================================
-- Per-Service Least-Privilege Grants (ADR-002)
-- Replaces blanket GRANT ALL ON ALL TABLES with per-service table ownership.
-- Each service role gets CRUD only on tables it owns per ADR-002 entity model.
--
-- This file is mounted at DB boot AFTER init.sql (which grants everything to
-- everything) and supersedes it via the REVOKE block below. init.sql still
-- provides USAGE ON SCHEMA public for every role it creates — this file
-- relies on that; the two roles added below that init.sql does not create
-- receive their own USAGE ON SCHEMA public grant (see section 0).
-- =============================================================================

-- ── 0. Roles not created by init.sql ─────────────────────────────────────────
-- svc_gateway and svc_admin are referenced by the REVOKE block (svc_gateway)
-- and by migration 001's GRANTs (svc_admin), but NEITHER is in init.sql's
-- $roles$ list — creating them here keeps the file executable end-to-end.
-- Mirror init.sql's guarded CREATE style (init.sql lines ~50-55), but as
-- NOLOGIN: the gateway never connects to Postgres directly (it proxies
-- through services) and svc_admin exists only as a grant target for
-- cross-tenant admin reads via the app.bypass_tenant GUC.

DO $svc_roles$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'svc_gateway') THEN
    CREATE ROLE svc_gateway NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'svc_admin') THEN
    CREATE ROLE svc_admin NOLOGIN;
  END IF;
  GRANT USAGE ON SCHEMA public TO svc_admin;
END $svc_roles$;

-- svc_admin: SELECT on the tables migration 001 grants it to (migration
-- 001 lines ~100 / ~153 / ~179 / ~199). Migration 001's GRANTs are moved
-- here so the enforcement layer owns grants and the migration owns DDL.
-- Mirrors 001's discovery loops exactly: every public table with a
-- tenant_id column (UUID / TEXT / VARCHAR), the five legacy TEXT-tenant_id
-- tables, and the two root_tenant_id auth tables.

DO $svc_admin_grants$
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
      AND (c.data_type = 'uuid' OR c.data_type = 'text' OR c.data_type = 'character varying')
    ORDER BY t.table_name
  LOOP
    EXECUTE format('GRANT SELECT ON TABLE %I TO svc_admin;', tbl);
  END LOOP;

  FOREACH tbl IN ARRAY ARRAY['files_attachments','files_documents','files_document_versions',
                             'files_file_versions',
                             'files_document_permissions','account_health_history',
                             'auth_tenant_branches','auth_tenant_branch_users']::TEXT[]
  LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('GRANT SELECT ON TABLE %I TO svc_admin;', tbl);
    END IF;
  END LOOP;
END $svc_admin_grants$;

-- ── 1. REVOKE blanket grants from ALL service roles ──────────────────────────
-- Removes the broad GRANT ALL ON ALL TABLES applied in init.sql's $roles$ and
-- $regrant$ blocks.  Also revokes default privileges so future tables created
-- in public schema do NOT inherit broad access.

DO $revoke$
DECLARE
  roles TEXT[] := ARRAY[
    'svc_auth','svc_user','svc_lead','svc_presales','svc_vendor','svc_quotation',
    'svc_project','svc_ticket','svc_knowledge','svc_collab','svc_notification',
    'svc_workflow','svc_file','svc_reports','svc_finance','svc_hr','svc_procurement',
    'svc_mrp','svc_crm','svc_marketing','svc_commerce','svc_catalog','svc_developer',
    'svc_integration','svc_compliance','svc_config','svc_launcher','svc_service',
    'svc_copilot','svc_people','svc_sales','svc_operations','svc_platform',
    'svc_gateway'
  ];
  r TEXT;
BEGIN
  FOREACH r IN ARRAY roles LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM %I', r);
    EXECUTE format('REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
  END LOOP;
END $revoke$;

-- =============================================================================
-- svc_auth (auth-service-go)
-- Owns: auth_*, audit_*, billing_* tables
-- =============================================================================
DO $svc_auth$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_catalog.pg_tables
    WHERE schemaname = 'public'
      AND (tablename LIKE 'auth\_%' OR tablename LIKE 'audit\_%' OR tablename LIKE 'billing\_%')
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO svc_auth', tbl);
  END LOOP;
END $svc_auth$;

-- svc_auth shared-table grants (auth-service-go):
--   platform_events  — auth-service-go INSERTS events (events.go:38) and
--                      reads them back for audit trails (was SELECT-only
--                      here; CRUD matches the writer).
--   user_profiles    — written by the auth-service-go provisioner
--                      (internal/tenant/provisioner.go:137), createUser
--                      (auth.go:291/455), invites (invites.go:248) and SSO
--                      (sso.go:602). svc_people already covers user\_% via
--                      its own pattern — svc_auth gets the same CRUD.
--   tickets          — auth-service-go creates PIN-reset tickets
--                      (internal/handlers/auth.go:1088). INSERT/UPDATE only:
--                      reads flow through ticket-service APIs, and tickets
--                      are never deleted (status transitions instead).
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_events TO svc_auth;
GRANT SELECT ON auth_audit_logs TO svc_auth;
GRANT SELECT, INSERT, UPDATE, DELETE ON user_profiles TO svc_auth;
GRANT INSERT, UPDATE ON tickets TO svc_auth;

-- =============================================================================
-- svc_sales (sales-svc)
-- Owns: leads, opportunities, crm_*, catalog_*, quotations, quote_*,
--        vendors, vendor_*, commerce_*, marketing_*, presales_*
-- =============================================================================
DO $svc_sales$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_catalog.pg_tables
    WHERE schemaname = 'public'
      AND (
        tablename IN ('leads','opportunities','quotations','user_profiles')
        OR tablename LIKE 'lead\_%'
        OR tablename LIKE 'opportunity\_%'
        OR tablename LIKE 'deal\_%'
        OR tablename LIKE 'sales\_%'
        OR tablename LIKE 'crm\_%'
        OR tablename LIKE 'catalog\_%'
        OR tablename LIKE 'quote\_%'
        OR tablename LIKE 'quotation\_%'
        OR tablename LIKE 'vendor\_%'
        OR tablename LIKE 'vendors'
        OR tablename LIKE 'commerce\_%'
        OR tablename LIKE 'marketing\_%'
        OR tablename LIKE 'presales\_%'
        OR tablename LIKE 'tax\_rates'
        OR tablename LIKE 'cpq\_%'
        OR tablename LIKE 'account\_%'
      )
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO svc_sales', tbl);
  END LOOP;
END $svc_sales$;

-- =============================================================================
-- svc_operations (operations-svc)
-- Owns: projects, project_*, tickets, ticket_*, workflows, workflow_*, mrp_*
-- =============================================================================
DO $svc_operations$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_catalog.pg_tables
    WHERE schemaname = 'public'
      AND (
        tablename IN ('projects','tickets','user_profiles')
        OR tablename LIKE 'project\_%'
        OR tablename LIKE 'ticket\_%'
        OR tablename LIKE 'workflow\_%'
        OR tablename LIKE 'mrp\_%'
      )
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO svc_operations', tbl);
  END LOOP;
END $svc_operations$;

-- =============================================================================
-- svc_finance (finance-svc)
-- Owns: finance_*, procurement_*, inventory_*, budget_*, fixed_asset_*
-- =============================================================================
DO $svc_finance$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_catalog.pg_tables
    WHERE schemaname = 'public'
      AND (
        tablename LIKE 'finance\_%'
        OR tablename LIKE 'procurement\_%'
        OR tablename LIKE 'budget\_%'
        OR tablename LIKE 'fixed\_asset\_%'
        OR tablename LIKE 'inventory\_%'
      )
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO svc_finance', tbl);
  END LOOP;
END $svc_finance$;

-- =============================================================================
-- svc_people (people-svc)
-- Owns: hr_*, payroll_*, employees, recruitment_*, performance_*,
--        collab_*, notifications, notification_*
-- =============================================================================
DO $svc_people$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_catalog.pg_tables
    WHERE schemaname = 'public'
      AND (
        tablename LIKE 'hr\_%'
        OR tablename LIKE 'payroll\_%'
        OR tablename LIKE 'recruitment\_%'
        OR tablename LIKE 'performance\_%'
        OR tablename LIKE 'collab\_%'
        OR tablename LIKE 'notification\_%'
        OR tablename LIKE 'user\_%'
        OR tablename LIKE 'business\_graph\_%'
        OR tablename IN ('employees','notifications')
      )
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO svc_people', tbl);
  END LOOP;
END $svc_people$;

-- =============================================================================
-- svc_platform (platform-svc)
-- Owns: knowledge_*, reports_*, file_*, files_*, developer_*, config_*,
--        copilot_*, jobs, job_*, compliance_*, integration_*, bi_* (BI engine)
-- =============================================================================
DO $svc_platform$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_catalog.pg_tables
    WHERE schemaname = 'public'
      AND (
        tablename LIKE 'knowledge\_%'
        OR tablename LIKE 'reports\_%'
        OR tablename LIKE 'file\_%'
        OR tablename LIKE 'files\_%'
        OR tablename LIKE 'developer\_%'
        OR tablename LIKE 'config\_%'
        OR tablename LIKE 'copilot\_%'
        OR tablename LIKE 'job\_%'
        OR tablename LIKE 'compliance\_%'
        OR tablename LIKE 'integration\_%'
        OR tablename LIKE 'kpi\_%'
        OR tablename LIKE 'bi\_%'
        OR tablename LIKE 'object\_%'
        OR tablename LIKE 'relationship\_%'
        OR tablename LIKE 'platform\_%'
        OR tablename LIKE 'scheduled\_%'
        OR tablename IN ('jobs','platform_events','kafka_processed_events','kafka_dlq')
        OR tablename IN ('tenant_registry','tenant_branches','tenant_features','tenant_invitations','provisioning_events')
      )
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO svc_platform', tbl);
  END LOOP;
END $svc_platform$;

-- Entity tables the files module validates against (tenant-scoped existence
-- checks on upload/list). Read-only — mirrors migration 046.
GRANT SELECT ON tickets, presales_requests, projects, knowledge_articles,
  auth_users, crm_accounts, crm_contacts, opportunities, leads, quotations
  TO svc_platform;

-- =============================================================================
-- svc_reports (reports-service)
-- Own tables: reports_*, kpi_* (read-only)
-- Cross-service read: leads, opportunities, tickets, quotations, projects
-- =============================================================================
DO $svc_reports_own$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_catalog.pg_tables
    WHERE schemaname = 'public'
      AND (tablename LIKE 'reports\_%' OR tablename LIKE 'kpi\_%')
  LOOP
    EXECUTE format('GRANT SELECT ON %I TO svc_reports', tbl);
  END LOOP;
END $svc_reports_own$;

GRANT SELECT ON leads         TO svc_reports;
GRANT SELECT ON opportunities TO svc_reports;
GRANT SELECT ON tickets       TO svc_reports;
GRANT SELECT ON quotations    TO svc_reports;
GRANT SELECT ON projects      TO svc_reports;

-- =============================================================================
-- svc_launcher (launcher-service)
-- Owns: launcher_*, business_packs, tenant_applied_packs
-- =============================================================================
DO $svc_launcher$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_catalog.pg_tables
    WHERE schemaname = 'public'
      AND (tablename LIKE 'launcher\_%'
           OR tablename IN ('business_packs','tenant_applied_packs'))
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO svc_launcher', tbl);
  END LOOP;
END $svc_launcher$;

-- =============================================================================
-- svc_service (service-service)
-- Owns: service_equipment, service_orders, service_maintenance_schedules,
--        service_technician_assignments, service_dispatch_events
-- (field_*, dispatch_*, technician_*, equipment_*, maintenance_*)
-- =============================================================================
DO $svc_service$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_catalog.pg_tables
    WHERE schemaname = 'public'
      AND (tablename LIKE 'service\_%' OR tablename LIKE 'field\_%'
           OR tablename LIKE 'dispatch\_%' OR tablename LIKE 'technician\_%'
           OR tablename LIKE 'equipment\_%' OR tablename LIKE 'maintenance\_%')
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO svc_service', tbl);
  END LOOP;
END $svc_service$;

-- =============================================================================
-- Cross-service shared tables
-- Tables written by multiple services or matching no single ownership
-- pattern above. Grants are idempotent and guarded with to_regclass where
-- the table may not exist yet (migrations/002 tables are created by the
-- migration runner AFTER boot — re-run this file once migrations are
-- applied, or the grants simply take effect on the next boot).
-- =============================================================================

-- recycle_bin — RecycleBinService (services/shared/src/lifecycle/
-- RecycleBinService.ts) snapshots soft-deleted rows from every service
-- (softDelete INSERT + restore SELECT/UPDATE via the same pool). Verified
-- callers: sales-svc (leads/quotations/presales/accounts), project-service,
-- ticket-service, platform-svc (lifecycle + dynamic-objects) plus the shared
-- Repository used by all services. Granting CRUD to every service role that
-- writes or restores snapshots:
DO $svc_recycle_bin$
DECLARE
  r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['svc_sales','svc_operations','svc_finance','svc_people',
                           'svc_platform','svc_launcher','svc_service','svc_auth']::TEXT[]
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON recycle_bin TO %I', r);
  END LOOP;
END $svc_recycle_bin$;

-- Branch tables (migrations/002_branch_sharing.sql) — written by
-- auth-service-go (branch access middleware + department management).
-- They match no existing grant pattern (branch\_% fits none of the loops),
-- so grant explicitly. to_regclass guard: these tables only exist after
-- migration 002 has been applied.
DO $svc_auth_branch$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['branch_resource_sharing','branch_departments',
                             'branch_department_members']::TEXT[]
  LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO svc_auth', tbl);
    END IF;
  END LOOP;
END $svc_auth_branch$;

-- kafka_processed_events — idempotency marker for Kafka consumers
-- (services/shared/src/kafkaIdempotency.ts). Every service that runs
-- consumers SELECTs and INSERTS it: sales-svc (kafka/consumer.ts:37-48),
-- finance-svc (payroll/invoices consumers), people-svc, mrp-svc,
-- procurement-svc, commerce-svc, hr-service, platform-svc (plus kafka_dlq
-- writes). Grant CRUD to every consumer-bearing service role:
DO $svc_kafka$
DECLARE
  r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['svc_sales','svc_operations','svc_finance','svc_people',
                           'svc_platform','svc_launcher','svc_service']::TEXT[]
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON kafka_processed_events TO %I', r);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON kafka_dlq TO %I', r);
  END LOOP;
END $svc_kafka$;

-- platform_events — explicit CRUD for svc_platform (already covered by the
-- svc_platform pattern loop above; kept explicit so the intent is visible
-- next to the svc_auth CRUD grant).
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_events TO svc_platform;

-- =============================================================================
-- Email capability (CRM email signatures / message store / tracking events)
-- svc_sales owns email_signatures + email_messages (CRUD via /api/crm/emails)
-- and reads email_tracking_events (GET /api/crm/emails/:id/tracking).
-- svc_people writes email_tracking_events (open/click endpoints) and reads
-- email_messages to resolve the tenant for a tracking_id.
-- =============================================================================
DO $svc_email$
DECLARE
  r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['svc_sales','svc_people']::TEXT[]
  LOOP
    IF to_regclass('public.email_signatures') IS NOT NULL THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON email_signatures TO %I', r);
    END IF;
    IF to_regclass('public.email_messages') IS NOT NULL THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON email_messages TO %I', r);
    END IF;
    IF to_regclass('public.email_tracking_events') IS NOT NULL THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON email_tracking_events TO %I', r);
    END IF;
  END LOOP;
END $svc_email$;

GRANT SELECT ON auth_users TO svc_platform;
GRANT SELECT ON auth_users TO svc_people;
GRANT SELECT ON auth_tenant_branch_users TO svc_people;
GRANT SELECT ON auth_tenants TO svc_operations;
GRANT SELECT, UPDATE ON auth_tenants TO svc_platform;

-- sales-svc shared tables — used by sales-svc but match no svc_sales pattern
-- loop (files_% and relationship_% belong to svc_platform, config_% belongs to
-- svc_platform): attachment counts and lists (360/summary, lead attachments),
-- relationship cleanup on opportunity/account delete, object-relationship edge
-- maintenance on account merge and lead conversion, and custom-field value
-- repointing on account/contact merge. Mirrors migrations 038 + 041.
DO $svc_sales_shared$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['relationship_definitions','object_relationships','files_attachments','config_custom_field_values']::TEXT[]
  LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO svc_sales', tbl);
    END IF;
  END LOOP;
END $svc_sales_shared$;

-- =============================================================================
-- svc_gateway (api-gateway)
-- No direct table access needed (gateway_request_logs, gateway_rate_limit_overrides
-- are written by the gateway itself via internal API calls to platform-svc).
-- =============================================================================
-- Intentionally no grants for svc_gateway.

-- =============================================================================
-- 3. GRANT USAGE ON SEQUENCES per service
-- =============================================================================
DO $seq_auth$
DECLARE
  seq TEXT;
BEGIN
  FOR seq IN
    SELECT sequence_name FROM information_schema.sequences
    WHERE sequence_schema = 'public'
      AND (sequence_name LIKE 'auth\_%' OR sequence_name LIKE 'audit\_%' OR sequence_name LIKE 'billing\_%')
  LOOP
    EXECUTE format('GRANT USAGE, SELECT ON %I TO svc_auth', seq);
  END LOOP;
END $seq_auth$;

DO $seq_sales$
DECLARE
  seq TEXT;
BEGIN
  FOR seq IN
    SELECT sequence_name FROM information_schema.sequences
    WHERE sequence_schema = 'public'
      AND (sequence_name LIKE 'lead\_%' OR sequence_name LIKE 'crm\_%'
           OR sequence_name LIKE 'catalog\_%' OR sequence_name LIKE 'quote\_%'
           OR sequence_name LIKE 'vendor\_%' OR sequence_name LIKE 'commerce\_%'
           OR sequence_name LIKE 'marketing\_%' OR sequence_name LIKE 'presales\_%'
           OR sequence_name LIKE 'cpq\_%' OR sequence_name LIKE 'tax\_%'
           OR sequence_name LIKE 'account\_%'
           OR sequence_name IN ('leads','opportunities','quotations') OR sequence_name LIKE 'opportunity\_%' OR sequence_name LIKE 'deal\_%')
  LOOP
    EXECUTE format('GRANT USAGE, SELECT ON %I TO svc_sales', seq);
  END LOOP;
END $seq_sales$;

DO $seq_ops$
DECLARE
  seq TEXT;
BEGIN
  FOR seq IN
    SELECT sequence_name FROM information_schema.sequences
    WHERE sequence_schema = 'public'
      AND (sequence_name LIKE 'project\_%' OR sequence_name LIKE 'ticket\_%'
           OR sequence_name LIKE 'workflow\_%' OR sequence_name LIKE 'mrp\_%')
  LOOP
    EXECUTE format('GRANT USAGE, SELECT ON %I TO svc_operations', seq);
  END LOOP;
END $seq_ops$;

DO $seq_finance$
DECLARE
  seq TEXT;
BEGIN
  FOR seq IN
    SELECT sequence_name FROM information_schema.sequences
    WHERE sequence_schema = 'public'
      AND (sequence_name LIKE 'finance\_%' OR sequence_name LIKE 'procurement\_%'
           OR sequence_name LIKE 'budget\_%' OR sequence_name LIKE 'fixed\_asset\_%'
           OR sequence_name LIKE 'inventory\_%')
  LOOP
    EXECUTE format('GRANT USAGE, SELECT ON %I TO svc_finance', seq);
  END LOOP;
END $seq_finance$;

DO $seq_people$
DECLARE
  seq TEXT;
BEGIN
  FOR seq IN
    SELECT sequence_name FROM information_schema.sequences
    WHERE sequence_schema = 'public'
      AND (sequence_name LIKE 'hr\_%' OR sequence_name LIKE 'payroll\_%'
           OR sequence_name LIKE 'recruitment\_%' OR sequence_name LIKE 'performance\_%'
           OR sequence_name LIKE 'collab\_%' OR sequence_name LIKE 'notification\_%'
           OR sequence_name LIKE 'user\_%')
  LOOP
    EXECUTE format('GRANT USAGE, SELECT ON %I TO svc_people', seq);
  END LOOP;
END $seq_people$;

DO $seq_platform$
DECLARE
  seq TEXT;
BEGIN
  FOR seq IN
    SELECT sequence_name FROM information_schema.sequences
    WHERE sequence_schema = 'public'
      AND (sequence_name LIKE 'knowledge\_%' OR sequence_name LIKE 'reports\_%'
           OR sequence_name LIKE 'file\_%' OR sequence_name LIKE 'files\_%'
           OR sequence_name LIKE 'developer\_%' OR sequence_name LIKE 'config\_%'
           OR sequence_name LIKE 'copilot\_%' OR sequence_name LIKE 'job\_%'
           OR sequence_name LIKE 'compliance\_%' OR sequence_name LIKE 'integration\_%'
           OR sequence_name LIKE 'kpi\_%' OR sequence_name LIKE 'kafka\_%')
  LOOP
    EXECUTE format('GRANT USAGE, SELECT ON %I TO svc_platform', seq);
  END LOOP;
END $seq_platform$;

-- platform_events.sequence_number is BIGSERIAL — writers that omit it in
-- INSERT (auth-service-go events.go:38, platform-svc) need USAGE on the
-- backing sequence. Its name matches no pattern above, so grant explicitly
-- to both writers.
GRANT USAGE, SELECT ON SEQUENCE platform_events_sequence_number_seq TO svc_auth, svc_platform;

-- =============================================================================
-- 4. ALTER DEFAULT PRIVILEGES for future tables
-- Each service's default privileges for tables it will create in the future.
-- =============================================================================
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO svc_auth;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO svc_sales;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO svc_operations;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO svc_finance;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO svc_people;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO svc_platform;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO svc_launcher;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO svc_service;

-- svc_reports gets default SELECT for own reports_* + kpi_* tables
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO svc_reports;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO svc_auth;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO svc_sales;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO svc_operations;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO svc_finance;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO svc_people;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO svc_platform;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO svc_launcher;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO svc_service;
