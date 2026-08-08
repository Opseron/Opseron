-- Migration: Custom roles (P1.2 1b)
--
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
