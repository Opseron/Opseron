-- =============================================================================
-- Migration 031: Helpdesk lifecycle — CSAT ratings, immutable revisions, auto-escalations
--
-- Adds the P3.6.6 ticket lifecycle storage:
--   - tickets.enable_satisfaction_survey          per-ticket CSAT opt-in
--   - ticket_csat_ratings                         submitted 1-5 ratings (survey)
--   - ticket_revisions                            append-only status/priority/assignee snapshots
--   - ticket_escalations                          durable (rule, ticket) ledger for idempotent
--                                                 auto-escalation evaluation
--
-- Idempotent (CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS) — safe to
-- re-run and matches docker/postgres/init.sql (mirrors lib/db/src/schema/tickets.ts).
--
-- Owner:    P3.6.6 Helpdesk (ticket lifecycle)
-- Purpose:  CSAT storage, immutable revision history, auto-escalation idempotency.
-- Rollback: node scripts/apply-db-migrations.mjs --down 031
-- =============================================================================

ALTER TABLE tickets ADD COLUMN IF NOT EXISTS enable_satisfaction_survey BOOLEAN;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS survey_sent_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS ticket_csat_ratings (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL,
  ticket_id      UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  rating         INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment        TEXT,
  created_by     UUID,
  -- Coalesced dedup key: submitting user UUID when authenticated, else `mail:<email>`.
  respondent_key TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ticket_csat_ratings_ticket_idx ON ticket_csat_ratings(ticket_id);
CREATE INDEX IF NOT EXISTS ticket_csat_ratings_tenant_idx ON ticket_csat_ratings(tenant_id);
-- wave-2: replace the created_by-only partial unique index with a non-partial
-- (ticket_id, respondent_key) index so anonymous (created_by NULL) submissions
-- dedupe by email too. NULL respondent_key rows remain exempt (PG NULL != NULL).
DROP INDEX IF EXISTS ticket_csat_ratings_ticket_user_uniq;
CREATE UNIQUE INDEX IF NOT EXISTS ticket_csat_ratings_respondent_key_uniq
  ON ticket_csat_ratings(ticket_id, respondent_key);

CREATE TABLE IF NOT EXISTS ticket_revisions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  ticket_id   UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  status      ticket_status,
  priority    ticket_priority,
  assignee_id UUID,
  changed_by  UUID,
  reason      TEXT,
  changed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ticket_revisions_ticket_idx ON ticket_revisions(ticket_id, changed_at);
CREATE INDEX IF NOT EXISTS ticket_revisions_tenant_idx ON ticket_revisions(tenant_id);

-- wave-2 (P3.6.6 re-audit bug 1): a legacy ticket_escalations shape
-- (from_level/to_level/reason/escalated_at) may already exist on DBs created by
-- older init.sql snapshots. DROP it so the canonical CREATE below becomes the
-- only definition; applyEscalationRule's insert never violates to_level NOT NULL.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'ticket_escalations' AND column_name = 'to_level'
  ) THEN
    DROP TABLE ticket_escalations;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS ticket_escalations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  rule_id         UUID NOT NULL REFERENCES ticket_escalation_rules(id) ON DELETE CASCADE,
  ticket_id       UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  escalated_to_id UUID,
  priority        ticket_priority,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS ticket_escalations_rule_ticket_uniq ON ticket_escalations(rule_id, ticket_id);
CREATE INDEX IF NOT EXISTS ticket_escalations_ticket_idx ON ticket_escalations(ticket_id);

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS ticket_escalations_ticket_idx;
DROP INDEX IF EXISTS ticket_escalations_rule_ticket_uniq;
DROP TABLE IF EXISTS ticket_escalations;

DROP INDEX IF EXISTS ticket_revisions_tenant_idx;
DROP INDEX IF EXISTS ticket_revisions_ticket_idx;
DROP TABLE IF EXISTS ticket_revisions;

DROP INDEX IF EXISTS ticket_csat_ratings_respondent_key_uniq;
DROP INDEX IF EXISTS ticket_csat_ratings_tenant_idx;
DROP INDEX IF EXISTS ticket_csat_ratings_ticket_idx;
DROP TABLE IF EXISTS ticket_csat_ratings;

ALTER TABLE tickets DROP COLUMN IF EXISTS enable_satisfaction_survey;
ALTER TABLE tickets DROP COLUMN IF EXISTS survey_sent_at;
