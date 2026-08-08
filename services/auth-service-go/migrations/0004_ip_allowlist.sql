ALTER TABLE auth_tenants ADD COLUMN ip_whitelist JSONB DEFAULT '[]'::jsonb;

-- =============================================================================
-- DOWN
-- =============================================================================

ALTER TABLE auth_tenants DROP COLUMN IF EXISTS ip_whitelist;
