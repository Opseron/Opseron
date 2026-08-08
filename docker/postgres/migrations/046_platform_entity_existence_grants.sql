-- =============================================================================
-- Migration 046: Grant svc_platform SELECT on entity tables used by the
--                file upload/list existence checks.
--
-- Root cause:
--   POST /api/files/upload + GET /api/files run a tenant-scoped existence
--   check (`SELECT 1 FROM <entity_table> WHERE id=$1 AND tenant_id=$2`) for
--   tickets/presales/projects/knowledge_articles/auth_users/crm_accounts/
--   crm_contacts/opportunities/leads/quotations. svc_platform had no SELECT
--   on any of them (owned by other service roles) -> SQLSTATE 42501
--   "permission denied for table leads" -> HTTP 500 "Upload to storage failed".
--
-- Read-only grant: the check is parameterized, tenant-scoped, and used for
-- validation only. Mirrors the per-service-grants.sql `$svc_platform$` block.
--
-- Owner:    Platform — lead detail file attachments
-- Purpose:  Fix file uploads (files are stored under files_attachments,
--           which svc_platform owns; only the existence check failed).
-- Rollback: node scripts/apply-db-migrations.mjs --down 046
-- =============================================================================

GRANT SELECT ON tickets, presales_requests, projects, knowledge_articles,
  auth_users, crm_accounts, crm_contacts, opportunities, leads, quotations
  TO svc_platform;

-- =============================================================================
-- DOWN
-- =============================================================================
-- REVOKE SELECT ON tickets, presales_requests, projects, knowledge_articles,
--   auth_users, crm_accounts, crm_contacts, opportunities, leads, quotations
--   FROM svc_platform;
