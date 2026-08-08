-- =============================================================================
-- Migration 027: CRM saved views + activity log — port crm_saved_views and
--               crm_activity_log into the migration ledger (they previously
--               existed only in docker/postgres/init.sql, which is not
--               applied to existing databases).
--
-- Mirrors lib/db/src/schema/crm.ts (crmSavedViewsTable, crmActivityLogTable)
-- and the corresponding init.sql DDL sections.
--
-- Owner:    Squad B — CRM security & activity audit
-- Purpose:  Canonical parity — saved views (tenant-scoped, user-owned,
--           shared) and the cross-module activity log.
-- Rollback: node scripts/apply-db-migrations.mjs --down 027
-- =============================================================================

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
