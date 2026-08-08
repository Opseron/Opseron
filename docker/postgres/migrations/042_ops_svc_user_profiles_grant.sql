-- =============================================================================
-- Migration 042: svc_operations read grant on user_profiles (mrp BOM profiles).
--
-- Root cause:
--   The vendored mrp-service `GET /boms/:id/full` joins user_profiles to
--   resolve assignee names (mrp-service/routes/boms.ts:316, profilesTable).
--   operations-svc previously split its DB role per vendored module
--   (TICKET/PROJECT/WORKFLOW/MRP_DATABASE_URL -> legacy svc_ticket/svc_project/
--   svc_workflow/svc_mrp). Those legacy roles still carried frozen blanket
--   grants in dev, but production (DATABASE_URL only) runs as svc_operations,
--   whose grant patterns (projects, tickets, project_%_, ticket_%_, workflow_%_,
--   mrp_%_) do NOT cover user_profiles -> SQLSTATE 42501 on BOM detail.
--
--   Simultaneously the four vendored db.ts files now resolve
--   OPERATIONS_DATABASE_URL || DATABASE_URL (single consolidated role), so
--   svc_operations is the only role operations-svc ever connects as.
--
-- Idempotent; mirrors the per-service-grants.sql `$svc_operations$` addition.
--
-- Owner:    Platform — consolidated operations-svc role unification
-- Purpose:  Restore least-privilege SELECT for the BOM profile-name join.
-- Rollback: node scripts/apply-db-migrations.mjs --down 042
-- =============================================================================

GRANT SELECT ON user_profiles TO svc_operations;

-- =============================================================================
-- DOWN
-- =============================================================================
-- REVOKE SELECT ON user_profiles FROM svc_operations;
