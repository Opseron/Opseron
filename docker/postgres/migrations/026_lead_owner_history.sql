-- =============================================================================
-- Migration 026: lead ownership history — audit trail for every owner
--               reassignment on leads (spec 3.1.1 "Is ownership history
--               preserved?").
--
--  1. lead_owner_history: immutable history rows written in the SAME
--     transaction as every ownerId change (updateLead, PATCH /bulk,
--     assignment-engine reassign). previous_owner_id NULL on first
--     assignment, new_owner_id NOT NULL.
--
-- Mirrors lib/db/src/schema/leads.ts (leadOwnerHistoryTable).
--
-- Owner:    Squad A — Leads & Opportunities data integrity
-- Purpose:  Ownership audit parity with crm_account_owner_history /
--           crm_contact_owner_history.
-- Rollback: node scripts/apply-db-migrations.mjs --down 026
-- =============================================================================

CREATE TABLE IF NOT EXISTS lead_owner_history (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id           UUID NOT NULL,
    lead_id             UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    previous_owner_id   UUID,
    new_owner_id        UUID NOT NULL,
    changed_by          UUID,
    reason              TEXT,
    changed_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lead_owner_history_tenant_lead_idx
    ON lead_owner_history(tenant_id, lead_id);
CREATE INDEX IF NOT EXISTS lead_owner_history_changed_at_idx
    ON lead_owner_history(tenant_id, changed_at DESC);
