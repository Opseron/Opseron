-- =============================================================================
-- Migration 016: Marketing ROI / attribution query indexes
--
--  1. marketing_campaign_members(campaign_id, member_id, member_type) — the
--     attribution query (attributionQueries.ts fetchCampaignRevenueRows) walks
--     members → leads.converted_opportunity_id / direct opportunity membership;
--     this composite index covers the campaign-scoped member lookups.
--  2. leads(converted_opportunity_id) — covers the lead→opportunity join used
--     to attribute closed-won revenue to a campaign.
--  3. opportunities(tenant_id, stage) — covers the won/open stage filter over
--     the tenant-scoped attribution query.
--
-- Idempotency: all statements are IF NOT EXISTS guarded so this migration is
-- safe on fresh DBs (docker/postgres/init.sql already carries the same
-- indexes) and on existing DBs that never had them.
--
-- Owner:    Agent 4 — Campaigns ROI + Attribution (sales-svc marketing)
-- Purpose:  Indexes backing real (non-fabricated) campaign ROI/ROAS/pipeline
--           and multi-touch attribution queries.
-- Rollback: node scripts/apply-db-migrations.mjs --down 016
-- =============================================================================

-- ── 1. Campaign members composite (attribution walk) ─────────────────────────
CREATE INDEX IF NOT EXISTS marketing_campaign_members_campaign_member_type_idx
  ON marketing_campaign_members(campaign_id, member_id, member_type);

-- ── 2. Lead → converted opportunity join ──────────────────────────────────────
CREATE INDEX IF NOT EXISTS leads_converted_opportunity_idx
  ON leads(converted_opportunity_id);

-- ── 3. Opportunities stage filter (tenant-scoped) ────────────────────────────
CREATE INDEX IF NOT EXISTS opportunities_stage_idx
  ON opportunities(tenant_id, stage);

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS opportunities_stage_idx;
DROP INDEX IF EXISTS leads_converted_opportunity_idx;
DROP INDEX IF EXISTS marketing_campaign_members_campaign_member_type_idx;
