-- =============================================================================
-- Migration 037: consolidated-service least-privilege grant gaps.
--
-- Root cause (production):
--   per-service-grants.sql (ADR-002) re-grants each consolidated role CRUD only
--   on tables matched by its `tablename LIKE 'prefix\_%'` loops. Several tables
--   the 5 consolidated services must access match no pattern and received zero
--   grants after the REVOKE block superseded init.sql's blanket grants:
--     - `notifications`     has no underscore after `notification`, so
--                           svc_people's `notification\_%` missed it.
--     - `quotation_versions`/`sales_forecasts` are used by sales-svc but no
--       svc_sales pattern matched them.
--     - `object_relationships`/`relationship_definitions`/`platform_import_jobs`/
--       `scheduled_jobs` are used by platform-svc but no svc_platform pattern
--       matched them.
--     - `business_graph_edges` is used by people-svc (collab graph) but no
--       svc_people pattern matched it.
--   Additionally, cross-service reads of auth_* tables and the shared
--   `kafka_dlq` consumer/DLQ table were ungranted for several roles.
--
-- This migration adds the missing GRANTs (idempotent — re-running against a DB
-- that already has per-service-grants.sql applied is harmless). It mirrors the
-- grants now added to docker/postgres/per-service-grants.sql.
--
-- Owner:    Platform — production recovery (consolidated services)
-- Purpose:  Restore least-privilege grants for the 5 consolidated roles.
-- Rollback: node scripts/apply-db-migrations.mjs --down 037
-- =============================================================================

-- ── svc_sales ────────────────────────────────────────────────────────────────
GRANT SELECT, INSERT, UPDATE, DELETE ON quotation_versions TO svc_sales;
GRANT SELECT, INSERT, UPDATE, DELETE ON sales_forecasts   TO svc_sales;
GRANT SELECT, INSERT, UPDATE, DELETE ON kafka_dlq         TO svc_sales;

-- ── svc_operations ───────────────────────────────────────────────────────────
GRANT SELECT, INSERT, UPDATE, DELETE ON kafka_dlq    TO svc_operations;
GRANT SELECT                     ON auth_tenants   TO svc_operations;

-- ── svc_finance ──────────────────────────────────────────────────────────────
GRANT SELECT, INSERT, UPDATE, DELETE ON kafka_dlq TO svc_finance;

-- ── svc_people ───────────────────────────────────────────────────────────────
GRANT SELECT, INSERT, UPDATE, DELETE ON notifications            TO svc_people;
GRANT SELECT, INSERT, UPDATE, DELETE ON business_graph_edges     TO svc_people;
GRANT SELECT, UPDATE                ON auth_users                TO svc_people;
GRANT SELECT                     ON auth_tenant_branch_users   TO svc_people;
GRANT SELECT, INSERT, UPDATE, DELETE ON kafka_dlq                TO svc_people;

-- ── svc_platform ─────────────────────────────────────────────────────────────
GRANT SELECT, INSERT, UPDATE, DELETE ON object_relationships   TO svc_platform;
GRANT SELECT, INSERT, UPDATE, DELETE ON relationship_definitions TO svc_platform;
GRANT SELECT, INSERT, UPDATE, DELETE ON platform_import_jobs   TO svc_platform;
GRANT SELECT, INSERT, UPDATE, DELETE ON scheduled_jobs         TO svc_platform;
GRANT SELECT                     ON auth_users                TO svc_platform;
GRANT SELECT, UPDATE               ON auth_tenants             TO svc_platform;

-- =============================================================================
-- DOWN
-- =============================================================================
-- REVOKE ALL PRIVILEGES ON auth_tenants FROM svc_platform;
-- REVOKE ALL PRIVILEGES ON auth_users FROM svc_platform;
-- REVOKE ALL PRIVILEGES ON scheduled_jobs FROM svc_platform;
-- REVOKE ALL PRIVILEGES ON platform_import_jobs FROM svc_platform;
-- REVOKE ALL PRIVILEGES ON relationship_definitions FROM svc_platform;
-- REVOKE ALL PRIVILEGES ON object_relationships FROM svc_platform;
-- REVOKE ALL PRIVILEGES ON kafka_dlq FROM svc_platform;
-- REVOKE ALL PRIVILEGES ON kafka_dlq FROM svc_people;
-- REVOKE ALL PRIVILEGES ON kafka_dlq FROM svc_finance;
-- REVOKE ALL PRIVILEGES ON kafka_dlq FROM svc_operations;
-- REVOKE ALL PRIVILEGES ON kafka_dlq FROM svc_sales;
-- REVOKE ALL PRIVILEGES ON auth_tenant_branch_users FROM svc_people;
-- REVOKE ALL PRIVILEGES ON auth_users FROM svc_people;
-- REVOKE ALL PRIVILEGES ON business_graph_edges FROM svc_people;
-- REVOKE ALL PRIVILEGES ON notifications FROM svc_people;
-- REVOKE ALL PRIVILEGES ON auth_tenants FROM svc_operations;
-- REVOKE ALL PRIVILEGES ON sales_forecasts FROM svc_sales;
-- REVOKE ALL PRIVILEGES ON quotation_versions FROM svc_sales;