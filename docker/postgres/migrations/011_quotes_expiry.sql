-- =============================================================================
-- Migration 011: Quotes Expiry Automation
--
-- 1. quotations.expiry_reminded_at — reminder guard so the quote_expiring
--    scheduler job only notifies once per quote (set by platform-svc
--    quote-expiry worker when a quote is within 48h of valid_until).
-- 2. Partial index for the expiry job scan: open statuses only.
-- 3. notification_email_queue attachment columns (base64) so the quote
--    send flow can attach the generated PDF (sales-svc POST /:id/send →
--    people-svc /api/notifications/send-email → nodemailer).
--
-- NOTE: mirror changes also applied to docker/postgres/init.sql (fresh-boot
-- idempotent DDL).
--
-- Owner:    Agent 3 — quotes & sales documents
-- Purpose:  Automated quote expiry + expiring reminder + PDF email attachment.
-- Rollback: node scripts/apply-db-migrations.mjs --down 011
--
-- Idempotency: every statement is IF NOT EXISTS / DO-block guarded so this
-- file is safe on DBs that already received the init.sql additions.
-- =============================================================================

-- ── 1. quotations.expiry_reminded_at ────────────────────────────────────────

ALTER TABLE quotations
  ADD COLUMN IF NOT EXISTS expiry_reminded_at TIMESTAMPTZ;

-- ── 2. Partial index for the expiry/reminder scan (open statuses only) ──────

CREATE INDEX IF NOT EXISTS quotations_valid_until_idx
  ON quotations(valid_until)
  WHERE status IN ('draft','pending_approval','approved','sent');

-- ── 3. notification_email_queue attachment columns ──────────────────────────

ALTER TABLE notification_email_queue
  ADD COLUMN IF NOT EXISTS attachment_name TEXT;

ALTER TABLE notification_email_queue
  ADD COLUMN IF NOT EXISTS attachment_base64 TEXT;
