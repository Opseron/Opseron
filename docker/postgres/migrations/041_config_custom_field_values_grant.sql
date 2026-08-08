-- =============================================================================
-- Migration 041: svc_sales grant on config_custom_field_values (merge repoint).
--
-- Root cause (production):
--   Account/contact merge calls repointEntityLinks() against
--   config_custom_field_values (crm/accounts.ts:326, crm/contacts.ts:204) to
--   point custom-field values at the surviving record. The table matches
--   svc_platform's `config\_%` grant pattern but NO svc_sales pattern, so after
--   per-service-grants.sql's REVOKE block svc_sales had zero privileges there
--   (every other svc_* role except svc_sales was granted it) and any merge hit
--   SQLSTATE 42501 `permission denied for table config_custom_field_values`.
--
-- Idempotent; mirrors the per-service-grants.sql `$svc_sales_shared$` addition.
--
-- Owner:    Platform — production recovery (consolidated services)
-- Purpose:  Restore least-privilege grants for svc_sales custom-field repoint.
-- Rollback: node scripts/apply-db-migrations.mjs --down 041
-- =============================================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON config_custom_field_values TO svc_sales;

-- =============================================================================
-- DOWN
-- =============================================================================
-- REVOKE ALL PRIVILEGES ON config_custom_field_values FROM svc_sales;
