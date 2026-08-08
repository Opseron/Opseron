-- =============================================================================
-- Migration 017: Finance ERP foundation (Section S1 schema contract)
--
-- Extends the finance schema with ERP primitives mirroring
-- lib/db/src/schema/finance.ts (drizzle single source of truth):
--
--  1. finance_journal_status gains 'pending_approval' + 'reversed' (reversal
--     workflow); the CREATE TYPE value list in init.sql is already the full
--     5-value set, so existing DBs only need the ALTER TYPE append.
--  2. New enums: finance_fiscal_year_status, finance_payment_batch_status,
--     finance_dimension_type.
--  3. New columns on finance_accounts, finance_journal_entries,
--     finance_analytic_accounts, finance_customer_invoices,
--     finance_vendor_invoices, finance_payments, finance_fixed_assets,
--     finance_budgets, finance_bank_accounts (company/branch/dimension/
--     reversal/approval/batch/disposal/document-type/budget-control columns).
--  4. New tables: finance_companies, finance_company_configs,
--     finance_currencies, finance_fiscal_years, finance_financial_dimensions,
--     finance_payment_batches, finance_customer_write_offs,
--     finance_asset_transfers — each with a tenant_id index, plus unique
--     (tenant_id, code) and (tenant_id, year) indexes on currencies/fiscal
--     years.
--
-- Idempotency: every statement is guarded (CREATE TABLE IF NOT EXISTS,
-- ADD COLUMN IF NOT EXISTS, DO $$ ... EXCEPTION WHEN duplicate_object /
-- unique_violation THEN NULL). Same DDL ships in docker/postgres/init.sql
-- under the ---- P2.12 ---- header.
--
-- Owner:    Finance DB engineer — Section S1
-- Purpose:  ERP finance foundation (multi-company, multi-currency, fiscal
--           years, dimensions, payment batches, write-offs, asset transfers).
-- Rollback: node scripts/apply-db-migrations.mjs --down 017
-- =============================================================================

---- P2.12: finance ERP schema foundation ----

-- ── 1. finance_journal_status: append approval + reversal states ────────────
DO $$ BEGIN
  ALTER TYPE finance_journal_status ADD VALUE IF NOT EXISTS 'pending_approval';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TYPE finance_journal_status ADD VALUE IF NOT EXISTS 'reversed';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 2. New enums ────────────────────────────────────────────────────────────
DO $$ BEGIN CREATE TYPE finance_fiscal_year_status AS ENUM ('open','closing','closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_payment_batch_status AS ENUM ('draft','pending_approval','approved','paid','reversed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_dimension_type AS ENUM ('cost_center','department','project','branch','business_unit','profit_center','custom');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 3. New columns on existing finance tables ───────────────────────────────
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

-- ── 4. New tables ───────────────────────────────────────────────────────────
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

-- ── 5. Unique (tenant_id, natural_key) indexes ──────────────────────────────
DO $$ BEGIN
  CREATE UNIQUE INDEX finance_currencies_tenant_code_idx ON finance_currencies(tenant_id, code);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;
DO $$ BEGIN
  CREATE UNIQUE INDEX finance_fiscal_years_tenant_year_idx ON finance_fiscal_years(tenant_id, year);
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS finance_fiscal_years_tenant_year_idx;
DROP INDEX IF EXISTS finance_currencies_tenant_code_idx;

DROP TABLE IF EXISTS finance_asset_transfers;
DROP TABLE IF EXISTS finance_customer_write_offs;
DROP TABLE IF EXISTS finance_payment_batches;
DROP TABLE IF EXISTS finance_financial_dimensions;
DROP TABLE IF EXISTS finance_fiscal_years;
DROP TABLE IF EXISTS finance_currencies;
DROP TABLE IF EXISTS finance_company_configs;
DROP TABLE IF EXISTS finance_companies;

ALTER TABLE finance_bank_accounts
  DROP COLUMN IF EXISTS is_petty_cash,
  DROP COLUMN IF EXISTS branch_id;

ALTER TABLE finance_budgets
  DROP COLUMN IF EXISTS requires_approval,
  DROP COLUMN IF EXISTS alert_threshold_percent,
  DROP COLUMN IF EXISTS spend_limit_enabled;

ALTER TABLE finance_fixed_assets
  DROP COLUMN IF EXISTS disposal_journal_entry_id,
  DROP COLUMN IF EXISTS disposed_by_id,
  DROP COLUMN IF EXISTS disposed_at,
  DROP COLUMN IF EXISTS disposal_reason,
  DROP COLUMN IF EXISTS assigned_to_id,
  DROP COLUMN IF EXISTS location,
  DROP COLUMN IF EXISTS branch_id;

ALTER TABLE finance_payments DROP COLUMN IF EXISTS batch_id;

ALTER TABLE finance_vendor_invoices DROP COLUMN IF EXISTS document_type;
ALTER TABLE finance_customer_invoices DROP COLUMN IF EXISTS document_type;

ALTER TABLE finance_analytic_accounts
  DROP COLUMN IF EXISTS dimension_type,
  DROP COLUMN IF EXISTS dimension_id;

ALTER TABLE finance_journal_entries
  DROP COLUMN IF EXISTS required_approval_level,
  DROP COLUMN IF EXISTS approval_level,
  DROP COLUMN IF EXISTS reversed_by_id,
  DROP COLUMN IF EXISTS reversed_at,
  DROP COLUMN IF EXISTS reversal_id,
  DROP COLUMN IF EXISTS reversal_of_id,
  DROP COLUMN IF EXISTS company_id;

ALTER TABLE finance_accounts DROP COLUMN IF EXISTS company_id;

DROP TYPE IF EXISTS finance_dimension_type;
DROP TYPE IF EXISTS finance_payment_batch_status;
DROP TYPE IF EXISTS finance_fiscal_year_status;
