-- =============================================================================
-- Migration 012: Marketing campaigns — real ROI/attribution + hierarchy
--
--  1. marketing_member_type gains 'opportunity' so campaigns can enroll
--     opportunities directly (previously only contact/lead).
--  2. marketing_campaigns gains parent_campaign_id (nullable self-FK) for the
--     campaign hierarchy (GET /campaigns/:id/children, cycle-prevented PATCH).
--  3. Query-support indexes: members lookup by tenant+type and by member_id
--     (attribution joins), campaign children lookup by parent.
--
-- Mirrors the marketing-service section of docker/postgres/init.sql.
--
-- Owner:    Agent 4 — Campaign Management Backend
-- Purpose:  Real revenue attribution (closed-won opportunities) + hierarchy.
-- Rollback: node scripts/apply-db-migrations.mjs --down 012
-- =============================================================================

DO $$ BEGIN
  ALTER TYPE marketing_member_type ADD VALUE IF NOT EXISTS 'opportunity';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE marketing_campaigns
  ADD COLUMN IF NOT EXISTS parent_campaign_id UUID REFERENCES marketing_campaigns(id);

CREATE INDEX IF NOT EXISTS marketing_campaigns_parent_idx ON marketing_campaigns(parent_campaign_id);
CREATE INDEX IF NOT EXISTS marketing_campaign_members_tenant_idx ON marketing_campaign_members(tenant_id, member_type);
CREATE INDEX IF NOT EXISTS marketing_campaign_members_member_idx ON marketing_campaign_members(member_id);

-- =============================================================================
-- DOWN
-- =============================================================================
-- NOTE: the enum value 'opportunity' is intentionally NOT removed — PostgreSQL
-- cannot drop an enum value once any row references it (safe, additive change).

DROP INDEX IF EXISTS marketing_campaign_members_member_idx;
DROP INDEX IF EXISTS marketing_campaign_members_tenant_idx;
DROP INDEX IF EXISTS marketing_campaigns_parent_idx;
ALTER TABLE marketing_campaigns DROP COLUMN IF EXISTS parent_campaign_id;
