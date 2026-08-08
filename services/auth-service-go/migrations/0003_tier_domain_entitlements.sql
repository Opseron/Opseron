ALTER TABLE auth_tenants
  ADD COLUMN IF NOT EXISTS tier TEXT NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS max_users INTEGER,
  ADD COLUMN IF NOT EXISTS max_storage_bytes BIGINT,
  ADD COLUMN IF NOT EXISTS max_automations INTEGER,
  ADD COLUMN IF NOT EXISTS storage_used_bytes BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS custom_domain TEXT,
  ADD COLUMN IF NOT EXISTS domain_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS domain_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS domain_verification_method TEXT,
  ADD COLUMN IF NOT EXISTS domain_verification_token TEXT,
  ADD COLUMN IF NOT EXISTS domain_verification_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS domain_verification_last_error TEXT,
  ADD COLUMN IF NOT EXISTS brand_colors JSONB NOT NULL DEFAULT '{}'::jsonb;

UPDATE auth_tenants
SET
  max_users = CASE WHEN max_users IS NULL THEN 5 ELSE max_users END,
  max_storage_bytes = CASE WHEN max_storage_bytes IS NULL THEN 10737418240 ELSE max_storage_bytes END,
  max_automations = CASE WHEN max_automations IS NULL THEN 3 ELSE max_automations END
WHERE tier = 'free';

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'auth_tenants_tier_check'
  ) THEN
    ALTER TABLE auth_tenants
      ADD CONSTRAINT auth_tenants_tier_check CHECK (tier IN ('free', 'paid'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS auth_tenant_domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
  domain TEXT NOT NULL,
  domain_status TEXT NOT NULL DEFAULT 'pending_verification',
  domain_verification_token TEXT,
  domain_verification_method TEXT NOT NULL DEFAULT 'dns_txt',
  domain_verification_expires_at TIMESTAMPTZ,
  domain_verified_at TIMESTAMPTZ,
  domain_verification_last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS auth_tenant_domains_unique_domain_idx
  ON auth_tenant_domains (LOWER(domain));

CREATE INDEX IF NOT EXISTS auth_tenant_domains_tenant_status_idx
  ON auth_tenant_domains (tenant_id, domain_status);

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS auth_tenant_domains_tenant_status_idx;
DROP INDEX IF EXISTS auth_tenant_domains_unique_domain_idx;
DROP TABLE IF EXISTS auth_tenant_domains;

ALTER TABLE auth_tenants DROP CONSTRAINT IF EXISTS auth_tenants_tier_check;

UPDATE auth_tenants SET
  max_users = NULL,
  max_storage_bytes = NULL,
  max_automations = NULL
WHERE false;

ALTER TABLE auth_tenants DROP COLUMN IF EXISTS brand_colors;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS domain_verification_last_error;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS domain_verification_expires_at;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS domain_verification_token;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS domain_verification_method;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS domain_verified_at;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS domain_status;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS custom_domain;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS storage_used_bytes;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS max_automations;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS max_storage_bytes;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS max_users;
ALTER TABLE auth_tenants DROP COLUMN IF EXISTS tier;
