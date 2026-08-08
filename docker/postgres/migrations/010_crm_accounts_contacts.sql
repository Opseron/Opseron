-- =============================================================================
-- Migration 010: CRM accounts & contacts — owner history, hierarchy FK columns,
--               account linkage for tickets + projects, project backfill
--
--  1. crm_account_owner_history created — PATCH /crm/accounts/:id records every
--     owner transfer (previous_owner_id/new_owner_id/changed_by/changed_at).
--  2. crm_accounts gains parent_account_id + branch_id (IF NOT EXISTS —
--     idempotent; mirrors crm-service additions in docker/postgres/init.sql).
--  3. tickets gains account_id so the Account 360 "Tickets" tab can filter by
--     account (GET /api/tickets?accountId=).
--  4. projects gains account_id so the Account 360 "Projects" tab can filter by
--     account (GET /api/projects?accountId=).
--  5. Backfill projects.account_id by matching customer_name against
--     crm_accounts.company_name (case-insensitive) where the customer is a
--     known account. Best-effort — unmatched projects stay NULL.
--
-- Mirrors the crm_accounts/crm_contacts/owner-history sections of
-- docker/postgres/init.sql.
--
-- Owner:    Agent 2 — CRM Accounts & Contacts Backend
-- Purpose:  Owner-transfer audit trail + account linkage for 360 tabs
--           (tickets/projects) + hierarchy FK columns (canonical parity).
-- Rollback: node scripts/apply-db-migrations.mjs --down 010
-- =============================================================================

-- ── 1. crm_account_owner_history ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS crm_account_owner_history (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id         UUID        NOT NULL,
    account_id        UUID        NOT NULL REFERENCES crm_accounts(id),
    previous_owner_id UUID,
    new_owner_id      UUID,
    changed_by        UUID,
    changed_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reason            TEXT
);

CREATE INDEX IF NOT EXISTS crm_account_owner_history_account_idx
  ON crm_account_owner_history (account_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS crm_account_owner_history_tenant_idx
  ON crm_account_owner_history (tenant_id);

-- ── 2. crm_accounts: hierarchy + branch FK columns ───────────────────────────
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS parent_account_id UUID REFERENCES crm_accounts(id);
ALTER TABLE crm_accounts ADD COLUMN IF NOT EXISTS branch_id         UUID;
CREATE INDEX IF NOT EXISTS crm_accounts_parent_idx ON crm_accounts(parent_account_id) WHERE parent_account_id IS NOT NULL;

-- ── 3. tickets: account linkage ──────────────────────────────────────────────
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS account_id UUID;
CREATE INDEX IF NOT EXISTS tickets_account_idx ON tickets(account_id) WHERE account_id IS NOT NULL;

-- ── 4. projects: account linkage ─────────────────────────────────────────────
ALTER TABLE projects ADD COLUMN IF NOT EXISTS account_id UUID;
CREATE INDEX IF NOT EXISTS projects_account_idx ON projects(account_id) WHERE account_id IS NOT NULL;

-- ── 5. projects.account_id backfill (best-effort customer_name match) ────────
UPDATE projects p
   SET account_id = a.id
  FROM crm_accounts a
 WHERE p.account_id IS NULL
   AND p.customer_name IS NOT NULL
   AND LOWER(TRIM(p.customer_name)) = LOWER(TRIM(a.company_name));

-- =============================================================================
-- DOWN
-- =============================================================================
-- NOTE: the backfill is not reverted (additive, idempotent). crm_accounts
-- parent_account_id/branch_id are intentionally kept (referenced by other
-- migrations + live queries).

ALTER TABLE projects DROP COLUMN IF EXISTS account_id;
ALTER TABLE tickets  DROP COLUMN IF EXISTS account_id;

DROP INDEX IF EXISTS crm_account_owner_history_tenant_idx;
DROP INDEX IF EXISTS crm_account_owner_history_account_idx;
DROP TABLE IF EXISTS crm_account_owner_history;
