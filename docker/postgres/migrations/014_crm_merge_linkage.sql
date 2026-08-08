-- =============================================================================
-- Migration 014: CRM merge + account linkage — soft-merge columns for accounts
--               & contacts, opportunities.account_id FK + backfill
--
--  1. opportunities gains account_id (FK → crm_accounts.id) so the Account 360
--     "Deals" tab can filter by account (GET /api/opportunities?accountId=) and
--     account merges can repoint opportunities. NULL for unlinked deals.
--  2. Backfill opportunities.account_id by matching company_name against
--     crm_accounts.company_name (case-insensitive) where the customer is a
--     known account. Best-effort — unmatched opportunities stay NULL.
--  3. crm_accounts gains is_deleted/deleted_at/merged_into so account merges
--     soft-flag the duplicate row (recycle-bin semantics) instead of deleting —
--     the duplicate keeps its id for restore/audit and points at the survivor.
--  4. crm_contacts gains merged_into (is_deleted/deleted_at already existed)
--     for the same soft-merge contract on contacts.
--
-- Mirrors the schema-sync-patch sections of docker/postgres/init.sql.
--
-- Owner:    Agent 4 — CRM Account/Contact Merge + 360 Linkage Backend
-- Purpose:  Soft-merge columns + opportunities account linkage (canonical parity).
-- Rollback: node scripts/apply-db-migrations.mjs --down 014
-- =============================================================================

-- ── 1. opportunities: account linkage ─────────────────────────────────────────
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES crm_accounts(id);
CREATE INDEX IF NOT EXISTS opportunities_account_idx ON opportunities(account_id) WHERE account_id IS NOT NULL;

-- ── 2. opportunities.account_id backfill (best-effort company_name match) ─────
UPDATE opportunities o
   SET account_id = a.id
  FROM crm_accounts a
 WHERE o.account_id IS NULL
   AND LOWER(TRIM(o.company_name)) = LOWER(TRIM(a.company_name));

-- ── 3. crm_accounts: soft-merge columns ───────────────────────────────────────
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS is_deleted  BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS deleted_at  TIMESTAMPTZ;
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS merged_into UUID REFERENCES crm_accounts(id);

-- ── 4. crm_contacts: merged_into ──────────────────────────────────────────────
ALTER TABLE crm_contacts ADD COLUMN IF NOT EXISTS merged_into UUID REFERENCES crm_contacts(id);

-- =============================================================================
-- DOWN
-- =============================================================================
-- NOTE: the backfill is not reverted (additive, idempotent). is_deleted/
-- deleted_at on crm_accounts are intentionally kept (referenced by live queries).

ALTER TABLE crm_contacts DROP COLUMN IF EXISTS merged_into;

ALTER TABLE crm_accounts DROP COLUMN IF EXISTS merged_into;
ALTER TABLE crm_accounts DROP COLUMN IF EXISTS deleted_at;
ALTER TABLE crm_accounts DROP COLUMN IF EXISTS is_deleted;

ALTER TABLE opportunities DROP COLUMN IF EXISTS account_id;
