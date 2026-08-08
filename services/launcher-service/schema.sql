-- =============================================================================
-- launcher-service schema.sql
-- Idempotent DDL — Requirements: 26.1, 26.2, 26.3, 26.4
-- =============================================================================
SET search_path TO public;

-- Quick Links
CREATE TABLE IF NOT EXISTS launcher_quick_links (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL,
  tenant_id  UUID NOT NULL,
  label      TEXT NOT NULL,
  url        TEXT NOT NULL,
  icon       TEXT,
  color      TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS launcher_quick_links_user_idx ON launcher_quick_links(user_id, tenant_id);

-- Recent Items
CREATE TABLE IF NOT EXISTS launcher_recent_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL,
  tenant_id   UUID NOT NULL,
  record_type TEXT NOT NULL,
  record_id   TEXT NOT NULL,
  title       TEXT NOT NULL,
  subtitle    TEXT,
  url         TEXT NOT NULL,
  visited_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS launcher_recent_items_user_idx ON launcher_recent_items(user_id, tenant_id, visited_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS launcher_recent_items_unique_idx ON launcher_recent_items(user_id, tenant_id, record_type, record_id);

-- Pinned Actions
CREATE TABLE IF NOT EXISTS launcher_pinned_actions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL,
  tenant_id      UUID NOT NULL,
  label          TEXT NOT NULL,
  action_type    TEXT NOT NULL,
  action_payload JSONB,
  icon           TEXT,
  color          TEXT,
  sort_order     INTEGER NOT NULL DEFAULT 0,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS launcher_pinned_actions_user_idx ON launcher_pinned_actions(user_id, tenant_id);
