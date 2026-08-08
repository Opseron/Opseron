-- Migration: Refresh-token session hardening (P1)
--
-- Adds:
--   * last_used_at             — idle-session timeout enforcement
--   * device_name, ip_address  — real device info for GET /sessions
--   * impersonation_original_hash / impersonation_original_expires
--                             — restore the original user's session when an
--                               impersonation session is stopped

ALTER TABLE auth_refresh_tokens
  ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS device_name  TEXT,
  ADD COLUMN IF NOT EXISTS ip_address   TEXT,
  ADD COLUMN IF NOT EXISTS impersonation_original_hash    TEXT,
  ADD COLUMN IF NOT EXISTS impersonation_original_expires TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_last_used
  ON auth_refresh_tokens (user_id, last_used_at DESC);

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS idx_refresh_tokens_last_used;

ALTER TABLE auth_refresh_tokens
  DROP COLUMN IF EXISTS impersonation_original_expires,
  DROP COLUMN IF EXISTS impersonation_original_hash,
  DROP COLUMN IF EXISTS ip_address,
  DROP COLUMN IF EXISTS device_name,
  DROP COLUMN IF EXISTS last_used_at;
