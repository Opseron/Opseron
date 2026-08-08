-- =============================================================================
-- Migration 008: Auth Security Port (MFA, password history, audit legal hold,
--                 passwordless magic links, refresh-token hardening, audit
--                 immutability, custom roles)
--
-- Ports the auth-service-go security schema into the canonical shared
-- migrations so existing DBs converge on the same schema fresh DBs get from
-- docker/postgres/init.sql (mirrored there under the P1.3 section).
-- Sources (mirrored 1:1, with additive device_fingerprint + client_fingerprint
-- columns the Go repository code requires):
--   services/auth-service-go/migrations/0005_mfa.sql
--   services/auth-service-go/migrations/0010_password_history.sql
--   services/auth-service-go/migrations/0011_legal_hold.sql
--   services/auth-service-go/migrations/0011_passwordless.sql
--   services/auth-service-go/migrations/0012_refresh_tokens.sql
--   services/auth-service-go/migrations/0012_audit_immutability.sql
--   services/auth-service-go/migrations/0013_custom_roles.sql
--
-- Owner:    P1 Security Remediation — shared platform migrations, frozen per
--           enterprise-architecture-freeze.md 2026-07-30
-- Purpose:  Canonical schema parity for auth-service-go security features.
-- Rollback: node scripts/apply-db-migrations.mjs --down 008
--
-- Idempotency: every statement is IF NOT EXISTS / OR REPLACE guarded so this
-- file is safe on DBs where auth-service-go's own migrations already created
-- some (or all) of these objects.
-- =============================================================================

-- ── 1. MFA (auth-service-go 0005_mfa.sql) ───────────────────────────────────
-- TOTP enrollment columns on auth_users + recovery codes, challenge tokens,
-- trusted devices. auth_trusted_devices additionally carries device_fingerprint
-- (internal/repository/mfa.go inserts it; NOT in 0005 as written).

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
CREATE INDEX IF NOT EXISTS idx_mfa_challenges_user ON auth_mfa_challenges (user_id);
CREATE INDEX IF NOT EXISTS idx_mfa_challenges_tenant ON auth_mfa_challenges (tenant_id);

