-- =============================================================================
-- Migration 033: P3.6.3 — MRP work-order cost snapshot + MRP inventory endpoints.
--
-- Mirrors lib/db/src/schema/mrp.ts (mrpWorkOrderCostsTable):
--   * mrp_work_order_costs stores a one-time cost snapshot taken when a work
--     order completes (material + labor + overhead + total, estimated-vs-actual
--     variance). Costing is still computed live by mrp-service/costing.ts; this
--     table is a durable record for reporting/analytics (audit P3.6.3 R2).
--
-- Owner:    Phase 3.6 — Procurement→Inventory→Manufacturing gap closure
-- Purpose:  Persist production cost at completion instead of recomputing live.
-- Rollback: node scripts/apply-db-migrations.mjs --down 033
-- =============================================================================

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

-- ── DOWN ─────────────────────────────────────────────────────────────────────
-- DROP TABLE IF EXISTS mrp_work_order_costs;
