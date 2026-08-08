-- =============================================================================
-- Migration 030: Lead-to-cash order-confirm saga fixes (P3.6.1)
--
-- Add a partial unique index on commerce_orders(tenant_id, quotation_id) so a
-- quotation maps to at most one commerce order. The HTTP and Kafka quote-accept
-- paths can both attempt to create the order; the loser of the race must be
-- able to detect the existing row instead of inserting a duplicate (P3.6.1
-- audit gap 2 / gap 9).
--
-- Mirrors lib/db/src/schema/commerce.ts (commerce_orders_tenant_quotation_uniq)
-- and the corresponding CREATE UNIQUE INDEX block in docker/postgres/init.sql.
--
-- Owner:    P3.6.1 Lead-to-Cash remediation
-- Purpose:  Order-confirm saga repair — idempotent quote→order creation.
-- Rollback: node scripts/apply-db-migrations.mjs --down 030
-- =============================================================================

CREATE UNIQUE INDEX IF NOT EXISTS commerce_orders_tenant_quotation_uniq
  ON commerce_orders (tenant_id, quotation_id)
  WHERE quotation_id IS NOT NULL;

-- =============================================================================
-- DOWN
-- =============================================================================

DROP INDEX IF EXISTS commerce_orders_tenant_quotation_uniq;
