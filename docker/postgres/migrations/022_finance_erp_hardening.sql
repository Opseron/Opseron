-- =============================================================================
-- Migration 022: Finance ERP hardening
--
-- Extends the finance schema (lib/db/src/schema/finance.ts, single source of
-- truth) with:
--
--  1. finance_journal_entries gains approved_by_id / approved_at — approver
--     identity for multi-level approval traceability (matches posted_by_id /
--     posted_at style; soft ref, no FK).
--  2. finance_payment_batches gains approval_level / required_approval_level
--     for multi-level approval (approved_by_id / approved_at already exist).
--  3. finance_company_configs gains reconciliation_match_tolerance /
--     reconciliation_match_window_days — configurable bank reconciliation
--     matching rules.
--  4. finance_asset_maintenance — asset maintenance tracking completing the
--     asset lifecycle (section 3.2.10). asset_id is a soft ref to
--     finance_fixed_assets; indexed by (tenant_id, asset_id) and
--     (tenant_id, maintenance_date).
--  5. finance_inventory_valuation_history — monthly inventory valuation
--     snapshots (section 3.2.9). item_id is a soft ref; unique
--     (tenant_id, item_id, warehouse_id, period_year, period_month,
--     valuation_method) so one snapshot exists per item/period/method.
--
-- Idempotency: every statement is guarded (CREATE TABLE IF NOT EXISTS,
-- ADD COLUMN IF NOT EXISTS, DO $$ ... EXCEPTION WHEN unique_violation /
-- duplicate_table THEN NULL). Same DDL ships in docker/postgres/init.sql
-- under the ---- P2.13 ---- header.
--
-- Owner:    Schema & Database Engineer — Finance ERP hardening
-- Purpose:  Approver identity, multi-level batch approval, reconciliation
--           rules, asset maintenance and inventory valuation history.
-- Rollback: node scripts/apply-db-migrations.mjs --down 022
-- =============================================================================

---- P2.13: finance ERP hardening ----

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

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS finance_inventory_valuation_history_tenant_uniq;
DROP INDEX IF EXISTS finance_inventory_valuation_history_tenant_item_idx;
DROP TABLE IF EXISTS finance_inventory_valuation_history;

DROP INDEX IF EXISTS finance_asset_maintenance_tenant_date_idx;
DROP INDEX IF EXISTS finance_asset_maintenance_tenant_asset_idx;
DROP TABLE IF EXISTS finance_asset_maintenance;

ALTER TABLE finance_company_configs
  DROP COLUMN IF EXISTS reconciliation_match_window_days,
  DROP COLUMN IF EXISTS reconciliation_match_tolerance;

ALTER TABLE finance_payment_batches
  DROP COLUMN IF EXISTS required_approval_level,
  DROP COLUMN IF EXISTS approval_level;

ALTER TABLE finance_journal_entries
  DROP COLUMN IF EXISTS approved_at,
  DROP COLUMN IF EXISTS approved_by_id;
