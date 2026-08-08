-- =============================================================================
-- Migration 013: CRM leads & opportunities — status lifecycle, tags, assignment
--               round-robin state, opportunity stage history
--
--  1. lead_status gains 'draft', 'nurturing', 'archived' (appended — existing
--     values and ordering are unchanged, backward compatible).
--  2. leads gains tags TEXT[] (NOT NULL DEFAULT '{}' so every row has an array).
--  3. lead_assignment_rules gains last_assignee + last_assigned_at so the
--     round-robin engine can skip the most recently assigned rep (fairness).
--  4. opportunity_stage_history mirrors lead_stage_history — every stage
--     transition on opportunities is recorded (GET /opportunities/:id/stage-
--     history, reopen tracking).
--
-- Mirrors the CRM leads & opportunities sections of docker/postgres/init.sql.
--
-- Owner:    Agent 1 — Leads/Opportunities/Forecast Backend
-- Purpose:  Lead status lifecycle + tags + rule-based assignment fairness +
--           opportunity stage history (canonical schema parity).
-- Rollback: node scripts/apply-db-migrations.mjs --down 013
-- =============================================================================

-- ── 1. lead_status enum: append lifecycle states ─────────────────────────────
DO $$ BEGIN
  ALTER TYPE lead_status ADD VALUE IF NOT EXISTS 'draft';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TYPE lead_status ADD VALUE IF NOT EXISTS 'nurturing';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TYPE lead_status ADD VALUE IF NOT EXISTS 'archived';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 2. leads: tags ───────────────────────────────────────────────────────────
ALTER TABLE leads
  ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}'::text[];

-- ── 3. lead_assignment_rules: round-robin fairness state ─────────────────────
ALTER TABLE lead_assignment_rules
  ADD COLUMN IF NOT EXISTS last_assignee   UUID,
  ADD COLUMN IF NOT EXISTS last_assigned_at TIMESTAMPTZ;

-- ── 4. opportunity_stage_history ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS opportunity_stage_history (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id      UUID        NOT NULL,
    opportunity_id UUID        NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
    from_stage     TEXT,
    to_stage       TEXT        NOT NULL,
    changed_by     UUID,
    changed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS opportunity_stage_history_tenant_idx
  ON opportunity_stage_history (tenant_id);
CREATE INDEX IF NOT EXISTS opportunity_stage_history_opp_idx
  ON opportunity_stage_history (opportunity_id, changed_at DESC);

-- =============================================================================
-- DOWN
-- =============================================================================
-- NOTE: the appended enum values ('draft', 'nurturing', 'archived') are
-- intentionally NOT removed — PostgreSQL cannot drop an enum value once any
-- row references it (safe, additive change).

DROP INDEX IF EXISTS opportunity_stage_history_opp_idx;
DROP INDEX IF EXISTS opportunity_stage_history_tenant_idx;
DROP TABLE IF EXISTS opportunity_stage_history;

ALTER TABLE lead_assignment_rules
  DROP COLUMN IF EXISTS last_assignee,
  DROP COLUMN IF EXISTS last_assigned_at;

ALTER TABLE leads DROP COLUMN IF EXISTS tags;
