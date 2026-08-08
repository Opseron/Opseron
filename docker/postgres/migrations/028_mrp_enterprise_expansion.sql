-- =============================================================================
-- Migration 028: Phase 3.4 — MRP enterprise expansion + catalog product master.
--
-- Mirrors lib/db/src/schema/mrp.ts and lib/db/src/schema/catalog.ts:
--   * Product master: product type, family, barcode/QR, revision; SKU lead
--     time, order multiple, safety stock, reorder point, default warehouse;
--     UOM conversion table.
--   * BOM: type (engineering/manufacturing/phantom/alternative/template),
--     effective/expiry dates, lock, template, baseBom (clones/alternatives),
--     approval fields; items scrap/yield %, optional, substitute group, phantom.
--   * Work orders: full ERP lifecycle (draft/approved/paused/blocked/closed),
--     batch/serial + priority + pause/block fields, status history audit.
--   * Quality: NCR + CAPA + inspection plans + quality stage on inspections.
--   * Branch isolation columns on tenant-scoped MRP tables.
--
-- Owner:    Phase 3.4 — MRP architect (P3.4.1–P3.4.8)
-- Purpose:  Manufacturing behaves like a real enterprise ERP (SAP PP /
--           Oracle Manufacturing / Dynamics SCM).
-- Rollback: node scripts/apply-db-migrations.mjs --down 028
-- =============================================================================

