-- =============================================================================
-- Migration 035: P3.6.9 wave 2 — notification email ledger + tokenized unsubscribe.
--
-- Mirrors lib/db/src/schema/email.ts + notification.ts after the wave-2 cleanup:
--   - email_messages        : status / error / delivered_at / message_type /
--                             event_type columns so the notify pipeline writes a
--                             real delivery ledger and stats derive from it.
--   - notification_email_queue : tracking_id / message_type / event_type passthrough
--                             so queue->ledger preserves tracking + template identity.
--   - notification_preferences : unsubscribe_token (per-subscriber, unique where set)
--                             backing POST /api/notifications/unsubscribe.
--
-- Owner:    Phase 3.6 — Notification/email engine gap closure (P3.6.9 wave 2)
-- Purpose:  Kill hardcoded delivery stats (98.5/42/39/24), write a delivery
--           ledger on every send, and enable tokenized email unsubscribe.
-- Rollback: node scripts/apply-db-migrations.mjs --down 035
-- =============================================================================

ALTER TABLE email_messages
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'sent';
ALTER TABLE email_messages
  ADD COLUMN IF NOT EXISTS error TEXT;
ALTER TABLE email_messages
  ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
ALTER TABLE email_messages
  ADD COLUMN IF NOT EXISTS message_type TEXT;
ALTER TABLE email_messages
  ADD COLUMN IF NOT EXISTS event_type TEXT;
CREATE INDEX IF NOT EXISTS email_messages_status_idx ON email_messages(tenant_id, status, sent_at);

ALTER TABLE notification_email_queue
  ADD COLUMN IF NOT EXISTS tracking_id UUID;
ALTER TABLE notification_email_queue
  ADD COLUMN IF NOT EXISTS message_type TEXT;
ALTER TABLE notification_email_queue
  ADD COLUMN IF NOT EXISTS event_type TEXT;

ALTER TABLE notification_preferences
  ADD COLUMN IF NOT EXISTS unsubscribe_token TEXT;
DO $$ BEGIN
  CREATE UNIQUE INDEX notification_preferences_unsubscribe_token_idx
    ON notification_preferences(unsubscribe_token)
    WHERE unsubscribe_token IS NOT NULL;
EXCEPTION WHEN unique_violation OR duplicate_table THEN NULL; END $$;

-- DOWN
-- ALTER TABLE notification_preferences DROP COLUMN IF EXISTS unsubscribe_token;
-- DROP INDEX IF EXISTS notification_preferences_unsubscribe_token_idx;
-- ALTER TABLE notification_email_queue DROP COLUMN IF EXISTS event_type;
-- ALTER TABLE notification_email_queue DROP COLUMN IF EXISTS message_type;
-- ALTER TABLE notification_email_queue DROP COLUMN IF EXISTS tracking_id;
-- DROP INDEX IF EXISTS email_messages_status_idx;
-- ALTER TABLE email_messages DROP COLUMN IF EXISTS event_type;
-- ALTER TABLE email_messages DROP COLUMN IF EXISTS message_type;
-- ALTER TABLE email_messages DROP COLUMN IF EXISTS delivered_at;
-- ALTER TABLE email_messages DROP COLUMN IF EXISTS error;
-- ALTER TABLE email_messages DROP COLUMN IF EXISTS status;
