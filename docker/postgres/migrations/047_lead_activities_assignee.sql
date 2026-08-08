-- =============================================================================
-- Migration 047: lead_activities assignment fields.
--
-- Adds assignee_id (who a call/email/task/meeting was assigned to) and
-- due_date (deadline for task activities) so the activity log can drive
-- assignment + notification workflows instead of stuffing text into
-- description.
--
-- Owner:    Sales — lead activity composer (assignee select + due date)
-- Purpose:  Persist assignment metadata for activity entries; existing
--           rows are untouched (both columns nullable).
-- Rollback: node scripts/apply-db-migrations.mjs --down 047
-- =============================================================================

ALTER TABLE lead_activities ADD COLUMN IF NOT EXISTS assignee_id UUID;
ALTER TABLE lead_activities ADD COLUMN IF NOT EXISTS due_date TIMESTAMPTZ;

-- -- DOWN
-- ALTER TABLE lead_activities DROP COLUMN IF EXISTS assignee_id;
-- ALTER TABLE lead_activities DROP COLUMN IF EXISTS due_date;
