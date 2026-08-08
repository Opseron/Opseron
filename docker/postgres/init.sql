-- Opseron PostgreSQL init script
-- Runs once on first container start (postgres docker-entrypoint-initdb.d)
-- Creates one least-privilege role per service, all sharing the same database.
-- Also creates all service tables (idempotent DDL from each service's schema.sql).

\connect vadflow;

-- ── Roles ────────────────────────────────────────────────────────────────────
DO $roles$
DECLARE
  roles TEXT[] := ARRAY[
    'svc_auth:svc_auth_pass',
    'svc_user:svc_user_pass',
    'svc_lead:svc_lead_pass',
    'svc_presales:svc_presales_pass',
    'svc_vendor:svc_vendor_pass',
    'svc_quotation:svc_quotation_pass',
    'svc_project:svc_project_pass',
    'svc_ticket:svc_ticket_pass',
    'svc_knowledge:svc_knowledge_pass',
    'svc_collab:svc_collab_pass',
    'svc_notification:svc_notification_pass',
    'svc_workflow:svc_workflow_pass',
    'svc_file:svc_file_pass',
    'svc_reports:svc_reports_pass',
    'svc_finance:svc_finance_pass',
    'svc_hr:svc_hr_pass',
    'svc_procurement:svc_procurement_pass',
    'svc_mrp:svc_mrp_pass',
    'svc_crm:svc_crm_pass',
    'svc_marketing:svc_marketing_pass',
    'svc_commerce:svc_commerce_pass',
    'svc_catalog:svc_catalog_pass',
    'svc_developer:svc_developer_pass',
    'svc_integration:svc_integration_pass',
    'svc_compliance:svc_compliance_pass',
    'svc_config:svc_config_pass',
    'svc_launcher:svc_launcher_pass',
    'svc_service:svc_service_pass',
    'svc_copilot:svc_copilot_pass',
    'svc_people:svc_people_pass',
    'svc_sales:svc_sales_pass',
    'svc_operations:svc_operations_pass',
    'svc_platform:svc_platform_pass'
  ];
  r TEXT;
  role_name TEXT;
  role_pass TEXT;
BEGIN
  FOREACH r IN ARRAY roles LOOP
    role_name := split_part(r, ':', 1);
    role_pass := split_part(r, ':', 2);
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format('CREATE ROLE %I WITH LOGIN PASSWORD %L', role_name, role_pass);
    END IF;
    EXECUTE format('GRANT CONNECT ON DATABASE vadflow TO %I', role_name);
    EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', role_name);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', role_name);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', role_name);
    EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', role_name);
    EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %I', role_name);
  END LOOP;
END $roles$;

