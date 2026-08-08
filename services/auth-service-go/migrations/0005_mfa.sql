-- Migration: TOTP MFA enrollment, recovery codes, challenge tokens, trusted devices

ALTER TABLE auth_users
  ADD COLUMN IF NOT EXISTS mfa_secret          TEXT,
  ADD COLUMN IF NOT EXISTS mfa_enabled         BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS mfa_recovery_used   INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS auth_recovery_codes (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID        NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    code_hash  TEXT        NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recovery_codes_user ON auth_recovery_codes (user_id);

CREATE TABLE IF NOT EXISTS auth_mfa_challenges (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID        NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    tenant_id  UUID        NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
    token_hash TEXT        NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mfa_challenges_hash ON auth_mfa_challenges (token_hash);

CREATE TABLE IF NOT EXISTS auth_trusted_devices (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID        NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    tenant_id  UUID        NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
    token_hash TEXT        NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trusted_devices_hash ON auth_trusted_devices (token_hash);

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS idx_trusted_devices_hash;
DROP INDEX IF EXISTS idx_mfa_challenges_hash;
DROP INDEX IF EXISTS idx_recovery_codes_user;
DROP TABLE IF EXISTS auth_trusted_devices;
DROP TABLE IF EXISTS auth_mfa_challenges;
DROP TABLE IF EXISTS auth_recovery_codes;
ALTER TABLE auth_users DROP COLUMN IF EXISTS mfa_recovery_used;
ALTER TABLE auth_users DROP COLUMN IF EXISTS mfa_enabled;
ALTER TABLE auth_users DROP COLUMN IF EXISTS mfa_secret;
