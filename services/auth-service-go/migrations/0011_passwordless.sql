-- Migration: Passwordless email magic-link login (P1 R12)
--
-- Creates auth_magic_links. Tokens are stored bcrypt-hashed (token_hash),
-- expire after 15 minutes, and are single-use (used_at).

CREATE TABLE IF NOT EXISTS auth_magic_links (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID        NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
    user_id    UUID        NOT NULL REFERENCES auth_users(id)   ON DELETE CASCADE,
    token_hash TEXT        NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ip         INET,
    user_agent TEXT
);

CREATE INDEX IF NOT EXISTS idx_magic_links_hash
    ON auth_magic_links (token_hash);

CREATE INDEX IF NOT EXISTS idx_magic_links_user
    ON auth_magic_links (user_id, created_at DESC);

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS idx_magic_links_user;
DROP INDEX IF EXISTS idx_magic_links_hash;
DROP TABLE IF EXISTS auth_magic_links;
