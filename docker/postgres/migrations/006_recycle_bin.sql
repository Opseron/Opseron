-- =============================================================================
-- Migration 006: Recycle Bin Snapshot Table
--
-- Creates recycle_bin — tenant-scoped soft-delete snapshot store used by
-- RecycleBinService (services/shared/src/lifecycle/RecycleBinService.ts)
-- across all services. Rows auto-expire after 30 days.
--
-- NOTE: recycle_bin is ALSO bootstrapped by init.sql (idempotent DDL).
--
-- Owner:    Platform team — shared platform migrations, frozen per
--           enterprise-architecture-freeze.md 2026-07-30
-- Purpose:  Soft-delete snapshots (30-day retention, restorable).
-- Rollback: node scripts/apply-db-migrations.mjs --down 006
-- =============================================================================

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

-- =============================================================================
-- DOWN
-- =============================================================================

-- recycle_bin has no foreign keys, so DROP order is unconstrained.
-- WARNING: this drops ALL recycle-bin snapshots (restore data is lost).
-- The table is recreated by init.sql on the next fresh bootstrap.

DROP INDEX IF EXISTS idx_recycle_bin_expires;
DROP INDEX IF EXISTS idx_recycle_bin_entity;
DROP INDEX IF EXISTS idx_recycle_bin_tenant;
DROP TABLE IF EXISTS recycle_bin;
