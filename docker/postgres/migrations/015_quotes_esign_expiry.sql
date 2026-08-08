-- =============================================================================
-- Migration 015: Quotes e-signature + automated expiry convergence
--
--  1. Guarantee the quote_status enum carries 'expired' so the automated
--     expiry sweep (platform-svc quote-expiry job → sales-svc
--     POST /internal/check-expiry) can transition quotes past their
--     valid_until date without an enum-cast failure.
--  2. Guarantee the esig_status enum carries 'expired' (customer declined /
--     signing window elapsed) alongside the existing e-sign columns.
--  3. Convergence no-ops for DBs created before migration 011 / the
--     P2.11 init.sql additions: quotations esig/expiry columns, the partial
--     valid_until index, and the notification_email_queue attachment columns
--     used by the quotation email path (POST /:id/send, POST
--     /:id/send-for-signature).
--
-- Mirrors the quotation-service sections of docker/postgres/init.sql.
--
-- Owner:    Agent 3 — Quotes e-sign / expiry automation
-- Purpose:  Enum + column parity for the esign + automated-expiry flows
--           (canonical schema parity, backward compatible).
-- Rollback: node scripts/apply-db-migrations.mjs --down 015
--
-- Idempotency: every statement is IF NOT EXISTS / DO-block guarded so this
-- file is safe on DBs that already received the init.sql additions.
-- =============================================================================

-- ── 1. quote_status: ensure 'expired' (additive, append-only enum value) ──────
DO $$ BEGIN
  ALTER TYPE quote_status ADD VALUE IF NOT EXISTS 'expired';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 2. esig_status: ensure 'expired' ───────────────────────────────────────────
DO $$ BEGIN
  ALTER TYPE esig_status ADD VALUE IF NOT EXISTS 'expired';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── 3. quotations: e-signature + expiry columns ───────────────────────────────
ALTER TABLE quotations
  ADD COLUMN IF NOT EXISTS expiry_reminded_at TIMESTAMPTZ;

ALTER TABLE quotations
  ADD COLUMN IF NOT EXISTS esig_status      esig_status NOT NULL DEFAULT 'not_sent';

ALTER TABLE quotations
  ADD COLUMN IF NOT EXISTS esig_provider_id TEXT;

ALTER TABLE quotations
  ADD COLUMN IF NOT EXISTS esig_signed_at   TIMESTAMPTZ;

-- Partial index driving the automated expiry/reminder scans (open statuses only)
CREATE INDEX IF NOT EXISTS quotations_valid_until_idx
  ON quotations(valid_until)
  WHERE status IN ('draft','pending_approval','approved','sent');

-- ── 4. notification_email_queue: PDF attachment columns (quotation emails) ─────
ALTER TABLE notification_email_queue
  ADD COLUMN IF NOT EXISTS attachment_name TEXT;

ALTER TABLE notification_email_queue
  ADD COLUMN IF NOT EXISTS attachment_base64 TEXT;

-- =============================================================================
-- DOWN
-- =============================================================================
-- NOTE: appended enum values ('expired' on quote_status/esig_status) are
-- intentionally NOT removed — PostgreSQL cannot drop an enum value once any
-- row references it (safe, additive change).

ALTER TABLE notification_email_queue DROP COLUMN IF EXISTS attachment_base64;
ALTER TABLE notification_email_queue DROP COLUMN IF EXISTS attachment_name;

DROP INDEX IF EXISTS quotations_valid_until_idx;

ALTER TABLE quotations DROP COLUMN IF EXISTS esig_signed_at;
ALTER TABLE quotations DROP COLUMN IF EXISTS esig_provider_id;
ALTER TABLE quotations DROP COLUMN IF EXISTS esig_status;
ALTER TABLE quotations DROP COLUMN IF EXISTS expiry_reminded_at;
