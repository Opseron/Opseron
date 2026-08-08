-- Migration: per-user module role overrides
-- Allows assigning a specific role to a user for a given module,
-- overriding their global role for that module's permission checks.

CREATE TABLE IF NOT EXISTS auth_user_module_roles (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID        NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
    user_id    UUID        NOT NULL REFERENCES auth_users(id)   ON DELETE CASCADE,
    module_id  TEXT        NOT NULL,
    role       TEXT        NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, user_id, module_id)
);

CREATE INDEX IF NOT EXISTS idx_user_module_roles_user
    ON auth_user_module_roles (tenant_id, user_id);

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS idx_user_module_roles_user;
DROP TABLE IF EXISTS auth_user_module_roles;
