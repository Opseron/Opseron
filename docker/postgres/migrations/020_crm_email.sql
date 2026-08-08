-- =============================================================================
-- Migration 020: CRM email — signatures, message store (threading), tracking
--
--  1. email_signatures    — per-user (tenant-scoped) email signature blocks
--                           rendered under composed CRM messages.
--  2. email_messages      — CRM email message store with in_reply_to /
--                           thread_id / message_id for thread assembly plus
--                           tracking_id linking outbound messages to their
--                           open/click events.
--  3. email_tracking_events — open / click persistence for the tracking
--                           pixel + redirect endpoints in people-svc.
--
-- Mirrors the email sections of docker/postgres/init.sql.
--
-- Owner:    Agent — CRM Email (Signatures / Threading / Tracking)
-- Purpose:  Email capability persistence (canonical parity).
-- Rollback: node scripts/apply-db-migrations.mjs --down 020
-- =============================================================================

-- ── 1. email_signatures ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS email_signatures (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  user_id     UUID NOT NULL,
  name        TEXT NOT NULL,
  body_html   TEXT NOT NULL,
  body_text   TEXT,
  is_default  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS email_signatures_user_idx ON email_signatures(user_id, tenant_id);
CREATE INDEX IF NOT EXISTS email_signatures_tenant_idx ON email_signatures(tenant_id);

-- ── 2. email_messages ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS email_messages (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  customer_entity_type TEXT NOT NULL,
  entity_id            UUID NOT NULL,
  direction            TEXT NOT NULL DEFAULT 'outbound',
  "to"                 TEXT NOT NULL,
  "from"               TEXT NOT NULL,
  subject              TEXT NOT NULL,
  body_html            TEXT NOT NULL,
  body_text            TEXT,
  in_reply_to          UUID,
  thread_id            UUID,
  message_id           TEXT,
  tracking_id          UUID,
  sent_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS email_messages_entity_idx ON email_messages(customer_entity_type, entity_id, sent_at);
CREATE INDEX IF NOT EXISTS email_messages_thread_idx ON email_messages(thread_id);
CREATE INDEX IF NOT EXISTS email_messages_in_reply_to_idx ON email_messages(in_reply_to);
CREATE INDEX IF NOT EXISTS email_messages_tracking_idx ON email_messages(tracking_id);

-- ── 3. email_tracking_events ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS email_tracking_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID,
  tracking_id UUID NOT NULL,
  event_type  TEXT NOT NULL CHECK (event_type IN ('open', 'click')),
  url         TEXT,
  user_agent  TEXT,
  ip          TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS email_tracking_events_tracking_idx ON email_tracking_events(tracking_id, occurred_at);
CREATE INDEX IF NOT EXISTS email_tracking_events_tenant_idx ON email_tracking_events(tenant_id);

-- =============================================================================
-- DOWN
-- =============================================================================
DROP INDEX IF EXISTS email_tracking_events_tenant_idx;
DROP INDEX IF EXISTS email_tracking_events_tracking_idx;
DROP TABLE IF EXISTS email_tracking_events;
DROP INDEX IF EXISTS email_messages_tracking_idx;
DROP INDEX IF EXISTS email_messages_in_reply_to_idx;
DROP INDEX IF EXISTS email_messages_thread_idx;
DROP INDEX IF EXISTS email_messages_entity_idx;
DROP TABLE IF EXISTS email_messages;
DROP INDEX IF EXISTS email_signatures_tenant_idx;
DROP INDEX IF EXISTS email_signatures_user_idx;
DROP TABLE IF EXISTS email_signatures;
