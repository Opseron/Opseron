-- Migration: Password policy — history, expiration, and user column
--
-- Creates auth_password_history table and adds password_changed_at to auth_users.

-- ── password_changed_at column (default NOW() for existing users) ──────────────

ALTER TABLE auth_users
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ── auth_password_history table ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS auth_password_history (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID        NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    password_hash TEXT     NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_password_history_user
    ON auth_password_history (user_id, created_at DESC);

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS idx_password_history_user;
DROP TABLE IF EXISTS auth_password_history;
ALTER TABLE auth_users DROP COLUMN IF EXISTS password_changed_at;
