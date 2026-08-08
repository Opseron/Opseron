-- =============================================================================
-- Migration 044: Align legacy-restored tables with lib/db for dashboard widget stats.
--
-- Root cause:
--   The production DB was restored from an OLD-schema backup, while deployed
--   service bundles are built from lib/db (canonical schema). The restored
--   tables lack columns the stats handlers select via drizzle `db.select()` /
--   raw SQL, so the shell dashboard widgets 500 (swallowed to INTERNAL_ERROR):
--     - finance/stats/cash-flow-trend      -> finance_payments.direction missing
--     - projects/stats/{status,on-time-delivery,budget-utilization}, at-risk
--                                            -> projects.order_id/quotation_id missing
--     - service/stats/resolution-trend     -> service_orders.crm_account_id missing
--     - notifications/stats/sent-today     -> notifications.{routing_url,mentions,tags} missing
--   finance_customer_invoices.commerce_invoice_id is added for lib/db parity
--   (index finance_invoices_commerce_idx defined in lib/db).
--
--   finance_payments has ZERO rows and its old columns (payment_type, party_type,
--   party_id, payment_method, reference_number, status, posted_at) conflict with
--   lib/db inserts (old NOT NULL columns with no defaults would reject drizzle
--   inserts), so it is dropped and recreated per lib/db, re-attaching the
--   finance_payment_allocations FK (ON DELETE CASCADE, as before).
--
-- Idempotent guards included; mirrors updated init.sql definitions.
--
-- Owner:    Platform — shell dashboard widget recovery
-- Purpose:  Unblock finance/projects/service/notifications widget stats (were 500).
-- Rollback: node scripts/apply-db-migrations.mjs --down 044
-- =============================================================================

DO $$ BEGIN CREATE TYPE finance_payment_direction AS ENUM ('inbound', 'outbound');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_payment_method   AS ENUM ('bank_transfer', 'check', 'cash', 'card', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── finance_payments: drop (0 rows) + recreate per lib/db ────────────────────
ALTER TABLE finance_payment_allocations DROP CONSTRAINT IF EXISTS finance_payment_allocations_payment_id_fkey;
DROP TABLE IF EXISTS finance_payments;

CREATE TABLE finance_payments (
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

ALTER TABLE finance_payment_allocations
  ADD CONSTRAINT finance_payment_allocations_payment_id_fkey
  FOREIGN KEY (payment_id) REFERENCES finance_payments(id) ON DELETE CASCADE;

GRANT SELECT, INSERT, UPDATE, DELETE ON finance_payments TO svc_finance;

-- ── projects: order_id / quotation_id (lib/db projects.ts) ──────────────────
ALTER TABLE projects ADD COLUMN IF NOT EXISTS order_id UUID;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS quotation_id UUID;

-- ── notifications: routing_url / mentions / tags (lib/db notification.ts) ───
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS routing_url TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS mentions TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';

-- ── finance_customer_invoices: commerce_invoice_id (lib/db finance.ts) ──────
ALTER TABLE finance_customer_invoices ADD COLUMN IF NOT EXISTS commerce_invoice_id UUID;
CREATE INDEX IF NOT EXISTS finance_invoices_commerce_idx ON finance_customer_invoices(commerce_invoice_id);

-- ── service_orders: crm_account_id (lib/db service.ts) ──────────────────────
ALTER TABLE service_orders ADD COLUMN IF NOT EXISTS crm_account_id UUID;

-- =============================================================================
-- DOWN
-- =============================================================================
-- ALTER TABLE service_orders DROP COLUMN crm_account_id;
-- DROP INDEX IF EXISTS finance_invoices_commerce_idx;
-- ALTER TABLE finance_customer_invoices DROP COLUMN commerce_invoice_id;
-- ALTER TABLE notifications DROP COLUMN tags;
-- ALTER TABLE notifications DROP COLUMN mentions;
-- ALTER TABLE notifications DROP COLUMN routing_url;
-- ALTER TABLE projects DROP COLUMN quotation_id;
-- ALTER TABLE projects DROP COLUMN order_id;
-- ALTER TABLE finance_payment_allocations DROP CONSTRAINT IF EXISTS finance_payment_allocations_payment_id_fkey;
-- DROP TABLE finance_payments;
-- DROP TYPE finance_payment_method;
-- DROP TYPE finance_payment_direction;
