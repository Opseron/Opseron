-- =============================================================================
-- Migration 021: File version history (entity attachments)
--
--  1. files_attachments.latest_version — pointer to the current version number
--     so entity attachment rows keep pointing at the LATEST version while older
--     object revisions live in files_file_versions.
--  2. files_file_versions — immutable per-file object revisions: version_number
--     (1-based, unique per file), object_key (storage), size_bytes,
--     content_type, sha256 checksum (populated on server-side uploads), and
--     jsonb metadata. status mirrors files_document_versions ('pending' until
--     confirmed) so presigned-upload flows keep idempotent confirm semantics.
--
-- Mirrors the files sections of docker/postgres/init.sql.
--
-- Owner:    Agent — CRM file preview + version history
-- Purpose:  File version history persistence (canonical parity).
-- Rollback: node scripts/apply-db-migrations.mjs --down 021
--
-- Idempotency: every statement is IF NOT EXISTS guarded so this file is safe
-- on DBs that already booted from init.sql (fresh DBs get the DDL there).
-- =============================================================================

-- ── 1. files_attachments.latest_version ──────────────────────────────────────
ALTER TABLE files_attachments
  ADD COLUMN IF NOT EXISTS latest_version INTEGER NOT NULL DEFAULT 1;

-- ── 2. files_file_versions ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS files_file_versions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      TEXT NOT NULL,
  file_id        UUID NOT NULL REFERENCES files_attachments(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  object_key     TEXT NOT NULL,
  size_bytes     INTEGER NOT NULL,
  content_type   TEXT NOT NULL,
  checksum       TEXT,
  uploaded_by    TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending',
  confirmed_at   TIMESTAMPTZ,
  metadata       JSONB,
  created_at     TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS files_file_versions_file_version_uniq ON files_file_versions(file_id, version_number);
CREATE INDEX IF NOT EXISTS files_file_versions_file_idx ON files_file_versions(file_id);
CREATE INDEX IF NOT EXISTS files_file_versions_tenant_idx ON files_file_versions(tenant_id);

-- ── DOWN ─────────────────────────────────────────────────────────────────────

-- DROP TABLE IF EXISTS files_file_versions;
-- ALTER TABLE files_attachments DROP COLUMN IF EXISTS latest_version;
