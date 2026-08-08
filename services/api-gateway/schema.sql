-- =============================================================================
-- api-gateway schema.sql
-- Idempotent DDL — Requirements: 26.1, 26.2, 26.3, 26.4
-- Note: The API Gateway is stateless and does not own persistent data.
--       This schema captures rate-limit state and request logs if a DB
--       backend is configured (Redis is the primary store for rate limits).
-- =============================================================================
SET search_path TO public;

-- Request Logs (optional — for audit/debugging; high-volume services may skip)
CREATE TABLE IF NOT EXISTS gateway_request_logs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID,
  user_id       UUID,
  method        TEXT NOT NULL,
  path          TEXT NOT NULL,
  status_code   INTEGER NOT NULL,
  upstream      TEXT,
  duration_ms   INTEGER,
  ip_address    TEXT,
  user_agent    TEXT,
  request_id    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS gateway_request_logs_tenant_idx ON gateway_request_logs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS gateway_request_logs_status_idx ON gateway_request_logs(status_code, created_at DESC);

-- Rate Limit Overrides (per-tenant or per-user custom limits)
CREATE TABLE IF NOT EXISTS gateway_rate_limit_overrides (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID,
  user_id     UUID,
  endpoint    TEXT,
  requests_per_minute INTEGER NOT NULL DEFAULT 60,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
