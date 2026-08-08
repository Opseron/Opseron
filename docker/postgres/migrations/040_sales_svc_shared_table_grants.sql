-- =============================================================================
-- Migration 040: svc_sales shared-table grant gap (relationship + attachment).
--
-- Root cause (production):
--   sales-svc connects as svc_sales (src/db.ts picks SALES_DATABASE_URL first).
--   After per-service-grants.sql's REVOKE block superseded init.sql's blanket
--   grants, svc_sales was left with zero privileges on tables that match no
--   svc_sales pattern (`crm\_%`, `lead\_%`, ...):
--     - relationship_definitions — read in account/opportunity delete cleanup
--       (crm/accounts.ts:36, leads.ts cleanupEntityRelationships).
--     - object_relationships    — inserted/deleted on account merge, lead
--       conversion and delete cleanup (crm/accounts.ts:54, crm/internal.ts:65,
--       leads.ts:3011).
--     - files_attachments       — documentsCount in GET /360/summary
--       (crm/accounts.ts:563), lead attachment lists (leads.ts:2569),
--       account-merge link repointing (crm/accounts.ts:325, crm/contacts.ts:203).
--   These tables match svc_platform's `relationship\_%` / `files\_%` patterns
--   (granted in 037 / per-service-grants.sql) but no svc_sales pattern, so the
--   live endpoints failed with SQLSTATE 42501 `permission denied for table`.
--
-- This migration grants CRUD to svc_sales (idempotent, mirrors per-service-
-- grants.sql additions).
--
-- Owner:    Platform — production recovery (consolidated services)
-- Purpose:  Restore least-privilege grants for svc_sales shared tables.
-- Rollback: node scripts/apply-db-migrations.mjs --down 040
-- =============================================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON relationship_definitions TO svc_sales;
GRANT SELECT, INSERT, UPDATE, DELETE ON object_relationships    TO svc_sales;
GRANT SELECT, INSERT, UPDATE, DELETE ON files_attachments       TO svc_sales;

-- =============================================================================
-- DOWN
-- =============================================================================
-- REVOKE ALL PRIVILEGES ON files_attachments       FROM svc_sales;
-- REVOKE ALL PRIVILEGES ON object_relationships    FROM svc_sales;
-- REVOKE ALL PRIVILEGES ON relationship_definitions FROM svc_sales;