-- ── Enums ─────────────────────────────────────────────────────────────────────
DO $$ BEGIN CREATE TYPE mrp_bom_type AS ENUM ('engineering','manufacturing','phantom','alternative','template');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE mrp_ncr_status AS ENUM ('open','investigating','approved','rejected','closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE mrp_capa_status AS ENUM ('open','in_progress','implemented','verified','closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE mrp_quality_stage AS ENUM ('incoming','in_process','final','random');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE catalog_product_type AS ENUM ('finished_good','semi_finished','raw_material','consumable','service','kit');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE mrp_bom_status ADD VALUE IF NOT EXISTS 'pending_approval';
ALTER TYPE mrp_work_order_status ADD VALUE IF NOT EXISTS 'draft';
ALTER TYPE mrp_work_order_status ADD VALUE IF NOT EXISTS 'approved';
ALTER TYPE mrp_work_order_status ADD VALUE IF NOT EXISTS 'paused';
ALTER TYPE mrp_work_order_status ADD VALUE IF NOT EXISTS 'blocked';
ALTER TYPE mrp_work_order_status ADD VALUE IF NOT EXISTS 'closed';

-- ── Catalog product master ───────────────────────────────────────────────────
ALTER TABLE catalog_products
  ADD COLUMN IF NOT EXISTS family            TEXT,
  ADD COLUMN IF NOT EXISTS product_type      catalog_product_type NOT NULL DEFAULT 'finished_good',
  ADD COLUMN IF NOT EXISTS barcode           TEXT,
  ADD COLUMN IF NOT EXISTS qr_code           TEXT,
  ADD COLUMN IF NOT EXISTS revision          TEXT NOT NULL DEFAULT 'A';

ALTER TABLE catalog_skus
  ADD COLUMN IF NOT EXISTS lead_time_days             INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS order_multiple             NUMERIC(15,4) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS safety_stock               NUMERIC(15,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reorder_point              NUMERIC(15,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS default_warehouse_location TEXT;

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

-- ── MRP: BOM ─────────────────────────────────────────────────────────────────
ALTER TABLE mrp_boms
  ADD COLUMN IF NOT EXISTS branch_id      UUID,
  ADD COLUMN IF NOT EXISTS type           mrp_bom_type NOT NULL DEFAULT 'manufacturing',
  ADD COLUMN IF NOT EXISTS effective_from TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS effective_to   TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_locked      BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS is_template    BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS template_name  TEXT,
  ADD COLUMN IF NOT EXISTS base_bom_id    UUID,
  ADD COLUMN IF NOT EXISTS approved_by_id UUID,
  ADD COLUMN IF NOT EXISTS approved_at    TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_by_id  UUID;

ALTER TABLE mrp_bom_items
  ADD COLUMN IF NOT EXISTS scrap_percentage     NUMERIC(8,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS yield_percentage     NUMERIC(8,4) NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS is_optional          BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS substitute_group_id  UUID,
  ADD COLUMN IF NOT EXISTS is_phantom           BOOLEAN NOT NULL DEFAULT FALSE;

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

-- ── MRP: Work orders (full lifecycle + audit) ────────────────────────────────
ALTER TABLE mrp_work_orders
  ADD COLUMN IF NOT EXISTS branch_id    UUID,
  ADD COLUMN IF NOT EXISTS batch_number TEXT,
  ADD COLUMN IF NOT EXISTS priority     INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS paused_at    TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS block_reason TEXT;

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

-- ── MRP: Quality (NCR / CAPA / inspection plans) ─────────────────────────────
ALTER TABLE mrp_quality_inspections
  ADD COLUMN IF NOT EXISTS stage              mrp_quality_stage NOT NULL DEFAULT 'final',
  ADD COLUMN IF NOT EXISTS inspection_plan_id UUID;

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
CREATE UNIQUE INDEX IF NOT EXISTS mrp_ncrs_number_tenant_idx ON mrp_ncrs(tenant_id, ncr_number);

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
CREATE UNIQUE INDEX IF NOT EXISTS mrp_capa_number_tenant_idx ON mrp_capa(tenant_id, capa_number);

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

-- ── MRP: Routings (versions, lock, queue/move time, cost, instructions) ──────
ALTER TABLE mrp_routings
  ADD COLUMN IF NOT EXISTS branch_id UUID,
  ADD COLUMN IF NOT EXISTS version   TEXT NOT NULL DEFAULT 'A',
  ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE mrp_routing_operations
  ADD COLUMN IF NOT EXISTS queue_time_minutes    INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS move_time_minutes     INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS machine_cost_per_hour NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS labor_cost_per_hour   NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS work_instructions     JSONB;

-- ── MRP: Branch isolation + planning fields ──────────────────────────────────
ALTER TABLE mrp_capacity_calendars ADD COLUMN IF NOT EXISTS branch_id UUID;
ALTER TABLE mrp_calculation_runs    ADD COLUMN IF NOT EXISTS branch_id UUID;
ALTER TABLE mrp_calculation_runs    ADD COLUMN IF NOT EXISTS mode       TEXT NOT NULL DEFAULT 'live';
ALTER TABLE mrp_planned_orders      ADD COLUMN IF NOT EXISTS branch_id UUID;
ALTER TABLE mrp_planned_orders      ADD COLUMN IF NOT EXISTS category   TEXT;
ALTER TABLE mrp_planned_orders      ADD COLUMN IF NOT EXISTS is_manual_override BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE mrp_work_centers        ADD COLUMN IF NOT EXISTS branch_id UUID;
ALTER TABLE mrp_inventory           ADD COLUMN IF NOT EXISTS branch_id UUID;
ALTER TABLE mrp_inventory           ADD COLUMN IF NOT EXISTS reserved_quantity NUMERIC(15,4) NOT NULL DEFAULT 0;
ALTER TABLE mrp_inventory           ADD COLUMN IF NOT EXISTS safety_stock       NUMERIC(15,4) NOT NULL DEFAULT 0;
ALTER TABLE mrp_demand_forecast_inputs ADD COLUMN IF NOT EXISTS branch_id UUID;

CREATE INDEX IF NOT EXISTS mrp_boms_parent_sku_idx      ON mrp_boms(tenant_id, parent_sku_id, status);
CREATE INDEX IF NOT EXISTS mrp_bom_items_component_idx  ON mrp_bom_items(bom_id, component_sku_id);
CREATE INDEX IF NOT EXISTS mrp_wo_status_history_tenant_idx ON mrp_work_order_status_history(tenant_id, work_order_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS mrp_ncrs_status_idx          ON mrp_ncrs(tenant_id, status);
CREATE INDEX IF NOT EXISTS mrp_capa_status_idx          ON mrp_capa(tenant_id, status);

-- DOWN
-- DROP TABLE IF EXISTS mrp_inspection_plans, mrp_capa, mrp_ncrs, mrp_work_order_status_history,
--   mrp_bom_approvals, mrp_bom_substitutes, catalog_uom_conversions;
-- ALTER TABLE mrp_demand_forecast_inputs DROP COLUMN IF EXISTS branch_id;
-- ALTER TABLE mrp_inventory DROP COLUMN IF EXISTS safety_stock, DROP COLUMN IF EXISTS reserved_quantity, DROP COLUMN IF EXISTS branch_id;
-- ALTER TABLE mrp_work_centers DROP COLUMN IF EXISTS branch_id;
-- ALTER TABLE mrp_planned_orders DROP COLUMN IF EXISTS is_manual_override, DROP COLUMN IF EXISTS category, DROP COLUMN IF EXISTS branch_id;
-- ALTER TABLE mrp_calculation_runs DROP COLUMN IF EXISTS mode, DROP COLUMN IF EXISTS branch_id;
-- ALTER TABLE mrp_capacity_calendars DROP COLUMN IF EXISTS branch_id;
-- ALTER TABLE mrp_routing_operations DROP COLUMN IF EXISTS work_instructions, DROP COLUMN IF EXISTS labor_cost_per_hour,
--   DROP COLUMN IF EXISTS machine_cost_per_hour, DROP COLUMN IF EXISTS move_time_minutes, DROP COLUMN IF EXISTS queue_time_minutes;
-- ALTER TABLE mrp_routings DROP COLUMN IF EXISTS is_locked, DROP COLUMN IF EXISTS version, DROP COLUMN IF EXISTS branch_id;
-- ALTER TABLE mrp_quality_inspections DROP COLUMN IF EXISTS inspection_plan_id, DROP COLUMN IF EXISTS stage;
-- ALTER TABLE mrp_work_orders DROP COLUMN IF EXISTS block_reason, DROP COLUMN IF EXISTS paused_at, DROP COLUMN IF EXISTS priority,
--   DROP COLUMN IF EXISTS batch_number, DROP COLUMN IF EXISTS branch_id;
-- ALTER TABLE mrp_bom_items DROP COLUMN IF EXISTS is_phantom, DROP COLUMN IF EXISTS substitute_group_id, DROP COLUMN IF EXISTS is_optional,
--   DROP COLUMN IF EXISTS yield_percentage, DROP COLUMN IF EXISTS scrap_percentage;
-- ALTER TABLE mrp_boms DROP COLUMN IF EXISTS created_by_id, DROP COLUMN IF EXISTS approved_at, DROP COLUMN IF EXISTS approved_by_id,
--   DROP COLUMN IF EXISTS base_bom_id, DROP COLUMN IF EXISTS template_name, DROP COLUMN IF EXISTS is_template, DROP COLUMN IF EXISTS is_locked,
--   DROP COLUMN IF EXISTS effective_to, DROP COLUMN IF EXISTS effective_from, DROP COLUMN IF EXISTS type, DROP COLUMN IF EXISTS branch_id;
-- ALTER TABLE catalog_skus DROP COLUMN IF EXISTS default_warehouse_location, DROP COLUMN IF EXISTS reorder_point,
--   DROP COLUMN IF EXISTS safety_stock, DROP COLUMN IF EXISTS order_multiple, DROP COLUMN IF EXISTS lead_time_days;
-- ALTER TABLE catalog_products DROP COLUMN IF EXISTS revision, DROP COLUMN IF EXISTS qr_code, DROP COLUMN IF EXISTS barcode,
--   DROP COLUMN IF EXISTS product_type, DROP COLUMN IF EXISTS family;
