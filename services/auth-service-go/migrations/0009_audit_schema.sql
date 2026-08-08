-- Migration: Audit schema alignment with ADR-008 (Merkle, S3, alerting, retention)
--
-- Adds columns missing from the original auth_audit_logs table to match the
-- TypeScript AuditEvent schema, and creates supporting tables for Merkle tree
-- tamper detection, S3 archive indexing, alerting, and retention policies.

-- ── auth_audit_logs additions ─────────────────────────────────────────────────

ALTER TABLE auth_audit_logs
  ADD COLUMN IF NOT EXISTS session_id TEXT,
  ADD COLUMN IF NOT EXISTS version TEXT NOT NULL DEFAULT '1.0',
  ADD COLUMN IF NOT EXISTS severity TEXT NOT NULL DEFAULT 'info',
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'PLATFORM',
  ADD COLUMN IF NOT EXISTS changes JSONB;

CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_created
  ON auth_audit_logs(tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_category
  ON auth_audit_logs(tenant_id, category);

CREATE INDEX IF NOT EXISTS idx_audit_logs_severity
  ON auth_audit_logs(tenant_id, severity);

-- ── audit_merkle_roots ────────────────────────────────────────────────────────
-- Stores Merkle tree root hashes computed over batches of content hashes.

CREATE TABLE IF NOT EXISTS audit_merkle_roots (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id    INTEGER NOT NULL GENERATED ALWAYS AS IDENTITY,
  tenant_id   UUID NOT NULL REFERENCES auth_tenants(id),
  root_hash   TEXT NOT NULL,
  entry_count INTEGER NOT NULL,
  range_start TEXT NOT NULL,
  range_end   TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_merkle_roots_tenant
  ON audit_merkle_roots(tenant_id, created_at DESC);

-- ── audit_alerts ──────────────────────────────────────────────────────────────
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

-- ── audit_log_index ───────────────────────────────────────────────────────────
-- Tracks batches of audit records archived to S3 for retrieval.

CREATE TABLE IF NOT EXISTS audit_log_index (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL REFERENCES auth_tenants(id),
  s3_key      TEXT NOT NULL,
  date_start  TIMESTAMPTZ NOT NULL,
  date_end    TIMESTAMPTZ NOT NULL,
  entry_count INTEGER NOT NULL,
  root_hash   TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_index_tenant
  ON audit_log_index(tenant_id, created_at DESC);

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS idx_audit_log_index_tenant;
DROP TABLE IF EXISTS audit_log_index;

DROP INDEX IF EXISTS idx_audit_alerts_unacknowledged;
DROP INDEX IF EXISTS idx_audit_alerts_tenant;
DROP TABLE IF EXISTS audit_alerts;

DROP INDEX IF EXISTS idx_merkle_roots_tenant;
DROP TABLE IF EXISTS audit_merkle_roots;

DROP INDEX IF EXISTS idx_audit_logs_severity;
DROP INDEX IF EXISTS idx_audit_logs_category;
DROP INDEX IF EXISTS idx_audit_logs_tenant_created;

ALTER TABLE auth_audit_logs DROP COLUMN IF EXISTS changes;
ALTER TABLE auth_audit_logs DROP COLUMN IF EXISTS category;
ALTER TABLE auth_audit_logs DROP COLUMN IF EXISTS severity;
ALTER TABLE auth_audit_logs DROP COLUMN IF EXISTS version;
ALTER TABLE auth_audit_logs DROP COLUMN IF EXISTS session_id;
