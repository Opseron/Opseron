-- =============================================================================
-- Migration 034: P3.6.4 wave 2 — consolidate project billing/timesheet schema.
--
-- Mirrors lib/db/src/schema/projects.ts after the wave-2 cleanup:
--   - projects        : health_score + budget_util (real KPI columns)
--   - project_budgets : spent_amount (canonical budget, single source of truth)
--   - project_time_entries : logged_at (canonical timesheet)
--   - drops the parallel project_time_logs / project_budgets_ext tables (W1/W2)
--
-- Owner:    Phase 3.6 — Project Integration gap closure (wave 2)
-- Purpose:  Remove the split-brain budget/timesheet tables and add the KPI
--           columns the project-service now computes (Fix W1, W2, W3, KPI).
-- Rollback: node scripts/apply-db-migrations.mjs --down 034
-- =============================================================================

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS health_score NUMERIC(5,2) NOT NULL DEFAULT 0;
ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS budget_util NUMERIC(5,2) NOT NULL DEFAULT 0;

ALTER TABLE project_budgets
  ADD COLUMN IF NOT EXISTS spent_amount NUMERIC(20,2) NOT NULL DEFAULT 0;

ALTER TABLE project_time_entries
  ADD COLUMN IF NOT EXISTS logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DROP TABLE IF EXISTS project_budgets_ext;
DROP TABLE IF EXISTS project_time_logs;

-- DOWN
-- ALTER TABLE project_time_entries DROP COLUMN IF EXISTS logged_at;
-- ALTER TABLE project_budgets DROP COLUMN IF EXISTS spent_amount;
-- ALTER TABLE projects DROP COLUMN IF EXISTS budget_util;
-- ALTER TABLE projects DROP COLUMN IF EXISTS health_score;
