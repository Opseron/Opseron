-- Schema fix script to ensure database matches init.sql
-- Run this to add any missing columns or tables

\connect vadflow;

-- Fix auth_tenants table - add missing columns
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS tier TEXT NOT NULL DEFAULT 'free';
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS max_users INTEGER;
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS max_storage_bytes BIGINT;
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS max_automations INTEGER;
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS storage_used_bytes BIGINT NOT NULL DEFAULT 0;
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS brand_colors JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS custom_domain TEXT;
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS domain_status TEXT NOT NULL DEFAULT 'none';
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS domain_verified_at TIMESTAMPTZ;
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS domain_verification_method TEXT;
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS domain_verification_token TEXT;
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS domain_verification_expires_at TIMESTAMPTZ;
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS domain_verification_last_error TEXT;
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS journal_approval_threshold NUMERIC;
ALTER TABLE auth_tenants ADD COLUMN IF NOT EXISTS dunning_interval_days INTEGER NOT NULL DEFAULT 30;

-- Add constraint if not exists
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'auth_tenants_tier_check') THEN
    ALTER TABLE auth_tenants ADD CONSTRAINT auth_tenants_tier_check CHECK (tier IN ('free', 'paid'));
  END IF;
END $$;

-- Create auth_tenant_domains table if not exists
CREATE TABLE IF NOT EXISTS auth_tenant_domains (
  id                               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                        UUID NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
  domain                           TEXT NOT NULL,
  domain_status                    TEXT NOT NULL DEFAULT 'pending_verification',
  domain_verification_token        TEXT,
  domain_verification_method       TEXT NOT NULL DEFAULT 'dns_txt',
  domain_verification_expires_at   TIMESTAMPTZ,
  domain_verified_at               TIMESTAMPTZ,
  domain_verification_last_error   TEXT,
  created_at                       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS auth_tenant_domains_unique_domain_idx ON auth_tenant_domains(LOWER(domain));
CREATE INDEX IF NOT EXISTS auth_tenant_domains_tenant_status_idx ON auth_tenant_domains(tenant_id, domain_status);

-- Fix job_executions table - add missing columns
ALTER TABLE job_executions ADD COLUMN IF NOT EXISTS bullmq_job_id TEXT;
ALTER TABLE job_executions ADD COLUMN IF NOT EXISTS attempt INTEGER NOT NULL DEFAULT 1;

-- Verify critical tables exist
DO $$ 
BEGIN
  -- Check if all critical auth tables exist
  IF NOT EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'auth_tenants') THEN
    RAISE EXCEPTION 'Critical table auth_tenants is missing!';
  END IF;
  
  IF NOT EXISTS (SELECT FROM pg_tables WHERE schemaname = 'public' AND tablename = 'auth_users') THEN
    RAISE EXCEPTION 'Critical table auth_users is missing!';
  END IF;
  
  RAISE NOTICE 'Schema verification complete. All critical tables exist.';
END $$;

-- Grant permissions to service roles
DO $roles$
DECLARE
  roles TEXT[] := ARRAY[
    'svc_auth', 'svc_user', 'svc_lead', 'svc_presales', 'svc_vendor',
    'svc_quotation', 'svc_project', 'svc_ticket', 'svc_knowledge', 'svc_collab',
    'svc_notification', 'svc_workflow', 'svc_file', 'svc_reports', 'svc_finance',
    'svc_hr', 'svc_procurement', 'svc_mrp', 'svc_crm', 'svc_marketing',
    'svc_commerce', 'svc_catalog', 'svc_developer', 'svc_integration',
    'svc_compliance', 'svc_config', 'svc_launcher', 'svc_service', 'svc_copilot'
  ];
  r TEXT;
BEGIN
  FOREACH r IN ARRAY roles LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', r);
      EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', r);
    END IF;
  END LOOP;
END $roles$;

\echo 'Schema fix complete!'
