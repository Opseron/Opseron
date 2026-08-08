-- =============================================================================
-- Migration 045: Grant svc_sales SELECT on user_profiles (rep name join).
--
-- Root cause:
--   GET /leads/metrics/rep-performance built rep display names with
--   `repId.slice(0, 8)` ("00000000"), because the only real source of rep
--   names is user_profiles, and svc_sales had no privileges on it (the
--   per-service-grants.sql svc_sales pattern covers leads/crm/commerce/etc.,
--   not user_profiles) -> the name join would have been SQLSTATE 42501.
--
--   Mirrors migration 042 (same grant for svc_operations).
--
-- Idempotent; mirrors the per-service-grants.sql `$svc_sales$` addition.
--
-- Owner:    Platform — dashboard widget recovery
-- Purpose:  Rep Quota Attainment shows real names instead of "00000000".
-- Rollback: node scripts/apply-db-migrations.mjs --down 045
-- =============================================================================

GRANT SELECT ON user_profiles TO svc_sales;

-- =============================================================================
-- DOWN
-- =============================================================================
-- REVOKE SELECT ON user_profiles FROM svc_sales;