CREATE TABLE IF NOT EXISTS auth_trusted_devices (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id            UUID        NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    tenant_id          UUID        NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
    token_hash         TEXT        NOT NULL,
    device_fingerprint TEXT,
    expires_at         TIMESTAMPTZ NOT NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Cover DBs where auth_trusted_devices was created by the original 0005
-- (which predates the device_fingerprint column the Go repository requires).
ALTER TABLE auth_trusted_devices ADD COLUMN IF NOT EXISTS device_fingerprint TEXT;

CREATE INDEX IF NOT EXISTS idx_trusted_devices_hash ON auth_trusted_devices (token_hash);
CREATE INDEX IF NOT EXISTS idx_trusted_devices_user ON auth_trusted_devices (user_id);
CREATE INDEX IF NOT EXISTS idx_trusted_devices_tenant ON auth_trusted_devices (tenant_id);

-- ── 2. Password history (auth-service-go 0010_password_history.sql) ───────────

ALTER TABLE auth_users
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS auth_password_history (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID        NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    password_hash TEXT     NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_password_history_user
    ON auth_password_history (user_id, created_at DESC);

-- ── 3. Audit legal hold + archival marker (auth-service-go 0011_legal_hold.sql) ──

ALTER TABLE auth_audit_logs
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_audit_logs_retention
  ON auth_audit_logs(tenant_id, created_at ASC) WHERE archived_at IS NULL;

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

-- kafka_processed_events: defensive idempotency guard for the audit consumer
-- (same shape as docker/postgres/init.sql; no-op when that base schema exists).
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

-- ── 4. Passwordless magic links (auth-service-go 0011_passwordless.sql) ───────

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

CREATE INDEX IF NOT EXISTS idx_magic_links_tenant
    ON auth_magic_links (tenant_id);

-- ── 5. Refresh-token session hardening ───────────────────────────────────────
-- auth-service-go 0012_refresh_tokens.sql + the impersonated_by column from
-- migration 004_tenant_features.sql (which init.sql lacks on fresh boot) +
-- client_fingerprint (internal/repository/token.go inserts it on every token
-- creation; absent from the 0012 file as written).

ALTER TABLE auth_refresh_tokens
  ADD COLUMN IF NOT EXISTS client_fingerprint TEXT,
  ADD COLUMN IF NOT EXISTS impersonated_by UUID REFERENCES auth_refresh_tokens(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS device_name  TEXT,
  ADD COLUMN IF NOT EXISTS ip_address   TEXT,
  ADD COLUMN IF NOT EXISTS impersonation_original_hash    TEXT,
  ADD COLUMN IF NOT EXISTS impersonation_original_expires TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_last_used
  ON auth_refresh_tokens (user_id, last_used_at DESC);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_impersonated_by
  ON auth_refresh_tokens (impersonated_by)
  WHERE impersonated_by IS NOT NULL AND revoked_at IS NULL;

-- ── 6. Audit immutability trigger (auth-service-go 0012_audit_immutability.sql) ──
-- BEFORE UPDATE OR DELETE guard on auth_audit_logs; the retention/archival
-- path authorises itself per-transaction via SET LOCAL app.audit_retention='on'.

CREATE OR REPLACE FUNCTION audit_prevent_update_delete()
RETURNS TRIGGER AS $$
DECLARE
  retention_guc TEXT;
BEGIN
  retention_guc := current_setting('app.audit_retention', true);
  IF retention_guc = 'on' THEN
    -- Authorised retention path: mark-archived + purge.
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'auth_audit_logs is append-only: UPDATE is forbidden (set app.audit_retention=on for the retention path)'
      USING ERRCODE = '55000', HINT = 'Use the retention job to archive and purge expired rows.';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'auth_audit_logs is append-only: DELETE is forbidden (set app.audit_retention=on for the retention path)'
      USING ERRCODE = '55000', HINT = 'Use the retention job to archive and purge expired rows.';
  END IF;

  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_immutable ON auth_audit_logs;

CREATE TRIGGER trg_audit_immutable
  BEFORE UPDATE OR DELETE ON auth_audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_prevent_update_delete();

-- ── 7. Custom roles (auth-service-go 0013_custom_roles.sql) ──────────────────
-- Tenant-defined roles with per-module permissions, role inheritance
-- (cycle-guarded at resolution time), and per-user assignments.
-- System roles (validRoles in user.go) must not collide with custom role
-- names — enforced at the API layer.

CREATE TABLE IF NOT EXISTS auth_custom_roles (
    tenant_id   UUID        NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
    role_name   VARCHAR(64) NOT NULL,
    description TEXT,
    created_by  UUID        REFERENCES auth_users(id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, role_name)
);

CREATE TABLE IF NOT EXISTS auth_custom_role_permissions (
    tenant_id  UUID        NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
    role_name  VARCHAR(64) NOT NULL,
    module     VARCHAR(64) NOT NULL,
    can_read   BOOLEAN     NOT NULL DEFAULT false,
    can_write  BOOLEAN     NOT NULL DEFAULT false,
    can_delete BOOLEAN     NOT NULL DEFAULT false,
    can_admin  BOOLEAN     NOT NULL DEFAULT false,
    PRIMARY KEY (tenant_id, role_name, module),
    FOREIGN KEY (tenant_id, role_name)
        REFERENCES auth_custom_roles(tenant_id, role_name) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS auth_custom_role_hierarchy (
    tenant_id     UUID        NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
    role_name     VARCHAR(64) NOT NULL,
    inherits_from VARCHAR(64) NOT NULL,
    PRIMARY KEY (tenant_id, role_name),
    FOREIGN KEY (tenant_id, role_name)
        REFERENCES auth_custom_roles(tenant_id, role_name) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, inherits_from)
        REFERENCES auth_custom_roles(tenant_id, role_name) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS auth_custom_user_roles (
    tenant_id   UUID        NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
    user_id     UUID        NOT NULL REFERENCES auth_users(id)   ON DELETE CASCADE,
    role_name   VARCHAR(64) NOT NULL,
    assigned_by UUID        REFERENCES auth_users(id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, user_id, role_name),
    FOREIGN KEY (tenant_id, role_name)
        REFERENCES auth_custom_roles(tenant_id, role_name) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_custom_role_perms_role
    ON auth_custom_role_permissions (tenant_id, role_name);

CREATE INDEX IF NOT EXISTS idx_custom_user_roles_user
    ON auth_custom_user_roles (tenant_id, user_id);

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS idx_custom_user_roles_user;
DROP INDEX IF EXISTS idx_custom_role_perms_role;
DROP TABLE IF EXISTS auth_custom_user_roles;
DROP TABLE IF EXISTS auth_custom_role_hierarchy;
DROP TABLE IF EXISTS auth_custom_role_permissions;
DROP TABLE IF EXISTS auth_custom_roles;

DROP TRIGGER IF EXISTS trg_audit_immutable ON auth_audit_logs;
DROP FUNCTION IF EXISTS audit_prevent_update_delete();

DROP INDEX IF EXISTS idx_refresh_tokens_impersonated_by;
DROP INDEX IF EXISTS idx_refresh_tokens_last_used;

ALTER TABLE auth_refresh_tokens
  DROP COLUMN IF EXISTS impersonation_original_expires,
  DROP COLUMN IF EXISTS impersonation_original_hash,
  DROP COLUMN IF EXISTS ip_address,
  DROP COLUMN IF EXISTS device_name,
  DROP COLUMN IF EXISTS last_used_at,
  DROP COLUMN IF EXISTS impersonated_by,
  DROP COLUMN IF EXISTS client_fingerprint;

DROP INDEX IF EXISTS idx_magic_links_tenant;
DROP INDEX IF EXISTS idx_magic_links_user;
DROP INDEX IF EXISTS idx_magic_links_hash;
DROP TABLE IF EXISTS auth_magic_links;

-- kafka_processed_events is intentionally NOT dropped: it is the shared
-- cross-service consumer idempotency ledger (bootstrap: init.sql).

DROP INDEX IF EXISTS auth_audit_legal_hold_enabled_idx;
DROP INDEX IF EXISTS auth_audit_legal_hold_tenant_wide_idx;
DROP INDEX IF EXISTS auth_audit_legal_hold_tenant_user_idx;
DROP TABLE IF EXISTS auth_audit_legal_hold;

DROP INDEX IF EXISTS idx_audit_logs_retention;
ALTER TABLE auth_audit_logs DROP COLUMN IF EXISTS archived_at;

DROP INDEX IF EXISTS idx_password_history_user;
DROP TABLE IF EXISTS auth_password_history;
ALTER TABLE auth_users DROP COLUMN IF EXISTS password_changed_at;

DROP INDEX IF EXISTS idx_trusted_devices_tenant;
DROP INDEX IF EXISTS idx_trusted_devices_user;
DROP INDEX IF EXISTS idx_trusted_devices_hash;
DROP TABLE IF EXISTS auth_trusted_devices;

DROP INDEX IF EXISTS idx_mfa_challenges_tenant;
DROP INDEX IF EXISTS idx_mfa_challenges_user;
DROP INDEX IF EXISTS idx_mfa_challenges_hash;
DROP TABLE IF EXISTS auth_mfa_challenges;

DROP INDEX IF EXISTS idx_recovery_codes_user;
DROP TABLE IF EXISTS auth_recovery_codes;

ALTER TABLE auth_users DROP COLUMN IF EXISTS mfa_recovery_used;
ALTER TABLE auth_users DROP COLUMN IF EXISTS mfa_enabled;
ALTER TABLE auth_users DROP COLUMN IF EXISTS mfa_secret;
