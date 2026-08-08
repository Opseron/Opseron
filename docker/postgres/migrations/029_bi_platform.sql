-- =============================================================================
-- Migration 028: Phase 3.5 Business Intelligence platform schema
--
-- Creates the BI tables for the enterprise decision platform:
--   - bi_dashboards / bi_dashboard_versions / bi_dashboard_shares / bi_widget_catalog
--   - bi_kpi_definitions / bi_kpi_history / bi_kpi_alerts
--   - bi_report_versions / bi_report_archive
--   - bi_datasets / bi_warehouse_snapshots / bi_refresh_jobs
--   - bi_ai_insights
--   - bi_audit_log
--
-- Mirrors lib/db/src/schema/bi.ts and the init.sql `---- P3.5:` sections.
--
-- Owner:    CTO/Orchestrator — Phase 3.5 BI Architect Mission
-- Purpose:  Dashboards, KPI engine, analytics, warehouse, AI insights, governance.
-- Rollback: node scripts/apply-db-migrations.mjs --down 028
-- =============================================================================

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

-- =============================================================================
-- DOWN
-- =============================================================================

DROP TABLE IF EXISTS bi_audit_log;
DROP TABLE IF EXISTS bi_ai_insights;
DROP TABLE IF EXISTS bi_refresh_jobs;
DROP TABLE IF EXISTS bi_warehouse_snapshots;
DROP TABLE IF EXISTS bi_datasets;
DROP TABLE IF EXISTS bi_report_archive;
DROP TABLE IF EXISTS bi_report_versions;
DROP TABLE IF EXISTS bi_kpi_alerts;
DROP TABLE IF EXISTS bi_kpi_history;
DROP TABLE IF EXISTS bi_kpi_definitions;
DROP TABLE IF EXISTS bi_widget_catalog;
DROP TABLE IF EXISTS bi_dashboard_shares;
DROP TABLE IF EXISTS bi_dashboard_versions;
DROP TABLE IF EXISTS bi_dashboards;
