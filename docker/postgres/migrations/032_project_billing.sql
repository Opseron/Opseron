-- =============================================================================
-- Migration 032: P3.6.4 — project time-entry billing + orphan-table schema sync.
--
-- Mirrors lib/db/src/schema/projects.ts (projectTimeEntriesTable billable fields
-- + projectTaskDependenciesTable / projectBurnSnapshotsTable / projectRisksTable /
-- projectChangeRequestsTable / projectTaskCommentsTable).
--
-- Owner:    Phase 3.6 — Project Integration gap closure
-- Purpose:  Add billable/billable_rate to project_time_entries (Fix 9) and give
--           the previously DDL-only orphan tables a Drizzle-backed schema (Fix 8).
-- Rollback: node scripts/apply-db-migrations.mjs --down 032
-- =============================================================================

ALTER TABLE project_time_entries
  ADD COLUMN IF NOT EXISTS billable BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE project_time_entries
  ADD COLUMN IF NOT EXISTS billable_rate NUMERIC(12,2);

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
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  project_id         UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title              TEXT NOT NULL,
  description        TEXT,
  impact_summary     TEXT,
  cost_delta         NUMERIC(15,2),
  schedule_delta_days INTEGER,
  status             TEXT NOT NULL DEFAULT 'pending',
  requested_by_id    UUID NOT NULL,
  decided_by_id      UUID,
  decided_at         TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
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

-- DOWN
-- DROP TABLE IF EXISTS project_task_comments;
-- DROP TABLE IF EXISTS project_change_requests;
-- DROP TABLE IF EXISTS project_risks;
-- DROP TABLE IF EXISTS project_burn_snapshots;
-- DROP TABLE IF EXISTS project_task_dependencies;
-- ALTER TABLE project_time_entries DROP COLUMN IF EXISTS billable_rate;
-- ALTER TABLE project_time_entries DROP COLUMN IF EXISTS billable;