-- =============================================================================
-- auth-service schema
-- =============================================================================
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM (
    'admin', 'sales', 'presales_engineer', 'project_manager',
    'support_engineer', 'manager', 'viewer',
    'finance_manager', 'hr_manager', 'procurement_manager',
    'mrp_operator', 'compliance_officer', 'marketing_manager',
    'developer', 'billing_admin', 'read_only'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE tenant_onboarding_status AS ENUM ('pending', 'in_progress', 'completed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS auth_tenants (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                   TEXT NOT NULL,
  slug                   VARCHAR(100) NOT NULL,
  tier                   TEXT NOT NULL DEFAULT 'free',
  max_users              INTEGER,
  max_storage_bytes      BIGINT,
  max_automations        INTEGER,
  storage_used_bytes     BIGINT NOT NULL DEFAULT 0,
  is_active              BOOLEAN NOT NULL DEFAULT TRUE,
  timezone               VARCHAR(64) NOT NULL DEFAULT 'UTC',
  currency               VARCHAR(8) NOT NULL DEFAULT 'USD',
  website                TEXT,
  phone                  VARCHAR(50),
  address                TEXT,
  logo_url               TEXT,
  brand_colors           JSONB NOT NULL DEFAULT '{}'::jsonb,
  custom_domain          TEXT,
  domain_status          TEXT NOT NULL DEFAULT 'none',
  domain_verified_at     TIMESTAMPTZ,
  domain_verification_method TEXT,
  domain_verification_token TEXT,
  domain_verification_expires_at TIMESTAMPTZ,
  domain_verification_last_error TEXT,
  onboarding_status      tenant_onboarding_status NOT NULL DEFAULT 'pending',
  onboarding_data        JSONB,
  is_sandbox             BOOLEAN NOT NULL DEFAULT FALSE,
  production_tenant_id   UUID,
  stripe_customer_id     TEXT,
  stripe_subscription_id TEXT,
  plan_id                TEXT,
  seat_count             INTEGER NOT NULL DEFAULT 1,
  trial_active           BOOLEAN NOT NULL DEFAULT FALSE,
  trial_ends_at          TIMESTAMPTZ,
  subscription_status    TEXT NOT NULL DEFAULT 'trialing',
  grace_period_ends_at   TIMESTAMPTZ,
  journal_approval_threshold NUMERIC,
  dunning_interval_days  INTEGER NOT NULL DEFAULT 30,
  ip_whitelist           JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'auth_tenants_tier_check') THEN
    ALTER TABLE auth_tenants ADD CONSTRAINT auth_tenants_tier_check CHECK (tier IN ('free', 'paid'));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'auth_tenants_slug_unique') THEN
    ALTER TABLE auth_tenants ADD CONSTRAINT auth_tenants_slug_unique UNIQUE (slug);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS auth_users (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL REFERENCES auth_tenants(id),
  email                VARCHAR(320) NOT NULL,
  password_hash        TEXT NOT NULL,
  first_name           TEXT NOT NULL,
  last_name            TEXT NOT NULL,
  role                 user_role NOT NULL DEFAULT 'sales',
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  is_email_verified    BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at        TIMESTAMPTZ,
  preferred_language   VARCHAR(8) NOT NULL DEFAULT 'en',
  preferred_locale     VARCHAR(20) NOT NULL DEFAULT 'en-US',
  user_preferences     JSONB,
  mfa_secret           TEXT NOT NULL DEFAULT '',
  mfa_enabled          BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_recovery_used    INTEGER NOT NULL DEFAULT 0,
  password_changed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX auth_users_tenant_email_idx ON auth_users(tenant_id, email);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS auth_refresh_tokens (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES auth_users(id),
  token_hash   TEXT NOT NULL,
  token_prefix TEXT,
  expires_at   TIMESTAMPTZ NOT NULL,
  revoked_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_password_reset_tokens (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES auth_users(id),
  token_hash   TEXT NOT NULL,
  token_prefix TEXT,
  expires_at   TIMESTAMPTZ NOT NULL,
  used_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_invite_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email       VARCHAR(320) NOT NULL,
  tenant_id   UUID NOT NULL REFERENCES auth_tenants(id),
  role        user_role NOT NULL DEFAULT 'sales',
  token       TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_user_favorites (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth_users(id),
  tenant_id   UUID NOT NULL,
  item_id     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_audit_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID REFERENCES auth_users(id),
  tenant_id    UUID REFERENCES auth_tenants(id),
  session_id   TEXT,
  action       TEXT NOT NULL,
  category     TEXT,
  resource     TEXT,
  resource_id  TEXT,
  outcome      TEXT,
  severity     TEXT,
  service_name TEXT,
  version      TEXT,
  ip_address   TEXT,
  user_agent   TEXT,
  metadata     JSONB,
  changes      JSONB,
  content_hash TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Append-only guard: prevent UPDATE/DELETE on auth_audit_logs
-- Retention system uses DELETE via retention.go, so we use a soft guard via REVOKE instead.
-- Application-level DELETE is handled by the svc_auth role which owns the table.
-- This comment documents the design choice: audit integrity is enforced via content_hash + Merkle tree,
-- not a DB trigger, to allow the retention/archival system to purge expired records.

CREATE TABLE IF NOT EXISTS auth_permission_policies (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  resource    TEXT NOT NULL,
  action      TEXT NOT NULL,
  condition   JSONB,
  roles       TEXT[] NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS platform_events (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  event_type       TEXT NOT NULL,
  aggregate_type   TEXT NOT NULL,
  aggregate_id     UUID NOT NULL,
  payload          JSONB NOT NULL,
  content_hash     TEXT NOT NULL,
  occurred_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sequence_number  BIGSERIAL,
  published_by     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_user_dashboard_layouts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  tenant_id   UUID NOT NULL,
  branch_id   UUID,
  module      TEXT NOT NULL DEFAULT 'main',
  layout      JSONB NOT NULL DEFAULT '[]',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX auth_user_dashboard_layouts_user_module_idx ON auth_user_dashboard_layouts(user_id, module, branch_id);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS auth_role_module_scope (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  role        user_role NOT NULL,
  module_id   TEXT NOT NULL,
  can_read    BOOLEAN NOT NULL DEFAULT TRUE,
  can_write   BOOLEAN NOT NULL DEFAULT FALSE,
  can_delete  BOOLEAN NOT NULL DEFAULT FALSE,
  can_admin   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS auth_role_module_scope_tenant_role_idx ON auth_role_module_scope(tenant_id, role);
DO $$ BEGIN
  CREATE UNIQUE INDEX auth_role_module_scope_unique_idx ON auth_role_module_scope(tenant_id, role, module_id);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

-- ABAC policies
CREATE TABLE IF NOT EXISTS auth_abac_policies (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  description    TEXT,
  resource       TEXT NOT NULL,
  action         TEXT NOT NULL,
  subject_roles  TEXT[] NOT NULL DEFAULT '{}',
  subject_attrs  JSONB NOT NULL DEFAULT '{}',
  resource_attrs JSONB NOT NULL DEFAULT '{}',
  env_attrs      JSONB NOT NULL DEFAULT '{}',
  effect         TEXT NOT NULL DEFAULT 'allow',
  priority       INTEGER NOT NULL DEFAULT 0,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS auth_abac_policies_tenant_idx ON auth_abac_policies(tenant_id);

-- User attributes (for ABAC evaluation)
CREATE TABLE IF NOT EXISTS auth_user_attributes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  attribute_key   TEXT NOT NULL,
  attribute_value JSONB NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, user_id, attribute_key)
);

-- Tenant branches (hierarchy)
CREATE TABLE IF NOT EXISTS auth_tenant_branches (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  root_tenant_id   UUID NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
  parent_branch_id UUID REFERENCES auth_tenant_branches(id),
  name             TEXT NOT NULL,
  slug             VARCHAR(120) NOT NULL,
  branch_type      TEXT NOT NULL DEFAULT 'branch',
  region           TEXT,
  branch_code      TEXT,
  domain_hint      TEXT,
  country          TEXT,
  lat              DOUBLE PRECISION,
  lng              DOUBLE PRECISION,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  metadata         JSONB DEFAULT '{}',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS auth_tenant_branches_tenant_idx ON auth_tenant_branches(root_tenant_id);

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

-- Tenant branch user assignments
CREATE TABLE IF NOT EXISTS auth_tenant_branch_users (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  root_tenant_id   UUID NOT NULL REFERENCES auth_tenants(id) ON DELETE CASCADE,
  branch_id        UUID NOT NULL REFERENCES auth_tenant_branches(id) ON DELETE CASCADE,
  user_id          UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  access_level     TEXT NOT NULL DEFAULT 'member',
  can_see_children BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(branch_id, user_id)
);

-- Branch resource sharing + department-level access (ADR-010, mirrored from
-- migration 002_branch_sharing.sql so fresh bootstrap DBs match migrated ones)
CREATE TABLE IF NOT EXISTS branch_resource_sharing (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES auth_tenants(id),
  source_branch_id UUID NOT NULL REFERENCES auth_tenant_branches(id),
  target_branch_id UUID NOT NULL REFERENCES auth_tenant_branches(id),
  resource_type VARCHAR(100) NOT NULL,
  resource_id UUID NOT NULL,
  permission_level VARCHAR(20) NOT NULL DEFAULT 'read',
  shared_by UUID NOT NULL REFERENCES auth_users(id),
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, resource_type, resource_id, target_branch_id)
);
CREATE INDEX IF NOT EXISTS idx_brs_target ON branch_resource_sharing(tenant_id, target_branch_id, resource_type);
CREATE INDEX IF NOT EXISTS idx_brs_source ON branch_resource_sharing(tenant_id, source_branch_id);
CREATE INDEX IF NOT EXISTS idx_brs_resource ON branch_resource_sharing(tenant_id, resource_type, resource_id);

CREATE TABLE IF NOT EXISTS branch_departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES auth_tenants(id),
  branch_id UUID NOT NULL REFERENCES auth_tenant_branches(id),
  name VARCHAR(100) NOT NULL,
  description TEXT,
  head_user_id UUID REFERENCES auth_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, branch_id, name)
);
CREATE INDEX IF NOT EXISTS idx_branch_dept_branch ON branch_departments(tenant_id, branch_id);

CREATE TABLE IF NOT EXISTS branch_department_members (
  department_id UUID NOT NULL REFERENCES branch_departments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  role VARCHAR(20) NOT NULL DEFAULT 'member',
  PRIMARY KEY (department_id, user_id)
);

-- =============================================================================
-- user-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE department AS ENUM (
  'sales','presales','project_management','support','management','finance','operations'
); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS user_profiles (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            UUID NOT NULL UNIQUE,
  tenant_id          UUID NOT NULL,
  first_name         TEXT NOT NULL,
  last_name          TEXT NOT NULL,
  email              VARCHAR(320) NOT NULL,
  phone              VARCHAR(50),
  job_title          TEXT,
  department         department,
  avatar_url         TEXT,
  bio                TEXT,
  timezone           TEXT NOT NULL DEFAULT 'UTC',
  preferred_language TEXT NOT NULL DEFAULT 'en',
  preferred_locale   TEXT NOT NULL DEFAULT 'en-US',
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  preferences        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS user_profiles_tenant_idx ON user_profiles(tenant_id);

CREATE TABLE IF NOT EXISTS user_teams (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  parent_team_id UUID REFERENCES user_teams(id),
  name           TEXT NOT NULL,
  description    TEXT,
  lead_user_id   UUID,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS user_teams_tenant_idx ON user_teams(tenant_id);

CREATE TABLE IF NOT EXISTS user_team_members (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id   UUID NOT NULL REFERENCES user_teams(id),
  user_id   UUID NOT NULL,
  tenant_id UUID NOT NULL,
  role      TEXT,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX user_team_members_unique_idx ON user_team_members(team_id, user_id);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS user_team_members_user_idx ON user_team_members(user_id, tenant_id);

CREATE TABLE IF NOT EXISTS user_preferences (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL UNIQUE,
  tenant_id         UUID NOT NULL,
  theme             TEXT NOT NULL DEFAULT 'system',
  language          TEXT NOT NULL DEFAULT 'en',
  locale            TEXT NOT NULL DEFAULT 'en-US',
  timezone          TEXT NOT NULL DEFAULT 'UTC',
  date_format       TEXT NOT NULL DEFAULT 'MM/DD/YYYY',
  notifications     JSONB NOT NULL DEFAULT '{}',
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- lead-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE lead_status AS ENUM ('new', 'contacted', 'qualified', 'unqualified', 'converted', 'draft', 'nurturing', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE lead_source AS ENUM ('website', 'referral', 'partner', 'event', 'cold_call', 'email', 'social', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE opportunity_stage AS ENUM ('prospect', 'qualification', 'proposal', 'negotiation', 'closed_won', 'closed_lost');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE forecast_category AS ENUM ('pipeline', 'best_case', 'commit', 'closed_won', 'closed_lost');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS leads (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                 UUID NOT NULL,
  owner_id                  UUID NOT NULL,
  company_name              TEXT NOT NULL,
  contact_name              TEXT NOT NULL,
  contact_email             TEXT,
  contact_phone             TEXT,
  job_title                 TEXT,
  website                   TEXT,
  industry                  TEXT,
  status                    lead_status NOT NULL DEFAULT 'new',
  source                    lead_source DEFAULT 'other',
  estimated_value           NUMERIC(15, 2),
  currency                  TEXT NOT NULL DEFAULT 'USD',
  description               TEXT,
  notes                     TEXT,
  tags                      TEXT[] NOT NULL DEFAULT '{}'::text[],
  lead_score                INTEGER NOT NULL DEFAULT 0,
  stage_changed_at          TIMESTAMPTZ,
  converted_at              TIMESTAMPTZ,
  converted_opportunity_id  UUID,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS leads_tenant_idx ON leads(tenant_id);
CREATE INDEX IF NOT EXISTS leads_owner_idx ON leads(owner_id);
CREATE INDEX IF NOT EXISTS leads_status_idx ON leads(tenant_id, status);
CREATE INDEX IF NOT EXISTS leads_tenant_created_idx ON leads(tenant_id, created_at);

CREATE TABLE IF NOT EXISTS lead_stage_history (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  lead_id       UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  from_stage    TEXT,
  to_stage      TEXT NOT NULL,
  changed_by_id UUID NOT NULL,
  changed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS lead_stage_history_lead_idx ON lead_stage_history(lead_id);
CREATE INDEX IF NOT EXISTS lead_stage_history_tenant_idx ON lead_stage_history(tenant_id);

CREATE TABLE IF NOT EXISTS opportunities (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                   UUID NOT NULL,
  owner_id                    UUID NOT NULL,
  lead_id                     UUID REFERENCES leads(id),
  name                        TEXT NOT NULL,
  company_name                TEXT NOT NULL,
  stage                       opportunity_stage NOT NULL DEFAULT 'prospect',
  forecast_category           forecast_category NOT NULL DEFAULT 'pipeline',
  close_probability           INTEGER NOT NULL DEFAULT 10,
  estimated_value             NUMERIC(15, 2),
  currency                    TEXT NOT NULL DEFAULT 'USD',
  probability                 INTEGER DEFAULT 0,
  close_date                  TIMESTAMPTZ,
  description                 TEXT,
  lost_reason                 TEXT,
  converted_to_project_at     TIMESTAMPTZ,
  converted_project_id        UUID,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS opportunities_tenant_idx ON opportunities(tenant_id);
CREATE INDEX IF NOT EXISTS opportunities_stage_idx ON opportunities(tenant_id, stage);
CREATE INDEX IF NOT EXISTS opportunities_tenant_close_date_idx ON opportunities(tenant_id, close_date);

CREATE TABLE IF NOT EXISTS opportunity_stage_history (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  opportunity_id UUID NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  from_stage     TEXT,
  to_stage       TEXT NOT NULL,
  changed_by     UUID,
  changed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS opportunity_stage_history_tenant_idx ON opportunity_stage_history(tenant_id);
CREATE INDEX IF NOT EXISTS opportunity_stage_history_opp_idx ON opportunity_stage_history(opportunity_id, changed_at DESC);

CREATE TABLE IF NOT EXISTS lead_activities (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  lead_id         UUID REFERENCES leads(id) ON DELETE CASCADE,
  opportunity_id  UUID REFERENCES opportunities(id),
  user_id         UUID NOT NULL,
  assignee_id     UUID,
  due_date        TIMESTAMPTZ,
  type            TEXT NOT NULL,
  description     TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS lead_activities_lead_idx ON lead_activities(lead_id);

CREATE TABLE IF NOT EXISTS lead_territories (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  region      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- crm-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE crm_account_size_tier AS ENUM ('small','medium','large','enterprise');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE crm_relationship_type AS ENUM ('primary','secondary','billing','technical','executive');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS crm_territories (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  name             TEXT NOT NULL,
  assigned_user_id UUID NOT NULL,
  rules            JSONB NOT NULL DEFAULT '[]',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS crm_territories_tenant_idx ON crm_territories(tenant_id);

CREATE TABLE IF NOT EXISTS crm_accounts (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               UUID NOT NULL,
  company_name            TEXT NOT NULL,
  industry                TEXT,
  size_tier               crm_account_size_tier,
  website                 TEXT,
  billing_address         TEXT,
  owner_id                UUID,
  segments                TEXT[] NOT NULL DEFAULT '{}',
  converted_from_lead_id  UUID,
  territory_id            UUID REFERENCES crm_territories(id),
  tax_id                  TEXT,
  credit_limit            NUMERIC(15,2),
  preferred_currency      TEXT,
  payment_terms           TEXT,
  phone                   TEXT,
  email                   TEXT,
  addresses               JSONB,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS crm_accounts_tenant_idx ON crm_accounts(tenant_id);

CREATE TABLE IF NOT EXISTS crm_contacts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  first_name        TEXT NOT NULL,
  last_name         TEXT NOT NULL,
  email             TEXT,
  phone             TEXT,
  job_title         TEXT,
  relationship_type crm_relationship_type,
  additional_emails TEXT[],
  additional_phones TEXT[],
  address           TEXT,
  department        TEXT,
  language          TEXT,
  birthday          DATE,
  social_profiles   JSONB,
  preferred_communication_method TEXT,
  is_decision_maker       BOOLEAN NOT NULL DEFAULT FALSE,
  is_influencer           BOOLEAN NOT NULL DEFAULT FALSE,
  is_purchasing_contact   BOOLEAN NOT NULL DEFAULT FALSE,
  owner_id                UUID,
  is_deleted        BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS crm_contacts_tenant_idx ON crm_contacts(tenant_id);

CREATE TABLE IF NOT EXISTS crm_contact_accounts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  contact_id        UUID NOT NULL REFERENCES crm_contacts(id),
  account_id        UUID NOT NULL REFERENCES crm_accounts(id),
  relationship_type crm_relationship_type,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS crm_contact_accounts_contact_idx ON crm_contact_accounts(contact_id);
CREATE INDEX IF NOT EXISTS crm_contact_accounts_account_idx ON crm_contact_accounts(account_id);

CREATE TABLE IF NOT EXISTS crm_activities (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  entity_type          TEXT NOT NULL,
  entity_id            UUID NOT NULL,
  activity_type        TEXT NOT NULL,
  subject              TEXT NOT NULL,
  description          TEXT,
  due_date             TIMESTAMPTZ,
  completed_at         TIMESTAMPTZ,
  assigned_to_user_id  UUID NOT NULL,
  outcome              TEXT,
  status               TEXT NOT NULL DEFAULT 'planned',
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS crm_activities_tenant_idx ON crm_activities(tenant_id);
CREATE INDEX IF NOT EXISTS crm_activities_entity_idx ON crm_activities(tenant_id, entity_type, entity_id);

CREATE TABLE IF NOT EXISTS crm_playbooks (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT,
  linked_stage  TEXT NOT NULL,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  steps         JSONB NOT NULL DEFAULT '[]',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS crm_account_health_scores (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  account_id   UUID NOT NULL REFERENCES crm_accounts(id),
  health_score INTEGER NOT NULL DEFAULT 100,
  churn_risk   TEXT NOT NULL DEFAULT 'low',
  components   JSONB,
  computed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX crm_account_health_scores_account_idx ON crm_account_health_scores(account_id);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS crm_ai_recommendations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  opportunity_id  UUID NOT NULL,
  skill_type      TEXT NOT NULL,
  recommendation  TEXT NOT NULL,
  reasoning       TEXT,
  confidence      TEXT NOT NULL DEFAULT 'medium',
  actions         JSONB NOT NULL DEFAULT '[]',
  generated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at      TIMESTAMPTZ,
  is_read         BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS crm_ai_recommendations_tenant_idx ON crm_ai_recommendations(tenant_id);

CREATE TABLE IF NOT EXISTS crm_nps_surveys (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  account_id    UUID NOT NULL,
  contact_id    UUID,
  score         INTEGER,
  comment       TEXT,
  category      TEXT,
  sent_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at  TIMESTAMPTZ,
  trigger_event TEXT,
  survey_token  TEXT NOT NULL UNIQUE
);
CREATE INDEX IF NOT EXISTS crm_nps_surveys_tenant_idx ON crm_nps_surveys(tenant_id);

-- =============================================================================
-- presales-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE presales_request_status AS ENUM ('pending','assigned','in_progress','under_review','approved','rejected','completed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE presales_priority AS ENUM ('low','medium','high','critical');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE presales_engagement_stage AS ENUM ('discovery','assessment','proposal','demo','negotiation','won','lost');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS presales_requests (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              UUID NOT NULL,
  requested_by_id        UUID NOT NULL,
  assigned_to_id         UUID,
  opportunity_id         UUID,
  title                  TEXT NOT NULL,
  description            TEXT NOT NULL,
  status                 presales_request_status NOT NULL DEFAULT 'pending',
  priority               presales_priority NOT NULL DEFAULT 'medium',
  technical_requirements TEXT,
  customer_environment   TEXT,
  competitor_info        TEXT,
  target_date            TIMESTAMPTZ,
  completed_at           TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS presales_requests_tenant_idx ON presales_requests(tenant_id);
CREATE INDEX IF NOT EXISTS presales_requests_status_idx ON presales_requests(tenant_id, status);

CREATE TABLE IF NOT EXISTS presales_architecture_proposals (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  request_id         UUID NOT NULL REFERENCES presales_requests(id) ON DELETE CASCADE,
  created_by_id      UUID NOT NULL,
  title              TEXT NOT NULL,
  description        TEXT,
  architecture_notes TEXT,
  vendor_ids         TEXT[],
  is_approved        BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by_id     UUID,
  approved_at        TIMESTAMPTZ,
  version            TEXT NOT NULL DEFAULT '1.0',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS presales_proposals_request_idx ON presales_architecture_proposals(request_id);
CREATE INDEX IF NOT EXISTS presales_proposals_tenant_idx ON presales_architecture_proposals(tenant_id);

CREATE TABLE IF NOT EXISTS presales_bom_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id UUID NOT NULL REFERENCES presales_architecture_proposals(id) ON DELETE CASCADE,
  tenant_id   UUID NOT NULL,
  part_number TEXT,
  description TEXT NOT NULL,
  vendor_id   UUID,
  quantity    TEXT NOT NULL DEFAULT '1',
  unit_cost   TEXT,
  currency    TEXT DEFAULT 'USD',
  notes       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS presales_bom_items_proposal_idx ON presales_bom_items(proposal_id);

CREATE TABLE IF NOT EXISTS presales_engagements (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  title         TEXT NOT NULL,
  customer_name TEXT,
  stage         presales_engagement_stage NOT NULL DEFAULT 'discovery',
  owner_id      UUID NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS presales_engagements_tenant_idx ON presales_engagements(tenant_id);

CREATE TABLE IF NOT EXISTS presales_assessments (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL,
  engagement_id         UUID NOT NULL REFERENCES presales_engagements(id) ON DELETE CASCADE,
  customer_requirements TEXT,
  technical_constraints TEXT,
  recommended_solution  TEXT,
  notes                 TEXT,
  created_by_id         UUID NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS presales_assessments_engagement_idx ON presales_assessments(engagement_id);

CREATE TABLE IF NOT EXISTS presales_engagement_bom_items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  engagement_id UUID NOT NULL REFERENCES presales_engagements(id) ON DELETE CASCADE,
  sku_id        UUID NOT NULL,
  sku_code      TEXT,
  description   TEXT,
  quantity      INTEGER NOT NULL DEFAULT 1,
  unit_price    NUMERIC(15,2),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS presales_engagement_bom_engagement_idx ON presales_engagement_bom_items(engagement_id);

CREATE TABLE IF NOT EXISTS presales_solution_designs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  engagement_id       UUID NOT NULL REFERENCES presales_engagements(id) ON DELETE CASCADE,
  solution_overview   TEXT,
  architecture_notes  TEXT,
  implementation_plan TEXT,
  linked_articles     TEXT NOT NULL DEFAULT '[]',
  diagram_refs         TEXT NOT NULL DEFAULT '[]',
  created_by_id        UUID NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS presales_solution_designs_engagement_idx ON presales_solution_designs(engagement_id);
CREATE INDEX IF NOT EXISTS presales_solution_designs_tenant_idx ON presales_solution_designs(tenant_id);

-- =============================================================================
-- vendor-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE vendor_tier AS ENUM ('platinum','gold','silver','bronze','registered');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE licensing_model AS ENUM ('perpetual','subscription','usage_based','per_seat','other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS vendors (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  name         TEXT NOT NULL,
  website      TEXT,
  description  TEXT,
  tier         vendor_tier DEFAULT 'registered',
  partner_number TEXT,
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  notes        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS vendors_tenant_idx ON vendors(tenant_id);
DO $$ BEGIN
  ALTER TABLE vendors ADD CONSTRAINT vendors_tenant_name_uniq UNIQUE (tenant_id, name);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS vendor_contacts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id   UUID NOT NULL REFERENCES vendors(id),
  tenant_id   UUID NOT NULL,
  first_name  TEXT NOT NULL,
  last_name   TEXT NOT NULL,
  email       TEXT,
  phone       TEXT,
  role        TEXT,
  is_primary  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vendor_products (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id        UUID NOT NULL REFERENCES vendors(id),
  tenant_id        UUID NOT NULL,
  name             TEXT NOT NULL,
  sku              TEXT,
  description      TEXT,
  category         TEXT,
  licensing_model  licensing_model DEFAULT 'subscription',
  unit_cost        TEXT,
  currency         TEXT DEFAULT 'USD',
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  notes            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vendor_deal_registrations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id           UUID NOT NULL REFERENCES vendors(id),
  tenant_id           UUID NOT NULL,
  opportunity_id      UUID,
  registration_number TEXT,
  status              TEXT NOT NULL DEFAULT 'submitted',
  expires_at          TIMESTAMPTZ,
  approved_at         TIMESTAMPTZ,
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- quotation-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE quote_status AS ENUM ('draft','pending_approval','approved','rejected','sent','accepted','expired');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE approval_status AS ENUM ('pending','approved','rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE esig_status AS ENUM ('not_sent','pending','signed','declined','expired');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS quotations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  opportunity_id      UUID,
  created_by_id       UUID NOT NULL,
  quote_number        TEXT NOT NULL UNIQUE,
  title               TEXT NOT NULL,
  status              quote_status NOT NULL DEFAULT 'draft',
  currency            TEXT NOT NULL DEFAULT 'USD',
  subtotal            NUMERIC(15,2) NOT NULL DEFAULT 0,
  discount_amount     NUMERIC(15,2) NOT NULL DEFAULT 0,
  tax_amount          NUMERIC(15,2) NOT NULL DEFAULT 0,
  total               NUMERIC(15,2) NOT NULL DEFAULT 0,
  margin_percent      NUMERIC(5,2),
  notes               TEXT,
  valid_until         TIMESTAMPTZ,
  expiry_reminded_at  TIMESTAMPTZ,
  sent_at             TIMESTAMPTZ,
  accepted_at         TIMESTAMPTZ,
  approval_status     TEXT NOT NULL DEFAULT 'not_required',
  approval_threshold  NUMERIC(15,2),
  esig_status         esig_status NOT NULL DEFAULT 'not_sent',
  esig_provider_id    TEXT,
  esig_signed_at      TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS quotations_tenant_idx ON quotations(tenant_id);
CREATE INDEX IF NOT EXISTS quotations_status_idx ON quotations(tenant_id, status);
CREATE INDEX IF NOT EXISTS quotations_valid_until_idx ON quotations(valid_until) WHERE status IN ('draft','pending_approval','approved','sent');

CREATE TABLE IF NOT EXISTS quote_line_items (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_id     UUID NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  tenant_id        UUID NOT NULL,
  product_id       UUID,
  vendor_id        UUID,
  part_number      TEXT,
  description      TEXT NOT NULL,
  quantity         INTEGER NOT NULL DEFAULT 1,
  unit_cost        NUMERIC(15,2) NOT NULL,
  unit_price       NUMERIC(15,2) NOT NULL,
  discount_percent NUMERIC(5,2) DEFAULT 0,
  line_total       NUMERIC(15,2) NOT NULL,
  sort_order       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS quote_line_items_quotation_idx ON quote_line_items(quotation_id);

CREATE TABLE IF NOT EXISTS quote_approvals (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_id     UUID NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  tenant_id        UUID NOT NULL,
  requested_by_id  UUID NOT NULL,
  approved_by_id   UUID,
  status           approval_status NOT NULL DEFAULT 'pending',
  reason           TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS quote_approvals_quotation_idx ON quote_approvals(quotation_id);

CREATE TABLE IF NOT EXISTS quote_discount_rules (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                  UUID NOT NULL,
  name                       TEXT NOT NULL,
  discount_type              TEXT NOT NULL,
  discount_value             NUMERIC(10,4) NOT NULL,
  min_quantity               INTEGER,
  max_discount_percent       NUMERIC(5,2),
  requires_approval          BOOLEAN NOT NULL DEFAULT FALSE,
  approval_threshold_percent NUMERIC(5,2),
  is_active                  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quotation_versions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_id    UUID NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  tenant_id       UUID NOT NULL,
  version_number  INTEGER NOT NULL,
  snapshot        JSONB NOT NULL,
  created_by_id   UUID NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX quotation_versions_unique_idx ON quotation_versions(quotation_id, version_number);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS cpq_rules (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL,
  product_id            UUID NOT NULL,
  rule_type             TEXT NOT NULL,
  source_option_id      TEXT NOT NULL,
  target_option_id      TEXT,
  condition             JSONB,
  price_adjustment      NUMERIC(15,2),
  price_adjustment_type TEXT,
  error_message         TEXT,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS cpq_rules_product_idx ON cpq_rules(tenant_id, product_id);

-- =============================================================================
-- project-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE project_status AS ENUM ('planning','active','on_hold','completed','cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE project_task_status AS ENUM ('todo','in_progress','review','done','blocked');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE project_priority AS ENUM ('low','medium','high','critical');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE project_cost_entry_type AS ENUM ('labor','material','expense','other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS projects (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  manager_id       UUID NOT NULL,
  opportunity_id   UUID,
  order_id         UUID,
  quotation_id     UUID,
  name             TEXT NOT NULL,
  description      TEXT,
  status           project_status NOT NULL DEFAULT 'planning',
  priority         project_priority NOT NULL DEFAULT 'medium',
  start_date       TIMESTAMPTZ,
  target_end_date  TIMESTAMPTZ,
  actual_end_date  TIMESTAMPTZ,
  customer_name    TEXT,
  account_id       UUID,
  branch_id        UUID,
  health_score     NUMERIC(5,2) NOT NULL DEFAULT 0,
  budget_util      NUMERIC(5,2) NOT NULL DEFAULT 0,
  notes            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS projects_tenant_idx ON projects(tenant_id);
CREATE INDEX IF NOT EXISTS projects_account_idx ON projects(account_id) WHERE account_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS project_milestones (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  tenant_id    UUID NOT NULL,
  name         TEXT NOT NULL,
  description  TEXT,
  due_date     TIMESTAMPTZ,
  status       TEXT NOT NULL DEFAULT 'pending',
  completed_at TIMESTAMPTZ,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS project_milestones_project_idx ON project_milestones(project_id);

CREATE TABLE IF NOT EXISTS project_tasks (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id         UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  milestone_id       UUID REFERENCES project_milestones(id) ON DELETE SET NULL,
  tenant_id          UUID NOT NULL,
  assignee_id        UUID,
  created_by_id      UUID NOT NULL,
  title              TEXT NOT NULL,
  description        TEXT,
  status             project_task_status NOT NULL DEFAULT 'todo',
  priority           project_priority NOT NULL DEFAULT 'medium',
  start_date         TIMESTAMPTZ,
  due_date           TIMESTAMPTZ,
  completed_at       TIMESTAMPTZ,
  estimated_hours    INTEGER,
  logged_hours       INTEGER NOT NULL DEFAULT 0,
  actual_hours       INTEGER,
  depends_on_task_id UUID REFERENCES project_tasks(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS project_tasks_project_idx ON project_tasks(project_id);
CREATE INDEX IF NOT EXISTS project_tasks_assignee_idx ON project_tasks(assignee_id);

CREATE TABLE IF NOT EXISTS project_templates (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT,
  template_data TEXT NOT NULL,
  created_by_id UUID NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS project_templates_tenant_idx ON project_templates(tenant_id);

CREATE TABLE IF NOT EXISTS project_team_members (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL,
  role       TEXT,
  joined_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS project_team_project_idx ON project_team_members(project_id);

CREATE TABLE IF NOT EXISTS project_budgets (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  tenant_id       UUID NOT NULL,
  total_budget    NUMERIC(20,2) NOT NULL DEFAULT 0,
  currency        TEXT NOT NULL DEFAULT 'USD',
  labor_budget    NUMERIC(20,2) NOT NULL DEFAULT 0,
  material_budget NUMERIC(20,2) NOT NULL DEFAULT 0,
  expense_budget  NUMERIC(20,2) NOT NULL DEFAULT 0,
  spent_amount    NUMERIC(20,2) NOT NULL DEFAULT 0,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS project_cost_entries (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id     UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  tenant_id      UUID NOT NULL,
  entry_type     project_cost_entry_type NOT NULL DEFAULT 'other',
  description    TEXT NOT NULL,
  amount         NUMERIC(20,2) NOT NULL,
  currency       TEXT NOT NULL DEFAULT 'USD',
  reference_type TEXT,
  reference_id   TEXT,
  employee_id    UUID,
  incurred_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS project_cost_entries_project_idx ON project_cost_entries(project_id);

-- =============================================================================
-- ticket-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE ticket_status AS ENUM ('open','in_progress','pending_customer','pending_vendor','resolved','closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE ticket_priority AS ENUM ('low','medium','high','critical');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE ticket_type AS ENUM ('incident','problem','request','question','task');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS tickets (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  reported_by_id   UUID NOT NULL,
  assigned_to_id   UUID,
  project_id       UUID,
  account_id       UUID,
  ticket_number    TEXT NOT NULL UNIQUE,
  title            TEXT NOT NULL,
  description      TEXT NOT NULL,
  status           ticket_status NOT NULL DEFAULT 'open',
  priority         ticket_priority NOT NULL DEFAULT 'medium',
  type             ticket_type NOT NULL DEFAULT 'incident',
  category         TEXT,
  resolution       TEXT,
  source           TEXT NOT NULL DEFAULT 'agent',
  portal_token     TEXT,
  customer_email   TEXT,
  sla_deadline     TIMESTAMPTZ,
  sla_breached     BOOLEAN NOT NULL DEFAULT FALSE,
  escalated_at     TIMESTAMPTZ,
  escalated_to_id  UUID,
  resolved_at      TIMESTAMPTZ,
  closed_at        TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tickets_tenant_idx ON tickets(tenant_id);
CREATE INDEX IF NOT EXISTS tickets_portal_token_idx ON tickets(portal_token) WHERE portal_token IS NOT NULL;

CREATE TABLE IF NOT EXISTS ticket_comments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id   UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  tenant_id   UUID NOT NULL,
  author_id   UUID,
  content     TEXT NOT NULL,
  is_internal BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ticket_attachments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id       UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  uploaded_by_id  UUID NOT NULL,
  file_name       TEXT NOT NULL,
  file_size       INTEGER,
  mime_type       TEXT,
  storage_key     TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ticket_sla_policies (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                 UUID NOT NULL,
  name                      TEXT NOT NULL,
  is_active                 BOOLEAN NOT NULL DEFAULT TRUE,
  low_response_hours        INTEGER NOT NULL DEFAULT 72,
  medium_response_hours     INTEGER NOT NULL DEFAULT 24,
  high_response_hours       INTEGER NOT NULL DEFAULT 8,
  critical_response_hours   INTEGER NOT NULL DEFAULT 2,
  low_resolution_hours      INTEGER NOT NULL DEFAULT 168,
  medium_resolution_hours   INTEGER NOT NULL DEFAULT 72,
  high_resolution_hours     INTEGER NOT NULL DEFAULT 24,
  critical_resolution_hours INTEGER NOT NULL DEFAULT 4,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ticket_escalation_rules (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  conditions  JSONB NOT NULL DEFAULT '[]',
  actions     JSONB NOT NULL DEFAULT '[]',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ticket_escalation_rules_tenant_idx ON ticket_escalation_rules(tenant_id);

-- =============================================================================
-- P3.6.6 helpdesk lifecycle: CSAT ratings, immutable revisions, auto-escalations
-- Mirrors lib/db/src/schema/tickets.ts.
-- =============================================================================

ALTER TABLE tickets ADD COLUMN IF NOT EXISTS enable_satisfaction_survey BOOLEAN;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS survey_sent_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS ticket_csat_ratings (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  ticket_id      UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  rating         INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment        TEXT,
  created_by     UUID,
  -- Coalesced dedup key: submitting user UUID when authenticated, else `mail:<email>`.
  respondent_key TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ticket_csat_ratings_ticket_idx ON ticket_csat_ratings(ticket_id);
CREATE INDEX IF NOT EXISTS ticket_csat_ratings_tenant_idx ON ticket_csat_ratings(tenant_id);
DROP INDEX IF EXISTS ticket_csat_ratings_ticket_user_uniq;
-- Non-partial unique index: NULL respondent_key rows remain dedupe-exempt, but
-- anonymous (created_by NULL) submissions with an email now conflict correctly.
CREATE UNIQUE INDEX IF NOT EXISTS ticket_csat_ratings_respondent_key_uniq
  ON ticket_csat_ratings(ticket_id, respondent_key);

CREATE TABLE IF NOT EXISTS ticket_revisions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  ticket_id   UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  status      ticket_status,
  priority    ticket_priority,
  assignee_id UUID,
  changed_by  UUID,
  reason      TEXT,
  changed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ticket_revisions_ticket_idx ON ticket_revisions(ticket_id, changed_at);
CREATE INDEX IF NOT EXISTS ticket_revisions_tenant_idx ON ticket_revisions(tenant_id);

CREATE TABLE IF NOT EXISTS ticket_escalations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  rule_id         UUID NOT NULL REFERENCES ticket_escalation_rules(id) ON DELETE CASCADE,
  ticket_id       UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  escalated_to_id UUID,
  priority        ticket_priority,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ticket_escalations_rule_ticket_uniq ON ticket_escalations(rule_id, ticket_id);
CREATE INDEX IF NOT EXISTS ticket_escalations_ticket_idx ON ticket_escalations(ticket_id);

CREATE TABLE IF NOT EXISTS ticket_templates (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  priority    ticket_priority NOT NULL DEFAULT 'medium',
  type        ticket_type NOT NULL DEFAULT 'incident',
  category    TEXT,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ticket_templates_tenant_idx ON ticket_templates(tenant_id);

-- =============================================================================
-- knowledge-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE article_status AS ENUM ('draft','published','archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE article_type AS ENUM ('deployment_guide','troubleshooting','architecture','how_to','reference','release_note');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS knowledge_categories (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  slug        TEXT NOT NULL,
  parent_id   UUID REFERENCES knowledge_categories(id) ON DELETE SET NULL,
  description TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS knowledge_categories_tenant_idx ON knowledge_categories(tenant_id);

CREATE TABLE IF NOT EXISTS knowledge_articles (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  author_id        UUID NOT NULL,
  category_id      UUID REFERENCES knowledge_categories(id) ON DELETE SET NULL,
  title            TEXT NOT NULL,
  slug             TEXT NOT NULL,
  content          TEXT NOT NULL,
  summary          TEXT,
  type             article_type NOT NULL DEFAULT 'how_to',
  status           article_status NOT NULL DEFAULT 'draft',
  version          INTEGER NOT NULL DEFAULT 1,
  vendor_id        UUID,
  product_id       UUID,
  tags             TEXT[],
  view_count       INTEGER NOT NULL DEFAULT 0,
  helpful_votes    INTEGER NOT NULL DEFAULT 0,
  unhelpful_votes  INTEGER NOT NULL DEFAULT 0,
  is_internal      BOOLEAN NOT NULL DEFAULT TRUE,
  is_public        BOOLEAN NOT NULL DEFAULT FALSE,
  published_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  search_vector    TSVECTOR GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(title, '') || ' ' || coalesce(summary, '') || ' ' || coalesce(content, ''))
  ) STORED
);
CREATE INDEX IF NOT EXISTS knowledge_articles_tenant_idx ON knowledge_articles(tenant_id);
CREATE INDEX IF NOT EXISTS knowledge_articles_status_idx ON knowledge_articles(status);
CREATE INDEX IF NOT EXISTS knowledge_articles_category_idx ON knowledge_articles(category_id);
CREATE INDEX IF NOT EXISTS knowledge_articles_search_idx ON knowledge_articles USING GIN(search_vector);

CREATE TABLE IF NOT EXISTS knowledge_article_versions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id     UUID NOT NULL REFERENCES knowledge_articles(id) ON DELETE CASCADE,
  author_id      UUID NOT NULL,
  content        TEXT NOT NULL,
  version        INTEGER NOT NULL,
  change_summary TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS knowledge_article_versions_article_idx ON knowledge_article_versions(article_id);

CREATE TABLE IF NOT EXISTS knowledge_feedback (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id UUID NOT NULL REFERENCES knowledge_articles(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL,
  helpful    BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(article_id, user_id)
);

-- =============================================================================
-- collab-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE commentable_type AS ENUM ('lead','opportunity','presales_request','project','ticket','article');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE activity_type AS ENUM ('created','updated','status_changed','assigned','commented','mentioned','escalated','resolved');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS collab_comments (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  author_id         UUID NOT NULL,
  resource_type     commentable_type NOT NULL,
  resource_id       UUID NOT NULL,
  content           TEXT NOT NULL,
  parent_comment_id UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at        TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS collab_comments_resource_idx ON collab_comments(tenant_id, resource_type, resource_id);

CREATE TABLE IF NOT EXISTS collab_mentions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id        UUID NOT NULL REFERENCES collab_comments(id) ON DELETE CASCADE,
  mentioned_user_id UUID NOT NULL,
  tenant_id         UUID NOT NULL,
  read_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS collab_mentions_user_idx ON collab_mentions(mentioned_user_id, tenant_id);

CREATE TABLE IF NOT EXISTS collab_activity_logs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  user_id       UUID NOT NULL,
  resource_type commentable_type NOT NULL,
  resource_id   UUID NOT NULL,
  activity_type activity_type NOT NULL,
  description   TEXT NOT NULL,
  metadata      TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS collab_activity_logs_resource_idx ON collab_activity_logs(tenant_id, resource_type, resource_id);

CREATE TABLE IF NOT EXISTS collab_comment_threads (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id   UUID NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX collab_comment_threads_entity_idx ON collab_comment_threads(tenant_id, entity_type, entity_id);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS collab_thread_comments (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  thread_id         UUID NOT NULL REFERENCES collab_comment_threads(id) ON DELETE CASCADE,
  author_id         UUID NOT NULL,
  content           TEXT NOT NULL,
  parent_comment_id UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at        TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS collab_thread_comments_thread_idx ON collab_thread_comments(thread_id);

CREATE TABLE IF NOT EXISTS collab_thread_mentions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  comment_id        UUID NOT NULL REFERENCES collab_thread_comments(id) ON DELETE CASCADE,
  mentioned_user_id UUID NOT NULL,
  read_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS collab_thread_mentions_user_idx ON collab_thread_mentions(mentioned_user_id, tenant_id);

CREATE TABLE IF NOT EXISTS collab_presence_sessions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  entity_type  TEXT NOT NULL,
  entity_id    UUID NOT NULL,
  user_id      UUID NOT NULL,
  user_name    TEXT NOT NULL,
  user_color   TEXT NOT NULL DEFAULT '#6366f1',
  user_avatar  TEXT,
  joined_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at   TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS collab_presence_sessions_entity_idx ON collab_presence_sessions(tenant_id, entity_type, entity_id);
DO $$ BEGIN
  CREATE UNIQUE INDEX collab_presence_sessions_user_entity_idx ON collab_presence_sessions(tenant_id, entity_type, entity_id, user_id);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS collab_activity_feed_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id   UUID NOT NULL,
  actor_id    UUID NOT NULL,
  actor_name  TEXT NOT NULL,
  event_type  TEXT NOT NULL,
  summary     TEXT NOT NULL,
  payload     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS collab_activity_feed_events_entity_idx ON collab_activity_feed_events(tenant_id, entity_type, entity_id, created_at DESC);

-- =============================================================================
-- notification-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE notification_type AS ENUM (
  'ticket_created','ticket_updated','ticket_escalated','deal_won','deal_lost',
  'project_assigned','project_updated','comment_added','mentioned',
  'presales_request_created','presales_request_assigned','quote_approved','quote_rejected',
  'system_alert','lead_status_changed','invoice_approved','payroll_paid',
  'contract_renewal_due','password_reset','invite_user','activity_due','budget_overrun',
  'contract_expiring','job_failed','account_health_critical','lead_score_qualified',
  'sla_breach','ticket_assigned','quote_sent','nps_survey'
); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE notification_channel AS ENUM ('in_app','email','push');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS notifications (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  user_id       UUID NOT NULL,
  type          TEXT NOT NULL,
  title         TEXT NOT NULL,
  message       TEXT NOT NULL,
  resource_type TEXT,
  resource_id   UUID,
  routing_url   TEXT,
  mentions      TEXT[] NOT NULL DEFAULT '{}',
  tags          TEXT[] NOT NULL DEFAULT '{}',
  is_read       BOOLEAN NOT NULL DEFAULT FALSE,
  read_at       TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications(user_id, tenant_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS notification_email_queue (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  to_email        TEXT NOT NULL,
  to_name         TEXT,
  subject         TEXT NOT NULL,
  html_body       TEXT NOT NULL,
  text_body       TEXT,
  attachment_name   TEXT,
  attachment_base64 TEXT,
  status          TEXT NOT NULL DEFAULT 'pending',
  error_message   TEXT,
  sent_at         TIMESTAMPTZ,
  retry_count     TEXT NOT NULL DEFAULT '0',
  digest_date     TEXT,
  digest_user_id  UUID,
  tracking_id     UUID,
  message_type    TEXT,
  event_type      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS notification_email_queue_status_idx ON notification_email_queue(status, created_at);

-- ── Email signatures (per-user, tenant-scoped) ────────────────────────────────
CREATE TABLE IF NOT EXISTS email_signatures (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  user_id     UUID NOT NULL,
  name        TEXT NOT NULL,
  body_html   TEXT NOT NULL,
  body_text   TEXT,
  is_default  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS email_signatures_user_idx ON email_signatures(user_id, tenant_id);
CREATE INDEX IF NOT EXISTS email_signatures_tenant_idx ON email_signatures(tenant_id);

-- ── Email message store (threading + tracking linkage) ────────────────────────
CREATE TABLE IF NOT EXISTS email_messages (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  customer_entity_type TEXT NOT NULL,
  entity_id            UUID NOT NULL,
  direction            TEXT NOT NULL DEFAULT 'outbound',
  "to"                 TEXT NOT NULL,
  "from"               TEXT NOT NULL,
  subject              TEXT NOT NULL,
  body_html            TEXT NOT NULL,
  body_text            TEXT,
  in_reply_to          UUID,
  thread_id            UUID,
  message_id           TEXT,
  tracking_id          UUID,
  sent_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status               TEXT NOT NULL DEFAULT 'sent',
  error                TEXT,
  delivered_at         TIMESTAMPTZ,
  message_type         TEXT,
  event_type           TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS email_messages_entity_idx ON email_messages(customer_entity_type, entity_id, sent_at);
CREATE INDEX IF NOT EXISTS email_messages_thread_idx ON email_messages(thread_id);
CREATE INDEX IF NOT EXISTS email_messages_in_reply_to_idx ON email_messages(in_reply_to);
CREATE INDEX IF NOT EXISTS email_messages_tracking_idx ON email_messages(tracking_id);
CREATE INDEX IF NOT EXISTS email_messages_status_idx ON email_messages(tenant_id, status, sent_at);

-- ── Email tracking events (open / click persistence) ─────────────────────────
CREATE TABLE IF NOT EXISTS email_tracking_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID,
  tracking_id UUID NOT NULL,
  event_type  TEXT NOT NULL CHECK (event_type IN ('open', 'click')),
  url         TEXT,
  user_agent  TEXT,
  ip          TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS email_tracking_events_tracking_idx ON email_tracking_events(tracking_id, occurred_at);
CREATE INDEX IF NOT EXISTS email_tracking_events_tenant_idx ON email_tracking_events(tenant_id);

CREATE TABLE IF NOT EXISTS notification_preferences (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL,
  tenant_id       UUID NOT NULL,
  event_type      TEXT,
  channel         TEXT NOT NULL DEFAULT 'in_app',
  enabled         BOOLEAN NOT NULL DEFAULT TRUE,
  email_frequency TEXT NOT NULL DEFAULT 'instant',
  unsubscribe_token TEXT,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX notification_preferences_user_event_channel_idx
    ON notification_preferences(user_id, COALESCE(event_type, '__global__'), channel);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;
DO $$ BEGIN
  CREATE UNIQUE INDEX notification_preferences_unsubscribe_token_idx
    ON notification_preferences(unsubscribe_token)
    WHERE unsubscribe_token IS NOT NULL;
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS notification_digest_queue (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL,
  tenant_id   UUID NOT NULL,
  to_email    TEXT NOT NULL,
  event_type  TEXT NOT NULL,
  title       TEXT NOT NULL,
  message     TEXT NOT NULL,
  digest_date TEXT NOT NULL,
  sent        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS notification_digest_queue_date_idx ON notification_digest_queue(digest_date, sent);

CREATE TABLE IF NOT EXISTS notification_digest_schedules (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL,
  tenant_id   UUID NOT NULL,
  frequency   TEXT NOT NULL DEFAULT 'daily',
  day_of_week TEXT,
  time_of_day TEXT NOT NULL DEFAULT '08:00',
  timezone    TEXT NOT NULL DEFAULT 'UTC',
  enabled     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX notification_digest_schedules_user_idx ON notification_digest_schedules(user_id, tenant_id);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS notification_digest_runs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL,
  tenant_id   UUID NOT NULL,
  digest_date TEXT NOT NULL,
  frequency   TEXT NOT NULL,
  item_count  TEXT NOT NULL DEFAULT '0',
  skipped     BOOLEAN NOT NULL DEFAULT FALSE,
  sent_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX notification_digest_runs_user_date_idx ON notification_digest_runs(user_id, digest_date, frequency);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

-- =============================================================================
-- workflow-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE workflow_trigger_event_type AS ENUM (
  'invoice_overdue','purchase_order_received','low_stock','sla_breached',
  'contract_renewal_due','lead_score_qualified','payroll_paid'
); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE workflow_action_node_type AS ENUM (
  'create_purchase_order','send_invoice','update_contract_status','assign_ticket','send_notification'
); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS workflow_definitions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL,
  name                  TEXT NOT NULL,
  status                TEXT NOT NULL DEFAULT 'draft',
  graph                 JSONB NOT NULL,
  created_by_user_id    UUID,
  active_version_number INTEGER,
  trigger_config        JSONB,
  conditions            JSONB,
  actions               JSONB,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS workflow_definitions_tenant_idx ON workflow_definitions(tenant_id);
CREATE INDEX IF NOT EXISTS workflow_definitions_status_idx ON workflow_definitions(tenant_id, status);

CREATE TABLE IF NOT EXISTS workflow_runs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  workflow_id   UUID NOT NULL REFERENCES workflow_definitions(id),
  status        TEXT NOT NULL,
  input_json    JSONB,
  output_json   JSONB,
  error_message TEXT,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS workflow_runs_tenant_idx ON workflow_runs(tenant_id);
CREATE INDEX IF NOT EXISTS workflow_runs_workflow_idx ON workflow_runs(workflow_id);

CREATE TABLE IF NOT EXISTS workflow_versions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  workflow_id         UUID NOT NULL REFERENCES workflow_definitions(id),
  version_number      INTEGER NOT NULL,
  definition_snapshot JSONB NOT NULL,
  graph               JSONB,
  saved_by_id         UUID,
  is_active           BOOLEAN NOT NULL DEFAULT FALSE,
  saved_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX workflow_versions_unique_idx ON workflow_versions(workflow_id, version_number);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS workflow_run_logs (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  run_id             UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
  trigger_event_type TEXT,
  trigger_payload    JSONB,
  action_node_type   TEXT,
  action_outcome     TEXT,
  error_message      TEXT,
  executed_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS workflow_run_logs_run_idx ON workflow_run_logs(run_id);

CREATE TABLE IF NOT EXISTS workflow_executions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  workflow_id     UUID NOT NULL,
  version_number  INTEGER NOT NULL,
  status          TEXT NOT NULL,
  triggered_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at    TIMESTAMPTZ,
  duration_ms     INTEGER,
  trigger_payload JSONB
);
CREATE INDEX IF NOT EXISTS workflow_executions_workflow_idx ON workflow_executions(workflow_id);
CREATE INDEX IF NOT EXISTS workflow_executions_tenant_idx ON workflow_executions(tenant_id);

CREATE TABLE IF NOT EXISTS workflow_execution_steps (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  execution_id    UUID NOT NULL REFERENCES workflow_executions(id) ON DELETE CASCADE,
  action_type     TEXT NOT NULL,
  action_name     TEXT NOT NULL,
  status          TEXT NOT NULL,
  input_payload   JSONB,
  output_payload  JSONB,
  error_message   TEXT,
  attempt_count   INTEGER NOT NULL DEFAULT 1,
  executed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS workflow_execution_steps_execution_idx ON workflow_execution_steps(execution_id);

-- =============================================================================
-- file-service schema
-- =============================================================================
CREATE TABLE IF NOT EXISTS files_attachments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    TEXT NOT NULL,
  entity_type  TEXT NOT NULL,
  entity_id    TEXT NOT NULL,
  file_name    TEXT NOT NULL,
  mime_type    TEXT NOT NULL,
  size_bytes   INTEGER NOT NULL,
  storage_key  TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending',
  uploaded_by  TEXT NOT NULL,
  presigned_at TIMESTAMPTZ DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ,
  deleted_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS files_attachments_entity_idx ON files_attachments(tenant_id, entity_type, entity_id);

ALTER TABLE files_attachments
  ADD COLUMN IF NOT EXISTS latest_version INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS files_file_versions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      TEXT NOT NULL,
  file_id        UUID NOT NULL REFERENCES files_attachments(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  object_key     TEXT NOT NULL,
  size_bytes     INTEGER NOT NULL,
  content_type   TEXT NOT NULL,
  checksum       TEXT,
  uploaded_by    TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending',
  confirmed_at   TIMESTAMPTZ,
  metadata       JSONB,
  created_at     TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS files_file_versions_file_version_uniq ON files_file_versions(file_id, version_number);
CREATE INDEX IF NOT EXISTS files_file_versions_file_idx ON files_file_versions(file_id);
CREATE INDEX IF NOT EXISTS files_file_versions_tenant_idx ON files_file_versions(tenant_id);

CREATE TABLE IF NOT EXISTS files_documents (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         TEXT NOT NULL,
  name              TEXT NOT NULL,
  mime_type         TEXT NOT NULL,
  owner_id          TEXT NOT NULL,
  latest_version    INTEGER NOT NULL DEFAULT 1,
  category          TEXT,
  tags              TEXT[],
  description       TEXT,
  custom_attributes JSONB,
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS files_documents_tenant_idx ON files_documents(tenant_id);

CREATE TABLE IF NOT EXISTS files_document_versions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    TEXT NOT NULL,
  document_id  UUID NOT NULL REFERENCES files_documents(id),
  version      INTEGER NOT NULL,
  storage_key  TEXT NOT NULL,
  size_bytes   INTEGER NOT NULL,
  uploaded_by  TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending',
  confirmed_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS files_document_versions_document_idx ON files_document_versions(document_id);

CREATE TABLE IF NOT EXISTS files_document_permissions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   TEXT NOT NULL,
  document_id UUID NOT NULL REFERENCES files_documents(id),
  visibility  TEXT NOT NULL DEFAULT 'private',
  member_ids  TEXT[],
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS files_document_permissions_document_idx ON files_document_permissions(document_id);

-- =============================================================================
-- reports-service schema
-- =============================================================================
CREATE TABLE IF NOT EXISTS reports_definitions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  name            TEXT NOT NULL,
  description     TEXT,
  metrics         TEXT[] NOT NULL DEFAULT '{}',
  dimensions      TEXT[] NOT NULL DEFAULT '{}',
  source_object   TEXT,
  fields          JSONB,
  aggregates      JSONB,
  group_by        JSONB,
  order_by        JSONB,
  limit_rows      INTEGER DEFAULT 1000,
  filters         JSONB NOT NULL DEFAULT '[]',
  created_by_id   UUID NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS reports_definitions_tenant_idx ON reports_definitions(tenant_id);

CREATE TABLE IF NOT EXISTS reports_schedules (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  report_definition_id UUID NOT NULL REFERENCES reports_definitions(id),
  cron_expression      TEXT NOT NULL,
  recipients           TEXT[] NOT NULL,
  is_enabled           BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_at          TIMESTAMPTZ,
  last_run_status      TEXT,
  next_run_at          TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS reports_schedules_tenant_idx ON reports_schedules(tenant_id);

CREATE TABLE IF NOT EXISTS reports_runs (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  report_definition_id UUID NOT NULL REFERENCES reports_definitions(id),
  triggered_by_id      UUID,
  status               TEXT NOT NULL DEFAULT 'running',
  row_count            INTEGER,
  error_message        TEXT,
  output_url           TEXT,
  started_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at         TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS reports_runs_tenant_idx ON reports_runs(tenant_id);

-- =============================================================================
-- finance-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE finance_account_type AS ENUM ('asset','liability','equity','revenue','expense');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_journal_status AS ENUM ('draft','pending_approval','posted','voided','reversed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE finance_journal_status ADD VALUE IF NOT EXISTS 'pending_approval';
ALTER TYPE finance_journal_status ADD VALUE IF NOT EXISTS 'reversed';
DO $$ BEGIN CREATE TYPE finance_asset_status AS ENUM ('active','disposed','fully_depreciated');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_depreciation_method AS ENUM ('straight_line','declining_balance');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_expense_report_status AS ENUM ('draft','submitted','pending_approval','approved','rejected','paid');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_fiscal_year_status AS ENUM ('open','closing','closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_payment_batch_status AS ENUM ('draft','pending_approval','approved','paid','reversed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_payment_direction AS ENUM ('inbound','outbound');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_payment_method AS ENUM ('bank_transfer','check','cash','card','other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_dimension_type AS ENUM ('cost_center','department','project','branch','business_unit','profit_center','custom');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS finance_accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  code            TEXT NOT NULL,
  name            TEXT NOT NULL,
  type            finance_account_type NOT NULL,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  parent_id       UUID,
  running_balance NUMERIC(20,4) NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_accounts_tenant_idx ON finance_accounts(tenant_id);
DO $$ BEGIN
  CREATE UNIQUE INDEX finance_accounts_tenant_code_idx ON finance_accounts(tenant_id, code);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS finance_fiscal_periods (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  name         TEXT NOT NULL,
  start_date   TIMESTAMPTZ NOT NULL,
  end_date     TIMESTAMPTZ NOT NULL,
  is_closed    BOOLEAN NOT NULL DEFAULT FALSE,
  fiscal_year  INTEGER NOT NULL,
  period_month INTEGER NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_fiscal_periods_tenant_idx ON finance_fiscal_periods(tenant_id);

CREATE TABLE IF NOT EXISTS finance_journal_entries (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  entry_number     TEXT NOT NULL,
  status           finance_journal_status NOT NULL DEFAULT 'draft',
  description      TEXT,
  reference_type   TEXT,
  reference_id     UUID,
  posted_by_id     UUID NOT NULL,
  posted_at        TIMESTAMPTZ,
  period_year      INTEGER NOT NULL,
  period_month     INTEGER NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_journal_entries_tenant_idx ON finance_journal_entries(tenant_id);
CREATE INDEX IF NOT EXISTS finance_journal_entries_status_idx ON finance_journal_entries(tenant_id, status);
DO $$ BEGIN
  ALTER TABLE finance_journal_entries ADD CONSTRAINT finance_journal_entries_tenant_entry_number_uniq UNIQUE (tenant_id, entry_number);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS finance_journal_lines (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  journal_entry_id    UUID NOT NULL REFERENCES finance_journal_entries(id) ON DELETE CASCADE,
  account_id          UUID NOT NULL REFERENCES finance_accounts(id),
  description         TEXT,
  debit               NUMERIC(20,4) NOT NULL DEFAULT 0,
  credit              NUMERIC(20,4) NOT NULL DEFAULT 0,
  currency            TEXT NOT NULL DEFAULT 'USD',
  analytic_account_id UUID
);
CREATE INDEX IF NOT EXISTS finance_journal_lines_entry_idx ON finance_journal_lines(journal_entry_id);

CREATE TABLE IF NOT EXISTS finance_vendor_invoices (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  vendor_id        UUID NOT NULL,
  invoice_number   TEXT NOT NULL,
  invoice_date     TIMESTAMPTZ NOT NULL,
  due_date         TIMESTAMPTZ NOT NULL,
  currency         TEXT NOT NULL DEFAULT 'USD',
  total            NUMERIC(20,4) NOT NULL,
  outstanding      NUMERIC(20,4) NOT NULL,
  status           TEXT NOT NULL DEFAULT 'pending',
  journal_entry_id UUID,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_vendor_invoices_tenant_idx ON finance_vendor_invoices(tenant_id);
CREATE INDEX IF NOT EXISTS finance_vendor_invoices_status_idx ON finance_vendor_invoices(tenant_id, status);
DO $$ BEGIN
  ALTER TABLE finance_vendor_invoices ADD CONSTRAINT finance_vendor_invoices_tenant_invoice_number_uniq UNIQUE (tenant_id, invoice_number);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS finance_vendor_invoices_tenant_vendor_idx ON finance_vendor_invoices(tenant_id, vendor_id);

CREATE TABLE IF NOT EXISTS finance_customer_invoices (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  customer_id      UUID,
  invoice_number   TEXT NOT NULL,
  invoice_date     TIMESTAMPTZ NOT NULL,
  due_date         TIMESTAMPTZ,
  currency         TEXT NOT NULL DEFAULT 'USD',
  total            NUMERIC(20,4) NOT NULL,
  outstanding      NUMERIC(20,4) NOT NULL,
  status           TEXT NOT NULL DEFAULT 'issued',
  journal_entry_id UUID,
  commerce_invoice_id UUID,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_customer_invoices_tenant_idx ON finance_customer_invoices(tenant_id);
CREATE INDEX IF NOT EXISTS finance_customer_invoices_status_idx ON finance_customer_invoices(tenant_id, status);
CREATE INDEX IF NOT EXISTS finance_invoices_commerce_idx ON finance_customer_invoices(commerce_invoice_id);
DO $$ BEGIN
  ALTER TABLE finance_customer_invoices ADD CONSTRAINT finance_customer_invoices_tenant_invoice_number_uniq UNIQUE (tenant_id, invoice_number);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS finance_fixed_assets (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                UUID NOT NULL,
  name                     TEXT NOT NULL,
  asset_code               TEXT NOT NULL,
  category                 TEXT,
  status                   finance_asset_status NOT NULL DEFAULT 'active',
  depreciation_method      finance_depreciation_method NOT NULL DEFAULT 'straight_line',
  purchase_date            TIMESTAMPTZ NOT NULL,
  purchase_cost            NUMERIC(20,4) NOT NULL,
  salvage_value            NUMERIC(20,4) NOT NULL DEFAULT 0,
  useful_life_months       INTEGER NOT NULL,
  accumulated_depreciation NUMERIC(20,4) NOT NULL DEFAULT 0,
  net_book_value           NUMERIC(20,4) NOT NULL,
  currency                 TEXT NOT NULL DEFAULT 'USD',
  account_id               UUID REFERENCES finance_accounts(id),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_fixed_assets_tenant_idx ON finance_fixed_assets(tenant_id);

CREATE TABLE IF NOT EXISTS finance_bank_accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  name            TEXT NOT NULL,
  bank_name       TEXT NOT NULL,
  account_number  TEXT,
  currency        TEXT NOT NULL DEFAULT 'USD',
  current_balance NUMERIC(20,4) NOT NULL DEFAULT 0,
  gl_account_id   UUID REFERENCES finance_accounts(id),
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finance_bank_statement_lines (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  bank_account_id  UUID NOT NULL REFERENCES finance_bank_accounts(id),
  transaction_date TIMESTAMPTZ NOT NULL,
  description      TEXT NOT NULL,
  amount           NUMERIC(20,4) NOT NULL,
  currency         TEXT NOT NULL DEFAULT 'USD',
  is_reconciled    BOOLEAN NOT NULL DEFAULT FALSE,
  journal_entry_id UUID,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_bank_statement_lines_account_idx ON finance_bank_statement_lines(bank_account_id);

CREATE TABLE IF NOT EXISTS finance_expense_reports (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  submitted_by_id  UUID NOT NULL,
  title            TEXT NOT NULL,
  description      TEXT,
  total_amount     NUMERIC(20,4) NOT NULL,
  currency         TEXT NOT NULL DEFAULT 'USD',
  status           finance_expense_report_status NOT NULL DEFAULT 'draft',
  approved_by_id   UUID,
  approved_at      TIMESTAMPTZ,
  rejected_by_id   UUID,
  rejected_at      TIMESTAMPTZ,
  rejection_reason TEXT,
  workflow_run_id  UUID,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_expense_reports_tenant_idx ON finance_expense_reports(tenant_id);

CREATE TABLE IF NOT EXISTS finance_expense_line_items (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  expense_report_id UUID NOT NULL REFERENCES finance_expense_reports(id),
  description       TEXT NOT NULL,
  amount            NUMERIC(20,4) NOT NULL,
  category          TEXT,
  receipt_file_id   UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finance_depreciation_runs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  asset_id            UUID NOT NULL REFERENCES finance_fixed_assets(id),
  period_year         INTEGER NOT NULL,
  period_month        INTEGER NOT NULL,
  depreciation_amount NUMERIC(20,4) NOT NULL,
  journal_entry_id    UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX finance_depreciation_runs_unique_idx ON finance_depreciation_runs(tenant_id, asset_id, period_year, period_month);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS finance_tax_rates (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL,
  name       TEXT NOT NULL,
  rate       NUMERIC(8,4) NOT NULL,
  tax_type   TEXT NOT NULL DEFAULT 'vat',
  account_id UUID REFERENCES finance_accounts(id),
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  country    TEXT,
  region     TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finance_exchange_rates (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  from_currency  VARCHAR(8) NOT NULL,
  to_currency    VARCHAR(8) NOT NULL,
  rate           NUMERIC(14,8) NOT NULL,
  effective_date TIMESTAMPTZ NOT NULL,
  source         TEXT NOT NULL DEFAULT 'manual',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finance_analytic_accounts (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL,
  code       TEXT NOT NULL,
  name       TEXT NOT NULL,
  type       TEXT NOT NULL DEFAULT 'cost_center',
  parent_id  UUID,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finance_budgets (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  fiscal_year INTEGER NOT NULL,
  status      TEXT NOT NULL DEFAULT 'draft',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finance_budget_lines (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  budget_id           UUID NOT NULL REFERENCES finance_budgets(id),
  tenant_id           UUID NOT NULL,
  analytic_account_id UUID,
  account_id          UUID NOT NULL REFERENCES finance_accounts(id),
  period_month        INTEGER NOT NULL,
  planned_amount      NUMERIC(20,4) NOT NULL,
  currency            TEXT NOT NULL DEFAULT 'USD'
);

CREATE TABLE IF NOT EXISTS finance_recurring_entries (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT,
  frequency     TEXT NOT NULL,
  day_of_month  INTEGER NOT NULL DEFAULT 1,
  next_run_date TIMESTAMPTZ NOT NULL,
  last_run_date TIMESTAMPTZ,
  end_date      TIMESTAMPTZ,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  journal_lines JSONB NOT NULL,
  currency      TEXT NOT NULL DEFAULT 'USD',
  total_amount  NUMERIC(20,4) NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finance_fiscal_positions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  name         TEXT NOT NULL,
  country      TEXT,
  region       TEXT,
  tax_mappings JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- hr-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE hr_employment_type AS ENUM ('full_time','part_time','contractor','intern','freelance');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE hr_employment_status AS ENUM ('active','on_leave','terminated');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE hr_leave_type AS ENUM ('annual','sick','maternity','paternity','unpaid','custom');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE hr_leave_status AS ENUM ('pending','approved','rejected','cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE hr_applicant_stage AS ENUM ('applied','screening','interview','technical_assessment','hr_interview','manager_interview','offer','accepted','hired','rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE hr_payroll_status AS ENUM ('draft','submitted','approved','processed','paid','voided');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE hr_review_status AS ENUM ('draft','submitted','acknowledged');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- Enum extension guards: on a fresh DB the CREATE TYPE above already has the
-- full value set; on a re-run where the type pre-exists (e.g. after migration
-- 023) ADD VALUE IF NOT EXISTS makes init.sql converge to the same set.
ALTER TYPE hr_employment_type ADD VALUE IF NOT EXISTS 'intern';
ALTER TYPE hr_employment_type ADD VALUE IF NOT EXISTS 'freelance';
ALTER TYPE hr_leave_type ADD VALUE IF NOT EXISTS 'maternity';
ALTER TYPE hr_leave_type ADD VALUE IF NOT EXISTS 'paternity';
ALTER TYPE hr_leave_type ADD VALUE IF NOT EXISTS 'custom';
ALTER TYPE hr_applicant_stage ADD VALUE IF NOT EXISTS 'technical_assessment';
ALTER TYPE hr_applicant_stage ADD VALUE IF NOT EXISTS 'hr_interview';
ALTER TYPE hr_applicant_stage ADD VALUE IF NOT EXISTS 'manager_interview';
ALTER TYPE hr_applicant_stage ADD VALUE IF NOT EXISTS 'accepted';
ALTER TYPE hr_payroll_status ADD VALUE IF NOT EXISTS 'submitted';
ALTER TYPE hr_payroll_status ADD VALUE IF NOT EXISTS 'approved';
ALTER TYPE hr_payroll_status ADD VALUE IF NOT EXISTS 'voided';

CREATE TABLE IF NOT EXISTS hr_departments (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  name                 TEXT NOT NULL,
  parent_department_id UUID,
  manager_id           UUID,
  cost_center_id       UUID,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_departments_tenant_idx ON hr_departments(tenant_id);

CREATE TABLE IF NOT EXISTS hr_employees (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  user_id            UUID,
  employee_number    TEXT NOT NULL,
  first_name         TEXT NOT NULL,
  last_name          TEXT NOT NULL,
  email              TEXT NOT NULL,
  hire_date          TIMESTAMPTZ NOT NULL,
  employment_type    hr_employment_type NOT NULL DEFAULT 'full_time',
  department         TEXT,
  department_id      UUID REFERENCES hr_departments(id),
  job_title          TEXT,
  manager_id         UUID,
  status             hr_employment_status NOT NULL DEFAULT 'active',
  terminated_at      TIMESTAMPTZ,
  termination_reason TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_employees_tenant_idx ON hr_employees(tenant_id);
CREATE INDEX IF NOT EXISTS hr_employees_status_idx ON hr_employees(tenant_id, status);

CREATE TABLE IF NOT EXISTS hr_compensation (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL REFERENCES hr_employees(id),
  salary         NUMERIC(15,2) NOT NULL,
  currency       TEXT NOT NULL DEFAULT 'USD',
  pay_frequency  TEXT NOT NULL DEFAULT 'monthly',
  effective_date TIMESTAMPTZ NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_leave_balances (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  employee_id  UUID NOT NULL REFERENCES hr_employees(id),
  leave_type   hr_leave_type NOT NULL,
  balance_days NUMERIC(6,2) NOT NULL DEFAULT 0,
  year         INTEGER NOT NULL
);
DO $$ BEGIN
  CREATE UNIQUE INDEX hr_leave_balances_unique_idx ON hr_leave_balances(tenant_id, employee_id, leave_type, year);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS hr_leave_requests (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL REFERENCES hr_employees(id),
  leave_type     hr_leave_type NOT NULL,
  start_date     TIMESTAMPTZ NOT NULL,
  end_date       TIMESTAMPTZ NOT NULL,
  duration_days  NUMERIC(6,2) NOT NULL,
  status         hr_leave_status NOT NULL DEFAULT 'pending',
  approved_by_id UUID,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_leave_requests_tenant_idx ON hr_leave_requests(tenant_id);
CREATE INDEX IF NOT EXISTS hr_leave_requests_status_idx ON hr_leave_requests(tenant_id, status);

CREATE TABLE IF NOT EXISTS hr_attendance (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  employee_id UUID NOT NULL REFERENCES hr_employees(id),
  date        TIMESTAMPTZ NOT NULL,
  clock_in    TIMESTAMPTZ,
  clock_out   TIMESTAMPTZ,
  total_hours NUMERIC(5,2)
);
CREATE INDEX IF NOT EXISTS hr_attendance_employee_idx ON hr_attendance(employee_id);

CREATE TABLE IF NOT EXISTS hr_job_postings (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  title           TEXT NOT NULL,
  department      TEXT,
  location        TEXT,
  employment_type hr_employment_type NOT NULL DEFAULT 'full_time',
  description     TEXT,
  requirements    TEXT,
  status          TEXT NOT NULL DEFAULT 'draft',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_job_postings_tenant_idx ON hr_job_postings(tenant_id);

CREATE TABLE IF NOT EXISTS hr_applicants (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  job_posting_id   UUID NOT NULL REFERENCES hr_job_postings(id),
  name             TEXT NOT NULL,
  email            TEXT NOT NULL,
  resume_file_id   UUID,
  application_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  stage            hr_applicant_stage NOT NULL DEFAULT 'applied',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_applicants_job_posting_idx ON hr_applicants(job_posting_id);

CREATE TABLE IF NOT EXISTS hr_applicant_stage_history (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  applicant_id  UUID NOT NULL REFERENCES hr_applicants(id),
  from_stage    hr_applicant_stage,
  to_stage      hr_applicant_stage NOT NULL,
  changed_by_id UUID NOT NULL,
  changed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_payroll_runs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  run_date     TIMESTAMPTZ NOT NULL,
  period_start TIMESTAMPTZ NOT NULL,
  period_end   TIMESTAMPTZ NOT NULL,
  status       hr_payroll_status NOT NULL DEFAULT 'draft',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_payslips (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  payroll_run_id UUID NOT NULL REFERENCES hr_payroll_runs(id),
  employee_id    UUID NOT NULL REFERENCES hr_employees(id),
  gross_pay      NUMERIC(15,2) NOT NULL,
  deductions     NUMERIC(15,2) NOT NULL DEFAULT 0,
  net_pay        NUMERIC(15,2) NOT NULL,
  currency       TEXT NOT NULL DEFAULT 'USD',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS hr_payslips_run_employee_uniq ON hr_payslips(payroll_run_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_deduction_rules (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  name               TEXT NOT NULL,
  type               TEXT NOT NULL,
  calculation_method TEXT NOT NULL,
  value              NUMERIC(10,4) NOT NULL DEFAULT 0,
  bracket_definition JSONB,
  applies_to         TEXT NOT NULL DEFAULT 'all',
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from     TIMESTAMPTZ NOT NULL,
  effective_to       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_payslip_deductions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL,
  payslip_id UUID NOT NULL REFERENCES hr_payslips(id),
  rule_id    UUID REFERENCES hr_deduction_rules(id),
  rule_name  TEXT NOT NULL,
  amount     NUMERIC(15,2) NOT NULL,
  currency   TEXT NOT NULL DEFAULT 'USD'
);

CREATE TABLE IF NOT EXISTS hr_performance_reviews (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL REFERENCES hr_employees(id),
  reviewer_id    UUID NOT NULL,
  review_period  TEXT NOT NULL,
  overall_rating INTEGER,
  status         hr_review_status NOT NULL DEFAULT 'draft',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_kpis (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  employee_id        UUID NOT NULL REFERENCES hr_employees(id),
  metric_name        TEXT NOT NULL,
  target_value       NUMERIC(15,4),
  actual_value       NUMERIC(15,4),
  measurement_period TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'active',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_employee_contracts (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL REFERENCES hr_employees(id),
  contract_type  TEXT NOT NULL DEFAULT 'permanent',
  start_date     TIMESTAMPTZ NOT NULL,
  end_date       TIMESTAMPTZ,
  wage_type      TEXT NOT NULL DEFAULT 'monthly',
  wage           NUMERIC(15,2) NOT NULL,
  currency       TEXT NOT NULL DEFAULT 'USD',
  trial_end_date TIMESTAMPTZ,
  status         TEXT NOT NULL DEFAULT 'draft',
  notes          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_benefits (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  type          TEXT NOT NULL,
  description   TEXT,
  provider_name TEXT,
  monthly_cost  NUMERIC(10,2),
  currency      TEXT NOT NULL DEFAULT 'USD',
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_employee_benefits (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL,
  employee_id           UUID NOT NULL REFERENCES hr_employees(id),
  benefit_id            UUID NOT NULL REFERENCES hr_benefits(id),
  enrolled_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  unenrolled_at         TIMESTAMPTZ,
  employee_contribution NUMERIC(10,2),
  employer_contribution NUMERIC(10,2),
  currency              TEXT NOT NULL DEFAULT 'USD',
  notes                 TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_leave_accrual_rules (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  name              TEXT NOT NULL,
  leave_type        hr_leave_type NOT NULL,
  accrual_method    TEXT NOT NULL DEFAULT 'monthly',
  accrual_amount    NUMERIC(6,2) NOT NULL,
  max_balance       NUMERIC(6,2),
  min_tenure_months INTEGER NOT NULL DEFAULT 0,
  applies_to        TEXT NOT NULL DEFAULT 'all',
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- procurement-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE procurement_pr_status AS ENUM ('draft','pending_approval','approved','rejected','converted');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE procurement_po_status AS ENUM ('draft','sent','acknowledged','partially_received','received','cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE procurement_shipment_status AS ENUM ('pending','picked_up','in_transit','out_for_delivery','delivered','failed_delivery','returned');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE procurement_rfq_status AS ENUM ('draft','sent','closed','awarded','cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS procurement_purchase_requests (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  requester_id     UUID NOT NULL,
  estimated_cost   NUMERIC(15,2),
  currency         TEXT NOT NULL DEFAULT 'USD',
  justification    TEXT,
  status           procurement_pr_status NOT NULL DEFAULT 'draft',
  approved_by_id   UUID,
  converted_po_id  UUID,
  planned_order_id UUID,
  sku_id           UUID,
  quantity         INTEGER,
  required_date    TIMESTAMPTZ,
  source           TEXT NOT NULL DEFAULT 'manual',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS procurement_purchase_orders (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  purchase_request_id UUID,
  vendor_id           UUID NOT NULL,
  po_number           TEXT NOT NULL,
  delivery_address    TEXT,
  payment_terms       TEXT,
  currency            TEXT NOT NULL DEFAULT 'USD',
  total               NUMERIC(15,2) NOT NULL DEFAULT 0,
  status              procurement_po_status NOT NULL DEFAULT 'draft',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_procurement_pos_tenant ON procurement_purchase_orders(tenant_id);

CREATE TABLE IF NOT EXISTS procurement_po_line_items (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  purchase_order_id UUID NOT NULL REFERENCES procurement_purchase_orders(id),
  sku_id            UUID,
  description       TEXT NOT NULL,
  quantity          INTEGER NOT NULL,
  received_quantity INTEGER NOT NULL DEFAULT 0,
  unit_cost         NUMERIC(15,2) NOT NULL,
  line_total        NUMERIC(15,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS procurement_warehouses (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL,
  name       TEXT NOT NULL,
  code       VARCHAR(20) NOT NULL,
  address    TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS procurement_warehouse_bins (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  warehouse_id UUID NOT NULL REFERENCES procurement_warehouses(id),
  bin_code     VARCHAR(50) NOT NULL,
  zone         TEXT NOT NULL DEFAULT 'storage',
  max_capacity INTEGER,
  is_active    BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS procurement_putaway_rules (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  warehouse_id     UUID NOT NULL REFERENCES procurement_warehouses(id),
  bin_id           UUID NOT NULL REFERENCES procurement_warehouse_bins(id),
  sku_id           UUID,
  product_category TEXT,
  priority         INTEGER NOT NULL DEFAULT 10,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS procurement_inventory (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  sku_id             UUID NOT NULL,
  warehouse_location TEXT NOT NULL,
  bin_id             UUID REFERENCES procurement_warehouse_bins(id),
  on_hand_quantity   INTEGER NOT NULL DEFAULT 0,
  reserved_quantity  INTEGER NOT NULL DEFAULT 0,
  available_quantity INTEGER NOT NULL DEFAULT 0,
  reorder_point      INTEGER NOT NULL DEFAULT 0,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_procurement_inventory_sku ON procurement_inventory(tenant_id, sku_id);

CREATE TABLE IF NOT EXISTS procurement_goods_receipts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  purchase_order_id UUID NOT NULL REFERENCES procurement_purchase_orders(id),
  received_by_id    UUID NOT NULL,
  received_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes             TEXT
);

CREATE TABLE IF NOT EXISTS procurement_goods_receipt_lines (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  goods_receipt_id   UUID NOT NULL REFERENCES procurement_goods_receipts(id),
  po_line_item_id    UUID NOT NULL REFERENCES procurement_po_line_items(id),
  sku_id             UUID,
  received_quantity  INTEGER NOT NULL,
  warehouse_location TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS procurement_inventory_transfers (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  sku_id            UUID NOT NULL,
  from_location     TEXT NOT NULL,
  to_location       TEXT NOT NULL,
  quantity          INTEGER NOT NULL,
  transferred_by_id UUID NOT NULL,
  transferred_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes             TEXT
);

CREATE TABLE IF NOT EXISTS procurement_shipments (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               UUID NOT NULL,
  sales_order_id          UUID,
  purchase_order_id       UUID,
  carrier_name            TEXT,
  tracking_number         TEXT,
  origin                  TEXT,
  destination             TEXT,
  estimated_delivery_date TIMESTAMPTZ,
  status                  procurement_shipment_status NOT NULL DEFAULT 'pending',
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS procurement_vendor_pricelists (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  vendor_id    UUID NOT NULL,
  sku_id       UUID NOT NULL,
  unit_cost    NUMERIC(15,4) NOT NULL,
  currency     TEXT NOT NULL DEFAULT 'USD',
  min_quantity INTEGER NOT NULL DEFAULT 1,
  valid_from   TIMESTAMPTZ,
  valid_to     TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS procurement_inventory_cost_layers (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL,
  sku_id                UUID NOT NULL,
  warehouse_location    TEXT NOT NULL,
  quantity              NUMERIC(10,4) NOT NULL,
  unit_cost             NUMERIC(15,4) NOT NULL,
  currency              TEXT NOT NULL DEFAULT 'USD',
  received_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  remaining_quantity    NUMERIC(10,4) NOT NULL,
  costing_method        TEXT NOT NULL DEFAULT 'fifo',
  goods_receipt_line_id UUID,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS procurement_lots (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  sku_id             UUID NOT NULL,
  lot_number         TEXT NOT NULL,
  quantity           NUMERIC(10,4) NOT NULL,
  remaining_quantity NUMERIC(10,4) NOT NULL,
  expiry_date        TIMESTAMPTZ,
  received_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  goods_receipt_id   UUID,
  notes              TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS procurement_serial_numbers (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  sku_id           UUID NOT NULL,
  serial_number    TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'in_stock',
  goods_receipt_id UUID,
  sold_order_id    UUID,
  received_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS procurement_landed_costs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  goods_receipt_id  UUID NOT NULL,
  name              TEXT NOT NULL,
  vendor_id         UUID,
  total_amount      NUMERIC(15,4) NOT NULL,
  currency          TEXT NOT NULL DEFAULT 'USD',
  allocation_method TEXT NOT NULL DEFAULT 'quantity',
  status            TEXT NOT NULL DEFAULT 'draft',
  validated_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS procurement_landed_cost_lines (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL,
  landed_cost_id        UUID NOT NULL REFERENCES procurement_landed_costs(id),
  goods_receipt_line_id UUID NOT NULL,
  sku_id                UUID NOT NULL,
  allocated_amount      NUMERIC(15,4) NOT NULL,
  currency              TEXT NOT NULL DEFAULT 'USD',
  quantity              NUMERIC(10,4),
  line_value            NUMERIC(15,4),
  weight                NUMERIC(10,4),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS procurement_demand_forecasts (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  sku_id              UUID NOT NULL,
  forecast_period     TEXT NOT NULL,
  forecasted_quantity INTEGER NOT NULL,
  manual_override     INTEGER,
  computed_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT procurement_demand_forecast_unique UNIQUE (tenant_id, sku_id, forecast_period)
);

CREATE TABLE IF NOT EXISTS procurement_rfqs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  rfq_number        TEXT NOT NULL,
  title             TEXT NOT NULL,
  description       TEXT,
  response_deadline TIMESTAMPTZ,
  status            procurement_rfq_status NOT NULL DEFAULT 'draft',
  created_by_id     UUID NOT NULL,
  awarded_vendor_id UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_procurement_rfqs_tenant ON procurement_rfqs(tenant_id);

CREATE TABLE IF NOT EXISTS procurement_rfq_vendors (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  rfq_id         UUID NOT NULL REFERENCES procurement_rfqs(id),
  vendor_id      UUID NOT NULL,
  sent_at        TIMESTAMPTZ,
  quoted_price   NUMERIC(15,2),
  currency       TEXT NOT NULL DEFAULT 'USD',
  lead_time_days INTEGER,
  notes          TEXT,
  responded_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_procurement_rfq_vendors_rfq ON procurement_rfq_vendors(rfq_id);

CREATE TABLE IF NOT EXISTS procurement_vendor_evaluations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  vendor_id           UUID NOT NULL,
  evaluated_by_id     UUID NOT NULL,
  period_year         INTEGER NOT NULL,
  period_month        INTEGER NOT NULL,
  quality_score       INTEGER NOT NULL CHECK (quality_score BETWEEN 1 AND 5),
  delivery_score      INTEGER NOT NULL CHECK (delivery_score BETWEEN 1 AND 5),
  pricing_score       INTEGER NOT NULL CHECK (pricing_score BETWEEN 1 AND 5),
  communication_score INTEGER NOT NULL CHECK (communication_score BETWEEN 1 AND 5),
  overall_score       NUMERIC(4,2) NOT NULL,
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT procurement_vendor_eval_unique UNIQUE (tenant_id, vendor_id, period_year, period_month)
);
CREATE INDEX IF NOT EXISTS idx_procurement_vendor_evals_vendor ON procurement_vendor_evaluations(tenant_id, vendor_id);

-- =============================================================================
-- mrp-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE mrp_bom_status AS ENUM ('draft','pending_approval','active','obsolete');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE mrp_bom_type AS ENUM ('engineering','manufacturing','phantom','alternative','template');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE mrp_work_order_status AS ENUM ('draft','planned','approved','released','in_progress','paused','blocked','completed','closed','cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE mrp_inspection_outcome AS ENUM ('pass','fail','conditional_pass');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE mrp_defect_status AS ENUM ('open','under_review','resolved','closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE mrp_defect_severity AS ENUM ('low','medium','high','critical');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE mrp_ncr_status AS ENUM ('open','investigating','approved','rejected','closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE mrp_capa_status AS ENUM ('open','in_progress','implemented','verified','closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE mrp_quality_stage AS ENUM ('incoming','in_process','final','random');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS mrp_boms (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  branch_id     UUID,
  parent_sku_id UUID NOT NULL,
  version       TEXT NOT NULL,
  type          mrp_bom_type NOT NULL DEFAULT 'manufacturing',
  status        mrp_bom_status NOT NULL DEFAULT 'draft',
  description   TEXT,
  effective_from TIMESTAMPTZ,
  effective_to   TIMESTAMPTZ,
  is_locked     BOOLEAN NOT NULL DEFAULT FALSE,
  is_template   BOOLEAN NOT NULL DEFAULT FALSE,
  template_name TEXT,
  base_bom_id   UUID,
  approved_by_id UUID,
  approved_at   TIMESTAMPTZ,
  created_by_id UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mrp_boms_tenant_idx ON mrp_boms(tenant_id);
CREATE INDEX IF NOT EXISTS mrp_boms_parent_sku_idx ON mrp_boms(tenant_id, parent_sku_id, status);

CREATE TABLE IF NOT EXISTS mrp_bom_items (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  bom_id           UUID NOT NULL REFERENCES mrp_boms(id),
  component_sku_id UUID NOT NULL,
  child_bom_id     UUID,
  quantity         NUMERIC(15,4) NOT NULL,
  unit             TEXT NOT NULL DEFAULT 'each',
  sequence         INTEGER NOT NULL DEFAULT 0,
  scrap_percentage NUMERIC(8,4) NOT NULL DEFAULT 0,
  yield_percentage NUMERIC(8,4) NOT NULL DEFAULT 100,
  is_optional      BOOLEAN NOT NULL DEFAULT FALSE,
  substitute_group_id UUID,
  is_phantom       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mrp_bom_items_bom_idx ON mrp_bom_items(bom_id);
CREATE INDEX IF NOT EXISTS mrp_bom_items_component_idx ON mrp_bom_items(bom_id, component_sku_id);

CREATE TABLE IF NOT EXISTS mrp_bom_substitutes (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  bom_id           UUID NOT NULL REFERENCES mrp_boms(id) ON DELETE CASCADE,
  group_id         UUID NOT NULL,
  component_sku_id UUID NOT NULL,
  priority         INTEGER NOT NULL DEFAULT 1,
  is_preferred     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mrp_bom_substitutes_bom_idx ON mrp_bom_substitutes(bom_id);

CREATE TABLE IF NOT EXISTS mrp_bom_approvals (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  bom_id         UUID NOT NULL REFERENCES mrp_boms(id) ON DELETE CASCADE,
  requested_by_id UUID NOT NULL,
  approver_id    UUID,
  status         TEXT NOT NULL DEFAULT 'pending',
  decision_notes TEXT,
  decided_at     TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mrp_bom_approvals_bom_idx ON mrp_bom_approvals(bom_id);

CREATE TABLE IF NOT EXISTS mrp_work_centers (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  branch_id         UUID,
  name              TEXT NOT NULL,
  code              TEXT NOT NULL,
  capacity_per_hour NUMERIC(8,2) NOT NULL DEFAULT 1,
  cost_per_hour     NUMERIC(10,2),
  currency          TEXT NOT NULL DEFAULT 'USD',
  calendar_id       UUID,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mrp_routings (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  branch_id      UUID,
  name           TEXT NOT NULL,
  product_sku_id UUID NOT NULL,
  version        TEXT NOT NULL DEFAULT 'A',
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  is_locked      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mrp_routing_operations (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  routing_id            UUID NOT NULL REFERENCES mrp_routings(id),
  tenant_id             UUID NOT NULL,
  sequence              INTEGER NOT NULL,
  operation_name        TEXT NOT NULL,
  work_center_id        UUID NOT NULL REFERENCES mrp_work_centers(id),
  setup_time_minutes    INTEGER NOT NULL DEFAULT 0,
  cycle_time_minutes    INTEGER NOT NULL DEFAULT 0,
  queue_time_minutes    INTEGER NOT NULL DEFAULT 0,
  move_time_minutes     INTEGER NOT NULL DEFAULT 0,
  machine_cost_per_hour NUMERIC(10,2),
  labor_cost_per_hour   NUMERIC(10,2),
  work_instructions     JSONB,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mrp_work_orders (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  branch_id        UUID,
  product_sku_id   UUID NOT NULL,
  bom_id           UUID NOT NULL REFERENCES mrp_boms(id),
  bom_version      TEXT NOT NULL,
  planned_quantity INTEGER NOT NULL,
  actual_quantity  INTEGER DEFAULT 0,
  scheduled_start  TIMESTAMPTZ NOT NULL,
  scheduled_end    TIMESTAMPTZ NOT NULL,
  actual_start     TIMESTAMPTZ,
  actual_end       TIMESTAMPTZ,
  work_center      TEXT,
  available_hours  NUMERIC(8,2),
  scheduled_hours  NUMERIC(8,2),
  batch_number     TEXT,
  priority         INTEGER NOT NULL DEFAULT 5,
  status           mrp_work_order_status NOT NULL DEFAULT 'draft',
  paused_at        TIMESTAMPTZ,
  block_reason     TEXT,
  released_at      TIMESTAMPTZ,
  completed_at     TIMESTAMPTZ,
  created_by_id    UUID NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mrp_work_orders_tenant_idx ON mrp_work_orders(tenant_id);
CREATE INDEX IF NOT EXISTS mrp_work_orders_status_idx ON mrp_work_orders(tenant_id, status);

CREATE TABLE IF NOT EXISTS mrp_work_order_status_history (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  work_order_id UUID NOT NULL REFERENCES mrp_work_orders(id) ON DELETE CASCADE,
  from_status   TEXT,
  to_status     TEXT NOT NULL,
  changed_by_id UUID NOT NULL,
  notes         TEXT,
  changed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mrp_wo_status_history_wo_idx ON mrp_work_order_status_history(work_order_id);
CREATE INDEX IF NOT EXISTS mrp_wo_status_history_tenant_idx ON mrp_work_order_status_history(tenant_id, work_order_id, changed_at DESC);

CREATE TABLE IF NOT EXISTS mrp_work_order_operations (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  work_order_id        UUID NOT NULL REFERENCES mrp_work_orders(id),
  routing_operation_id UUID REFERENCES mrp_routing_operations(id),
  sequence             INTEGER NOT NULL,
  operation_name       TEXT NOT NULL,
  work_center_id       UUID NOT NULL REFERENCES mrp_work_centers(id),
  setup_time_minutes   INTEGER NOT NULL DEFAULT 0,
  cycle_time_minutes   INTEGER NOT NULL DEFAULT 0,
  scheduled_start      TIMESTAMPTZ,
  scheduled_end        TIMESTAMPTZ,
  actual_start         TIMESTAMPTZ,
  actual_end           TIMESTAMPTZ,
  status               TEXT NOT NULL DEFAULT 'pending',
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mrp_quality_inspections (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  work_order_id    UUID,
  goods_receipt_id UUID,
  inspector_id     UUID NOT NULL,
  product_sku_id   UUID NOT NULL,
  stage            mrp_quality_stage NOT NULL DEFAULT 'final',
  inspection_plan_id UUID,
  sample_size      INTEGER NOT NULL,
  pass_quantity    INTEGER NOT NULL DEFAULT 0,
  fail_quantity    INTEGER NOT NULL DEFAULT 0,
  outcome          mrp_inspection_outcome NOT NULL,
  notes            TEXT,
  inspected_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mrp_quality_inspections_tenant_idx ON mrp_quality_inspections(tenant_id);

CREATE TABLE IF NOT EXISTS mrp_defects (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  inspection_id     UUID NOT NULL REFERENCES mrp_quality_inspections(id),
  product_sku_id    UUID NOT NULL,
  defect_type       TEXT NOT NULL,
  severity          mrp_defect_severity NOT NULL DEFAULT 'medium',
  description       TEXT,
  corrective_action TEXT,
  status            mrp_defect_status NOT NULL DEFAULT 'open',
  resolved_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mrp_capacity_calendars (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  branch_id           UUID,
  name                TEXT NOT NULL,
  standard_start_time TEXT NOT NULL,
  standard_end_time   TEXT NOT NULL,
  work_days           TEXT[] NOT NULL,
  is_default          BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mrp_capacity_exceptions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  calendar_id    UUID NOT NULL REFERENCES mrp_capacity_calendars(id),
  exception_date DATE NOT NULL,
  exception_type TEXT NOT NULL,
  notes          TEXT
);

CREATE TABLE IF NOT EXISTS mrp_calculation_runs (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  branch_id          UUID,
  status             TEXT NOT NULL DEFAULT 'running',
  triggered_by_id    UUID NOT NULL,
  started_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at       TIMESTAMPTZ,
  capacity_conflicts JSONB,
  mode               TEXT NOT NULL DEFAULT 'live'
);

CREATE TABLE IF NOT EXISTS mrp_planned_orders (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  branch_id           UUID,
  run_id              UUID NOT NULL REFERENCES mrp_calculation_runs(id),
  material_sku_id     UUID NOT NULL,
  quantity            NUMERIC(10,4) NOT NULL,
  due_date            TIMESTAMPTZ NOT NULL,
  estimated_cost      NUMERIC(15,2),
  cost_staleness      BOOLEAN NOT NULL DEFAULT FALSE,
  status              TEXT NOT NULL DEFAULT 'open',
  category            TEXT,
  purchase_request_id UUID,
  is_manual_override  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mrp_planned_orders_tenant_idx ON mrp_planned_orders(tenant_id);

CREATE TABLE IF NOT EXISTS mrp_ncrs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  ncr_number    TEXT NOT NULL,
  product_sku_id UUID NOT NULL,
  source        TEXT NOT NULL DEFAULT 'inspection',
  source_id     UUID,
  description   TEXT NOT NULL,
  severity      mrp_defect_severity NOT NULL DEFAULT 'medium',
  status        mrp_ncr_status NOT NULL DEFAULT 'open',
  root_cause    TEXT,
  disposition   TEXT,
  action_required TEXT,
  created_by_id UUID NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mrp_ncrs_tenant_idx ON mrp_ncrs(tenant_id);
CREATE INDEX IF NOT EXISTS mrp_ncrs_status_idx ON mrp_ncrs(tenant_id, status);
DO $$ BEGIN
  CREATE UNIQUE INDEX mrp_ncrs_number_tenant_idx ON mrp_ncrs(tenant_id, ncr_number);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS mrp_capa (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  ncr_id            UUID REFERENCES mrp_ncrs(id) ON DELETE SET NULL,
  capa_number       TEXT NOT NULL,
  title             TEXT NOT NULL,
  category          TEXT NOT NULL DEFAULT 'corrective',
  status            mrp_capa_status NOT NULL DEFAULT 'open',
  root_cause        TEXT,
  corrective_action TEXT,
  preventive_action TEXT,
  responsible_by_id UUID,
  due_date          TIMESTAMPTZ,
  verified_by_id    UUID,
  verified_at       TIMESTAMPTZ,
  created_by_id     UUID NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mrp_capa_tenant_idx ON mrp_capa(tenant_id);
CREATE INDEX IF NOT EXISTS mrp_capa_status_idx ON mrp_capa(tenant_id, status);
DO $$ BEGIN
  CREATE UNIQUE INDEX mrp_capa_number_tenant_idx ON mrp_capa(tenant_id, capa_number);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS mrp_inspection_plans (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  product_sku_id      UUID NOT NULL,
  name                TEXT NOT NULL,
  stage               mrp_quality_stage NOT NULL DEFAULT 'incoming',
  sample_size         INTEGER NOT NULL DEFAULT 5,
  acceptance_criteria TEXT,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mrp_inspection_plans_tenant_idx ON mrp_inspection_plans(tenant_id);

-- =============================================================================
-- marketing-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE marketing_campaign_type AS ENUM ('email','event','social','paid');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE marketing_campaign_status AS ENUM ('draft','active','paused','completed','cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE marketing_member_type AS ENUM ('contact','lead','opportunity');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE marketing_email_event_type AS ENUM ('delivered','opened','clicked','bounced','unsubscribed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE marketing_scoring_signal_type AS ENUM ('demographic','engagement','behavioral');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS marketing_campaigns (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  name             TEXT NOT NULL,
  type             marketing_campaign_type NOT NULL,
  start_date       TIMESTAMPTZ,
  end_date         TIMESTAMPTZ,
  budget           NUMERIC(15,2),
  spent            NUMERIC(15,2) DEFAULT 0,
  approval_status  TEXT,
  approved_by      UUID,
  approved_at      TIMESTAMPTZ,
  rejection_reason TEXT,
  template_id      UUID,
  parent_campaign_id UUID REFERENCES marketing_campaigns(id),
  status           marketing_campaign_status NOT NULL DEFAULT 'draft',
  branch_id        UUID,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS marketing_campaigns_tenant_idx ON marketing_campaigns(tenant_id);
CREATE INDEX IF NOT EXISTS marketing_campaigns_status_idx ON marketing_campaigns(tenant_id, status);
CREATE INDEX IF NOT EXISTS marketing_campaigns_parent_idx ON marketing_campaigns(parent_campaign_id);

CREATE TABLE IF NOT EXISTS marketing_campaign_members (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  campaign_id     UUID NOT NULL REFERENCES marketing_campaigns(id) ON DELETE CASCADE,
  member_id       UUID NOT NULL,
  member_type     marketing_member_type NOT NULL,
  enrolled_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  unsubscribed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS marketing_campaign_members_campaign_idx ON marketing_campaign_members(campaign_id);
CREATE INDEX IF NOT EXISTS marketing_campaign_members_campaign_member_type_idx ON marketing_campaign_members(campaign_id, member_id, member_type);
CREATE INDEX IF NOT EXISTS leads_converted_opportunity_idx ON leads(converted_opportunity_id);

-- Sales forecasting: frozen/historical forecast snapshots (3.1.8). Each row
-- preserves a point-in-time forecast for a tenant+branch+period so forecasts
-- can be frozen, approved by managers, and reviewed historically.
CREATE TABLE IF NOT EXISTS sales_forecasts (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  branch_id        UUID,
  period           TEXT NOT NULL,
  frozen_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  frozen_by        UUID,
  is_frozen        BOOLEAN NOT NULL DEFAULT TRUE,
  pipeline         NUMERIC(15,2) NOT NULL DEFAULT 0,
  best_case        NUMERIC(15,2) NOT NULL DEFAULT 0,
  commit           NUMERIC(15,2) NOT NULL DEFAULT 0,
  closed_won       NUMERIC(15,2) NOT NULL DEFAULT 0,
  quota            NUMERIC(15,2) NOT NULL DEFAULT 0,
  approval_status  TEXT NOT NULL DEFAULT 'draft',
  approved_by      UUID,
  approved_at      TIMESTAMPTZ,
  rejection_reason TEXT,
  snapshot         JSONB NOT NULL DEFAULT '{}',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS sales_forecasts_tenant_period_idx ON sales_forecasts(tenant_id, period);
CREATE INDEX IF NOT EXISTS sales_forecasts_branch_idx ON sales_forecasts(tenant_id, branch_id);

CREATE TABLE IF NOT EXISTS marketing_email_sends (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  campaign_id        UUID NOT NULL REFERENCES marketing_campaigns(id) ON DELETE CASCADE,
  subject            TEXT NOT NULL,
  html_body          TEXT NOT NULL,
  text_body          TEXT,
  recipient_list_ids JSONB NOT NULL DEFAULT '[]',
  scheduled_at       TIMESTAMPTZ,
  sent_at            TIMESTAMPTZ,
  status             TEXT NOT NULL DEFAULT 'draft',
  total_recipients   INTEGER NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS marketing_email_sends_campaign_idx ON marketing_email_sends(campaign_id);

CREATE TABLE IF NOT EXISTS marketing_email_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  campaign_id  UUID NOT NULL REFERENCES marketing_campaigns(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL,
  event_type   marketing_email_event_type NOT NULL,
  occurred_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metadata     JSONB
);
CREATE INDEX IF NOT EXISTS marketing_email_events_campaign_idx ON marketing_email_events(campaign_id);
CREATE INDEX IF NOT EXISTS marketing_email_events_type_idx ON marketing_email_events(campaign_id, event_type);

CREATE TABLE IF NOT EXISTS marketing_automation_sequences (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  name           TEXT NOT NULL,
  trigger_type   TEXT NOT NULL,
  trigger_config JSONB NOT NULL DEFAULT '{}',
  steps          JSONB NOT NULL DEFAULT '[]',
  nodes          JSONB NOT NULL DEFAULT '[]',
  edges          JSONB NOT NULL DEFAULT '[]',
  is_active      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS marketing_automation_sequences_tenant_idx ON marketing_automation_sequences(tenant_id);

CREATE TABLE IF NOT EXISTS marketing_automation_runs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  sequence_id   UUID NOT NULL REFERENCES marketing_automation_sequences(id) ON DELETE CASCADE,
  contact_id    UUID NOT NULL,
  current_step  INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'running',
  started_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at  TIMESTAMPTZ,
  error_message TEXT
);
CREATE INDEX IF NOT EXISTS marketing_automation_runs_sequence_idx ON marketing_automation_runs(sequence_id);

CREATE TABLE IF NOT EXISTS marketing_lead_scores (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               UUID NOT NULL,
  lead_id                 UUID NOT NULL,
  score                   INTEGER NOT NULL DEFAULT 0,
  qualification_threshold INTEGER NOT NULL DEFAULT 100,
  is_qualified            BOOLEAN NOT NULL DEFAULT FALSE,
  computed_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX marketing_lead_scores_lead_idx ON marketing_lead_scores(tenant_id, lead_id);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS marketing_scoring_rules (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  signal_type marketing_scoring_signal_type NOT NULL,
  model_id       UUID,
  rule_category  TEXT,
  decay_pct      NUMERIC,
  condition   JSONB NOT NULL,
  points      INTEGER NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS marketing_scoring_rules_tenant_idx ON marketing_scoring_rules(tenant_id);

-- =============================================================================
-- commerce-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE commerce_order_status AS ENUM ('draft','confirmed','in_fulfillment','partially_shipped','shipped','delivered','cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE commerce_contract_status AS ENUM ('draft','active','expired','terminated','renewed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE commerce_billing_frequency AS ENUM ('monthly','quarterly','annual');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS commerce_orders (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  quotation_id        UUID,
  customer_id         UUID REFERENCES crm_accounts(id) ON DELETE SET NULL,
  order_number        TEXT NOT NULL,
  status              commerce_order_status NOT NULL DEFAULT 'draft',
  currency            TEXT NOT NULL DEFAULT 'USD',
  subtotal            NUMERIC(15,2) NOT NULL DEFAULT 0,
  tax_amount          NUMERIC(15,2) NOT NULL DEFAULT 0,
  total               NUMERIC(15,2) NOT NULL DEFAULT 0,
  confirmed_at        TIMESTAMPTZ,
  cancelled_at        TIMESTAMPTZ,
  cancellation_reason TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS commerce_orders_tenant_idx ON commerce_orders(tenant_id);
DO $$ BEGIN
  ALTER TABLE commerce_orders ADD CONSTRAINT commerce_orders_tenant_order_number_uniq UNIQUE (tenant_id, order_number);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS commerce_orders_tenant_customer_idx ON commerce_orders(tenant_id, customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS commerce_orders_tenant_quotation_uniq ON commerce_orders (tenant_id, quotation_id) WHERE quotation_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS commerce_order_line_items (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  order_id         UUID NOT NULL REFERENCES commerce_orders(id) ON DELETE CASCADE,
  sku_id           UUID,
  description      TEXT NOT NULL,
  quantity         INTEGER NOT NULL,
  shipped_quantity INTEGER NOT NULL DEFAULT 0,
  unit_price       NUMERIC(15,2) NOT NULL,
  line_total       NUMERIC(15,2) NOT NULL
);
CREATE INDEX IF NOT EXISTS commerce_order_line_items_order_idx ON commerce_order_line_items(order_id);

CREATE TABLE IF NOT EXISTS commerce_contracts (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               UUID NOT NULL,
  customer_id             UUID,
  predecessor_contract_id UUID,
  start_date              TIMESTAMPTZ NOT NULL,
  end_date                TIMESTAMPTZ NOT NULL,
  value                   NUMERIC(15,2) NOT NULL,
  payment_terms           TEXT,
  billing_frequency       commerce_billing_frequency,
  status                  commerce_contract_status NOT NULL DEFAULT 'draft',
  renewal_notice_days     INTEGER NOT NULL DEFAULT 30,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS commerce_contracts_tenant_idx ON commerce_contracts(tenant_id);

CREATE TABLE IF NOT EXISTS commerce_invoices (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  order_id            UUID,
  contract_id         UUID,
  credit_note_for_id  UUID,
  invoice_number      TEXT NOT NULL,
  invoice_date        TIMESTAMPTZ NOT NULL,
  due_date            TIMESTAMPTZ,
  currency            TEXT NOT NULL DEFAULT 'USD',
  total               NUMERIC(15,2) NOT NULL,
  outstanding_balance NUMERIC(15,2) NOT NULL,
  status              TEXT NOT NULL DEFAULT 'issued',
  paid_at             TIMESTAMPTZ,
  payment_method      TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS commerce_invoices_tenant_idx ON commerce_invoices(tenant_id);

CREATE TABLE IF NOT EXISTS commerce_billing_schedules (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  contract_id       UUID NOT NULL REFERENCES commerce_contracts(id) ON DELETE CASCADE,
  frequency         commerce_billing_frequency NOT NULL,
  next_billing_date TIMESTAMPTZ NOT NULL,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS commerce_billing_schedules_tenant_idx ON commerce_billing_schedules(tenant_id);

CREATE TABLE IF NOT EXISTS commerce_return_orders (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  original_order_id UUID NOT NULL REFERENCES commerce_orders(id),
  return_number     TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'draft',
  reason            TEXT NOT NULL,
  notes             TEXT,
  requested_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  received_at       TIMESTAMPTZ,
  completed_at      TIMESTAMPTZ,
  credit_note_id    UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS commerce_return_orders_tenant_idx ON commerce_return_orders(tenant_id);

CREATE TABLE IF NOT EXISTS commerce_return_order_lines (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              UUID NOT NULL,
  return_order_id        UUID NOT NULL REFERENCES commerce_return_orders(id) ON DELETE CASCADE,
  original_order_line_id UUID NOT NULL,
  sku_id                 UUID NOT NULL,
  quantity               NUMERIC(10,4) NOT NULL,
  unit_price             NUMERIC(15,2) NOT NULL,
  currency               TEXT NOT NULL DEFAULT 'USD',
  condition              TEXT NOT NULL DEFAULT 'resalable',
  restock_location       TEXT
);

CREATE TABLE IF NOT EXISTS commerce_subscriptions (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  customer_id          UUID,
  contract_id          UUID,
  plan_name            TEXT NOT NULL,
  seats                INTEGER NOT NULL DEFAULT 1,
  mrr                  NUMERIC(15,2) NOT NULL DEFAULT 0,
  currency             TEXT NOT NULL DEFAULT 'USD',
  billing_cycle        commerce_billing_frequency NOT NULL DEFAULT 'monthly',
  status               TEXT NOT NULL DEFAULT 'active',
  current_period_start TIMESTAMPTZ NOT NULL,
  current_period_end   TIMESTAMPTZ NOT NULL,
  cancelled_at         TIMESTAMPTZ,
  trial_ends_at        TIMESTAMPTZ,
  metadata             JSONB,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS commerce_subscriptions_tenant_idx ON commerce_subscriptions(tenant_id);
CREATE INDEX IF NOT EXISTS commerce_subscriptions_customer_idx ON commerce_subscriptions(customer_id);

CREATE TABLE IF NOT EXISTS commerce_usage_events (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  subscription_id      UUID NOT NULL REFERENCES commerce_subscriptions(id),
  metric_name          TEXT NOT NULL,
  quantity             NUMERIC(15,4) NOT NULL,
  unit_price           NUMERIC(15,6),
  recorded_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  billing_period_start TIMESTAMPTZ NOT NULL,
  billing_period_end   TIMESTAMPTZ NOT NULL,
  invoice_id           UUID,
  metadata             JSONB,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS commerce_usage_events_tenant_idx ON commerce_usage_events(tenant_id);
CREATE INDEX IF NOT EXISTS commerce_usage_events_subscription_idx ON commerce_usage_events(subscription_id);

CREATE TABLE IF NOT EXISTS commerce_deferred_revenue_schedules (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  contract_id       UUID NOT NULL REFERENCES commerce_contracts(id),
  invoice_id        UUID,
  total_amount      NUMERIC(15,2) NOT NULL,
  recognized_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  deferred_amount   NUMERIC(15,2) NOT NULL,
  currency          TEXT NOT NULL DEFAULT 'USD',
  start_date        TIMESTAMPTZ NOT NULL,
  end_date          TIMESTAMPTZ NOT NULL,
  status            TEXT NOT NULL DEFAULT 'pending',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS commerce_deferred_revenue_schedules_tenant_idx ON commerce_deferred_revenue_schedules(tenant_id);

CREATE TABLE IF NOT EXISTS commerce_revenue_recognition_entries (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  schedule_id      UUID NOT NULL REFERENCES commerce_deferred_revenue_schedules(id),
  period_start     TIMESTAMPTZ NOT NULL,
  period_end       TIMESTAMPTZ NOT NULL,
  amount           NUMERIC(15,2) NOT NULL,
  currency         TEXT NOT NULL DEFAULT 'USD',
  status           TEXT NOT NULL DEFAULT 'scheduled',
  recognized_at    TIMESTAMPTZ,
  journal_entry_id TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS commerce_revenue_recognition_entries_tenant_idx ON commerce_revenue_recognition_entries(tenant_id);

-- =============================================================================
-- catalog-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE catalog_product_lifecycle AS ENUM ('concept','active','end_of_life','discontinued');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE catalog_product_type AS ENUM ('finished_good','semi_finished','raw_material','consumable','service','kit');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE catalog_stock_status AS ENUM ('in_stock','out_of_stock','discontinued','backordered');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE catalog_pricing_tier_name AS ENUM ('list','partner','distributor','end_customer');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS catalog_products (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  name             TEXT NOT NULL,
  description      TEXT,
  category         TEXT,
  family           TEXT,
  product_type     catalog_product_type NOT NULL DEFAULT 'finished_good',
  unit_of_measure  TEXT NOT NULL DEFAULT 'each',
  barcode          TEXT,
  qr_code          TEXT,
  revision         TEXT NOT NULL DEFAULT 'A',
  lifecycle_status catalog_product_lifecycle NOT NULL DEFAULT 'active',
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS catalog_products_tenant_idx ON catalog_products(tenant_id);

CREATE TABLE IF NOT EXISTS catalog_skus (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                UUID NOT NULL,
  product_id               UUID NOT NULL REFERENCES catalog_products(id),
  sku_code                 TEXT NOT NULL,
  variant_attributes       JSONB,
  stock_status             catalog_stock_status NOT NULL DEFAULT 'in_stock',
  tracking_type            TEXT NOT NULL DEFAULT 'none',
  lead_time_days           INTEGER NOT NULL DEFAULT 1,
  order_multiple           NUMERIC(15,4) NOT NULL DEFAULT 1,
  safety_stock             NUMERIC(15,4) NOT NULL DEFAULT 0,
  reorder_point            NUMERIC(15,4) NOT NULL DEFAULT 0,
  default_warehouse_location TEXT,
  is_active                BOOLEAN NOT NULL DEFAULT TRUE,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS catalog_skus_tenant_idx ON catalog_skus(tenant_id);

CREATE TABLE IF NOT EXISTS catalog_uom_conversions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  sku_id            UUID NOT NULL REFERENCES catalog_skus(id),
  from_uom          TEXT NOT NULL,
  to_uom            TEXT NOT NULL,
  conversion_factor NUMERIC(20,8) NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, sku_id, from_uom, to_uom)
);
CREATE INDEX IF NOT EXISTS catalog_uom_conversions_sku_idx ON catalog_uom_conversions(tenant_id, sku_id);
DO $$ BEGIN
  CREATE UNIQUE INDEX catalog_skus_tenant_code_idx ON catalog_skus(tenant_id, sku_code);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS catalog_pricing_tiers (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  sku_id         UUID NOT NULL REFERENCES catalog_skus(id),
  tier_name      catalog_pricing_tier_name NOT NULL,
  unit_price     NUMERIC(20,4) NOT NULL,
  currency       TEXT NOT NULL DEFAULT 'USD',
  effective_from TIMESTAMPTZ,
  effective_to   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS catalog_pricing_tiers_sku_idx ON catalog_pricing_tiers(sku_id);

CREATE TABLE IF NOT EXISTS catalog_pricing_history (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  sku_id         UUID NOT NULL,
  previous_price NUMERIC(15,4) NOT NULL,
  new_price      NUMERIC(15,4) NOT NULL,
  currency       TEXT NOT NULL DEFAULT 'USD',
  changed_by_id  UUID NOT NULL,
  changed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS catalog_pricing_history_sku_idx ON catalog_pricing_history(sku_id);

CREATE TABLE IF NOT EXISTS catalog_product_bundles (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  sku_code    TEXT NOT NULL,
  base_price  NUMERIC(15,4) NOT NULL DEFAULT 0,
  currency    TEXT NOT NULL DEFAULT 'USD',
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS catalog_bundle_components (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  bundle_id          UUID NOT NULL REFERENCES catalog_product_bundles(id),
  sku_id             UUID NOT NULL REFERENCES catalog_skus(id),
  component_name     TEXT NOT NULL,
  default_quantity   INTEGER NOT NULL DEFAULT 1,
  is_optional        BOOLEAN NOT NULL DEFAULT FALSE,
  price_contribution NUMERIC(15,4) NOT NULL DEFAULT 0,
  sort_order         INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS catalog_bundle_components_bundle_idx ON catalog_bundle_components(bundle_id);

CREATE TABLE IF NOT EXISTS catalog_bulk_import_jobs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending',
  total_records INTEGER,
  created_count INTEGER NOT NULL DEFAULT 0,
  updated_count INTEGER NOT NULL DEFAULT 0,
  error_report  JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS catalog_bulk_import_jobs_tenant_idx ON catalog_bulk_import_jobs(tenant_id);

-- =============================================================================
-- compliance-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE compliance_dsar_status AS ENUM ('pending','in_progress','completed','failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE compliance_erasure_status AS ENUM ('pending','in_progress','completed','failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE compliance_risk_status AS ENUM ('open','mitigated','accepted','closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE compliance_risk_category AS ENUM ('operational','financial','legal','reputational','technical');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS compliance_dsar_requests (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  subject_user_id  UUID NOT NULL,
  requested_by_id  UUID NOT NULL,
  status           compliance_dsar_status NOT NULL DEFAULT 'pending',
  export_url       TEXT,
  initiated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at     TIMESTAMPTZ,
  due_at           TIMESTAMPTZ,
  notes            TEXT,
  request_type     TEXT,
  downloaded_at    TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS compliance_dsar_requests_tenant_idx ON compliance_dsar_requests(tenant_id);

CREATE TABLE IF NOT EXISTS compliance_erasure_requests (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  subject_user_id    UUID NOT NULL,
  requested_by_id    UUID NOT NULL,
  status             compliance_erasure_status NOT NULL DEFAULT 'pending',
  services_processed JSONB DEFAULT '[]',
  completed_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS compliance_erasure_requests_tenant_idx ON compliance_erasure_requests(tenant_id);

CREATE TABLE IF NOT EXISTS compliance_consent_records (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  user_id      UUID NOT NULL,
  purpose      TEXT NOT NULL,
  consented    BOOLEAN NOT NULL DEFAULT FALSE,
  consented_at TIMESTAMPTZ,
  withdrawn_at TIMESTAMPTZ,
  ip_address   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS compliance_consent_records_tenant_idx ON compliance_consent_records(tenant_id);

CREATE TABLE IF NOT EXISTS compliance_risk_assessments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  title           TEXT NOT NULL,
  description     TEXT,
  category        compliance_risk_category NOT NULL DEFAULT 'operational',
  likelihood      INTEGER NOT NULL DEFAULT 3,
  impact          INTEGER NOT NULL DEFAULT 3,
  risk_score      INTEGER NOT NULL DEFAULT 9,
  status          compliance_risk_status NOT NULL DEFAULT 'open',
  owner_id        UUID,
  risk_level      TEXT,
  mitigation_plan TEXT,
  due_date        TIMESTAMPTZ,
  reviewed_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS compliance_risk_assessments_tenant_idx ON compliance_risk_assessments(tenant_id);

CREATE TABLE IF NOT EXISTS compliance_checklists (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  title       TEXT,
  description TEXT,
  category    TEXT,
  items       JSONB NOT NULL DEFAULT '[]',
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS compliance_checklists_tenant_idx ON compliance_checklists(tenant_id);

CREATE TABLE IF NOT EXISTS compliance_checklist_items (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  checklist_id      UUID NOT NULL REFERENCES compliance_checklists(id),
  title             TEXT NOT NULL,
  due_date          TIMESTAMPTZ,
  assigned_owner_id UUID,
  is_completed      BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS compliance_checklist_items_checklist_idx ON compliance_checklist_items(checklist_id);

CREATE TABLE IF NOT EXISTS compliance_audit_log (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  action_type          TEXT NOT NULL,
  actor_id             UUID NOT NULL,
  target_resource_id   UUID NOT NULL,
  target_resource_type TEXT NOT NULL,
  outcome              TEXT NOT NULL,
  metadata             JSONB,
  occurred_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS compliance_audit_log_tenant_idx ON compliance_audit_log(tenant_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS compliance_service_registry (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  service_name     TEXT NOT NULL,
  dsar_endpoint    TEXT NOT NULL,
  erasure_endpoint TEXT NOT NULL,
  timeout_seconds  INTEGER NOT NULL DEFAULT 30,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS compliance_dsar_service_responses (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  dsar_request_id UUID NOT NULL,
  service_name   TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending',
  response_data  JSONB,
  responded_at   TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS compliance_erasure_service_responses (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  erasure_request_id UUID NOT NULL,
  service_name      TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'pending',
  attempt_count     INTEGER NOT NULL DEFAULT 0,
  last_error        TEXT,
  confirmed_at      TIMESTAMPTZ
);

-- =============================================================================
-- config-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE config_field_data_type AS ENUM ('text','number','date','boolean','select','multi_select');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS config_custom_fields (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  entity_type    TEXT NOT NULL,
  field_name     TEXT NOT NULL,
  label          TEXT NOT NULL,
  data_type      config_field_data_type NOT NULL,
  is_required    BOOLEAN NOT NULL DEFAULT FALSE,
  select_options JSONB DEFAULT '[]',
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order     INTEGER NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS config_custom_fields_tenant_idx ON config_custom_fields(tenant_id, entity_type);
DO $$ BEGIN
  CREATE UNIQUE INDEX config_custom_fields_unique_idx ON config_custom_fields(tenant_id, entity_type, field_name);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS config_custom_field_values (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  custom_field_id UUID NOT NULL REFERENCES config_custom_fields(id),
  entity_type     TEXT NOT NULL,
  entity_id       UUID NOT NULL,
  value           JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS config_custom_field_values_entity_idx ON config_custom_field_values(tenant_id, entity_id);
DO $$ BEGIN
  CREATE UNIQUE INDEX config_custom_field_values_unique_idx ON config_custom_field_values(custom_field_id, entity_id);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS config_settings (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL,
  key        TEXT NOT NULL,
  value      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX config_settings_tenant_key_idx ON config_settings(tenant_id, key);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS object_relationships (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  source_type       TEXT NOT NULL,
  source_id         UUID NOT NULL,
  target_type       TEXT NOT NULL,
  target_id         UUID NOT NULL,
  relationship_type TEXT NOT NULL,
  label             TEXT NOT NULL,
  directionality    TEXT NOT NULL DEFAULT 'directed',
  metadata          JSONB DEFAULT '{}',
  created_by_id     UUID NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT object_relationships_unique_pair UNIQUE (tenant_id, source_type, source_id, target_type, target_id, relationship_type)
);
CREATE INDEX IF NOT EXISTS object_relationships_source_idx ON object_relationships(tenant_id, source_type, source_id);
CREATE INDEX IF NOT EXISTS object_relationships_target_idx ON object_relationships(tenant_id, target_type, target_id);
CREATE INDEX IF NOT EXISTS object_relationships_type_idx ON object_relationships(tenant_id, relationship_type);

CREATE TABLE IF NOT EXISTS relationship_definitions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  relationship_type TEXT NOT NULL,
  source_type       TEXT NOT NULL,
  target_type       TEXT NOT NULL,
  label             TEXT NOT NULL,
  directionality    TEXT NOT NULL DEFAULT 'directed',
  cardinality       TEXT NOT NULL DEFAULT 'many_to_many',
  cascade           TEXT NOT NULL DEFAULT 'notify',
  active            BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_id     UUID NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT relationship_definitions_unique UNIQUE (tenant_id, relationship_type, source_type, target_type)
);

CREATE TABLE IF NOT EXISTS recycle_bin (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  entity_type    TEXT NOT NULL,
  entity_id      UUID NOT NULL,
  original_table TEXT NOT NULL,
  original_data  JSONB NOT NULL,
  deleted_by_id  UUID NOT NULL,
  deleted_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at     TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  restored_at    TIMESTAMPTZ,
  restored_by_id UUID
);
CREATE INDEX IF NOT EXISTS idx_recycle_bin_tenant ON recycle_bin(tenant_id);
CREATE INDEX IF NOT EXISTS idx_recycle_bin_entity ON recycle_bin(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_recycle_bin_expires ON recycle_bin(expires_at) WHERE restored_at IS NULL;

CREATE TABLE IF NOT EXISTS platform_import_jobs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  user_id        UUID,
  entity_type    TEXT NOT NULL,
  file_name      TEXT,
  file_format    TEXT NOT NULL DEFAULT 'csv',
  status         TEXT NOT NULL DEFAULT 'pending',
  progress       INTEGER NOT NULL DEFAULT 0,
  total_rows     INTEGER NOT NULL DEFAULT 0,
  imported       INTEGER NOT NULL DEFAULT 0,
  skipped        INTEGER NOT NULL DEFAULT 0,
  error_count    INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  errors         JSONB DEFAULT '[]',
  field_mappings JSONB DEFAULT '[]',
  scheduled_cron TEXT,
  started_at     TIMESTAMPTZ,
  completed_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_platform_import_jobs_tenant ON platform_import_jobs(tenant_id, status);

CREATE TABLE IF NOT EXISTS config_custom_object_schemas (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  object_name        TEXT NOT NULL,
  plural_label       TEXT NOT NULL,
  description        TEXT,
  parent_object_name TEXT,
  version            INTEGER NOT NULL DEFAULT 1,
  fields_schema      JSONB NOT NULL DEFAULT '{}',
  relationships      JSONB DEFAULT '[]',
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  created_by_id      UUID,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX config_custom_object_schemas_tenant_name_idx ON config_custom_object_schemas(tenant_id, object_name);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS config_custom_object_instances (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  schema_id     UUID NOT NULL REFERENCES config_custom_object_schemas(id) ON DELETE CASCADE,
  object_name   TEXT NOT NULL,
  data          JSONB NOT NULL DEFAULT '{}',
  created_by_id UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS config_custom_object_instances_schema_idx ON config_custom_object_instances(schema_id);
CREATE INDEX IF NOT EXISTS config_custom_object_instances_tenant_idx ON config_custom_object_instances(tenant_id);

CREATE TABLE IF NOT EXISTS config_forms (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  entity_type TEXT,
  field_groups JSONB NOT NULL DEFAULT '[]',
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  status      TEXT NOT NULL DEFAULT 'draft',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS config_forms_tenant_idx ON config_forms(tenant_id);

CREATE TABLE IF NOT EXISTS config_field_groups (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL,
  form_id    UUID NOT NULL,
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS config_field_groups_form_idx ON config_field_groups(form_id);

CREATE TABLE IF NOT EXISTS config_field_group_members (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  field_group_id  UUID NOT NULL REFERENCES config_field_groups(id) ON DELETE CASCADE,
  custom_field_id UUID NOT NULL,
  sort_order      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS config_field_group_members_group_idx ON config_field_group_members(field_group_id);

CREATE TABLE IF NOT EXISTS config_approval_chains (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  steps       JSONB NOT NULL DEFAULT '[]',
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS config_approval_chains_tenant_idx ON config_approval_chains(tenant_id);

CREATE TABLE IF NOT EXISTS config_approval_workflows (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                UUID NOT NULL,
  name                     TEXT NOT NULL,
  description              TEXT,
  entity_type              TEXT NOT NULL,
  trigger_conditions       JSONB DEFAULT '[]',
  steps                    JSONB NOT NULL DEFAULT '[]',
  is_active                BOOLEAN NOT NULL DEFAULT TRUE,
  escalation_timeout_hours INTEGER NOT NULL DEFAULT 24,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS config_approval_workflows_tenant_idx ON config_approval_workflows(tenant_id);

CREATE TABLE IF NOT EXISTS config_approval_instances (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  workflow_id          UUID NOT NULL REFERENCES config_approval_workflows(id),
  entity_type          TEXT NOT NULL,
  entity_id            UUID NOT NULL,
  requested_by_user_id UUID NOT NULL,
  current_step_order   INTEGER NOT NULL DEFAULT 1,
  status               TEXT NOT NULL DEFAULT 'pending',
  current_step_deadline TIMESTAMPTZ,
  completed_at         TIMESTAMPTZ,
  metadata             JSONB DEFAULT '{}',
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS config_approval_instances_workflow_idx ON config_approval_instances(workflow_id);
CREATE INDEX IF NOT EXISTS config_approval_instances_entity_idx ON config_approval_instances(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS config_approval_step_actions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  instance_id   UUID NOT NULL REFERENCES config_approval_instances(id) ON DELETE CASCADE,
  step_order    INTEGER NOT NULL,
  actor_user_id UUID NOT NULL,
  action        TEXT NOT NULL,
  comment       TEXT,
  acted_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS config_approval_step_actions_instance_idx ON config_approval_step_actions(instance_id);

-- =============================================================================
-- launcher-service schema
-- =============================================================================
CREATE TABLE IF NOT EXISTS launcher_quick_links (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL,
  tenant_id  UUID NOT NULL,
  label      TEXT NOT NULL,
  url        TEXT NOT NULL,
  icon       TEXT,
  color      TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS launcher_quick_links_user_idx ON launcher_quick_links(user_id, tenant_id);

CREATE TABLE IF NOT EXISTS launcher_recent_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL,
  tenant_id   UUID NOT NULL,
  record_type TEXT NOT NULL,
  record_id   TEXT NOT NULL,
  title       TEXT NOT NULL,
  subtitle    TEXT,
  url         TEXT NOT NULL,
  visited_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS launcher_recent_items_user_idx ON launcher_recent_items(user_id, tenant_id, visited_at DESC);
DO $$ BEGIN
  CREATE UNIQUE INDEX launcher_recent_items_unique_idx ON launcher_recent_items(user_id, tenant_id, record_type, record_id);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS launcher_pinned_actions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL,
  tenant_id      UUID NOT NULL,
  label          TEXT NOT NULL,
  action_type    TEXT NOT NULL,
  action_payload JSONB,
  icon           TEXT,
  color          TEXT,
  sort_order     INTEGER NOT NULL DEFAULT 0,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS launcher_pinned_actions_user_idx ON launcher_pinned_actions(user_id, tenant_id);

-- =============================================================================
-- service-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE service_order_status AS ENUM ('draft','scheduled','in_progress','on_hold','completed','cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE service_order_priority AS ENUM ('low','medium','high','critical');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE service_order_type AS ENUM ('installation','repair','maintenance','inspection','warranty','other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE equipment_status AS ENUM ('active','inactive','under_maintenance','decommissioned');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE maintenance_frequency AS ENUM ('daily','weekly','monthly','quarterly','semi_annual','annual');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS service_equipment (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  name                TEXT NOT NULL,
  serial_number       TEXT,
  model               TEXT,
  manufacturer        TEXT,
  category            TEXT,
  location            TEXT,
  customer_id         UUID,
  customer_name       TEXT,
  status              equipment_status NOT NULL DEFAULT 'active',
  purchase_date       TIMESTAMPTZ,
  warranty_expires_at TIMESTAMPTZ,
  last_serviced_at    TIMESTAMPTZ,
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_equipment_tenant_idx ON service_equipment(tenant_id);
CREATE INDEX IF NOT EXISTS service_equipment_status_idx ON service_equipment(tenant_id, status);

CREATE TABLE IF NOT EXISTS service_orders (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                  UUID NOT NULL,
  order_number               TEXT NOT NULL UNIQUE,
  title                      TEXT NOT NULL,
  description                TEXT,
  type                       service_order_type NOT NULL DEFAULT 'repair',
  status                     service_order_status NOT NULL DEFAULT 'draft',
  priority                   service_order_priority NOT NULL DEFAULT 'medium',
  equipment_id               UUID REFERENCES service_equipment(id),
  customer_id                UUID,
  crm_account_id             UUID,
  customer_name              TEXT,
  assigned_technician_id     UUID,
  scheduled_at               TIMESTAMPTZ,
  started_at                 TIMESTAMPTZ,
  completed_at               TIMESTAMPTZ,
  sla_deadline_at            TIMESTAMPTZ,
  estimated_duration_minutes INTEGER,
  actual_duration_minutes    INTEGER,
  labor_cost                 NUMERIC(15,2),
  parts_cost                 NUMERIC(15,2),
  currency                   TEXT NOT NULL DEFAULT 'USD',
  resolution                 TEXT,
  maintenance_schedule_id    UUID,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_orders_tenant_idx ON service_orders(tenant_id);
CREATE INDEX IF NOT EXISTS service_orders_status_idx ON service_orders(tenant_id, status);
CREATE INDEX IF NOT EXISTS service_orders_technician_idx ON service_orders(tenant_id, assigned_technician_id);
CREATE INDEX IF NOT EXISTS service_orders_sla_idx ON service_orders(tenant_id, sla_deadline_at) WHERE status NOT IN ('completed','cancelled');

CREATE TABLE IF NOT EXISTS service_maintenance_schedules (
  id                         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                  UUID NOT NULL,
  name                       TEXT NOT NULL,
  equipment_id               UUID NOT NULL REFERENCES service_equipment(id),
  frequency                  maintenance_frequency NOT NULL DEFAULT 'monthly',
  description                TEXT,
  assigned_technician_id     UUID,
  estimated_duration_minutes INTEGER NOT NULL DEFAULT 60,
  is_active                  BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_at                TIMESTAMPTZ,
  next_run_at                TIMESTAMPTZ NOT NULL,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_maintenance_schedules_tenant_idx ON service_maintenance_schedules(tenant_id);
CREATE INDEX IF NOT EXISTS service_maintenance_schedules_next_run_idx ON service_maintenance_schedules(tenant_id, next_run_at) WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS service_technician_assignments (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  technician_id    UUID NOT NULL,
  technician_name  TEXT NOT NULL,
  service_order_id UUID NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
  assigned_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at       TIMESTAMPTZ,
  completed_at     TIMESTAMPTZ,
  notes            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_technician_assignments_tenant_idx ON service_technician_assignments(tenant_id);
CREATE INDEX IF NOT EXISTS service_technician_assignments_technician_idx ON service_technician_assignments(tenant_id, technician_id);
CREATE INDEX IF NOT EXISTS service_technician_assignments_order_idx ON service_technician_assignments(service_order_id);

CREATE TABLE IF NOT EXISTS service_dispatch_events (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  service_order_id UUID NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
  technician_id    UUID,
  event_type       TEXT NOT NULL,
  message          TEXT,
  dispatched_by    UUID,
  occurred_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_dispatch_events_tenant_idx ON service_dispatch_events(tenant_id);
CREATE INDEX IF NOT EXISTS service_dispatch_events_order_idx ON service_dispatch_events(service_order_id);

-- =============================================================================
-- developer-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE developer_plugin_status AS ENUM ('available','installed','disabled','uninstalled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS developer_api_keys (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT,
  key_hash      TEXT NOT NULL,
  key_prefix    TEXT NOT NULL,
  scopes        JSONB NOT NULL DEFAULT '[]',
  expires_at    TIMESTAMPTZ,
  is_revoked    BOOLEAN NOT NULL DEFAULT FALSE,
  revoked_at    TIMESTAMPTZ,
  created_by_id UUID NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS developer_api_keys_tenant_idx ON developer_api_keys(tenant_id);

CREATE TABLE IF NOT EXISTS developer_api_key_usage (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  api_key_id  UUID NOT NULL REFERENCES developer_api_keys(id),
  endpoint    TEXT NOT NULL,
  http_status INTEGER NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS developer_api_key_usage_key_idx ON developer_api_key_usage(api_key_id);

CREATE TABLE IF NOT EXISTS developer_webhooks (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  target_url           TEXT NOT NULL,
  event_types          JSONB NOT NULL DEFAULT '[]',
  signing_secret       TEXT,
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  disabled_at          TIMESTAMPTZ,
  created_by_id        UUID NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS developer_webhooks_tenant_idx ON developer_webhooks(tenant_id);

CREATE TABLE IF NOT EXISTS developer_webhook_deliveries (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  webhook_id           UUID NOT NULL REFERENCES developer_webhooks(id),
  event_type           TEXT NOT NULL,
  payload              JSONB NOT NULL DEFAULT '{}',
  attempted_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  http_status          INTEGER,
  response_body        TEXT,
  retry_count          INTEGER NOT NULL DEFAULT 0,
  success              BOOLEAN NOT NULL DEFAULT FALSE,
  latency_ms           INTEGER,
  is_replay            BOOLEAN NOT NULL DEFAULT FALSE,
  original_delivery_id UUID,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS developer_webhook_deliveries_webhook_idx ON developer_webhook_deliveries(webhook_id);

CREATE TABLE IF NOT EXISTS developer_plugins (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  name             TEXT NOT NULL,
  version          TEXT NOT NULL,
  description      TEXT,
  author           TEXT,
  required_scopes  JSONB NOT NULL DEFAULT '[]',
  status           developer_plugin_status NOT NULL DEFAULT 'available',
  installed_by_id  UUID,
  installed_at     TIMESTAMPTZ,
  granted_scopes   JSONB NOT NULL DEFAULT '[]',
  disabled_at      TIMESTAMPTZ,
  uninstalled_at   TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS developer_plugins_tenant_idx ON developer_plugins(tenant_id);

CREATE TABLE IF NOT EXISTS developer_webhook_dlq (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  webhook_id        UUID NOT NULL REFERENCES developer_webhooks(id) ON DELETE CASCADE,
  event_type        TEXT NOT NULL,
  payload           JSONB NOT NULL DEFAULT '{}',
  failure_reason    TEXT NOT NULL,
  total_attempts    INTEGER NOT NULL DEFAULT 0,
  last_attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS developer_webhook_dlq_tenant_idx ON developer_webhook_dlq(tenant_id);
CREATE INDEX IF NOT EXISTS developer_webhook_dlq_webhook_idx ON developer_webhook_dlq(webhook_id);

CREATE TABLE IF NOT EXISTS developer_api_key_rate_limits (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  api_key_id          UUID NOT NULL REFERENCES developer_api_keys(id) ON DELETE CASCADE,
  requests_per_minute INTEGER NOT NULL DEFAULT 60,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX developer_api_key_rate_limits_key_idx ON developer_api_key_rate_limits(api_key_id);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS developer_plugin_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  plugin_id   UUID NOT NULL REFERENCES developer_plugins(id) ON DELETE CASCADE,
  event_type  TEXT NOT NULL,
  outcome     TEXT NOT NULL,
  metadata    JSONB,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS developer_plugin_events_plugin_idx ON developer_plugin_events(plugin_id);
CREATE INDEX IF NOT EXISTS developer_plugin_events_tenant_idx ON developer_plugin_events(tenant_id);

-- =============================================================================
-- integration-service schema
-- =============================================================================
DO $$ BEGIN CREATE TYPE integration_connector_type AS ENUM ('slack','stripe','xero','custom_rest','microsoft_365','outlook');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS integration_connectors (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  connector_type integration_connector_type NOT NULL,
  name           TEXT NOT NULL,
  config         JSONB NOT NULL DEFAULT '{}',
  credentials    JSONB,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  last_synced_at TIMESTAMPTZ,
  created_by_id  UUID NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS integration_connectors_tenant_idx ON integration_connectors(tenant_id);

CREATE TABLE IF NOT EXISTS integration_pipelines (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT,
  graph         JSONB NOT NULL DEFAULT '{"nodes":[],"edges":[]}',
  status        TEXT NOT NULL DEFAULT 'draft',
  created_by_id UUID NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS integration_pipelines_tenant_idx ON integration_pipelines(tenant_id);

CREATE TABLE IF NOT EXISTS integration_pipeline_runs (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              UUID NOT NULL,
  pipeline_id            UUID REFERENCES integration_pipelines(id),
  pipeline_definition_id UUID,
  status                 TEXT NOT NULL DEFAULT 'running',
  trigger_type           TEXT NOT NULL DEFAULT 'manual',
  rows_processed         INTEGER NOT NULL DEFAULT 0,
  rows_failed            INTEGER NOT NULL DEFAULT 0,
  records_processed      INTEGER NOT NULL DEFAULT 0,
  error_count            INTEGER NOT NULL DEFAULT 0,
  error_message          TEXT,
  output                 JSONB,
  started_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at               TIMESTAMPTZ,
  completed_at           TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS integration_pipeline_runs_pipeline_idx ON integration_pipeline_runs(pipeline_id);

CREATE TABLE IF NOT EXISTS integration_sync_logs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  connector_id   UUID NOT NULL REFERENCES integration_connectors(id),
  direction      TEXT NOT NULL DEFAULT 'inbound',
  entity_type    TEXT NOT NULL,
  records_synced INTEGER NOT NULL DEFAULT 0,
  errors         INTEGER NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'success',
  synced_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS integration_sync_logs_connector_idx ON integration_sync_logs(connector_id);

CREATE TABLE IF NOT EXISTS integration_pipeline_definitions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  name            TEXT NOT NULL,
  description     TEXT,
  nodes           JSONB NOT NULL DEFAULT '[]',
  edges           JSONB NOT NULL DEFAULT '[]',
  status          TEXT NOT NULL DEFAULT 'draft',
  last_run_at     TIMESTAMPTZ,
  last_run_status TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS integration_pipeline_definitions_tenant_idx ON integration_pipeline_definitions(tenant_id);

CREATE TABLE IF NOT EXISTS integration_pipeline_errors (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  pipeline_run_id   UUID NOT NULL REFERENCES integration_pipeline_runs(id) ON DELETE CASCADE,
  record_identifier TEXT NOT NULL,
  error_message     TEXT NOT NULL,
  error_detail      JSONB,
  occurred_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS integration_pipeline_errors_run_idx ON integration_pipeline_errors(pipeline_run_id);

-- =============================================================================
-- job-service schema
-- =============================================================================
CREATE TABLE IF NOT EXISTS job_executions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID,
  job_name      TEXT NOT NULL,
  bullmq_job_id TEXT,
  job_type      TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'running',
  attempt       INTEGER NOT NULL DEFAULT 1,
  input_data    JSONB,
  result_data   JSONB,
  error_message TEXT,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at  TIMESTAMPTZ,
  duration_ms   INTEGER
);
CREATE INDEX IF NOT EXISTS job_executions_tenant_idx ON job_executions(tenant_id, started_at DESC);
CREATE INDEX IF NOT EXISTS job_executions_job_name_idx ON job_executions(job_name, started_at DESC);

CREATE TABLE IF NOT EXISTS job_schedules (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_name        TEXT NOT NULL UNIQUE,
  cron_expression TEXT NOT NULL,
  is_enabled      BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_at     TIMESTAMPTZ,
  last_run_status TEXT,
  next_run_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- copilot-service schema
-- =============================================================================
CREATE TABLE IF NOT EXISTS copilot_interactions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  user_id           UUID NOT NULL,
  session_id        TEXT NOT NULL,
  entity_type       TEXT,
  entity_id         UUID,
  provider          TEXT NOT NULL,
  model             TEXT NOT NULL,
  prompt_tokens     INTEGER,
  completion_tokens INTEGER,
  duration_ms       INTEGER,
  status            TEXT NOT NULL DEFAULT 'success',
  error_code        TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS copilot_interactions_tenant_idx ON copilot_interactions(tenant_id, created_at DESC);

-- =============================================================================
-- api-gateway schema
-- =============================================================================
CREATE TABLE IF NOT EXISTS gateway_request_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID,
  user_id     UUID,
  method      TEXT NOT NULL,
  path        TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  upstream    TEXT,
  duration_ms INTEGER,
  ip_address  TEXT,
  user_agent  TEXT,
  request_id  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS gateway_request_logs_tenant_idx ON gateway_request_logs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS gateway_request_logs_status_idx ON gateway_request_logs(status_code, created_at DESC);

CREATE TABLE IF NOT EXISTS gateway_rate_limit_overrides (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID,
  user_id             UUID,
  endpoint            TEXT,
  requests_per_minute INTEGER NOT NULL DEFAULT 60,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- Sales & Marketing Enhancement — new tables (spec migration)
-- =============================================================================

-- ── lead-service additions ───────────────────────────────────────────────────

-- New column on leads (merged_into)
ALTER TABLE leads ADD COLUMN IF NOT EXISTS merged_into UUID;

-- New column on leads (tags)
ALTER TABLE leads ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}'::text[];

-- ── branch isolation (Gate 6): branch_id on branch-scoped tables ─────────────
ALTER TABLE leads ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES auth_tenant_branches(id);
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES auth_tenant_branches(id);
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES auth_tenant_branches(id);
ALTER TABLE hr_employees ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES auth_tenant_branches(id);
ALTER TABLE presales_requests ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES auth_tenant_branches(id);
ALTER TABLE presales_engagements ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES auth_tenant_branches(id);
ALTER TABLE procurement_rfqs ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES auth_tenant_branches(id);
ALTER TABLE procurement_purchase_requests ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES auth_tenant_branches(id);
ALTER TABLE commerce_contracts ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES auth_tenant_branches(id);
ALTER TABLE commerce_return_orders ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES auth_tenant_branches(id);
ALTER TABLE finance_vendor_invoices ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES auth_tenant_branches(id);
ALTER TABLE finance_customer_invoices ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES auth_tenant_branches(id);
ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES auth_tenant_branches(id);

-- New columns on opportunities (forecast override)
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS forecast_override      TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS forecast_override_note TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS forecast_override_by   UUID;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS forecast_override_at   TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS lead_assignment_rules (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        TEXT NOT NULL,
  name             TEXT NOT NULL,
  conditions       JSONB,
  assign_to        UUID,
  method           TEXT,
  priority         INTEGER,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  last_assignee    UUID,
  last_assigned_at TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS lead_assignment_rules_tenant_idx ON lead_assignment_rules(tenant_id);
ALTER TABLE lead_assignment_rules ADD COLUMN IF NOT EXISTS last_assignee   UUID;
ALTER TABLE lead_assignment_rules ADD COLUMN IF NOT EXISTS last_assigned_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS lead_field_history (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  TEXT NOT NULL,
  lead_id    UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  field      TEXT NOT NULL,
  old_value  TEXT,
  new_value  TEXT,
  changed_by UUID,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS lead_field_history_lead_idx ON lead_field_history(lead_id);

CREATE TABLE IF NOT EXISTS opportunity_contacts (
  opportunity_id UUID NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  contact_id     UUID NOT NULL,
  role           TEXT,
  PRIMARY KEY (opportunity_id, contact_id)
);
CREATE INDEX IF NOT EXISTS opportunity_contacts_opp_idx ON opportunity_contacts(opportunity_id);

CREATE TABLE IF NOT EXISTS deal_team (
  opportunity_id UUID NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  user_id        UUID NOT NULL,
  role           TEXT,
  PRIMARY KEY (opportunity_id, user_id)
);
CREATE INDEX IF NOT EXISTS deal_team_opp_idx ON deal_team(opportunity_id);

CREATE TABLE IF NOT EXISTS lead_score_history (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   TEXT NOT NULL,
  lead_id     UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  score       INTEGER NOT NULL,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  breakdown   JSONB
);
CREATE INDEX IF NOT EXISTS lead_score_history_lead_idx ON lead_score_history(lead_id);

-- ── crm-service additions ────────────────────────────────────────────────────

-- New column on crm_accounts (parent hierarchy)
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS parent_account_id UUID REFERENCES crm_accounts(id);

-- New account org-info fields (3.1.3): tax identifier, credit limit, preferred
-- currency, payment terms, phone, email, multiple addresses
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS tax_id            TEXT;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS credit_limit      NUMERIC(15,2);
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS preferred_currency TEXT;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS payment_terms     TEXT;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS phone             TEXT;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS email             TEXT;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS addresses         JSONB;

-- New columns on crm_contacts (engagement & GDPR)
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS engagement_score    INTEGER DEFAULT 0;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS last_contacted_at   TIMESTAMPTZ;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS opted_out           BOOLEAN DEFAULT FALSE;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS gdpr_consent_date   TIMESTAMPTZ;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS gdpr_consent_source TEXT;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS gdpr_scope          TEXT;

-- New contact fields (3.1.4): multiple emails/phones, address, department,
-- language, birthday, social profiles, preferred communication method,
-- relationship flags, owner
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS additional_emails            TEXT[];
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS additional_phones            TEXT[];
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS address                      TEXT;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS department                   TEXT;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS language                     TEXT;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS birthday                     DATE;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS social_profiles              JSONB;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS preferred_communication_method TEXT;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS is_decision_maker            BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS is_influencer                BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS is_purchasing_contact        BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS owner_id                     UUID;

-- New columns on crm_activities (outcome tracking)
ALTER TABLE crm_activities ADD COLUMN IF NOT EXISTS outcome       TEXT;
ALTER TABLE crm_activities ADD COLUMN IF NOT EXISTS outcome_notes TEXT;

CREATE TABLE IF NOT EXISTS account_team (
  account_id UUID NOT NULL REFERENCES crm_accounts(id),
  user_id    UUID NOT NULL,
  role       TEXT,
  PRIMARY KEY (account_id, user_id)
);
CREATE INDEX IF NOT EXISTS account_team_account_idx ON account_team(account_id);

CREATE TABLE IF NOT EXISTS account_health_history (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   TEXT NOT NULL,
  account_id  UUID NOT NULL REFERENCES crm_accounts(id),
  score       INTEGER,
  computed_at TIMESTAMPTZ,
  components  JSONB
);
CREATE INDEX IF NOT EXISTS account_health_history_account_idx ON account_health_history(account_id);

-- Account owner history (PATCH /crm/accounts/:id owner transfers)
CREATE TABLE IF NOT EXISTS crm_account_owner_history (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  account_id        UUID NOT NULL REFERENCES crm_accounts(id),
  previous_owner_id UUID,
  new_owner_id      UUID,
  changed_by        UUID,
  changed_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason            TEXT
);
CREATE INDEX IF NOT EXISTS crm_account_owner_history_account_idx ON crm_account_owner_history(account_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS crm_account_owner_history_tenant_idx ON crm_account_owner_history(tenant_id);

-- Contact owner history (PATCH /crm/contacts/:id owner transfers)
CREATE TABLE IF NOT EXISTS crm_contact_owner_history (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  contact_id        UUID NOT NULL REFERENCES crm_contacts(id),
  previous_owner_id UUID,
  new_owner_id      UUID,
  changed_by        UUID,
  changed_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason            TEXT
);
CREATE INDEX IF NOT EXISTS crm_contact_owner_history_contact_idx ON crm_contact_owner_history(contact_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS crm_contact_owner_history_tenant_idx ON crm_contact_owner_history(tenant_id);

-- ── marketing-service additions ──────────────────────────────────────────────

-- New columns on marketing_campaigns (budget approval workflow)
ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS spent            NUMERIC(15,2) DEFAULT 0;
ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS approval_status  TEXT;
ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS approved_by      UUID;
ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS approved_at      TIMESTAMPTZ;
ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- New columns on marketing_scoring_rules (model & decay)
ALTER TABLE marketing_scoring_rules ADD COLUMN IF NOT EXISTS model_id      UUID;
ALTER TABLE marketing_scoring_rules ADD COLUMN IF NOT EXISTS rule_category TEXT;
ALTER TABLE marketing_scoring_rules ADD COLUMN IF NOT EXISTS decay_pct     NUMERIC;

CREATE TABLE IF NOT EXISTS marketing_scoring_models (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  is_default  BOOLEAN DEFAULT FALSE,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS marketing_scoring_models_tenant_idx ON marketing_scoring_models(tenant_id);

CREATE TABLE IF NOT EXISTS marketing_email_templates (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     TEXT NOT NULL,
  name          TEXT NOT NULL,
  category      TEXT,
  html          TEXT,
  text_content  TEXT,
  merge_fields  JSONB,
  thumbnail_url TEXT,
  is_system     BOOLEAN DEFAULT FALSE,
  created_by    UUID,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS marketing_email_templates_tenant_idx ON marketing_email_templates(tenant_id);

CREATE TABLE IF NOT EXISTS marketing_campaign_ab_tests (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       TEXT NOT NULL,
  campaign_id     UUID NOT NULL REFERENCES marketing_campaigns(id) ON DELETE CASCADE,
  variants        JSONB,
  split_pct       INTEGER,
  winner_metric   TEXT,
  winner_after_h  INTEGER,
  winner_variant  TEXT,
  status          TEXT,
  started_at      TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS marketing_campaign_ab_tests_campaign_idx ON marketing_campaign_ab_tests(campaign_id);

CREATE TABLE IF NOT EXISTS marketing_suppression_list (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  TEXT NOT NULL,
  email      TEXT NOT NULL,
  reason     TEXT,
  added_at   TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (tenant_id, email)
);
CREATE INDEX IF NOT EXISTS marketing_suppression_list_tenant_idx ON marketing_suppression_list(tenant_id);

-- ── quotation-service additions ──────────────────────────────────────────────

-- New columns on quotations
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS template_id      UUID;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS exchange_rate    NUMERIC DEFAULT 1;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS tax_rate_id      UUID;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS shipping_amount  NUMERIC DEFAULT 0;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS view_token       TEXT UNIQUE;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS first_viewed_at  TIMESTAMPTZ;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS payment_terms    TEXT;

-- New columns on quote_line_items
ALTER TABLE quote_line_items ADD COLUMN IF NOT EXISTS sku               TEXT;
ALTER TABLE quote_line_items ADD COLUMN IF NOT EXISTS line_discount_pct NUMERIC DEFAULT 0;
ALTER TABLE quote_line_items ADD COLUMN IF NOT EXISTS line_discount_amt NUMERIC DEFAULT 0;

CREATE TABLE IF NOT EXISTS quote_templates (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     TEXT NOT NULL,
  name          TEXT NOT NULL,
  layout        TEXT,
  logo_url      TEXT,
  primary_color TEXT,
  sections      JSONB,
  is_default    BOOLEAN DEFAULT FALSE,
  created_by    UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS quote_templates_tenant_idx ON quote_templates(tenant_id);

CREATE TABLE IF NOT EXISTS tax_rates (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  TEXT NOT NULL,
  name       TEXT NOT NULL,
  rate       NUMERIC NOT NULL,
  region     TEXT,
  is_default BOOLEAN DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS tax_rates_tenant_idx ON tax_rates(tenant_id);

CREATE TABLE IF NOT EXISTS quote_comments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    TEXT NOT NULL,
  quotation_id UUID NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  user_id      UUID NOT NULL,
  text         TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS quote_comments_quotation_idx ON quote_comments(quotation_id);

CREATE TABLE IF NOT EXISTS quote_view_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_id UUID NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  viewed_at    TIMESTAMPTZ DEFAULT NOW(),
  ip_country   TEXT,
  duration_sec INTEGER,
  token        TEXT
);
CREATE INDEX IF NOT EXISTS quote_view_events_quotation_idx ON quote_view_events(quotation_id);

-- =============================================================================
-- Re-grant permissions to all service roles on newly created tables
-- =============================================================================
DO $regrant$
DECLARE
  roles TEXT[] := ARRAY[
    'svc_auth','svc_user','svc_lead','svc_presales','svc_vendor','svc_quotation',
    'svc_project','svc_ticket','svc_knowledge','svc_collab','svc_notification',
    'svc_workflow','svc_file','svc_reports','svc_finance','svc_hr','svc_procurement',
    'svc_mrp','svc_crm','svc_marketing','svc_commerce','svc_catalog','svc_developer',
    'svc_integration','svc_compliance','svc_config','svc_launcher','svc_service','svc_copilot','svc_people','svc_sales','svc_operations','svc_platform'
  ];
  r TEXT;
BEGIN
  FOREACH r IN ARRAY roles LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', r);
    EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', r);
  END LOOP;
END $regrant$;

-- =============================================================================
-- Missing tables not present in original init.sql
-- =============================================================================

-- auth-service: SSO configuration
CREATE TABLE IF NOT EXISTS auth_sso_configs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL UNIQUE,
  protocol            TEXT NOT NULL,
  idp_entity_id       TEXT,
  idp_sso_url         TEXT,
  idp_certificate     TEXT,
  oidc_client_id      TEXT,
  oidc_client_secret  TEXT,
  oidc_discovery_url  TEXT,
  enforce_sso         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- collab-service: business graph edges
CREATE TABLE IF NOT EXISTS business_graph_edges (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  source_type TEXT NOT NULL,
  source_id   UUID NOT NULL,
  target_type TEXT NOT NULL,
  target_id   UUID NOT NULL,
  edge_type   TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, source_type, source_id, target_type, target_id, edge_type)
);
CREATE INDEX IF NOT EXISTS bge_source_idx ON business_graph_edges(tenant_id, source_type, source_id);
CREATE INDEX IF NOT EXISTS bge_target_idx ON business_graph_edges(tenant_id, target_type, target_id);

-- notification-service: push subscriptions
CREATE TABLE IF NOT EXISTS notification_push_subscriptions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  user_id      UUID NOT NULL,
  device_token TEXT NOT NULL,
  platform     TEXT NOT NULL,
  device_id    TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- reports-service: dashboards and kpi cache
CREATE TABLE IF NOT EXISTS reports_dashboards (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  name             TEXT NOT NULL,
  layout           JSONB NOT NULL DEFAULT '[]',
  owner_id         UUID NOT NULL,
  is_shared        BOOLEAN DEFAULT FALSE,
  share_permission TEXT DEFAULT 'view',
  pack_id          TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS reports_dashboards_tenant_idx ON reports_dashboards(tenant_id);

CREATE TABLE IF NOT EXISTS kpi_cache (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  metric      TEXT NOT NULL,
  value       NUMERIC NOT NULL,
  currency    TEXT,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, metric)
);

-- -----------------------------------------------------------------------------
-- P3.5: Business Intelligence platform (mirrors lib/db/src/schema/bi.ts + migration 028)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bi_dashboards (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  name                TEXT NOT NULL,
  description         TEXT,
  visibility          VARCHAR(20) NOT NULL DEFAULT 'private',
  owner_id            UUID NOT NULL,
  branch_id           UUID,
  layout              JSONB NOT NULL DEFAULT '[]',
  pages               JSONB,
  theme               TEXT DEFAULT 'light',
  is_favorite         BOOLEAN NOT NULL DEFAULT FALSE,
  is_default          BOOLEAN NOT NULL DEFAULT FALSE,
  template_id         UUID,
  source_dashboard_id UUID,
  version             INTEGER NOT NULL DEFAULT 1,
  tags                JSONB,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS bi_dashboards_tenant_idx ON bi_dashboards(tenant_id, owner_id);
CREATE INDEX IF NOT EXISTS bi_dashboards_visibility_idx ON bi_dashboards(tenant_id, visibility);
CREATE INDEX IF NOT EXISTS bi_dashboards_default_idx ON bi_dashboards(tenant_id, is_default) WHERE is_default = TRUE;

CREATE TABLE IF NOT EXISTS bi_dashboard_versions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  dashboard_id  UUID NOT NULL,
  version       INTEGER NOT NULL,
  name          TEXT NOT NULL,
  layout        JSONB NOT NULL,
  snapshot_by   UUID,
  snapshot_note TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (dashboard_id, version)
);
CREATE INDEX IF NOT EXISTS bi_dashboard_versions_dash_idx ON bi_dashboard_versions(dashboard_id, version DESC);

CREATE TABLE IF NOT EXISTS bi_dashboard_shares (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  dashboard_id    UUID NOT NULL,
  share_with_type VARCHAR(20) NOT NULL,
  share_with_id   UUID,
  share_with_role TEXT,
  permission      VARCHAR(10) NOT NULL DEFAULT 'view',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS bi_dashboard_shares_dash_idx ON bi_dashboard_shares(dashboard_id);
CREATE INDEX IF NOT EXISTS bi_dashboard_shares_with_idx ON bi_dashboard_shares(share_with_type, share_with_id);

CREATE TABLE IF NOT EXISTS bi_widget_catalog (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  name         TEXT NOT NULL,
  widget_type  VARCHAR(30) NOT NULL,
  config       JSONB NOT NULL DEFAULT '{}',
  source       JSONB NOT NULL DEFAULT '{}',
  created_by_id UUID,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS bi_widget_catalog_tenant_idx ON bi_widget_catalog(tenant_id);

CREATE TABLE IF NOT EXISTS bi_kpi_definitions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  code             TEXT NOT NULL,
  name             TEXT NOT NULL,
  category         TEXT,
  description      TEXT,
  calculation_type VARCHAR(20) NOT NULL DEFAULT 'sum',
  formula          JSONB NOT NULL DEFAULT '{}',
  source_module    TEXT,
  unit             TEXT,
  currency         TEXT,
  target           NUMERIC,
  targets          JSONB NOT NULL DEFAULT '{}',
  thresholds       JSONB NOT NULL DEFAULT '[]',
  owner_id         UUID,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  version          INTEGER NOT NULL DEFAULT 1,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, code)
);
CREATE INDEX IF NOT EXISTS bi_kpi_definitions_tenant_idx ON bi_kpi_definitions(tenant_id, category);

CREATE TABLE IF NOT EXISTS bi_kpi_history (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  kpi_id        UUID NOT NULL,
  value         NUMERIC NOT NULL,
  currency      TEXT,
  branch_id     UUID,
  department_id UUID,
  period_start  TIMESTAMPTZ,
  period_end    TIMESTAMPTZ,
  computed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS bi_kpi_history_kpi_idx ON bi_kpi_history(kpi_id, computed_at DESC);
CREATE INDEX IF NOT EXISTS bi_kpi_history_tenant_idx ON bi_kpi_history(tenant_id, computed_at DESC);

CREATE TABLE IF NOT EXISTS bi_kpi_alerts (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  kpi_id           UUID NOT NULL,
  level            VARCHAR(10) NOT NULL DEFAULT 'warning',
  operator         VARCHAR(5) NOT NULL DEFAULT 'lt',
  threshold        NUMERIC NOT NULL,
  notify_emails    JSONB NOT NULL DEFAULT '[]',
  workflow_trigger TEXT,
  is_enabled       BOOLEAN NOT NULL DEFAULT TRUE,
  last_triggered_at TIMESTAMPTZ,
  trigger_count    INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS bi_kpi_alerts_kpi_idx ON bi_kpi_alerts(kpi_id, is_enabled);

CREATE TABLE IF NOT EXISTS bi_report_versions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  report_id   UUID NOT NULL,
  version     INTEGER NOT NULL,
  definition  JSONB NOT NULL,
  snapshot_by UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (report_id, version)
);
CREATE INDEX IF NOT EXISTS bi_report_versions_report_idx ON bi_report_versions(report_id, version DESC);

CREATE TABLE IF NOT EXISTS bi_report_archive (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  report_id       UUID,
  report_name     TEXT NOT NULL,
  format          VARCHAR(10) NOT NULL DEFAULT 'csv',
  output_url      TEXT,
  recipients      JSONB,
  generated_by_id UUID,
  generated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS bi_report_archive_tenant_idx ON bi_report_archive(tenant_id, generated_at DESC);

CREATE TABLE IF NOT EXISTS bi_datasets (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  code           TEXT NOT NULL,
  name           TEXT NOT NULL,
  module         TEXT NOT NULL,
  schema_def     JSONB NOT NULL DEFAULT '[]',
  source_object  TEXT,
  refresh_mode   VARCHAR(12) NOT NULL DEFAULT 'batch',
  refresh_cron   TEXT,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, code)
);
CREATE INDEX IF NOT EXISTS bi_datasets_tenant_idx ON bi_datasets(tenant_id, module);

CREATE TABLE IF NOT EXISTS bi_warehouse_snapshots (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  dataset_id   UUID,
  dataset_code TEXT NOT NULL,
  period_start TIMESTAMPTZ,
  period_end   TIMESTAMPTZ,
  branch_id    UUID,
  data         JSONB NOT NULL DEFAULT '[]',
  row_count    INTEGER NOT NULL DEFAULT 0,
  refreshed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS bi_warehouse_snapshots_dataset_idx ON bi_warehouse_snapshots(dataset_code, refreshed_at DESC);
CREATE INDEX IF NOT EXISTS bi_warehouse_snapshots_tenant_idx ON bi_warehouse_snapshots(tenant_id, refreshed_at DESC);

CREATE TABLE IF NOT EXISTS bi_refresh_jobs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  dataset_id    UUID,
  dataset_code  TEXT NOT NULL,
  status        VARCHAR(12) NOT NULL DEFAULT 'running',
  rows_loaded   INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS bi_refresh_jobs_dataset_idx ON bi_refresh_jobs(dataset_code, started_at DESC);

CREATE TABLE IF NOT EXISTS bi_ai_insights (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  insight_type  VARCHAR(20) NOT NULL,
  subject       TEXT NOT NULL,
  title         TEXT NOT NULL,
  summary       TEXT,
  payload       JSONB NOT NULL DEFAULT '{}',
  explanation   JSONB NOT NULL DEFAULT '{}',
  status        VARCHAR(12) NOT NULL DEFAULT 'open',
  approved_by_id UUID,
  approved_at   TIMESTAMPTZ,
  generated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS bi_ai_insights_tenant_idx ON bi_ai_insights(tenant_id, generated_at DESC);

CREATE TABLE IF NOT EXISTS bi_audit_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  user_id     UUID,
  action      VARCHAR(30) NOT NULL,
  entity_type VARCHAR(20) NOT NULL,
  entity_id   UUID,
  entity_name TEXT,
  branch_id   UUID,
  metadata    JSONB NOT NULL DEFAULT '{}',
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS bi_audit_log_tenant_idx ON bi_audit_log(tenant_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS bi_audit_log_entity_idx ON bi_audit_log(entity_type, entity_id);

-- mrp-service: inventory tracking
CREATE TABLE IF NOT EXISTS mrp_inventory (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  branch_id          UUID,
  sku_id             UUID NOT NULL,
  warehouse_location TEXT NOT NULL,
  quantity_on_hand   NUMERIC(15,4) NOT NULL DEFAULT 0,
  reserved_quantity  NUMERIC(15,4) NOT NULL DEFAULT 0,
  reorder_point      NUMERIC(15,4) NOT NULL DEFAULT 0,
  safety_stock       NUMERIC(15,4) NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, sku_id, warehouse_location)
);

-- developer-service: OAuth apps, tokens, auth codes
CREATE TABLE IF NOT EXISTS developer_oauth_apps (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  name               TEXT NOT NULL,
  description        TEXT,
  client_id          TEXT NOT NULL UNIQUE,
  client_secret_hash TEXT NOT NULL,
  redirect_uris      JSONB NOT NULL DEFAULT '[]',
  scopes             JSONB NOT NULL DEFAULT '[]',
  is_public          BOOLEAN NOT NULL DEFAULT FALSE,
  install_count      INTEGER NOT NULL DEFAULT 0,
  created_by_id      UUID NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS developer_oauth_tokens (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL,
  app_id                UUID NOT NULL REFERENCES developer_oauth_apps(id),
  user_id               UUID NOT NULL,
  access_token_hash     TEXT NOT NULL,
  refresh_token_hash    TEXT NOT NULL,
  access_token_prefix   TEXT NOT NULL,
  refresh_token_prefix  TEXT NOT NULL,
  scopes                JSONB NOT NULL DEFAULT '[]',
  expires_at            TIMESTAMPTZ NOT NULL,
  is_revoked            BOOLEAN NOT NULL DEFAULT FALSE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS developer_oauth_auth_codes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  app_id       UUID NOT NULL REFERENCES developer_oauth_apps(id),
  user_id      UUID NOT NULL,
  code_hash    TEXT NOT NULL,
  code_prefix  TEXT NOT NULL,
  scopes       JSONB NOT NULL DEFAULT '[]',
  redirect_uri TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  is_used      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- launcher-service: business packs
CREATE TABLE IF NOT EXISTS business_packs (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pack_id    TEXT NOT NULL,
  version    TEXT NOT NULL,
  name       TEXT NOT NULL,
  industry   TEXT NOT NULL,
  definition JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenant_applied_packs (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  pack_id            TEXT NOT NULL,
  pack_version       TEXT NOT NULL,
  applied_at         TIMESTAMPTZ DEFAULT NOW(),
  applied_by_user_id UUID,
  UNIQUE (tenant_id, pack_id)
);

-- copilot-service: insight cards
CREATE TABLE IF NOT EXISTS copilot_insight_cards (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  insight_type TEXT NOT NULL,
  entity_type  TEXT NOT NULL,
  entity_id    UUID NOT NULL,
  title        TEXT NOT NULL,
  body         TEXT NOT NULL,
  severity     TEXT NOT NULL DEFAULT 'info',
  score        NUMERIC(5,4),
  is_dismissed BOOLEAN DEFAULT FALSE,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS copilot_insight_cards_tenant_idx ON copilot_insight_cards(tenant_id, entity_type, entity_id);

-- Kafka DLQ + processed events (shared across services)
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

-- kafka_dlq: superset of the legacy bootstrap definition and the per-service
-- consumer models (workflow/finance/mrp/procurement/etc. insert
-- tenant_id, topic, event_id, payload, error_message, retry_count).
CREATE TABLE IF NOT EXISTS kafka_dlq (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     TEXT NOT NULL,
  event_id      TEXT NOT NULL,
  topic         TEXT NOT NULL,
  partition     INTEGER,
  "offset"      BIGINT,
  key           TEXT,
  payload       TEXT,
  value         TEXT,
  error_message TEXT,
  retry_count   INTEGER NOT NULL DEFAULT 0,
  failed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  replayed_at   TIMESTAMPTZ,
  resolved      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- Tables present in Drizzle schemas but missing from original init.sql
-- =============================================================================

CREATE TABLE IF NOT EXISTS marketing_campaign_send_queue (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  campaign_id      UUID NOT NULL REFERENCES marketing_campaigns(id),
  recipient_id     UUID NOT NULL,
  recipient_type   TEXT NOT NULL DEFAULT 'contact',
  recipient_email  TEXT,
  template_id      UUID,
  status           TEXT NOT NULL DEFAULT 'pending',
  scheduled_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at     TIMESTAMPTZ,
  error_message    TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS marketing_campaign_send_queue_campaign_idx ON marketing_campaign_send_queue(campaign_id, status);

CREATE TABLE IF NOT EXISTS integration_delivery_logs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  subscription_id  UUID NOT NULL,
  event_type       TEXT NOT NULL,
  request_payload  JSONB,
  response_status  INTEGER,
  response_body    TEXT,
  attempt_number   INTEGER NOT NULL DEFAULT 1,
  delivered_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  success          BOOLEAN NOT NULL
);
CREATE INDEX IF NOT EXISTS integration_delivery_logs_sub_idx ON integration_delivery_logs(tenant_id, subscription_id, delivered_at DESC);

CREATE TABLE IF NOT EXISTS config_field_permissions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  custom_field_id UUID NOT NULL REFERENCES config_custom_fields(id) ON DELETE CASCADE,
  role            TEXT NOT NULL,
  can_read        BOOLEAN NOT NULL DEFAULT TRUE,
  can_write       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- SCHEMA SYNC PATCH — missing columns & tables derived from Drizzle schemas
-- =============================================================================

-- auth_user_dashboard_layouts: module column and index already defined in CREATE TABLE above
-- ── leads: missing columns
ALTER TABLE leads ADD COLUMN IF NOT EXISTS merged_into UUID;

-- ── opportunities: missing forecast override columns
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS forecast_override      TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS forecast_override_note TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS forecast_override_by   UUID;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS forecast_override_at   TIMESTAMPTZ;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS account_id             UUID REFERENCES crm_accounts(id);
CREATE INDEX IF NOT EXISTS opportunities_account_idx ON opportunities(account_id) WHERE account_id IS NOT NULL;

-- ── crm_accounts: missing columns
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS branch_id         UUID;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS parent_account_id UUID REFERENCES crm_accounts(id);
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS is_deleted       BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS deleted_at       TIMESTAMPTZ;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS merged_into      UUID REFERENCES crm_accounts(id);

-- ── crm_contacts: missing engagement & GDPR columns
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS engagement_score    INTEGER DEFAULT 0;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS last_contacted_at   TIMESTAMPTZ;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS opted_out           BOOLEAN DEFAULT FALSE;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS gdpr_consent_date   TIMESTAMPTZ;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS gdpr_consent_source TEXT;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS gdpr_scope          TEXT;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS merged_into         UUID REFERENCES crm_contacts(id);

-- ── crm_activities: missing outcome_notes column
ALTER TABLE crm_activities ADD COLUMN IF NOT EXISTS outcome_notes TEXT;

-- ── procurement_purchase_orders: missing branch_id
ALTER TABLE procurement_purchase_orders ADD COLUMN IF NOT EXISTS branch_id UUID;

-- ── projects: missing branch_id
ALTER TABLE projects ADD COLUMN IF NOT EXISTS branch_id UUID;

-- ── project_milestones: missing status & updated_at columns
ALTER TABLE project_milestones ADD COLUMN IF NOT EXISTS status     TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE project_milestones ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ── tickets: missing branch_id
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS branch_id UUID;

-- ── commerce_orders: missing branch_id
ALTER TABLE commerce_orders ADD COLUMN IF NOT EXISTS branch_id UUID;

-- ── finance_journal_entries: missing branch columns
ALTER TABLE finance_journal_entries ADD COLUMN IF NOT EXISTS branch_id        UUID;
ALTER TABLE finance_journal_entries ADD COLUMN IF NOT EXISTS source_branch_id UUID;
ALTER TABLE finance_journal_entries ADD COLUMN IF NOT EXISTS intercompany_ref UUID;

-- ── marketing_campaigns: missing columns
ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS spent            NUMERIC(15,2) DEFAULT 0;
ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS approval_status  TEXT;
ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS approved_by      UUID;
ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS approved_at      TIMESTAMPTZ;
ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS template_id      UUID;
ALTER TABLE marketing_campaigns ADD COLUMN IF NOT EXISTS parent_campaign_id UUID REFERENCES marketing_campaigns(id);
CREATE INDEX IF NOT EXISTS marketing_campaign_members_tenant_idx ON marketing_campaign_members(tenant_id, member_type);
CREATE INDEX IF NOT EXISTS marketing_campaign_members_member_idx ON marketing_campaign_members(member_id);

-- ── marketing_scoring_rules: missing columns
ALTER TABLE marketing_scoring_rules ADD COLUMN IF NOT EXISTS model_id      UUID;
ALTER TABLE marketing_scoring_rules ADD COLUMN IF NOT EXISTS rule_category TEXT;
ALTER TABLE marketing_scoring_rules ADD COLUMN IF NOT EXISTS decay_pct     NUMERIC;

-- ── quotations: missing sales-enhancement columns
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS template_id      UUID;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS exchange_rate     NUMERIC DEFAULT 1;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS tax_rate_id       UUID;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS shipping_amount   NUMERIC DEFAULT 0;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS view_token        TEXT UNIQUE;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS first_viewed_at   TIMESTAMPTZ;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS rejection_reason  TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS payment_terms     TEXT;

-- ── quote_line_items: missing columns
ALTER TABLE quote_line_items ADD COLUMN IF NOT EXISTS sku               TEXT;
ALTER TABLE quote_line_items ADD COLUMN IF NOT EXISTS line_discount_pct NUMERIC DEFAULT 0;
ALTER TABLE quote_line_items ADD COLUMN IF NOT EXISTS line_discount_amt NUMERIC DEFAULT 0;

-- ── cpq_rules: missing columns
ALTER TABLE cpq_rules ADD COLUMN IF NOT EXISTS name         TEXT;
ALTER TABLE cpq_rules ADD COLUMN IF NOT EXISTS trigger_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cpq_rules ADD COLUMN IF NOT EXISTS updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ── config_custom_fields: missing columns
ALTER TABLE config_custom_fields ADD COLUMN IF NOT EXISTS formula               TEXT;
ALTER TABLE config_custom_fields ADD COLUMN IF NOT EXISTS relation_entity_type  TEXT;
DO $$ BEGIN
  ALTER TYPE config_field_data_type ADD VALUE IF NOT EXISTS 'url';
EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN
  ALTER TYPE config_field_data_type ADD VALUE IF NOT EXISTS 'email';
EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN
  ALTER TYPE config_field_data_type ADD VALUE IF NOT EXISTS 'relation';
EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN
  ALTER TYPE config_field_data_type ADD VALUE IF NOT EXISTS 'formula';
EXCEPTION WHEN others THEN NULL; END $$;

-- ── knowledge_articles: missing is_public column
ALTER TABLE knowledge_articles ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE;

-- ── user_team_members: missing tenant_id (already exists per query but ensure)
ALTER TABLE user_team_members ADD COLUMN IF NOT EXISTS tenant_id UUID;

-- mrp-service: work center capacity
CREATE TABLE IF NOT EXISTS mrp_work_center_capacity (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  work_center_id  UUID NOT NULL REFERENCES mrp_work_centers(id),
  work_date       DATE NOT NULL,
  available_hours NUMERIC(8,2) NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT mrp_work_center_capacity_unique UNIQUE (tenant_id, work_center_id, work_date)
);

CREATE INDEX IF NOT EXISTS notification_push_subscriptions_user_idx ON notification_push_subscriptions(tenant_id, user_id);

CREATE INDEX IF NOT EXISTS marketing_suppression_list_tenant_email_idx ON marketing_suppression_list(tenant_id, email);

CREATE INDEX IF NOT EXISTS developer_oauth_apps_tenant_idx ON developer_oauth_apps(tenant_id);
CREATE INDEX IF NOT EXISTS developer_oauth_tokens_app_idx ON developer_oauth_tokens(app_id, user_id);

-- =============================================================================
-- PATCH: columns found by reading actual service source files (not just schemas)
-- =============================================================================

-- kafka_processed_events: all consumers use event_id + consumer_id for idempotency
ALTER TABLE kafka_processed_events ADD COLUMN IF NOT EXISTS event_id    TEXT;
ALTER TABLE kafka_processed_events ADD COLUMN IF NOT EXISTS consumer_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS kafka_processed_events_event_consumer_idx
  ON kafka_processed_events(event_id, consumer_id) WHERE event_id IS NOT NULL;

-- developer_webhook_deliveries: webhooks.ts inserts retry_count, success, latency_ms, is_replay, original_delivery_id
ALTER TABLE developer_webhook_deliveries ADD COLUMN IF NOT EXISTS retry_count          INTEGER NOT NULL DEFAULT 0;
ALTER TABLE developer_webhook_deliveries ADD COLUMN IF NOT EXISTS success              BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE developer_webhook_deliveries ADD COLUMN IF NOT EXISTS latency_ms           INTEGER;
ALTER TABLE developer_webhook_deliveries ADD COLUMN IF NOT EXISTS is_replay            BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE developer_webhook_deliveries ADD COLUMN IF NOT EXISTS original_delivery_id UUID;
ALTER TABLE developer_webhook_deliveries ADD COLUMN IF NOT EXISTS created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- integration_pipeline_runs: pipelines.ts inserts pipeline_definition_id, trigger_type; updates ended_at, records_processed, error_count, output
ALTER TABLE integration_pipeline_runs ADD COLUMN IF NOT EXISTS pipeline_definition_id UUID;
ALTER TABLE integration_pipeline_runs ADD COLUMN IF NOT EXISTS trigger_type           TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE integration_pipeline_runs ADD COLUMN IF NOT EXISTS records_processed      INTEGER NOT NULL DEFAULT 0;
ALTER TABLE integration_pipeline_runs ADD COLUMN IF NOT EXISTS error_count            INTEGER NOT NULL DEFAULT 0;
ALTER TABLE integration_pipeline_runs ADD COLUMN IF NOT EXISTS output                 JSONB;
ALTER TABLE integration_pipeline_runs ADD COLUMN IF NOT EXISTS ended_at               TIMESTAMPTZ;

-- =============================================================================
-- PATCH: missing tables and columns discovered by comparing service schemas
-- All DDL is idempotent (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS)
-- =============================================================================

-- ── leads: columns added in sales-enhancement migration ──────────────────────
ALTER TABLE leads ADD COLUMN IF NOT EXISTS lead_score        INTEGER NOT NULL DEFAULT 0;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS stage_changed_at  TIMESTAMPTZ;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS merged_into       UUID;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS website           TEXT;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS industry          TEXT;

-- ── opportunities: forecast-override columns ─────────────────────────────────
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS forecast_override      TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS forecast_override_note TEXT;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS forecast_override_by   UUID;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS forecast_override_at   TIMESTAMPTZ;

-- ── presales_engagements: columns added in schema.sql idempotent block ────────
DO $$ BEGIN
  CREATE TYPE presales_engagement_type AS ENUM (
    'demo', 'poc', 'rfp', 'workshop', 'technical_review', 'pilot'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE presales_engagements ADD COLUMN IF NOT EXISTS type             TEXT NOT NULL DEFAULT 'demo';
ALTER TABLE presales_engagements ADD COLUMN IF NOT EXISTS se_id            UUID;
ALTER TABLE presales_engagements ADD COLUMN IF NOT EXISTS pm_id            UUID;
ALTER TABLE presales_engagements ADD COLUMN IF NOT EXISTS opportunity_id   UUID;
ALTER TABLE presales_engagements ADD COLUMN IF NOT EXISTS estimated_value  NUMERIC(15,2);
ALTER TABLE presales_engagements ADD COLUMN IF NOT EXISTS scheduled_at     TIMESTAMPTZ;
ALTER TABLE presales_engagements ADD COLUMN IF NOT EXISTS rfp_deadline     TIMESTAMPTZ;
ALTER TABLE presales_engagements ADD COLUMN IF NOT EXISTS demo_notes       TEXT;
ALTER TABLE presales_engagements ADD COLUMN IF NOT EXISTS outcome          TEXT;
ALTER TABLE presales_engagements ADD COLUMN IF NOT EXISTS competitor_info  TEXT;
ALTER TABLE presales_engagements ADD COLUMN IF NOT EXISTS updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ── vendor_contracts: table missing from init.sql ────────────────────────────
DO $$ BEGIN
  CREATE TYPE vendor_contract_status AS ENUM ('draft', 'active', 'expired', 'terminated');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS vendor_contracts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id   UUID NOT NULL REFERENCES vendors(id),
  tenant_id   UUID NOT NULL,
  title       TEXT NOT NULL,
  status      vendor_contract_status NOT NULL DEFAULT 'draft',
  start_date  TIMESTAMPTZ,
  end_date    TIMESTAMPTZ,
  value       TEXT,
  currency    TEXT NOT NULL DEFAULT 'USD',
  notes       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS vendor_contracts_vendor_idx ON vendor_contracts(vendor_id);
CREATE INDEX IF NOT EXISTS vendor_contracts_tenant_idx ON vendor_contracts(tenant_id);

CREATE INDEX IF NOT EXISTS quote_comments_tenant_idx    ON quote_comments(tenant_id);

CREATE TABLE IF NOT EXISTS reports_ai_analysis (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  job_name     TEXT NOT NULL,
  result       JSONB NOT NULL,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, job_name)
);

-- crm_accounts: columns added in later migrations
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS parent_account_id UUID;

-- crm_contacts: engagement & GDPR columns
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS engagement_score    INTEGER DEFAULT 0;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS last_contacted_at   TIMESTAMPTZ;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS opted_out           BOOLEAN DEFAULT FALSE;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS gdpr_consent_date   TIMESTAMPTZ;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS gdpr_consent_source TEXT;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS gdpr_scope          TEXT;

-- crm_activities: outcome_notes column
ALTER TABLE crm_activities ADD COLUMN IF NOT EXISTS outcome_notes TEXT;

-- tickets: account_id for customer health score queries
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS account_id UUID;
CREATE INDEX IF NOT EXISTS tickets_account_idx ON tickets(account_id) WHERE account_id IS NOT NULL;

-- projects: budget and actual cost columns used by project-service stats
ALTER TABLE projects ADD COLUMN IF NOT EXISTS budget      NUMERIC(20,2);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS actual_cost NUMERIC(20,2);

-- =============================================================================
-- PATCH: tables from service schema.sql files not yet in init.sql
-- All DDL is idempotent (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS)
-- =============================================================================

-- ── lead-service: lead_conversions, lead_scoring_rules, lead_email_threads ──

CREATE TABLE IF NOT EXISTS lead_conversions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  lead_id         UUID NOT NULL,
  opportunity_id  UUID,
  account_id      UUID,
  contact_id      UUID,
  converted_by_id UUID NOT NULL,
  converted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS lead_conversions_lead_idx ON lead_conversions(tenant_id, lead_id);

CREATE TABLE IF NOT EXISTS lead_scoring_rules (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  field       TEXT NOT NULL,
  operator    TEXT NOT NULL,
  value       JSONB,
  points      INTEGER NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS lead_scoring_rules_tenant_idx ON lead_scoring_rules(tenant_id, is_active);

CREATE TABLE IF NOT EXISTS lead_email_threads (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  lead_id       UUID,
  opportunity_id UUID,
  provider      TEXT NOT NULL,
  thread_ref    TEXT NOT NULL,
  subject       TEXT,
  participants  TEXT[] NOT NULL DEFAULT '{}',
  last_message_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS lead_email_threads_lead_idx ON lead_email_threads(tenant_id, lead_id);

-- ── crm-service: crm_notes, crm_tasks, crm_favorites, crm_saved_views, crm_lost_reasons, crm_activity_log ──

CREATE TABLE IF NOT EXISTS crm_notes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  entity_type  TEXT NOT NULL,
  entity_id    UUID NOT NULL,
  author_id    UUID NOT NULL,
  body         TEXT NOT NULL,
  is_pinned    BOOLEAN NOT NULL DEFAULT FALSE,
  mentions     UUID[] NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS crm_notes_entity_idx ON crm_notes(tenant_id, entity_type, entity_id);

CREATE TABLE IF NOT EXISTS crm_tasks (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  entity_type   TEXT,
  entity_id     UUID,
  title         TEXT NOT NULL,
  description   TEXT,
  assignee_id   UUID,
  due_at        TIMESTAMPTZ,
  priority      TEXT NOT NULL DEFAULT 'normal',
  status        TEXT NOT NULL DEFAULT 'open',
  completed_at  TIMESTAMPTZ,
  created_by_id UUID NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS crm_tasks_tenant_idx ON crm_tasks(tenant_id, status);
CREATE INDEX IF NOT EXISTS crm_tasks_assignee_idx ON crm_tasks(tenant_id, assignee_id);

CREATE TABLE IF NOT EXISTS crm_favorites (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  user_id     UUID NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id   UUID NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, entity_type, entity_id)
);
CREATE INDEX IF NOT EXISTS crm_favorites_user_idx ON crm_favorites(tenant_id, user_id);

CREATE TABLE IF NOT EXISTS crm_saved_views (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  user_id      UUID,
  entity_type  TEXT NOT NULL,
  name         TEXT NOT NULL,
  filters      JSONB NOT NULL DEFAULT '{}',
  sort         JSONB NOT NULL DEFAULT '[]',
  columns      JSONB NOT NULL DEFAULT '[]',
  is_default   BOOLEAN NOT NULL DEFAULT FALSE,
  is_shared    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS crm_saved_views_entity_idx ON crm_saved_views(tenant_id, entity_type);

CREATE TABLE IF NOT EXISTS crm_lost_reasons (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  code        TEXT NOT NULL,
  label       TEXT NOT NULL,
  category    TEXT,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS crm_activity_log (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  actor_id     UUID,
  entity_type  TEXT NOT NULL,
  entity_id    UUID NOT NULL,
  verb         TEXT NOT NULL,
  diff         JSONB,
  context      JSONB,
  occurred_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS crm_activity_log_entity_idx ON crm_activity_log(tenant_id, entity_type, entity_id, occurred_at DESC);

-- ── presales-service: solution_components, effort_estimates, proposal_versions, competitor_analysis, win_themes ──

CREATE TABLE IF NOT EXISTS presales_solution_components (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  design_id       UUID NOT NULL REFERENCES presales_solution_designs(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  category        TEXT,
  description     TEXT,
  vendor          TEXT,
  sku_id          UUID,
  qty             INTEGER NOT NULL DEFAULT 1,
  notes           TEXT,
  position        INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS presales_solution_components_design_idx ON presales_solution_components(design_id);

CREATE TABLE IF NOT EXISTS presales_effort_estimates (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  engagement_id   UUID NOT NULL REFERENCES presales_engagements(id) ON DELETE CASCADE,
  role            TEXT NOT NULL,
  phase           TEXT NOT NULL,
  hours           NUMERIC(8,2) NOT NULL,
  rate            NUMERIC(10,2),
  currency        TEXT DEFAULT 'USD',
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS presales_effort_engagement_idx ON presales_effort_estimates(engagement_id);

CREATE TABLE IF NOT EXISTS presales_proposal_versions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  engagement_id   UUID NOT NULL REFERENCES presales_engagements(id) ON DELETE CASCADE,
  version         TEXT NOT NULL,
  title           TEXT NOT NULL,
  summary         TEXT,
  document_url    TEXT,
  total_value     NUMERIC(15,2),
  currency        TEXT DEFAULT 'USD',
  status          TEXT NOT NULL DEFAULT 'draft',
  sent_at         TIMESTAMPTZ,
  accepted_at     TIMESTAMPTZ,
  rejected_at     TIMESTAMPTZ,
  created_by_id   UUID NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS presales_proposal_versions_engagement_idx ON presales_proposal_versions(engagement_id);

CREATE TABLE IF NOT EXISTS presales_competitor_analysis (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  engagement_id   UUID NOT NULL REFERENCES presales_engagements(id) ON DELETE CASCADE,
  competitor_name TEXT NOT NULL,
  strengths       TEXT,
  weaknesses      TEXT,
  pricing_position TEXT,
  win_strategy    TEXT,
  threat_level    TEXT NOT NULL DEFAULT 'medium',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS presales_competitor_engagement_idx ON presales_competitor_analysis(engagement_id);

CREATE TABLE IF NOT EXISTS presales_win_themes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  engagement_id   UUID NOT NULL REFERENCES presales_engagements(id) ON DELETE CASCADE,
  theme           TEXT NOT NULL,
  proof_points    TEXT[] NOT NULL DEFAULT '{}',
  priority        INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS presales_win_themes_engagement_idx ON presales_win_themes(engagement_id);

-- ── quotation-service: quote_conversions, quote_esign_requests ──

CREATE TABLE IF NOT EXISTS quote_conversions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  quote_id        UUID NOT NULL,
  order_id        UUID NOT NULL,
  converted_by_id UUID NOT NULL,
  converted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS quote_conversions_quote_idx ON quote_conversions(tenant_id, quote_id);

CREATE TABLE IF NOT EXISTS quote_esign_requests (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  quote_id      UUID NOT NULL,
  provider      TEXT NOT NULL,
  envelope_id   TEXT,
  signer_email  TEXT NOT NULL,
  signer_name   TEXT,
  status        TEXT NOT NULL DEFAULT 'pending',
  sent_at       TIMESTAMPTZ,
  signed_at     TIMESTAMPTZ,
  signed_document_url TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS quote_esign_quote_idx ON quote_esign_requests(tenant_id, quote_id);

-- ── project-service: task_dependencies, burn_snapshots, risks, change_requests, task_comments ──

CREATE TABLE IF NOT EXISTS project_task_dependencies (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  predecessor_id  UUID NOT NULL REFERENCES project_tasks(id) ON DELETE CASCADE,
  successor_id    UUID NOT NULL REFERENCES project_tasks(id) ON DELETE CASCADE,
  dependency_type TEXT NOT NULL DEFAULT 'finish_to_start',
  lag_days        INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (predecessor_id, successor_id)
);
CREATE INDEX IF NOT EXISTS project_task_deps_pred_idx ON project_task_dependencies(tenant_id, predecessor_id);
CREATE INDEX IF NOT EXISTS project_task_deps_succ_idx ON project_task_dependencies(tenant_id, successor_id);

CREATE TABLE IF NOT EXISTS project_burn_snapshots (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  project_id      UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  snapshot_date   DATE NOT NULL,
  budget_total    NUMERIC(15,2),
  budget_consumed NUMERIC(15,2),
  hours_planned   NUMERIC(10,2),
  hours_logged    NUMERIC(10,2),
  tasks_total     INTEGER,
  tasks_completed INTEGER,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, snapshot_date)
);
CREATE INDEX IF NOT EXISTS project_burn_project_idx ON project_burn_snapshots(tenant_id, project_id, snapshot_date DESC);

CREATE TABLE IF NOT EXISTS project_risks (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  project_id      UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  description     TEXT,
  probability     TEXT NOT NULL DEFAULT 'medium',
  impact          TEXT NOT NULL DEFAULT 'medium',
  status          TEXT NOT NULL DEFAULT 'open',
  mitigation_plan TEXT,
  owner_id        UUID,
  identified_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS project_risks_project_idx ON project_risks(tenant_id, project_id);

CREATE TABLE IF NOT EXISTS project_change_requests (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  project_id      UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  description     TEXT,
  impact_summary  TEXT,
  cost_delta      NUMERIC(15,2),
  schedule_delta_days INTEGER,
  status          TEXT NOT NULL DEFAULT 'pending',
  requested_by_id UUID NOT NULL,
  decided_by_id   UUID,
  decided_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS project_cr_project_idx ON project_change_requests(tenant_id, project_id);

CREATE TABLE IF NOT EXISTS project_task_comments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  task_id      UUID NOT NULL REFERENCES project_tasks(id) ON DELETE CASCADE,
  author_id    UUID NOT NULL,
  body         TEXT NOT NULL,
  mentions     UUID[] NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS project_task_comments_task_idx ON project_task_comments(task_id, created_at DESC);

-- ── ticket-service: sla_breaches, escalations, csat_surveys, kb_links, merges, watchers ──

CREATE TABLE IF NOT EXISTS ticket_sla_breaches (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  ticket_id     UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  policy_id     UUID REFERENCES ticket_sla_policies(id),
  metric        TEXT NOT NULL,
  target_minutes INTEGER NOT NULL,
  actual_minutes INTEGER NOT NULL,
  breached_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ticket_sla_breaches_ticket_idx ON ticket_sla_breaches(tenant_id, ticket_id);

-- NOTE: no legacy `ticket_escalations` definition here — the canonical P3.6.6
-- table (rule_id NOT NULL / priority / created_at, unique (rule_id, ticket_id))
-- is defined once, above in the P3.6.6 section. The old from_level/to_level
-- shape was removed in wave-2 (P3.6.6 re-audit bug 1) so auto-escalation's
-- ledger insert never violates to_level NOT NULL.

CREATE TABLE IF NOT EXISTS ticket_csat_surveys (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  ticket_id     UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  survey_token  TEXT NOT NULL UNIQUE,
  sent_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at  TIMESTAMPTZ,
  rating        INTEGER,
  nps_score     INTEGER,
  comment       TEXT
);
CREATE INDEX IF NOT EXISTS ticket_csat_ticket_idx ON ticket_csat_surveys(tenant_id, ticket_id);

CREATE TABLE IF NOT EXISTS ticket_kb_links (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  ticket_id     UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  article_id    UUID NOT NULL,
  link_type     TEXT NOT NULL DEFAULT 'referenced',
  linked_by_id  UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ticket_kb_links_ticket_idx ON ticket_kb_links(tenant_id, ticket_id);

CREATE TABLE IF NOT EXISTS ticket_merges (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  primary_ticket_id UUID NOT NULL REFERENCES tickets(id),
  merged_ticket_id  UUID NOT NULL REFERENCES tickets(id),
  merged_by_id   UUID NOT NULL,
  merged_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ticket_watchers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  ticket_id    UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  user_id      UUID NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (ticket_id, user_id)
);

-- ── knowledge-service: knowledge_article_ratings ──

CREATE TABLE IF NOT EXISTS knowledge_article_ratings (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  article_id   UUID NOT NULL,
  user_id      UUID,
  rating       INTEGER NOT NULL,
  was_helpful  BOOLEAN,
  comment      TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS knowledge_article_ratings_article_idx ON knowledge_article_ratings(tenant_id, article_id);

-- ── vendor-service: scorecards, certifications, documents, bank_accounts ──

CREATE TABLE IF NOT EXISTS vendor_scorecards (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  vendor_id      UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  period_start   DATE NOT NULL,
  period_end     DATE NOT NULL,
  on_time_delivery_pct  NUMERIC(5,2),
  quality_pct           NUMERIC(5,2),
  price_competitiveness NUMERIC(5,2),
  responsiveness        NUMERIC(5,2),
  overall_score         NUMERIC(5,2),
  grade                 TEXT,
  notes                 TEXT,
  computed_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS vendor_scorecards_vendor_idx ON vendor_scorecards(tenant_id, vendor_id, period_end DESC);

CREATE TABLE IF NOT EXISTS vendor_certifications (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  vendor_id     UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  issuing_body  TEXT,
  certificate_number TEXT,
  issued_at     DATE,
  expires_at    DATE,
  document_url  TEXT,
  status        TEXT NOT NULL DEFAULT 'active',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS vendor_certifications_vendor_idx ON vendor_certifications(tenant_id, vendor_id);

CREATE TABLE IF NOT EXISTS vendor_documents (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  vendor_id     UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  doc_type      TEXT NOT NULL,
  title         TEXT NOT NULL,
  document_url  TEXT NOT NULL,
  uploaded_by_id UUID,
  expires_at    DATE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS vendor_documents_vendor_idx ON vendor_documents(tenant_id, vendor_id);

CREATE TABLE IF NOT EXISTS vendor_bank_accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  vendor_id       UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  bank_name       TEXT NOT NULL,
  account_holder  TEXT,
  account_number_last4 TEXT,
  routing_number  TEXT,
  iban            TEXT,
  swift_bic       TEXT,
  currency        TEXT DEFAULT 'USD',
  is_default      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── finance-service: payments, payment_allocations, tax_jurisdictions, tax_rules, fx_revaluations, gl_postings ──

CREATE TABLE IF NOT EXISTS finance_payments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  direction       finance_payment_direction NOT NULL,
  payment_date    TIMESTAMPTZ NOT NULL,
  amount          NUMERIC(20,4) NOT NULL,
  currency        TEXT NOT NULL DEFAULT 'USD',
  method          finance_payment_method NOT NULL DEFAULT 'bank_transfer',
  reference       TEXT,
  bank_account_id UUID,
  batch_id        UUID,
  journal_entry_id UUID,
  notes           TEXT,
  created_by_id   UUID NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finance_payment_allocations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  payment_id      UUID NOT NULL REFERENCES finance_payments(id) ON DELETE CASCADE,
  invoice_type    TEXT NOT NULL,
  invoice_id      UUID NOT NULL,
  allocated_amount NUMERIC(15,2) NOT NULL,
  discount_taken  NUMERIC(15,2) NOT NULL DEFAULT 0,
  writeoff_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_payment_alloc_payment_idx ON finance_payment_allocations(payment_id);
CREATE INDEX IF NOT EXISTS finance_payment_alloc_invoice_idx ON finance_payment_allocations(tenant_id, invoice_type, invoice_id);

CREATE TABLE IF NOT EXISTS finance_tax_jurisdictions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  country_code  TEXT NOT NULL,
  region_code   TEXT,
  city          TEXT,
  postal_code   TEXT,
  name          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_tax_juris_country_idx ON finance_tax_jurisdictions(country_code);

CREATE TABLE IF NOT EXISTS finance_tax_rules (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  jurisdiction_id UUID REFERENCES finance_tax_jurisdictions(id),
  product_category TEXT,
  rate_pct        NUMERIC(7,4) NOT NULL,
  tax_account_id  UUID REFERENCES finance_accounts(id),
  is_inclusive    BOOLEAN NOT NULL DEFAULT FALSE,
  effective_from  DATE,
  effective_to    DATE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finance_fx_revaluations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  fiscal_period_id UUID REFERENCES finance_fiscal_periods(id),
  base_currency   TEXT NOT NULL,
  run_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  total_gain_loss NUMERIC(15,2),
  status          TEXT NOT NULL DEFAULT 'draft',
  journal_entry_id UUID REFERENCES finance_journal_entries(id)
);

CREATE TABLE IF NOT EXISTS finance_gl_postings (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  journal_entry_id UUID NOT NULL REFERENCES finance_journal_entries(id) ON DELETE CASCADE,
  account_id      UUID NOT NULL REFERENCES finance_accounts(id),
  posting_date    DATE NOT NULL,
  debit           NUMERIC(15,2) NOT NULL DEFAULT 0,
  credit          NUMERIC(15,2) NOT NULL DEFAULT 0,
  currency        TEXT NOT NULL DEFAULT 'USD',
  exchange_rate   NUMERIC(18,8) NOT NULL DEFAULT 1,
  party_type      TEXT,
  party_id        UUID,
  cost_center_id  UUID,
  description     TEXT
);
CREATE INDEX IF NOT EXISTS finance_gl_account_date_idx ON finance_gl_postings(tenant_id, account_id, posting_date);
CREATE INDEX IF NOT EXISTS finance_gl_party_idx ON finance_gl_postings(tenant_id, party_type, party_id);

-- ── hr-service: lifecycle_events, onboarding/offboarding checklists+tasks, goals, 1:1s, training ──

CREATE TABLE IF NOT EXISTS hr_lifecycle_events (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  employee_id   UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  event_type    TEXT NOT NULL,
  effective_date DATE NOT NULL,
  details       JSONB,
  triggered_by_id UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_lifecycle_employee_idx ON hr_lifecycle_events(tenant_id, employee_id, effective_date DESC);

CREATE TABLE IF NOT EXISTS hr_onboarding_checklists (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  employee_id   UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  template_name TEXT,
  status        TEXT NOT NULL DEFAULT 'in_progress',
  start_date    DATE,
  target_date   DATE,
  completed_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_onboarding_tasks (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  checklist_id    UUID NOT NULL REFERENCES hr_onboarding_checklists(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  description     TEXT,
  assignee_id     UUID,
  due_date        DATE,
  status          TEXT NOT NULL DEFAULT 'pending',
  completed_at    TIMESTAMPTZ,
  position        INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS hr_onboarding_tasks_checklist_idx ON hr_onboarding_tasks(checklist_id);

CREATE TABLE IF NOT EXISTS hr_offboarding_checklists (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  employee_id   UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  reason        TEXT,
  last_day      DATE,
  exit_interview_url TEXT,
  status        TEXT NOT NULL DEFAULT 'in_progress',
  completed_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_offboarding_tasks (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  checklist_id    UUID NOT NULL REFERENCES hr_offboarding_checklists(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  assignee_id     UUID,
  due_date        DATE,
  status          TEXT NOT NULL DEFAULT 'pending',
  completed_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS hr_offboarding_tasks_checklist_idx ON hr_offboarding_tasks(checklist_id);

CREATE TABLE IF NOT EXISTS hr_goals (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  employee_id   UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  cycle_id      UUID,
  category      TEXT,
  title         TEXT NOT NULL,
  description   TEXT,
  metric        TEXT,
  target_value  TEXT,
  current_value TEXT,
  weight        NUMERIC(5,2) DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'open',
  due_date      DATE,
  completed_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_goals_employee_idx ON hr_goals(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_one_on_ones (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  employee_id     UUID NOT NULL REFERENCES hr_employees(id),
  manager_id      UUID NOT NULL,
  scheduled_at    TIMESTAMPTZ NOT NULL,
  duration_minutes INTEGER DEFAULT 30,
  agenda          TEXT,
  notes           TEXT,
  action_items    JSONB NOT NULL DEFAULT '[]',
  status          TEXT NOT NULL DEFAULT 'scheduled',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_one_on_ones_employee_idx ON hr_one_on_ones(tenant_id, employee_id, scheduled_at DESC);

CREATE TABLE IF NOT EXISTS hr_training_courses (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  title       TEXT NOT NULL,
  description TEXT,
  category    TEXT,
  duration_hours NUMERIC(6,2),
  provider    TEXT,
  url         TEXT,
  is_mandatory BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hr_training_enrollments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  course_id     UUID NOT NULL REFERENCES hr_training_courses(id) ON DELETE CASCADE,
  employee_id   UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  enrolled_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at  TIMESTAMPTZ,
  score         NUMERIC(5,2),
  certificate_url TEXT,
  status        TEXT NOT NULL DEFAULT 'enrolled'
);
CREATE INDEX IF NOT EXISTS hr_training_enrollments_employee_idx ON hr_training_enrollments(tenant_id, employee_id);

-- ── service-service: parts_used, visit_reports, contracts ──

CREATE TABLE IF NOT EXISTS service_parts_used (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  service_order_id UUID NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
  sku_id          UUID NOT NULL,
  description     TEXT,
  quantity        NUMERIC(12,3) NOT NULL,
  unit_cost       NUMERIC(15,2),
  billable        BOOLEAN NOT NULL DEFAULT TRUE,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_parts_used_order_idx ON service_parts_used(service_order_id);

CREATE TABLE IF NOT EXISTS service_visit_reports (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  service_order_id UUID NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
  technician_id   UUID NOT NULL,
  arrived_at      TIMESTAMPTZ,
  departed_at     TIMESTAMPTZ,
  work_performed  TEXT,
  findings        TEXT,
  recommendation  TEXT,
  customer_signature_url TEXT,
  photos          TEXT[],
  csat_rating     INTEGER,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_visit_reports_order_idx ON service_visit_reports(service_order_id);

CREATE TABLE IF NOT EXISTS service_contracts (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  customer_id        UUID NOT NULL,
  equipment_id       UUID REFERENCES service_equipment(id),
  contract_number    TEXT NOT NULL,
  start_date         DATE NOT NULL,
  end_date           DATE NOT NULL,
  service_level      TEXT NOT NULL DEFAULT 'standard',
  response_sla_hours INTEGER,
  resolution_sla_hours INTEGER,
  visits_included    INTEGER,
  visits_used        INTEGER NOT NULL DEFAULT 0,
  monthly_fee        NUMERIC(15,2),
  status             TEXT NOT NULL DEFAULT 'active',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_contracts_customer_idx ON service_contracts(tenant_id, customer_id);

-- ── commerce-service: carts, cart_items, checkout_sessions, fulfillments, fulfillment_lines, refunds ──

CREATE TABLE IF NOT EXISTS commerce_carts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  customer_id   UUID,
  session_token TEXT,
  currency      TEXT NOT NULL DEFAULT 'USD',
  subtotal      NUMERIC(15,2) NOT NULL DEFAULT 0,
  tax_total     NUMERIC(15,2) NOT NULL DEFAULT 0,
  shipping_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  discount_total NUMERIC(15,2) NOT NULL DEFAULT 0,
  total         NUMERIC(15,2) NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'active',
  expires_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS commerce_carts_customer_idx ON commerce_carts(tenant_id, customer_id);
CREATE INDEX IF NOT EXISTS commerce_carts_session_idx ON commerce_carts(tenant_id, session_token);

CREATE TABLE IF NOT EXISTS commerce_cart_items (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  cart_id      UUID NOT NULL REFERENCES commerce_carts(id) ON DELETE CASCADE,
  sku_id       UUID NOT NULL,
  description  TEXT,
  quantity     INTEGER NOT NULL DEFAULT 1,
  unit_price   NUMERIC(15,2) NOT NULL,
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  line_total   NUMERIC(15,2) NOT NULL,
  metadata     JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS commerce_cart_items_cart_idx ON commerce_cart_items(cart_id);

CREATE TABLE IF NOT EXISTS commerce_checkout_sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  cart_id         UUID REFERENCES commerce_carts(id),
  customer_id     UUID,
  provider        TEXT NOT NULL,
  provider_session_id TEXT,
  status          TEXT NOT NULL DEFAULT 'open',
  payment_intent_id TEXT,
  completed_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS commerce_checkout_sessions_cart_idx ON commerce_checkout_sessions(cart_id);

CREATE TABLE IF NOT EXISTS commerce_fulfillments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  order_id        UUID NOT NULL REFERENCES commerce_orders(id) ON DELETE CASCADE,
  warehouse_id    UUID,
  status          TEXT NOT NULL DEFAULT 'pending',
  carrier         TEXT,
  tracking_number TEXT,
  tracking_url    TEXT,
  shipped_at      TIMESTAMPTZ,
  delivered_at    TIMESTAMPTZ,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS commerce_fulfillments_order_idx ON commerce_fulfillments(order_id);

CREATE TABLE IF NOT EXISTS commerce_fulfillment_lines (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  fulfillment_id  UUID NOT NULL REFERENCES commerce_fulfillments(id) ON DELETE CASCADE,
  order_line_id   UUID NOT NULL REFERENCES commerce_order_line_items(id),
  quantity        INTEGER NOT NULL,
  serial_numbers  TEXT[],
  lot_number      TEXT
);
CREATE INDEX IF NOT EXISTS commerce_fulfillment_lines_fulfillment_idx ON commerce_fulfillment_lines(fulfillment_id);

CREATE TABLE IF NOT EXISTS commerce_refunds (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  order_id      UUID NOT NULL REFERENCES commerce_orders(id),
  return_id     UUID REFERENCES commerce_return_orders(id),
  amount        NUMERIC(15,2) NOT NULL,
  currency      TEXT NOT NULL DEFAULT 'USD',
  reason        TEXT,
  provider      TEXT,
  provider_refund_id TEXT,
  status        TEXT NOT NULL DEFAULT 'pending',
  processed_at  TIMESTAMPTZ,
  created_by_id UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS commerce_refunds_order_idx ON commerce_refunds(order_id);

-- ── compliance-service: compliance_audit_events ──

CREATE TABLE IF NOT EXISTS compliance_audit_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  user_id      UUID,
  action       TEXT NOT NULL,
  resource     TEXT,
  resource_id  TEXT,
  ip_address   TEXT,
  user_agent   TEXT,
  metadata     JSONB,
  outcome      TEXT NOT NULL DEFAULT 'success',
  service_name TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS compliance_audit_events_tenant_idx ON compliance_audit_events(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS compliance_audit_events_user_idx ON compliance_audit_events(tenant_id, user_id);

-- ── config-service: config_feature_flags ──

CREATE TABLE IF NOT EXISTS config_feature_flags (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  flag_key    TEXT NOT NULL,
  enabled     BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS config_feature_flags_tenant_key_idx ON config_feature_flags(tenant_id, flag_key);

-- ── mrp-service: bom_versions, wo_time_logs, run_exceptions, wo_material_consumption, wo_outputs ──

CREATE TABLE IF NOT EXISTS mrp_bom_versions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  bom_id          UUID NOT NULL REFERENCES mrp_boms(id) ON DELETE CASCADE,
  version_number  INTEGER NOT NULL,
  is_active       BOOLEAN NOT NULL DEFAULT FALSE,
  effective_from  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  effective_to    TIMESTAMPTZ,
  snapshot        JSONB NOT NULL,
  change_notes    TEXT,
  created_by_id   UUID NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (bom_id, version_number)
);
CREATE INDEX IF NOT EXISTS mrp_bom_versions_bom_idx ON mrp_bom_versions(tenant_id, bom_id, version_number DESC);

CREATE TABLE IF NOT EXISTS mrp_wo_time_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  work_order_id   UUID NOT NULL REFERENCES mrp_work_orders(id) ON DELETE CASCADE,
  operation_id    UUID REFERENCES mrp_work_order_operations(id),
  operator_id     UUID NOT NULL,
  started_at      TIMESTAMPTZ NOT NULL,
  ended_at        TIMESTAMPTZ,
  duration_minutes INTEGER,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mrp_wo_time_logs_wo_idx ON mrp_wo_time_logs(work_order_id);

CREATE TABLE IF NOT EXISTS mrp_run_exceptions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  run_id        UUID NOT NULL REFERENCES mrp_calculation_runs(id) ON DELETE CASCADE,
  exception_type TEXT NOT NULL,
  severity      TEXT NOT NULL DEFAULT 'warning',
  sku_id        UUID,
  message       TEXT NOT NULL,
  context       JSONB,
  resolved      BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mrp_run_exceptions_run_idx ON mrp_run_exceptions(run_id);

CREATE TABLE IF NOT EXISTS mrp_wo_material_consumption (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  work_order_id   UUID NOT NULL REFERENCES mrp_work_orders(id) ON DELETE CASCADE,
  sku_id          UUID NOT NULL,
  planned_qty     NUMERIC(15,3) NOT NULL,
  consumed_qty    NUMERIC(15,3) NOT NULL DEFAULT 0,
  scrap_qty       NUMERIC(15,3) NOT NULL DEFAULT 0,
  uom             TEXT DEFAULT 'EA',
  recorded_by_id  UUID,
  recorded_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS mrp_wo_consumption_wo_idx ON mrp_wo_material_consumption(work_order_id);

CREATE TABLE IF NOT EXISTS mrp_wo_outputs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  work_order_id   UUID NOT NULL REFERENCES mrp_work_orders(id) ON DELETE CASCADE,
  sku_id          UUID NOT NULL,
  quantity        NUMERIC(15,3) NOT NULL,
  lot_number      TEXT,
  serial_numbers  TEXT[],
  quality_status  TEXT NOT NULL DEFAULT 'pending',
  produced_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS mrp_wo_outputs_wo_idx ON mrp_wo_outputs(work_order_id);

CREATE TABLE IF NOT EXISTS mrp_work_order_costs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  branch_id         UUID,
  work_order_id     UUID NOT NULL REFERENCES mrp_work_orders(id) ON DELETE CASCADE,
  material_cost     NUMERIC(15,2) NOT NULL DEFAULT 0,
  labor_cost        NUMERIC(15,2) NOT NULL DEFAULT 0,
  overhead_cost     NUMERIC(15,2) NOT NULL DEFAULT 0,
  total_cost        NUMERIC(15,2) NOT NULL DEFAULT 0,
  actual_quantity   INTEGER NOT NULL DEFAULT 0,
  estimated_cost    NUMERIC(15,2) NOT NULL DEFAULT 0,
  variance_amount   NUMERIC(15,2) NOT NULL DEFAULT 0,
  variance_percent  NUMERIC(8,4) NOT NULL DEFAULT 0,
  currency          TEXT NOT NULL DEFAULT 'USD',
  snapshotted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by_id    UUID,
  CONSTRAINT mrp_work_order_costs_unique UNIQUE (tenant_id, work_order_id)
);
CREATE INDEX IF NOT EXISTS mrp_work_order_costs_wo_idx ON mrp_work_order_costs(work_order_id);

-- ── procurement-service: pr_line_items, rfq_responses, rfq_response_lines, three_way_matches, po_approvals ──

CREATE TABLE IF NOT EXISTS procurement_pr_line_items (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  pr_id        UUID NOT NULL REFERENCES procurement_purchase_requests(id) ON DELETE CASCADE,
  sku_id       UUID,
  description  TEXT NOT NULL,
  quantity     NUMERIC(15,3) NOT NULL,
  uom          TEXT DEFAULT 'EA',
  needed_by    DATE,
  estimated_cost NUMERIC(15,2),
  notes        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS procurement_pr_lines_pr_idx ON procurement_pr_line_items(pr_id);

CREATE TABLE IF NOT EXISTS procurement_rfq_responses (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  rfq_id        UUID NOT NULL REFERENCES procurement_rfqs(id) ON DELETE CASCADE,
  vendor_id     UUID NOT NULL,
  total_amount  NUMERIC(15,2),
  currency      TEXT DEFAULT 'USD',
  lead_time_days INTEGER,
  validity_until DATE,
  payment_terms TEXT,
  notes         TEXT,
  status        TEXT NOT NULL DEFAULT 'submitted',
  submitted_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS procurement_rfq_responses_rfq_idx ON procurement_rfq_responses(rfq_id);

CREATE TABLE IF NOT EXISTS procurement_rfq_response_lines (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  response_id   UUID NOT NULL REFERENCES procurement_rfq_responses(id) ON DELETE CASCADE,
  sku_id        UUID,
  description   TEXT,
  unit_price    NUMERIC(15,2) NOT NULL,
  quantity      NUMERIC(15,3) NOT NULL,
  lead_time_days INTEGER,
  notes         TEXT
);
CREATE INDEX IF NOT EXISTS procurement_rfq_response_lines_response_idx ON procurement_rfq_response_lines(response_id);

CREATE TABLE IF NOT EXISTS procurement_three_way_matches (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  po_id           UUID NOT NULL REFERENCES procurement_purchase_orders(id),
  grn_id          UUID REFERENCES procurement_goods_receipts(id),
  vendor_invoice_id UUID,
  qty_variance    NUMERIC(15,3) NOT NULL DEFAULT 0,
  price_variance  NUMERIC(15,2) NOT NULL DEFAULT 0,
  amount_variance NUMERIC(15,2) NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'pending',
  exception_reason TEXT,
  matched_by_id   UUID,
  matched_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS procurement_three_way_po_idx ON procurement_three_way_matches(tenant_id, po_id);

CREATE TABLE IF NOT EXISTS procurement_po_approvals (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  po_id        UUID NOT NULL REFERENCES procurement_purchase_orders(id) ON DELETE CASCADE,
  approver_id  UUID NOT NULL,
  step         INTEGER NOT NULL DEFAULT 1,
  decision     TEXT NOT NULL DEFAULT 'pending',
  comments     TEXT,
  decided_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS procurement_po_approvals_po_idx ON procurement_po_approvals(po_id);

-- ── job-service: ai_job_results ──

CREATE TABLE IF NOT EXISTS ai_job_results (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  job_name    TEXT NOT NULL,
  result_json JSONB NOT NULL,
  ran_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_job_results_tenant_idx  ON ai_job_results(tenant_id, ran_at DESC);
CREATE INDEX IF NOT EXISTS ai_job_results_job_name_idx ON ai_job_results(job_name, ran_at DESC);

-- ── auth-service-go: auth_user_module_roles ──

CREATE TABLE IF NOT EXISTS auth_user_module_roles (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id  UUID        NOT NULL,
    user_id    UUID        NOT NULL,
    module_id  TEXT        NOT NULL,
    role       TEXT        NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, user_id, module_id)
);
CREATE INDEX IF NOT EXISTS idx_user_module_roles_user
    ON auth_user_module_roles (tenant_id, user_id);

-- ── tenant-service: tenant_registry ──

CREATE TABLE IF NOT EXISTS tenant_registry (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                  TEXT NOT NULL,
  slug                  TEXT NOT NULL,
  tier                  TEXT NOT NULL DEFAULT 'free',
  status                TEXT NOT NULL DEFAULT 'active',
  region                TEXT NOT NULL DEFAULT 'af-casablanca-1',
  database_host         TEXT,
  database_port         INTEGER DEFAULT 5432,
  database_name         TEXT,
  database_user         TEXT,
  schema_name           TEXT,
  storage_quota_gb      INTEGER DEFAULT 1,
  storage_used_gb       INTEGER DEFAULT 0,
  max_users             INTEGER DEFAULT 5,
  max_storage_gb        INTEGER DEFAULT 1,
  max_automations       INTEGER DEFAULT 10,
  max_api_calls_per_month INTEGER DEFAULT 1000,
  is_sandbox            BOOLEAN DEFAULT FALSE,
  provisioning_status   TEXT DEFAULT 'pending',
  provisioning_error    TEXT,
  custom_domain         TEXT,
  domain_status         TEXT DEFAULT 'none',
  stripe_customer_id    TEXT,
  stripe_subscription_id TEXT,
  subscription_status   TEXT DEFAULT 'trialing',
  trial_ends_at         TIMESTAMPTZ,
  metadata              JSONB DEFAULT '{}',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
---- P2.11: FK lookup indexes (added by readiness audit) ----
-- Indexes on FK / lookup columns verified against the CREATE TABLE blocks above.
-- =============================================================================

-- ── tickets ──
CREATE INDEX IF NOT EXISTS ticket_comments_ticket_idx ON ticket_comments(ticket_id);
CREATE INDEX IF NOT EXISTS ticket_attachments_ticket_idx ON ticket_attachments(ticket_id);

-- ── finance ──
CREATE INDEX IF NOT EXISTS finance_budget_lines_budget_idx ON finance_budget_lines(budget_id);
CREATE INDEX IF NOT EXISTS finance_budget_lines_account_idx ON finance_budget_lines(account_id);
CREATE INDEX IF NOT EXISTS finance_expense_line_items_report_idx ON finance_expense_line_items(expense_report_id);
CREATE INDEX IF NOT EXISTS finance_journal_lines_account_idx ON finance_journal_lines(account_id);
CREATE INDEX IF NOT EXISTS finance_tax_rates_account_idx ON finance_tax_rates(account_id);

-- ── hr ──
CREATE INDEX IF NOT EXISTS hr_compensation_employee_idx ON hr_compensation(employee_id);
CREATE INDEX IF NOT EXISTS hr_leave_requests_employee_idx ON hr_leave_requests(employee_id);
CREATE INDEX IF NOT EXISTS hr_payslips_run_idx ON hr_payslips(payroll_run_id);
CREATE INDEX IF NOT EXISTS hr_payslips_employee_idx ON hr_payslips(employee_id);
CREATE INDEX IF NOT EXISTS hr_payslip_deductions_payslip_idx ON hr_payslip_deductions(payslip_id);
CREATE INDEX IF NOT EXISTS hr_employee_contracts_employee_idx ON hr_employee_contracts(employee_id);
CREATE INDEX IF NOT EXISTS hr_employee_benefits_employee_idx ON hr_employee_benefits(employee_id);

-- ── procurement ──
CREATE INDEX IF NOT EXISTS procurement_po_line_items_po_idx ON procurement_po_line_items(purchase_order_id);
CREATE INDEX IF NOT EXISTS procurement_goods_receipts_po_idx ON procurement_goods_receipts(purchase_order_id);
CREATE INDEX IF NOT EXISTS procurement_gr_lines_gr_idx ON procurement_goods_receipt_lines(goods_receipt_id);
CREATE INDEX IF NOT EXISTS procurement_warehouse_bins_warehouse_idx ON procurement_warehouse_bins(warehouse_id);
CREATE INDEX IF NOT EXISTS procurement_putaway_rules_warehouse_idx ON procurement_putaway_rules(warehouse_id);
CREATE INDEX IF NOT EXISTS procurement_landed_cost_lines_lc_idx ON procurement_landed_cost_lines(landed_cost_id);

-- ── mrp ──
CREATE INDEX IF NOT EXISTS mrp_work_order_operations_wo_idx ON mrp_work_order_operations(work_order_id);
CREATE INDEX IF NOT EXISTS mrp_routing_operations_routing_idx ON mrp_routing_operations(routing_id);
CREATE INDEX IF NOT EXISTS mrp_work_center_capacity_wc_idx ON mrp_work_center_capacity(work_center_id);
CREATE INDEX IF NOT EXISTS mrp_defects_inspection_idx ON mrp_defects(inspection_id);
CREATE INDEX IF NOT EXISTS mrp_capacity_exceptions_calendar_idx ON mrp_capacity_exceptions(calendar_id);
CREATE INDEX IF NOT EXISTS mrp_planned_orders_run_idx ON mrp_planned_orders(run_id);

-- ── commerce ──
CREATE INDEX IF NOT EXISTS commerce_return_order_lines_return_idx ON commerce_return_order_lines(return_order_id);
CREATE INDEX IF NOT EXISTS commerce_billing_schedules_contract_idx ON commerce_billing_schedules(contract_id);
CREATE INDEX IF NOT EXISTS commerce_return_orders_original_idx ON commerce_return_orders(original_order_id);
CREATE INDEX IF NOT EXISTS commerce_deferred_revenue_schedules_contract_idx ON commerce_deferred_revenue_schedules(contract_id);
CREATE INDEX IF NOT EXISTS commerce_revenue_recognition_entries_schedule_idx ON commerce_revenue_recognition_entries(schedule_id);

-- ── projects / vendors / config ──
CREATE INDEX IF NOT EXISTS project_tasks_milestone_idx ON project_tasks(milestone_id);
CREATE INDEX IF NOT EXISTS project_budgets_project_idx ON project_budgets(project_id);
CREATE INDEX IF NOT EXISTS vendor_contacts_vendor_idx ON vendor_contacts(vendor_id);
CREATE INDEX IF NOT EXISTS vendor_products_vendor_idx ON vendor_products(vendor_id);
CREATE INDEX IF NOT EXISTS vendor_deal_registrations_vendor_idx ON vendor_deal_registrations(vendor_id);
CREATE INDEX IF NOT EXISTS config_field_permissions_custom_field_idx ON config_field_permissions(custom_field_id);

-- ── leads / teams / collab ──
CREATE INDEX IF NOT EXISTS opportunities_lead_idx ON opportunities(lead_id);
CREATE INDEX IF NOT EXISTS user_teams_parent_idx ON user_teams(parent_team_id);
CREATE INDEX IF NOT EXISTS collab_mentions_comment_idx ON collab_mentions(comment_id);
CREATE INDEX IF NOT EXISTS collab_thread_mentions_comment_idx ON collab_thread_mentions(comment_id);

-- ── service / catalog / developer ──
CREATE INDEX IF NOT EXISTS service_orders_equipment_idx ON service_orders(equipment_id);
CREATE INDEX IF NOT EXISTS service_maintenance_schedules_equipment_idx ON service_maintenance_schedules(equipment_id);
CREATE INDEX IF NOT EXISTS catalog_skus_product_idx ON catalog_skus(product_id);
CREATE INDEX IF NOT EXISTS catalog_bundle_components_sku_idx ON catalog_bundle_components(sku_id);
CREATE INDEX IF NOT EXISTS developer_oauth_auth_codes_app_idx ON developer_oauth_auth_codes(app_id);

-- ── P2.11 follow-up: FK lookup indexes (48) on columns verified against CREATE TABLE blocks ──
-- ── auth ──
CREATE INDEX IF NOT EXISTS auth_audit_logs_tenant_idx ON auth_audit_logs(tenant_id);
CREATE INDEX IF NOT EXISTS auth_audit_logs_user_idx ON auth_audit_logs(user_id);
CREATE INDEX IF NOT EXISTS auth_invite_tokens_tenant_idx ON auth_invite_tokens(tenant_id);
CREATE INDEX IF NOT EXISTS auth_password_reset_tokens_user_idx ON auth_password_reset_tokens(user_id);
CREATE INDEX IF NOT EXISTS auth_refresh_tokens_user_idx ON auth_refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS auth_tenant_branch_users_root_tenant_idx ON auth_tenant_branch_users(root_tenant_id);
CREATE INDEX IF NOT EXISTS auth_tenant_branches_parent_branch_idx ON auth_tenant_branches(parent_branch_id);
CREATE INDEX IF NOT EXISTS auth_user_favorites_user_idx ON auth_user_favorites(user_id);

-- ── commerce ──
CREATE INDEX IF NOT EXISTS commerce_fulfillment_lines_order_line_idx ON commerce_fulfillment_lines(order_line_id);
CREATE INDEX IF NOT EXISTS commerce_refunds_return_idx ON commerce_refunds(return_id);

-- ── crm / leads ──
CREATE INDEX IF NOT EXISTS crm_accounts_territory_idx ON crm_accounts(territory_id);
CREATE INDEX IF NOT EXISTS lead_activities_opportunity_idx ON lead_activities(opportunity_id);

-- ── finance ──
CREATE INDEX IF NOT EXISTS finance_bank_accounts_gl_account_idx ON finance_bank_accounts(gl_account_id);
CREATE INDEX IF NOT EXISTS finance_fixed_assets_account_idx ON finance_fixed_assets(account_id);
CREATE INDEX IF NOT EXISTS finance_fx_revaluations_fiscal_period_idx ON finance_fx_revaluations(fiscal_period_id);
CREATE INDEX IF NOT EXISTS finance_fx_revaluations_journal_entry_idx ON finance_fx_revaluations(journal_entry_id);
CREATE INDEX IF NOT EXISTS finance_gl_postings_journal_entry_idx ON finance_gl_postings(journal_entry_id);
CREATE INDEX IF NOT EXISTS finance_payments_bank_account_idx ON finance_payments(bank_account_id);
CREATE INDEX IF NOT EXISTS finance_tax_rules_jurisdiction_idx ON finance_tax_rules(jurisdiction_id);
CREATE INDEX IF NOT EXISTS finance_tax_rules_tax_account_idx ON finance_tax_rules(tax_account_id);

-- ── hr ──
CREATE INDEX IF NOT EXISTS hr_applicant_stage_history_applicant_idx ON hr_applicant_stage_history(applicant_id);
CREATE INDEX IF NOT EXISTS hr_employee_benefits_benefit_idx ON hr_employee_benefits(benefit_id);
CREATE INDEX IF NOT EXISTS hr_employees_department_idx ON hr_employees(department_id);
CREATE INDEX IF NOT EXISTS hr_kpis_employee_idx ON hr_kpis(employee_id);
CREATE INDEX IF NOT EXISTS hr_offboarding_checklists_employee_idx ON hr_offboarding_checklists(employee_id);
CREATE INDEX IF NOT EXISTS hr_onboarding_checklists_employee_idx ON hr_onboarding_checklists(employee_id);
CREATE INDEX IF NOT EXISTS hr_payslip_deductions_rule_idx ON hr_payslip_deductions(rule_id);
CREATE INDEX IF NOT EXISTS hr_performance_reviews_employee_idx ON hr_performance_reviews(employee_id);
CREATE INDEX IF NOT EXISTS hr_training_enrollments_course_idx ON hr_training_enrollments(course_id);

-- ── knowledge / mrp ──
CREATE INDEX IF NOT EXISTS knowledge_categories_parent_idx ON knowledge_categories(parent_id);
CREATE INDEX IF NOT EXISTS mrp_routing_operations_work_center_idx ON mrp_routing_operations(work_center_id);
CREATE INDEX IF NOT EXISTS mrp_wo_time_logs_operation_idx ON mrp_wo_time_logs(operation_id);
CREATE INDEX IF NOT EXISTS mrp_work_order_operations_routing_operation_idx ON mrp_work_order_operations(routing_operation_id);
CREATE INDEX IF NOT EXISTS mrp_work_order_operations_work_center_idx ON mrp_work_order_operations(work_center_id);
CREATE INDEX IF NOT EXISTS mrp_work_orders_bom_idx ON mrp_work_orders(bom_id);

-- ── procurement / projects ──
CREATE INDEX IF NOT EXISTS procurement_goods_receipt_lines_po_line_item_idx ON procurement_goods_receipt_lines(po_line_item_id);
CREATE INDEX IF NOT EXISTS procurement_inventory_bin_idx ON procurement_inventory(bin_id);
CREATE INDEX IF NOT EXISTS procurement_putaway_rules_bin_idx ON procurement_putaway_rules(bin_id);
CREATE INDEX IF NOT EXISTS procurement_three_way_matches_grn_idx ON procurement_three_way_matches(grn_id);
CREATE INDEX IF NOT EXISTS project_tasks_depends_on_task_idx ON project_tasks(depends_on_task_id);

-- ── reports / service / tickets / vendors ──
CREATE INDEX IF NOT EXISTS reports_runs_report_definition_idx ON reports_runs(report_definition_id);
CREATE INDEX IF NOT EXISTS reports_schedules_report_definition_idx ON reports_schedules(report_definition_id);
CREATE INDEX IF NOT EXISTS service_contracts_equipment_idx ON service_contracts(equipment_id);
CREATE INDEX IF NOT EXISTS ticket_escalations_rule_idx ON ticket_escalations(rule_id);
CREATE INDEX IF NOT EXISTS ticket_merges_merged_ticket_idx ON ticket_merges(merged_ticket_id);
CREATE INDEX IF NOT EXISTS ticket_merges_primary_ticket_idx ON ticket_merges(primary_ticket_id);
CREATE INDEX IF NOT EXISTS ticket_sla_breaches_policy_idx ON ticket_sla_breaches(policy_id);
CREATE INDEX IF NOT EXISTS ticket_watchers_ticket_idx ON ticket_watchers(ticket_id);
CREATE INDEX IF NOT EXISTS vendor_bank_accounts_vendor_idx ON vendor_bank_accounts(vendor_id);

-- ── P2.11 follow-up (2): leading-column FK indexes (20) ──
-- tenant_id-first composite indexes do not serve FK lookups by column alone.
CREATE INDEX IF NOT EXISTS auth_user_attributes_fk_user_id_idx ON auth_user_attributes(user_id);
CREATE INDEX IF NOT EXISTS auth_tenant_branch_users_fk_user_id_idx ON auth_tenant_branch_users(user_id);
CREATE INDEX IF NOT EXISTS finance_depreciation_runs_fk_asset_id_idx ON finance_depreciation_runs(asset_id);
CREATE INDEX IF NOT EXISTS hr_leave_balances_fk_employee_id_idx ON hr_leave_balances(employee_id);
CREATE INDEX IF NOT EXISTS project_task_dependencies_fk_successor_id_idx ON project_task_dependencies(successor_id);
CREATE INDEX IF NOT EXISTS project_risks_fk_project_id_idx ON project_risks(project_id);
CREATE INDEX IF NOT EXISTS project_change_requests_fk_project_id_idx ON project_change_requests(project_id);
CREATE INDEX IF NOT EXISTS ticket_sla_breaches_fk_ticket_id_idx ON ticket_sla_breaches(ticket_id);
CREATE INDEX IF NOT EXISTS ticket_escalations_fk_ticket_id_idx ON ticket_escalations(ticket_id);
CREATE INDEX IF NOT EXISTS ticket_csat_surveys_fk_ticket_id_idx ON ticket_csat_surveys(ticket_id);
CREATE INDEX IF NOT EXISTS ticket_kb_links_fk_ticket_id_idx ON ticket_kb_links(ticket_id);
CREATE INDEX IF NOT EXISTS vendor_scorecards_fk_vendor_id_idx ON vendor_scorecards(vendor_id);
CREATE INDEX IF NOT EXISTS vendor_certifications_fk_vendor_id_idx ON vendor_certifications(vendor_id);
CREATE INDEX IF NOT EXISTS vendor_documents_fk_vendor_id_idx ON vendor_documents(vendor_id);
CREATE INDEX IF NOT EXISTS finance_gl_postings_fk_account_id_idx ON finance_gl_postings(account_id);
CREATE INDEX IF NOT EXISTS hr_lifecycle_events_fk_employee_id_idx ON hr_lifecycle_events(employee_id);
CREATE INDEX IF NOT EXISTS hr_goals_fk_employee_id_idx ON hr_goals(employee_id);
CREATE INDEX IF NOT EXISTS hr_one_on_ones_fk_employee_id_idx ON hr_one_on_ones(employee_id);
CREATE INDEX IF NOT EXISTS hr_training_enrollments_fk_employee_id_idx ON hr_training_enrollments(employee_id);
CREATE INDEX IF NOT EXISTS procurement_three_way_matches_fk_po_id_idx ON procurement_three_way_matches(po_id);

-- =============================================================================
---- P2.11: natural-key uniqueness + CHECK constraints (readiness audit) ----
-- Run only on fresh DB creation; partial indexes tolerate NULL natural keys.
-- =============================================================================

CREATE UNIQUE INDEX IF NOT EXISTS leads_tenant_email_uniq ON leads(tenant_id, contact_email) WHERE contact_email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS crm_accounts_tenant_company_uniq ON crm_accounts(tenant_id, LOWER(company_name));
CREATE UNIQUE INDEX IF NOT EXISTS crm_contacts_tenant_email_uniq ON crm_contacts(tenant_id, LOWER(email)) WHERE email IS NOT NULL AND NOT is_deleted;
CREATE UNIQUE INDEX IF NOT EXISTS hr_employees_tenant_number_uniq ON hr_employees(tenant_id, employee_number) WHERE employee_number IS NOT NULL;

DO $$ BEGIN ALTER TABLE leads ADD CONSTRAINT leads_score_check CHECK (lead_score >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE leads ADD CONSTRAINT leads_value_check CHECK (estimated_value >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE opportunities ADD CONSTRAINT opportunities_probability_check CHECK (close_probability BETWEEN 0 AND 100);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- =============================================================================
---- P2.11: tables missing from bootstrap DDL ----
-- Ported from lib/db/src/schema (drizzle). pgEnum columns use plain TEXT to
-- match init.sql style. FK columns are plain (no REFERENCES) to avoid
-- table-order issues; indexes added for tenant_id and main FK columns.
-- =============================================================================

-- ── finance-service: purchase orders, goods receipts, invoice lines, dunning, budget revisions, audit log ──

CREATE TABLE IF NOT EXISTS finance_purchase_orders (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  po_number            TEXT NOT NULL,
  vendor_id            UUID NOT NULL,
  status               TEXT NOT NULL DEFAULT 'draft',
  order_date           TIMESTAMPTZ NOT NULL,
  expected_delivery_date TIMESTAMPTZ,
  currency             TEXT NOT NULL DEFAULT 'USD',
  subtotal             NUMERIC(20,4) NOT NULL DEFAULT 0,
  tax_amount           NUMERIC(20,4) NOT NULL DEFAULT 0,
  total                NUMERIC(20,4) NOT NULL DEFAULT 0,
  notes                TEXT,
  delivery_address     TEXT,
  payment_terms_days   INTEGER NOT NULL DEFAULT 30,
  approved_by_id       UUID,
  approved_at          TIMESTAMPTZ,
  created_by_id        UUID NOT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_purchase_orders_tenant_idx ON finance_purchase_orders(tenant_id);
CREATE INDEX IF NOT EXISTS finance_purchase_orders_vendor_idx ON finance_purchase_orders(vendor_id);
DO $$ BEGIN
  ALTER TABLE finance_purchase_orders ADD CONSTRAINT finance_purchase_orders_tenant_po_number_uniq UNIQUE (tenant_id, po_number);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS finance_purchase_order_lines (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  purchase_order_id  UUID NOT NULL,
  description        TEXT NOT NULL,
  quantity           NUMERIC(14,4) NOT NULL,
  unit_price         NUMERIC(20,4) NOT NULL,
  tax_rate_id        UUID,
  tax_amount         NUMERIC(20,4) NOT NULL DEFAULT 0,
  line_total         NUMERIC(20,4) NOT NULL,
  received_quantity  NUMERIC(14,4) NOT NULL DEFAULT 0,
  account_id         UUID,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_po_lines_po_idx ON finance_purchase_order_lines(purchase_order_id);
CREATE INDEX IF NOT EXISTS finance_po_lines_account_idx ON finance_purchase_order_lines(account_id);

CREATE TABLE IF NOT EXISTS finance_goods_receipts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  purchase_order_id UUID NOT NULL,
  receipt_date      TIMESTAMPTZ NOT NULL,
  received_by_id    UUID NOT NULL,
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_goods_receipts_po_idx ON finance_goods_receipts(purchase_order_id);

CREATE TABLE IF NOT EXISTS finance_goods_receipt_lines (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  goods_receipt_id  UUID NOT NULL,
  po_line_id        UUID NOT NULL,
  received_quantity NUMERIC(14,4) NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_gr_lines_gr_idx ON finance_goods_receipt_lines(goods_receipt_id);

CREATE TABLE IF NOT EXISTS finance_vendor_invoice_lines (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  vendor_invoice_id   UUID NOT NULL,
  description         TEXT NOT NULL,
  quantity            NUMERIC(14,4) NOT NULL DEFAULT 1,
  unit_price          NUMERIC(20,4) NOT NULL,
  tax_rate_id         UUID,
  tax_amount          NUMERIC(20,4) NOT NULL DEFAULT 0,
  line_total          NUMERIC(20,4) NOT NULL,
  account_id          UUID,
  analytic_account_id UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_vendor_invoice_lines_invoice_idx ON finance_vendor_invoice_lines(vendor_invoice_id);

CREATE TABLE IF NOT EXISTS finance_customer_invoice_lines (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  customer_invoice_id UUID NOT NULL,
  description         TEXT NOT NULL,
  quantity            NUMERIC(14,4) NOT NULL DEFAULT 1,
  unit_price          NUMERIC(20,4) NOT NULL,
  tax_rate_id         UUID,
  tax_amount          NUMERIC(20,4) NOT NULL DEFAULT 0,
  line_total          NUMERIC(20,4) NOT NULL,
  account_id          UUID,
  analytic_account_id UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_customer_invoice_lines_invoice_idx ON finance_customer_invoice_lines(customer_invoice_id);

CREATE TABLE IF NOT EXISTS finance_dunning_runs (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  customer_invoice_id UUID NOT NULL,
  level              TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'pending',
  days_overdue       INTEGER NOT NULL,
  amount_due         NUMERIC(20,4) NOT NULL,
  sent_at            TIMESTAMPTZ,
  resolved_at        TIMESTAMPTZ,
  notes              TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_dunning_runs_invoice_idx ON finance_dunning_runs(customer_invoice_id);

CREATE TABLE IF NOT EXISTS finance_budget_revisions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  budget_id       UUID NOT NULL,
  revision_number INTEGER NOT NULL DEFAULT 1,
  reason          TEXT NOT NULL,
  revised_by_id   UUID NOT NULL,
  snapshot_lines  JSONB NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_budget_revisions_budget_idx ON finance_budget_revisions(budget_id);

CREATE TABLE IF NOT EXISTS finance_account_cf_class (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL,
  account_id UUID NOT NULL,
  cf_class   TEXT NOT NULL DEFAULT 'operating',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_account_cf_class_account_idx ON finance_account_cf_class(account_id);

CREATE TABLE IF NOT EXISTS finance_audit_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  user_id     UUID NOT NULL,
  action      TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id   UUID NOT NULL,
  changes     JSONB,
  ip_address  TEXT,
  user_agent  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_audit_log_tenant_idx ON finance_audit_log(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS finance_audit_log_entity_idx ON finance_audit_log(tenant_id, entity_type, entity_id);

-- =============================================================================
---- P2.12: finance ERP — companies, currencies, fiscal years, dimensions, ----
---- payment batches, customer write-offs, asset transfers + new columns  ----
-- Mirror of lib/db/src/schema/finance.ts (drizzle). New columns are added with
-- ADD COLUMN IF NOT EXISTS so this block is safe on fresh and existing DBs.
-- FK columns reference tables created earlier in this file (or in this section).
-- =============================================================================

ALTER TABLE finance_accounts ADD COLUMN IF NOT EXISTS company_id UUID;

ALTER TABLE finance_journal_entries
  ADD COLUMN IF NOT EXISTS company_id UUID,
  ADD COLUMN IF NOT EXISTS reversal_of_id UUID,
  ADD COLUMN IF NOT EXISTS reversal_id UUID,
  ADD COLUMN IF NOT EXISTS reversed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reversed_by_id UUID,
  ADD COLUMN IF NOT EXISTS approval_level INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS required_approval_level INTEGER NOT NULL DEFAULT 0;

ALTER TABLE finance_analytic_accounts
  ADD COLUMN IF NOT EXISTS dimension_id UUID,
  ADD COLUMN IF NOT EXISTS dimension_type finance_dimension_type;

ALTER TABLE finance_customer_invoices ADD COLUMN IF NOT EXISTS document_type TEXT NOT NULL DEFAULT 'invoice';
ALTER TABLE finance_vendor_invoices ADD COLUMN IF NOT EXISTS document_type TEXT NOT NULL DEFAULT 'invoice';

ALTER TABLE finance_payments ADD COLUMN IF NOT EXISTS batch_id UUID;

ALTER TABLE finance_fixed_assets
  ADD COLUMN IF NOT EXISTS branch_id UUID,
  ADD COLUMN IF NOT EXISTS location TEXT,
  ADD COLUMN IF NOT EXISTS assigned_to_id UUID,
  ADD COLUMN IF NOT EXISTS disposal_reason TEXT,
  ADD COLUMN IF NOT EXISTS disposed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS disposed_by_id UUID,
  ADD COLUMN IF NOT EXISTS disposal_journal_entry_id UUID;

ALTER TABLE finance_budgets
  ADD COLUMN IF NOT EXISTS spend_limit_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS alert_threshold_percent NUMERIC(5,2) NOT NULL DEFAULT 90,
  ADD COLUMN IF NOT EXISTS requires_approval BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE finance_bank_accounts
  ADD COLUMN IF NOT EXISTS branch_id UUID,
  ADD COLUMN IF NOT EXISTS is_petty_cash BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS finance_companies (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL,
  name                  TEXT NOT NULL,
  legal_name            TEXT,
  registration_number   TEXT,
  tax_id                TEXT,
  country               TEXT,
  base_currency         TEXT NOT NULL DEFAULT 'USD',
  accounting_standard   TEXT NOT NULL DEFAULT 'local',
  fiscal_year_end_month INTEGER NOT NULL DEFAULT 12,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_companies_tenant_idx ON finance_companies(tenant_id);

CREATE TABLE IF NOT EXISTS finance_company_configs (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                 UUID NOT NULL,
  company_id                UUID NOT NULL REFERENCES finance_companies(id),
  branch_id                 UUID,
  ar_control_account_id     UUID,
  ap_control_account_id     UUID,
  bank_account_id           UUID,
  cash_account_id           UUID,
  tax_output_account_id     UUID,
  tax_input_account_id      UUID,
  retained_earnings_account_id UUID,
  payment_terms_days        INTEGER NOT NULL DEFAULT 30,
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_company_configs_tenant_idx ON finance_company_configs(tenant_id);

CREATE TABLE IF NOT EXISTS finance_currencies (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  code           VARCHAR(8) NOT NULL,
  name           TEXT,
  symbol         TEXT,
  is_base        BOOLEAN NOT NULL DEFAULT FALSE,
  is_reporting   BOOLEAN NOT NULL DEFAULT FALSE,
  decimal_places INTEGER NOT NULL DEFAULT 2,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_currencies_tenant_idx ON finance_currencies(tenant_id);

CREATE TABLE IF NOT EXISTS finance_fiscal_years (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                UUID NOT NULL,
  year                     INTEGER NOT NULL,
  start_date               TIMESTAMPTZ NOT NULL,
  end_date                 TIMESTAMPTZ NOT NULL,
  status                   finance_fiscal_year_status NOT NULL DEFAULT 'open',
  closed_by_id             UUID,
  closed_at                TIMESTAMPTZ,
  reopened_by_id           UUID,
  reopened_at              TIMESTAMPTZ,
  opening_balance_entry_id UUID,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_fiscal_years_tenant_idx ON finance_fiscal_years(tenant_id);

CREATE TABLE IF NOT EXISTS finance_financial_dimensions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL,
  code       TEXT NOT NULL,
  name       TEXT NOT NULL,
  type       finance_dimension_type NOT NULL DEFAULT 'cost_center',
  parent_id  UUID,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_financial_dimensions_tenant_idx ON finance_financial_dimensions(tenant_id);

CREATE TABLE IF NOT EXISTS finance_payment_batches (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                UUID NOT NULL,
  name                     TEXT NOT NULL,
  payment_date             TIMESTAMPTZ NOT NULL,
  currency                 TEXT NOT NULL DEFAULT 'USD',
  total_amount             NUMERIC(20,4) NOT NULL DEFAULT 0,
  status                   finance_payment_batch_status NOT NULL DEFAULT 'draft',
  created_by_id            UUID NOT NULL,
  approved_by_id           UUID,
  approved_at              TIMESTAMPTZ,
  reversed_by_id           UUID,
  reversed_at              TIMESTAMPTZ,
  reversal_journal_entry_id UUID,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_payment_batches_tenant_idx ON finance_payment_batches(tenant_id);

CREATE TABLE IF NOT EXISTS finance_customer_write_offs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  customer_invoice_id UUID NOT NULL,
  amount              NUMERIC(20,4) NOT NULL,
  reason              TEXT,
  gl_account_id       UUID,
  journal_entry_id    UUID,
  written_off_by_id   UUID NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_customer_write_offs_tenant_idx ON finance_customer_write_offs(tenant_id);

CREATE TABLE IF NOT EXISTS finance_asset_transfers (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL,
  asset_id          UUID NOT NULL,
  from_branch_id    UUID,
  to_branch_id      UUID,
  from_location     TEXT,
  to_location       TEXT,
  transferred_by_id UUID NOT NULL,
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finance_asset_transfers_tenant_idx ON finance_asset_transfers(tenant_id);

DO $$ BEGIN
  CREATE UNIQUE INDEX finance_currencies_tenant_code_idx ON finance_currencies(tenant_id, code);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;
DO $$ BEGIN
  CREATE UNIQUE INDEX finance_fiscal_years_tenant_year_idx ON finance_fiscal_years(tenant_id, year);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

-- ── job-service: scheduled_jobs ──

CREATE TABLE IF NOT EXISTS scheduled_jobs (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name             TEXT NOT NULL,
  description      TEXT,
  cron_expression  TEXT NOT NULL,
  is_enabled       BOOLEAN NOT NULL DEFAULT TRUE,
  job_type         TEXT NOT NULL DEFAULT 'dynamic',
  callback_url     TEXT,
  callback_method  TEXT NOT NULL DEFAULT 'POST',
  callback_payload JSONB,
  max_attempts     INTEGER NOT NULL DEFAULT 3,
  last_run_at      TIMESTAMPTZ,
  last_run_status  TEXT,
  next_run_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX scheduled_jobs_name_idx ON scheduled_jobs(name);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS scheduled_jobs_next_run_idx ON scheduled_jobs(next_run_at) WHERE is_enabled = TRUE;

-- ── tenant-service: branches, features ──

CREATE TABLE IF NOT EXISTS tenant_branches (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL,
  name       TEXT NOT NULL,
  code       TEXT NOT NULL,
  address    TEXT,
  city       TEXT,
  country    TEXT,
  phone      TEXT,
  email      TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tenant_branches_tenant_id_idx ON tenant_branches(tenant_id);

CREATE TABLE IF NOT EXISTS tenant_features (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  feature_key TEXT NOT NULL,
  enabled     BOOLEAN NOT NULL DEFAULT TRUE,
  config      JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tenant_features_tenant_idx ON tenant_features(tenant_id);

-- ── file-service: folders ──

CREATE TABLE IF NOT EXISTS files_folders (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    TEXT NOT NULL,
  name         TEXT NOT NULL,
  parent_id    UUID,
  created_by_id TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS files_folders_tenant_idx ON files_folders(tenant_id);

-- ── ticket-service: email threads, canned responses, portal configs ──

CREATE TABLE IF NOT EXISTS ticket_email_threads (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id      UUID NOT NULL,
  tenant_id      UUID NOT NULL,
  from_address   TEXT NOT NULL,
  to_addresses   TEXT NOT NULL,
  cc_addresses   TEXT,
  subject        TEXT NOT NULL,
  body_html      TEXT,
  body_text      TEXT NOT NULL,
  direction      TEXT NOT NULL DEFAULT 'inbound',
  source_email_id TEXT,
  attachments    JSONB NOT NULL DEFAULT '[]',
  sent_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ticket_email_threads_ticket_idx ON ticket_email_threads(ticket_id);
CREATE INDEX IF NOT EXISTS ticket_email_threads_tenant_idx ON ticket_email_threads(tenant_id);

CREATE TABLE IF NOT EXISTS ticket_canned_responses (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL,
  name       TEXT NOT NULL,
  shortcut   TEXT NOT NULL,
  content    TEXT NOT NULL,
  category   TEXT,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ticket_canned_responses_tenant_idx ON ticket_canned_responses(tenant_id);

CREATE TABLE IF NOT EXISTS ticket_portal_configs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  title        TEXT NOT NULL DEFAULT 'Support Portal',
  subtitle     TEXT NOT NULL DEFAULT 'How can we help you today?',
  logo_url     TEXT,
  primary_color TEXT NOT NULL DEFAULT '#3b82f6',
  accent_color TEXT NOT NULL DEFAULT '#1e40af',
  custom_fields JSONB NOT NULL DEFAULT '[]',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX ticket_portal_configs_tenant_uniq ON ticket_portal_configs(tenant_id);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

-- ── knowledge-service: tags, article feedback ──

CREATE TABLE IF NOT EXISTS knowledge_tags (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  TEXT NOT NULL,
  name       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS knowledge_tags_tenant_idx ON knowledge_tags(tenant_id);

CREATE TABLE IF NOT EXISTS knowledge_article_feedback (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  TEXT NOT NULL,
  article_id UUID NOT NULL,
  user_id    TEXT,
  helpful    BOOLEAN NOT NULL,
  comment    TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS knowledge_article_feedback_tenant_idx ON knowledge_article_feedback(tenant_id);
CREATE INDEX IF NOT EXISTS knowledge_article_feedback_article_idx ON knowledge_article_feedback(article_id);

-- ── catalog-service: categories, volume pricing ──

CREATE TABLE IF NOT EXISTS catalog_categories (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS catalog_categories_tenant_idx ON catalog_categories(tenant_id);

CREATE TABLE IF NOT EXISTS catalog_volume_pricing (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  product_id    UUID NOT NULL,
  min_qty       INTEGER NOT NULL,
  max_qty       INTEGER,
  price_per_unit NUMERIC(20,4) NOT NULL,
  currency      TEXT NOT NULL DEFAULT 'USD',
  label         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS catalog_volume_pricing_product_idx ON catalog_volume_pricing(product_id);

-- ── crm-service: segments ──

CREATE TABLE IF NOT EXISTS crm_segments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  color       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS crm_segments_tenant_idx ON crm_segments(tenant_id);

-- ── developer-service: connectors, etl pipelines, extensions ──

CREATE TABLE IF NOT EXISTS developer_connectors (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  connector_type TEXT NOT NULL,
  config        JSONB NOT NULL DEFAULT '{}',
  credentials   TEXT,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  last_synced_at TIMESTAMPTZ,
  created_by_id UUID NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS developer_connectors_tenant_idx ON developer_connectors(tenant_id);

CREATE TABLE IF NOT EXISTS developer_etl_pipelines (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  name               TEXT NOT NULL,
  description        TEXT,
  source_connector_id UUID,
  target_connector_id UUID,
  config             JSONB NOT NULL DEFAULT '{}',
  schedule           TEXT,
  status             TEXT NOT NULL DEFAULT 'draft',
  last_run_at        TIMESTAMPTZ,
  created_by_id      UUID NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS developer_etl_pipelines_tenant_idx ON developer_etl_pipelines(tenant_id);
CREATE INDEX IF NOT EXISTS developer_etl_pipelines_source_idx ON developer_etl_pipelines(source_connector_id);
CREATE INDEX IF NOT EXISTS developer_etl_pipelines_target_idx ON developer_etl_pipelines(target_connector_id);

CREATE TABLE IF NOT EXISTS developer_extensions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  extension_id  TEXT NOT NULL,
  name          TEXT NOT NULL,
  version       TEXT NOT NULL,
  publisher     TEXT NOT NULL,
  source        TEXT NOT NULL DEFAULT 'marketplace',
  category      TEXT NOT NULL,
  description   TEXT,
  icon          TEXT,
  icon_color    TEXT,
  homepage      TEXT,
  docs_url      TEXT,
  rating        TEXT,
  installs      TEXT,
  manifest      JSONB NOT NULL,
  enabled       BOOLEAN NOT NULL DEFAULT TRUE,
  config        JSONB DEFAULT '{}',
  installed_by_id UUID NOT NULL,
  installed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS developer_extensions_tenant_idx ON developer_extensions(tenant_id);

-- ── mrp-service: demand forecast inputs ──

CREATE TABLE IF NOT EXISTS mrp_demand_forecast_inputs (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              UUID NOT NULL,
  branch_id              UUID,
  procurement_forecast_id UUID NOT NULL,
  sku_id                 UUID NOT NULL,
  forecast_period        TEXT NOT NULL,
  forecasted_quantity    INTEGER NOT NULL,
  manual_override        INTEGER,
  effective_quantity     INTEGER NOT NULL,
  received_at            TIMESTAMPTZ NOT NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX mrp_demand_forecast_inputs_unique ON mrp_demand_forecast_inputs(tenant_id, sku_id, forecast_period);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS mrp_demand_forecast_inputs_forecast_idx ON mrp_demand_forecast_inputs(procurement_forecast_id);
CREATE INDEX IF NOT EXISTS mrp_demand_forecast_inputs_sku_idx ON mrp_demand_forecast_inputs(sku_id);

-- ── service-service: saved views, favorites ──

CREATE TABLE IF NOT EXISTS service_saved_views (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  user_id     UUID,
  entity_type TEXT NOT NULL,
  name        TEXT NOT NULL,
  filters     TEXT NOT NULL DEFAULT '{}',
  sort        TEXT NOT NULL DEFAULT '[]',
  columns     TEXT NOT NULL DEFAULT '[]',
  is_default  BOOLEAN NOT NULL DEFAULT FALSE,
  is_shared   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_saved_views_tenant_idx ON service_saved_views(tenant_id);
CREATE INDEX IF NOT EXISTS service_saved_views_user_idx ON service_saved_views(user_id);

CREATE TABLE IF NOT EXISTS service_favorites (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  user_id     UUID NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id   UUID NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_favorites_tenant_idx ON service_favorites(tenant_id);
CREATE INDEX IF NOT EXISTS service_favorites_user_entity_idx ON service_favorites(user_id, entity_type, entity_id);

-- ── project-service: resources, time entries, budget extensions ──
-- Mirrors services/project-service/src/schema/{resources,timeEntries,budget}.ts

CREATE TABLE IF NOT EXISTS project_resources (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         TEXT NOT NULL,
  project_id        UUID NOT NULL REFERENCES projects(id),
  user_id           TEXT NOT NULL,
  role              TEXT,
  allocation_percent INTEGER NOT NULL DEFAULT 100,
  start_date        DATE,
  end_date          DATE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS project_resources_project_idx ON project_resources(project_id);

CREATE TABLE IF NOT EXISTS project_time_entries (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     TEXT NOT NULL,
  project_id    UUID NOT NULL REFERENCES projects(id),
  task_id       UUID,
  user_id       TEXT NOT NULL,
  hours         NUMERIC(10,2) NOT NULL,
  billable      BOOLEAN NOT NULL DEFAULT true,
  billable_rate NUMERIC(12,2),
  description   TEXT,
  logged_date   DATE NOT NULL,
  logged_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS project_time_entries_project_idx ON project_time_entries(project_id);
CREATE INDEX IF NOT EXISTS project_time_entries_task_idx ON project_time_entries(task_id);

-- =============================================================================
---- P2.11: notification_email_templates (email override table) ----
-- Superset of the runtime CREATE TABLE IF NOT EXISTS in both
-- services/notification-service/src/email/templating.ts and
-- services/people-svc/src/email/templating.ts (runtime DDL removed there).
-- =============================================================================
CREATE TABLE IF NOT EXISTS notification_email_templates (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  TEXT NOT NULL,
  name       TEXT NOT NULL,
  version    INTEGER NOT NULL DEFAULT 1,
  subject    TEXT NOT NULL,
  html       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, name, version)
);
CREATE INDEX IF NOT EXISTS idx_notification_email_templates_name_version
  ON notification_email_templates(name, version DESC);

-- =============================================================================
---- P2.11: audit_merkle_roots (auth-service-go 0009_audit_schema.sql) ----
-- Mirrors services/auth-service-go/migrations/0009_audit_schema.sql exactly so
-- fresh DBs match the migration-produced schema the Go merkle chain relies on.
-- =============================================================================
CREATE TABLE IF NOT EXISTS audit_merkle_roots (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id    INTEGER NOT NULL GENERATED ALWAYS AS IDENTITY,
  tenant_id   UUID NOT NULL REFERENCES auth_tenants(id),
  root_hash   TEXT NOT NULL,
  entry_count INTEGER NOT NULL,
  range_start TEXT NOT NULL,
  range_end   TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_merkle_roots_tenant
  ON audit_merkle_roots(tenant_id, created_at DESC);

-- =============================================================================
---- P2.11: audit_alerts (auth-service-go 0009_audit_schema.sql) ----
-- Mirrors services/auth-service-go/migrations/0009_audit_schema.sql exactly so
-- fresh DBs match the migration-produced schema the Go alerting loop relies on.
-- =============================================================================
CREATE TABLE IF NOT EXISTS audit_alerts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES auth_tenants(id),
  pattern_name  TEXT NOT NULL,
  severity      TEXT NOT NULL,
  message       TEXT NOT NULL,
  match_count   INTEGER NOT NULL DEFAULT 0,
  window_start  TIMESTAMPTZ NOT NULL,
  window_end    TIMESTAMPTZ NOT NULL,
  sample_ids    JSONB,
  acknowledged  BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_alerts_tenant
  ON audit_alerts(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_alerts_unacknowledged
  ON audit_alerts(tenant_id) WHERE acknowledged = false;

-- =============================================================================
---- P2.12: pg_trgm + searchable-text GIN indexes ----
-- Trigram indexes back ILIKE '%...%' search across hot searchable columns.
-- Mirrors migration 007. GIN (data jsonb_path_ops) accelerates custom-object
-- record queries on config_custom_object_instances.data.
-- =============================================================================
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS leads_contact_name_trgm_idx
  ON leads USING GIN (contact_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS leads_contact_email_trgm_idx
  ON leads USING GIN (contact_email gin_trgm_ops);
CREATE INDEX IF NOT EXISTS crm_accounts_company_name_trgm_idx
  ON crm_accounts USING GIN (company_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS tickets_title_trgm_idx
  ON tickets USING GIN (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS projects_name_trgm_idx
  ON projects USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS config_custom_object_instances_data_gin_idx
  ON config_custom_object_instances USING GIN (data jsonb_path_ops);

-- =============================================================================
---- P2.13: finance ERP hardening — journal-approver identity, payment-batch ----
---- approval levels, asset maintenance, inventory valuation history,          ----
---- configurable reconciliation rules                                        ----
-- Mirror of lib/db/src/schema/finance.ts (drizzle). New columns are added with
-- ADD COLUMN IF NOT EXISTS and new tables/indexes are guarded, so this block is
-- safe on fresh and existing DBs. Same DDL ships as migration 022
-- (docker/postgres/migrations/022_finance_erp_hardening.sql).
-- =============================================================================

-- ── 1. finance_journal_entries: approver identity ───────────────────────────
ALTER TABLE finance_journal_entries
  ADD COLUMN IF NOT EXISTS approved_by_id UUID,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

-- ── 2. finance_payment_batches: multi-level approval ────────────────────────
ALTER TABLE finance_payment_batches
  ADD COLUMN IF NOT EXISTS approval_level INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS required_approval_level INTEGER NOT NULL DEFAULT 1;

-- ── 3. finance_company_configs: reconciliation rules ────────────────────────
ALTER TABLE finance_company_configs
  ADD COLUMN IF NOT EXISTS reconciliation_match_tolerance NUMERIC(10,2) NOT NULL DEFAULT 0.01,
  ADD COLUMN IF NOT EXISTS reconciliation_match_window_days INTEGER NOT NULL DEFAULT 5;

-- ── 4. finance_asset_maintenance (asset lifecycle — 3.2.10) ─────────────────
CREATE TABLE IF NOT EXISTS finance_asset_maintenance (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  asset_id         UUID NOT NULL,
  maintenance_date TIMESTAMPTZ NOT NULL,
  type             TEXT NOT NULL,
  description      TEXT,
  cost             NUMERIC(18,2) NOT NULL DEFAULT 0,
  performed_by_id  UUID,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by_id    UUID
);
CREATE INDEX IF NOT EXISTS finance_asset_maintenance_tenant_asset_idx ON finance_asset_maintenance(tenant_id, asset_id);
CREATE INDEX IF NOT EXISTS finance_asset_maintenance_tenant_date_idx ON finance_asset_maintenance(tenant_id, maintenance_date);

-- ── 5. finance_inventory_valuation_history (historical valuation — 3.2.9) ───
CREATE TABLE IF NOT EXISTS finance_inventory_valuation_history (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  item_id          UUID NOT NULL,
  warehouse_id     UUID,
  valuation_method TEXT NOT NULL,
  period_year      INTEGER NOT NULL,
  period_month     INTEGER NOT NULL,
  quantity         NUMERIC(18,4) NOT NULL,
  unit_cost        NUMERIC(18,4) NOT NULL,
  total_value      NUMERIC(18,2) NOT NULL,
  snapshot_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by_id    UUID
);
CREATE INDEX IF NOT EXISTS finance_inventory_valuation_history_tenant_item_idx ON finance_inventory_valuation_history(tenant_id, item_id);
DO $$ BEGIN
  CREATE UNIQUE INDEX finance_inventory_valuation_history_tenant_uniq ON finance_inventory_valuation_history(tenant_id, item_id, warehouse_id, period_year, period_month, valuation_method);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

-- NOTE: the files_* tables (files_attachments, files_documents,
-- files_document_versions, files_document_permissions) previously had FORCE RLS
-- policies keyed on the app.tenant_id GUC with no permissive fallback, so they
-- filtered out every row when the GUC was unset. Under the current RLS model
-- (migrations 001/003 + services/shared/src/middleware/requireTenant.ts),
-- policies are PERMISSIVE when the app.tenant_id GUC is unset/empty and act as
-- an ACTIVE BACKSTOP when the GUC holds a real tenant UUID: connections default
-- the GUC to '' (permissive) and transactions opt in via SET LOCAL
-- app.tenant_id = $1 (scoped). App-level tenant predicates remain the primary
-- enforcement layer. That FORCE RLS block was removed in migration 007; tenant
-- scoping is enforced in the routes (services/platform-svc/src/routes/files/documents.ts).

-- =============================================================================
---- P3: HRM ERP hardening ----
-- Mirror of lib/db/src/schema/hr.ts (drizzle) + migration 023
-- (docker/postgres/migrations/023_hr_erp_hardening.sql). New columns are added
-- with ADD COLUMN IF NOT EXISTS and new tables/indexes are guarded, so this
-- block is safe on fresh and existing DBs. The 9 lifecycle/onboarding/
-- offboarding/goals/1:1/training tables are defined above in the base hr
-- section and are NOT repeated here. Enum extensions for hr_employment_type /
-- hr_leave_type / hr_applicant_stage are applied near the hr enum definitions.
-- =============================================================================

-- ── 1. Existing-table extensions (Task C) ───────────────────────────────────

-- 1.1 hr_employees: master data + soft delete
ALTER TABLE hr_employees
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS gender TEXT,
  ADD COLUMN IF NOT EXISTS marital_status TEXT,
  ADD COLUMN IF NOT EXISTS national_id TEXT,
  ADD COLUMN IF NOT EXISTS passport_number TEXT,
  ADD COLUMN IF NOT EXISTS passport_expiry DATE,
  ADD COLUMN IF NOT EXISTS tax_identifier TEXT,
  ADD COLUMN IF NOT EXISTS profile_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS address JSONB,
  ADD COLUMN IF NOT EXISTS salary_grade TEXT,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- 1.2 hr_departments
ALTER TABLE hr_departments
  ADD COLUMN IF NOT EXISTS code TEXT,
  ADD COLUMN IF NOT EXISTS branch_id UUID,
  ADD COLUMN IF NOT EXISTS effective_from DATE,
  ADD COLUMN IF NOT EXISTS effective_to DATE,
  ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE;

-- 1.3 hr_job_postings: compensation + approval fields
ALTER TABLE hr_job_postings
  ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES hr_departments(id),
  ADD COLUMN IF NOT EXISTS branch_id UUID,
  ADD COLUMN IF NOT EXISTS hiring_manager_id UUID,
  ADD COLUMN IF NOT EXISTS min_salary NUMERIC(15,2),
  ADD COLUMN IF NOT EXISTS max_salary NUMERIC(15,2),
  ADD COLUMN IF NOT EXISTS salary_currency TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS required_skills JSONB,
  ADD COLUMN IF NOT EXISTS required_certifications JSONB,
  ADD COLUMN IF NOT EXISTS template_id UUID,
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS approved_by_id UUID,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

-- 1.4 hr_applicants: candidate profile
ALTER TABLE hr_applicants
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS current_company TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT,
  ADD COLUMN IF NOT EXISTS skills JSONB,
  ADD COLUMN IF NOT EXISTS experience JSONB,
  ADD COLUMN IF NOT EXISTS education JSONB,
  ADD COLUMN IF NOT EXISTS certifications JSONB,
  ADD COLUMN IF NOT EXISTS portfolio_url TEXT,
  ADD COLUMN IF NOT EXISTS social_profiles JSONB,
  ADD COLUMN IF NOT EXISTS ai_parsed JSONB,
  ADD COLUMN IF NOT EXISTS duplicate_of_id UUID,
  ADD COLUMN IF NOT EXISTS expected_salary NUMERIC(15,2),
  ADD COLUMN IF NOT EXISTS available_from DATE;

-- 1.5 hr_leave_requests: multi-level approval
ALTER TABLE hr_leave_requests
  ADD COLUMN IF NOT EXISTS reason TEXT,
  ADD COLUMN IF NOT EXISTS approval_level INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS required_approval_level INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS workflow_status TEXT;

-- 1.6 hr_attendance: status + geo + shift
ALTER TABLE hr_attendance
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'present',
  ADD COLUMN IF NOT EXISTS break_minutes INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS overtime_hours NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS work_type TEXT NOT NULL DEFAULT 'onsite',
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS latitude NUMERIC(10,7),
  ADD COLUMN IF NOT EXISTS longitude NUMERIC(10,7),
  ADD COLUMN IF NOT EXISTS shift_id UUID,
  ADD COLUMN IF NOT EXISTS correction_of_id UUID,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- 1.7 hr_performance_reviews
ALTER TABLE hr_performance_reviews
  ADD COLUMN IF NOT EXISTS template_id UUID,
  ADD COLUMN IF NOT EXISTS comments TEXT,
  ADD COLUMN IF NOT EXISTS promotion_recommendation TEXT,
  ADD COLUMN IF NOT EXISTS manager_review TEXT,
  ADD COLUMN IF NOT EXISTS self_review TEXT,
  ADD COLUMN IF NOT EXISTS reviewer_count INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS period_start DATE,
  ADD COLUMN IF NOT EXISTS period_end DATE;

-- 1.8 hr_benefits
ALTER TABLE hr_benefits
  ADD COLUMN IF NOT EXISTS branch_id UUID,
  ADD COLUMN IF NOT EXISTS eligibility_job_levels JSONB,
  ADD COLUMN IF NOT EXISTS eligibility_rule TEXT NOT NULL DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS auto_enroll BOOLEAN NOT NULL DEFAULT FALSE;

-- 1.9 hr_employee_benefits: soft unenroll (status instead of delete)
ALTER TABLE hr_employee_benefits
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS cancelled_by_id UUID,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

-- 1.10 hr_payroll_runs: approvals, locking, versioning
ALTER TABLE hr_payroll_runs
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS approved_by_id UUID,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS locked BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS previous_run_id UUID,
  ADD COLUMN IF NOT EXISTS adjustment_run BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- 1.11 hr_payslips: earnings breakdown + payment status
ALTER TABLE hr_payslips
  ADD COLUMN IF NOT EXISTS earnings JSONB,
  ADD COLUMN IF NOT EXISTS tax_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS social_security_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS benefits_amount NUMERIC(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending';

-- 1.12 hr_employees: soft-delete-restore unique index
DO $$ BEGIN
  CREATE UNIQUE INDEX hr_employees_tenant_email_active_uniq ON hr_employees(tenant_id, email) WHERE deleted_at IS NULL;
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

-- ── 2. Recruitment (3.3.1) ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_job_templates (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL,
  name                  TEXT NOT NULL,
  title                 TEXT,
  description           TEXT,
  department_id         UUID REFERENCES hr_departments(id),
  employment_type       hr_employment_type NOT NULL DEFAULT 'full_time',
  min_salary            NUMERIC(15,2),
  max_salary            NUMERIC(15,2),
  salary_currency       TEXT NOT NULL DEFAULT 'USD',
  requirements          TEXT,
  required_skills       JSONB,
  required_certifications JSONB,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_job_templates_tenant_idx ON hr_job_templates(tenant_id);

CREATE TABLE IF NOT EXISTS hr_interviews (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  applicant_id     UUID NOT NULL REFERENCES hr_applicants(id) ON DELETE CASCADE,
  job_posting_id   UUID REFERENCES hr_job_postings(id),
  round            INTEGER NOT NULL DEFAULT 1,
  stage_enum       hr_applicant_stage,
  scheduled_at     TIMESTAMPTZ,
  duration_minutes INTEGER,
  location         TEXT,
  meeting_url      TEXT,
  status           TEXT NOT NULL DEFAULT 'scheduled',
  interviewer_ids  UUID[] NOT NULL DEFAULT '{}',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_interviews_tenant_applicant_idx ON hr_interviews(tenant_id, applicant_id);

CREATE TABLE IF NOT EXISTS hr_interview_feedback (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  interview_id  UUID NOT NULL REFERENCES hr_interviews(id) ON DELETE CASCADE,
  interviewer_id UUID,
  rating        INTEGER,
  scores        JSONB,
  feedback      TEXT,
  submitted_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS hr_interview_feedback_tenant_interview_idx ON hr_interview_feedback(tenant_id, interview_id);
DO $$ BEGIN
  ALTER TABLE hr_interview_feedback ADD CONSTRAINT hr_interview_feedback_rating_check CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS hr_offers (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id              UUID NOT NULL,
  applicant_id           UUID NOT NULL REFERENCES hr_applicants(id) ON DELETE CASCADE,
  job_posting_id         UUID REFERENCES hr_job_postings(id),
  offer_date             DATE,
  offer_letter_url       TEXT,
  contract_url           TEXT,
  base_salary            NUMERIC(15,2),
  currency               TEXT NOT NULL DEFAULT 'USD',
  status                 TEXT NOT NULL DEFAULT 'draft',
  required_approval_level INTEGER NOT NULL DEFAULT 1,
  approval_level         INTEGER NOT NULL DEFAULT 0,
  approved_by_id         UUID,
  approved_at            TIMESTAMPTZ,
  expires_at             TIMESTAMPTZ,
  signed_at              TIMESTAMPTZ,
  decision               TEXT,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_offers_tenant_applicant_idx ON hr_offers(tenant_id, applicant_id);

-- ── 3. Employee master (3.3.2) ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_employee_documents (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  employee_id         UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  document_type       TEXT NOT NULL,
  title               TEXT,
  file_id             UUID,
  expires_at          TIMESTAMPTZ,
  reminder_days_before INTEGER,
  is_verified         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_employee_documents_tenant_employee_idx ON hr_employee_documents(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_emergency_contacts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  employee_id   UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  relationship  TEXT,
  phone         TEXT,
  email         TEXT,
  is_primary    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_emergency_contacts_tenant_employee_idx ON hr_emergency_contacts(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_employee_professional (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  employee_id   UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  category      TEXT NOT NULL DEFAULT 'skill',
  title         TEXT NOT NULL,
  institution   TEXT,
  issued_date   DATE,
  expiry_date   DATE,
  level         TEXT,
  notes         TEXT,
  is_verified   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_employee_professional_tenant_employee_idx ON hr_employee_professional(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_employee_bank_accounts (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  bank_name      TEXT,
  account_holder TEXT,
  account_number TEXT,
  iban           TEXT,
  swift          TEXT,
  currency       TEXT NOT NULL DEFAULT 'USD',
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_employee_bank_accounts_tenant_employee_idx ON hr_employee_bank_accounts(tenant_id, employee_id);

-- ── 4. Org structure (3.3.3) ────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_business_units (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL,
  name                  TEXT NOT NULL,
  code                  TEXT,
  parent_business_unit_id UUID REFERENCES hr_business_units(id),
  branch_id             UUID,
  owner_employee_id     UUID,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_business_units_tenant_idx ON hr_business_units(tenant_id);

CREATE TABLE IF NOT EXISTS hr_positions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             UUID NOT NULL,
  title                 TEXT NOT NULL,
  department_id         UUID REFERENCES hr_departments(id),
  parent_position_id    UUID REFERENCES hr_positions(id),
  grade                 TEXT,
  reports_to_position_id UUID REFERENCES hr_positions(id),
  description           TEXT,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_positions_tenant_idx ON hr_positions(tenant_id);
CREATE INDEX IF NOT EXISTS hr_positions_department_idx ON hr_positions(department_id);

CREATE TABLE IF NOT EXISTS hr_reporting_lines (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  employee_id   UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  manager_id    UUID,
  report_type   TEXT NOT NULL DEFAULT 'primary',
  effective_from DATE,
  effective_to  DATE,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_reporting_lines_tenant_employee_idx ON hr_reporting_lines(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_cost_centers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  code            TEXT NOT NULL,
  name            TEXT NOT NULL,
  department_id   UUID REFERENCES hr_departments(id),
  owner_employee_id UUID,
  budget_amount   NUMERIC(15,2) NOT NULL DEFAULT 0,
  currency        TEXT NOT NULL DEFAULT 'USD',
  budget_period   TEXT,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_cost_centers_tenant_idx ON hr_cost_centers(tenant_id);

-- ── 5. Attendance & time (3.3.4) ────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_shifts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  code          TEXT,
  start_time    TIME NOT NULL,
  end_time      TIME NOT NULL,
  break_minutes INTEGER NOT NULL DEFAULT 0,
  is_overnight  BOOLEAN NOT NULL DEFAULT FALSE,
  weekdays      INTEGER[] NOT NULL DEFAULT '{1,2,3,4,5}',
  branch_id     UUID,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_shifts_tenant_idx ON hr_shifts(tenant_id);

CREATE TABLE IF NOT EXISTS hr_employee_shift_assignments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  shift_id       UUID NOT NULL REFERENCES hr_shifts(id) ON DELETE CASCADE,
  effective_from DATE,
  effective_to   DATE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_employee_shift_assignments_tenant_employee_idx ON hr_employee_shift_assignments(tenant_id, employee_id);
CREATE INDEX IF NOT EXISTS hr_employee_shift_assignments_shift_idx ON hr_employee_shift_assignments(shift_id);

CREATE TABLE IF NOT EXISTS hr_holidays (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  holiday_date  DATE NOT NULL,
  country       TEXT,
  region        TEXT,
  branch_id     UUID,
  is_recurring  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_holidays_tenant_date_idx ON hr_holidays(tenant_id, holiday_date);

CREATE TABLE IF NOT EXISTS hr_overtime_requests (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  employee_id     UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  date            DATE NOT NULL,
  hours           NUMERIC(5,2),
  rate_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.5,
  reason          TEXT,
  status          TEXT NOT NULL DEFAULT 'pending',
  approved_by_id  UUID,
  approved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_overtime_requests_tenant_employee_idx ON hr_overtime_requests(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_attendance_corrections (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  attendance_id  UUID NOT NULL REFERENCES hr_attendance(id) ON DELETE CASCADE,
  employee_id    UUID,
  requested_by   UUID,
  reason         TEXT,
  old_values     JSONB,
  new_values     JSONB,
  status         TEXT NOT NULL DEFAULT 'pending',
  approved_by_id UUID,
  approved_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_attendance_corrections_tenant_attendance_idx ON hr_attendance_corrections(tenant_id, attendance_id);

CREATE TABLE IF NOT EXISTS hr_timesheets (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  employee_id   UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  period_start  DATE,
  period_end    DATE,
  total_hours   NUMERIC(8,2) NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'draft',
  approved_by_id UUID,
  approved_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_timesheets_tenant_employee_idx ON hr_timesheets(tenant_id, employee_id);

-- ── 6. Leave (3.3.5) ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_leave_types (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id               UUID NOT NULL,
  code                    TEXT NOT NULL,
  name                    TEXT NOT NULL,
  category                TEXT NOT NULL DEFAULT 'annual',
  is_paid                 BOOLEAN NOT NULL DEFAULT TRUE,
  max_days_per_year       NUMERIC(6,2),
  carry_over_max_days     NUMERIC(6,2),
  carry_over_expiry_months INTEGER,
  requires_approval       BOOLEAN NOT NULL DEFAULT TRUE,
  approval_levels         INTEGER NOT NULL DEFAULT 1,
  min_notice_days         INTEGER NOT NULL DEFAULT 0,
  is_active               BOOLEAN NOT NULL DEFAULT TRUE,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
DO $$ BEGIN
  CREATE UNIQUE INDEX hr_leave_types_tenant_code_uniq ON hr_leave_types(tenant_id, code);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS hr_leave_approvals (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  leave_request_id UUID NOT NULL REFERENCES hr_leave_requests(id) ON DELETE CASCADE,
  approver_id     UUID,
  level           INTEGER NOT NULL DEFAULT 1,
  decision        TEXT NOT NULL DEFAULT 'approved',
  comment         TEXT,
  decided_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_leave_approvals_tenant_request_idx ON hr_leave_approvals(tenant_id, leave_request_id);

CREATE TABLE IF NOT EXISTS hr_leave_blackout_periods (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  reason        TEXT,
  branch_id     UUID,
  department_id UUID,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_leave_blackout_periods_tenant_idx ON hr_leave_blackout_periods(tenant_id);

-- ── 7. Payroll (3.3.6) ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_salary_components (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  component_type TEXT NOT NULL DEFAULT 'basic',
  name           TEXT NOT NULL,
  amount         NUMERIC(15,2) NOT NULL DEFAULT 0,
  is_recurring   BOOLEAN NOT NULL DEFAULT TRUE,
  effective_from DATE,
  effective_to   DATE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_salary_components_tenant_employee_idx ON hr_salary_components(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_payroll_approvals (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  payroll_run_id UUID NOT NULL REFERENCES hr_payroll_runs(id) ON DELETE CASCADE,
  approver_id    UUID,
  level          INTEGER NOT NULL DEFAULT 1,
  decision       TEXT NOT NULL DEFAULT 'approved',
  comment        TEXT,
  decided_at     TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_payroll_approvals_tenant_run_idx ON hr_payroll_approvals(tenant_id, payroll_run_id);

CREATE TABLE IF NOT EXISTS hr_payroll_adjustments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  payroll_run_id UUID NOT NULL REFERENCES hr_payroll_runs(id) ON DELETE CASCADE,
  employee_id    UUID,
  adjustment_type TEXT,
  amount         NUMERIC(15,2) NOT NULL DEFAULT 0,
  reason         TEXT,
  created_by     UUID,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_payroll_adjustments_tenant_run_idx ON hr_payroll_adjustments(tenant_id, payroll_run_id);

-- ── 8. Performance (3.3.8) ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_review_templates (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT,
  sections      JSONB,
  competencies  JSONB,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_review_templates_tenant_idx ON hr_review_templates(tenant_id);

CREATE TABLE IF NOT EXISTS hr_review_assignments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  review_id     UUID NOT NULL REFERENCES hr_performance_reviews(id) ON DELETE CASCADE,
  reviewer_id   UUID,
  role          TEXT NOT NULL DEFAULT 'manager',
  status        TEXT NOT NULL DEFAULT 'pending',
  rating        INTEGER,
  feedback      TEXT,
  submitted_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_review_assignments_tenant_review_idx ON hr_review_assignments(tenant_id, review_id);

-- ── 9. Learning (3.3.9) ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_learning_paths (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT,
  course_ids    UUID[] NOT NULL DEFAULT '{}',
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_learning_paths_tenant_idx ON hr_learning_paths(tenant_id);

CREATE TABLE IF NOT EXISTS hr_certifications (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  issuer         TEXT,
  issue_date     DATE,
  expiry_date    DATE,
  credential_url TEXT,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_certifications_tenant_employee_idx ON hr_certifications(tenant_id, employee_id);

-- ── 10. Assets (3.3.10) ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hr_employee_assets (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  employee_id    UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  asset_type     TEXT NOT NULL DEFAULT 'other',
  asset_name     TEXT NOT NULL,
  serial_number  TEXT,
  provider       TEXT,
  status         TEXT NOT NULL DEFAULT 'assigned',
  assigned_at    TIMESTAMPTZ,
  returned_at    TIMESTAMPTZ,
  condition      TEXT,
  damage_report  JSONB,
  notes          TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_employee_assets_tenant_employee_idx ON hr_employee_assets(tenant_id, employee_id);

CREATE TABLE IF NOT EXISTS hr_asset_assignments (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL,
  asset_id            UUID NOT NULL REFERENCES hr_employee_assets(id) ON DELETE CASCADE,
  employee_id         UUID NOT NULL REFERENCES hr_employees(id) ON DELETE CASCADE,
  assigned_at         TIMESTAMPTZ NOT NULL,
  returned_at         TIMESTAMPTZ,
  condition_on_assign TEXT,
  condition_on_return TEXT,
  created_by          UUID,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hr_asset_assignments_tenant_asset_idx ON hr_asset_assignments(tenant_id, asset_id);
CREATE INDEX IF NOT EXISTS hr_asset_assignments_tenant_employee_idx ON hr_asset_assignments(tenant_id, employee_id);

-- =============================================================================
---- P1.3: auth-security tables (auth-service-go 0005/0010/0011/0012/0013) ----
-- Mirrors services/auth-service-go/migrations/0005_mfa.sql,
-- 0010_password_history.sql, 0011_legal_hold.sql, 0011_passwordless.sql,
-- 0012_refresh_tokens.sql, 0012_audit_immutability.sql, 0013_custom_roles.sql
-- (plus the device_fingerprint / client_fingerprint / impersonated_by columns
-- the Go repository code requires) so fresh DBs match the migration-produced
-- schema. Idempotent DDL — safe to re-run; mirrored 1:1 by migration 008.
-- =============================================================================

-- ── 1. MFA: recovery codes, challenge tokens, trusted devices ───────────────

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

CREATE INDEX IF NOT EXISTS idx_trusted_devices_hash ON auth_trusted_devices (token_hash);
CREATE INDEX IF NOT EXISTS idx_trusted_devices_user ON auth_trusted_devices (user_id);
CREATE INDEX IF NOT EXISTS idx_trusted_devices_tenant ON auth_trusted_devices (tenant_id);

-- ── 2. Password history ─────────────────────────────────────────────────────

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

-- ── 3. Audit legal hold + archival marker ───────────────────────────────────
-- kafka_processed_events is NOT re-created here: it is bootstrapped above in
-- the shared Kafka section (CREATE TABLE IF NOT EXISTS kafka_processed_events).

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

-- ── 4. Passwordless magic links ─────────────────────────────────────────────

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

-- ── 5. Refresh-token session hardening ──────────────────────────────────────
-- impersonated_by was previously migration-only (004_tenant_features.sql) and
-- was missing from fresh-boot DDL; client_fingerprint is required by
-- internal/repository/token.go.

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

-- ── 6. Audit immutability trigger (appends a structural guard on top of the
-- ──    Merkle-chain integrity design) ────────────────────────────────────────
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

-- ── 7. Custom roles (tenant-defined roles + inheritance + assignments) ──────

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
