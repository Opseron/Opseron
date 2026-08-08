-- Migration: Audit legal hold (R08) + archived_at column + idempotency guard table
--
-- 1. auth_audit_legal_hold — tenants/users whose audit rows must NOT be purged by
--    retention, regardless of tier age limits. user_id NULL = tenant-wide hold.
-- 2. auth_audit_logs.archived_at — set when a row has been successfully archived
--    to S3; retention deletes ONLY rows that carry this marker.
-- 3. kafka_processed_events — defensive idempotency guard for the audit consumer
--    (same shape as docker/postgres/init.sql; no-op when that base schema exists).

-- ── archived_at marker ────────────────────────────────────────────────────────

ALTER TABLE auth_audit_logs
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_audit_logs_retention
  ON auth_audit_logs(tenant_id, created_at ASC) WHERE archived_at IS NULL;

-- ── auth_audit_legal_hold ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS auth_audit_legal_hold (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL REFERENCES auth_tenants(id),
  user_id    UUID NULL REFERENCES auth_users(id),
  reason     TEXT NOT NULL,
  enabled    BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One enabled hold per (tenant, user); NULL user_id rows are tenant-wide.
CREATE UNIQUE INDEX IF NOT EXISTS auth_audit_legal_hold_tenant_user_idx
  ON auth_audit_legal_hold(tenant_id, user_id) WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS auth_audit_legal_hold_tenant_wide_idx
  ON auth_audit_legal_hold(tenant_id) WHERE user_id IS NULL;

CREATE INDEX IF NOT EXISTS auth_audit_legal_hold_enabled_idx
  ON auth_audit_legal_hold(tenant_id) WHERE enabled = true;

-- ── kafka_processed_events (defensive, matches init.sql exactly) ──────────────

CREATE TABLE IF NOT EXISTS kafka_processed_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id     TEXT NOT NULL,
  consumer_id  TEXT NOT NULL,
  topic        TEXT,
  partition    INTEGER,
  "offset"     BIGINT,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(event_id, consumer_id)
);

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS auth_audit_legal_hold_enabled_idx;
DROP INDEX IF EXISTS auth_audit_legal_hold_tenant_wide_idx;
DROP INDEX IF EXISTS auth_audit_legal_hold_tenant_user_idx;
DROP TABLE IF EXISTS auth_audit_legal_hold;

DROP INDEX IF EXISTS idx_audit_logs_retention;
ALTER TABLE auth_audit_logs DROP COLUMN IF EXISTS archived_at;
