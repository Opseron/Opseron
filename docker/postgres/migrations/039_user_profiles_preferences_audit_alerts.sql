-- =============================================================================
-- Migration 039: user_profiles.preferences + audit_alerts
--
-- 1. Adds the `preferences` JSONB column to user_profiles. The drizzle schema
--    (lib/db/src/schema/people.ts) has defined it since the P1 wave, but it
--    was never added by a migration or init.sql — people-svc GET /api/users/me
--    selects `preferences` and 500s with "column \"preferences\" does not exist".
-- 2. Creates the audit_alerts table used by auth-service-go security alerting
--    (INSERT ... pattern \"outside_hours\" fails with "relation \"audit_alerts\"
--    does not exist" on DBs where the Go migration 0009 was never applied).
--
-- Mirrors services/auth-service-go/migrations/0009_audit_schema.sql exactly so
-- migrated DBs converge on the schema fresh DBs get from init.sql.
--
-- Owner:    Platform team — shared platform migrations, frozen per
--           enterprise-architecture-freeze.md 2026-07-30
-- Purpose:  Fix production schema drift (people-svc preferences + auth alerting).
-- Rollback: node scripts/apply-db-migrations.mjs --down 039
-- =============================================================================

-- ── 1. user_profiles.preferences ─────────────────────────────────────────────
-- Matches lib/db/src/schema/people.ts:44 (jsonb, default {}).

ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS preferences JSONB NOT NULL DEFAULT '{}'::jsonb;

-- ── 2. audit_alerts (auth-service-go 0009_audit_schema.sql) ──────────────────
-- Stores security alerts detected by pattern analysis on audit events.

CREATE TABLE IF NOT EXISTS audit_alerts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES auth_tenants(id),
  pattern_name  TEXT NOT NULL,
  severity      TEXT NOT NULL,
  message       TEXT NOT NULL,
  match_count   INTEGER NOT NULL DEFAULT 0,
  window_start  TIMESTAMPTZ NOT NULL,
  window_end    TIMESTAMPTZ NOT NULL,
  sample_ids    JSONB,
  acknowledged  BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_alerts_tenant
  ON audit_alerts(tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_alerts_unacknowledged
  ON audit_alerts(tenant_id) WHERE acknowledged = false;

-- =============================================================================
-- DOWN
-- =============================================================================

ALTER TABLE user_profiles DROP COLUMN IF EXISTS preferences;

DROP INDEX IF EXISTS idx_audit_alerts_unacknowledged;
DROP INDEX IF EXISTS idx_audit_alerts_tenant;
DROP TABLE IF EXISTS audit_alerts;
