-- =============================================================================
-- Migration 018: CRM accounts & contacts — org-info + contact-info fields
--
--  1. crm_accounts gains tax_id, credit_limit, preferred_currency,
--     payment_terms, phone, email, addresses (JSONB — multiple addresses)
--     for the Account Management org-info checklist (3.1.3).
--  2. crm_contacts gains additional_emails / additional_phones (multiple
--     emails & phones), address, department, language, birthday, social_profiles
--     (JSONB), preferred_communication_method, is_decision_maker /
--     is_influencer / is_purchasing_contact flags and owner_id for the Contact
--     Management checklist (3.1.4).
--  3. crm_contact_owner_history created — PATCH /crm/contacts/:id records every
--     owner transfer (previous_owner_id/new_owner_id/changed_by/changed_at),
--     mirroring crm_account_owner_history.
--
-- Mirrors the crm_accounts/crm_contacts sections of docker/postgres/init.sql.
--
-- Owner:    Agent — CRM Accounts & Contacts Backend
-- Purpose:  Org-info + contact-info field coverage (canonical parity).
-- Rollback: node scripts/apply-db-migrations.mjs --down 018
-- =============================================================================

-- ── 1. crm_accounts: org-info fields ──────────────────────────────────────────
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS tax_id            TEXT;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS credit_limit      NUMERIC(15,2);
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS preferred_currency TEXT;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS payment_terms     TEXT;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS phone             TEXT;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS email             TEXT;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS addresses         JSONB;

-- ── 2. crm_contacts: contact-info fields ──────────────────────────────────────
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS additional_emails            TEXT[];
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS additional_phones            TEXT[];
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS address                      TEXT;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS department                   TEXT;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS language                     TEXT;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS birthday                     DATE;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS social_profiles              JSONB;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS preferred_communication_method TEXT;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS is_decision_maker            BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS is_influencer                BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS is_purchasing_contact        BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS owner_id                     UUID;

-- ── 3. crm_contact_owner_history ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm_contact_owner_history (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id         UUID        NOT NULL,
    contact_id        UUID        NOT NULL REFERENCES crm_contacts(id),
    previous_owner_id UUID,
    new_owner_id      UUID,
    changed_by        UUID,
    changed_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reason            TEXT
);

CREATE INDEX IF NOT EXISTS crm_contact_owner_history_contact_idx
  ON crm_contact_owner_history (contact_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS crm_contact_owner_history_tenant_idx
  ON crm_contact_owner_history (tenant_id);

-- =============================================================================
-- DOWN
-- =============================================================================
-- NOTE: the backfill is not reverted (additive, idempotent). crm_accounts
-- credit_limit and crm_contacts owner_id are intentionally kept (referenced by
-- live queries).

DROP INDEX IF EXISTS crm_contact_owner_history_tenant_idx;
DROP INDEX IF EXISTS crm_contact_owner_history_contact_idx;
DROP TABLE IF EXISTS crm_contact_owner_history;
