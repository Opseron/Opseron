-- =============================================================================
-- Migration 025: Quotes conversion idempotency
--
--  1. quotations.converted_to_order_at — idempotency guard for
--     POST /:id/convert-to-order (sales-svc). Once set, a second convert
--     attempt returns HTTP 409 instead of re-firing the commerce-service
--     order creation + quote.accepted Kafka event.
--
-- Owner:    Squad C — Quotes & Sales Documents (CPQ)
-- Purpose:  Accept → Sales Order idempotency guard.
-- Rollback: node scripts/apply-db-migrations.mjs --down 025
--
-- Idempotency: IF NOT EXISTS guarded — safe on fresh init.sql boot.
-- =============================================================================

ALTER TABLE quotations
  ADD COLUMN IF NOT EXISTS converted_to_order_at TIMESTAMPTZ;

-- =============================================================================
-- DOWN
-- =============================================================================

ALTER TABLE quotations DROP COLUMN IF EXISTS converted_to_order_at;