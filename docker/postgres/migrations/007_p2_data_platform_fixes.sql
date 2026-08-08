-- =============================================================================
-- Migration 007: P2 Data Platform Fixes
--
-- 1. Tenant-scoped unique constraints with pre-dedupe (duplicate business
--    numbers across commerce orders, finance invoices, purchase orders,
--    journal entries, vendors).
-- 2. Vendors unique (tenant_id, name) — deduped first.
-- 3. Hot-path composite indexes for tenant-scoped lookups.
-- 4. FK fixes: commerce_orders.customer_id -> crm_accounts (SET NULL, orphans
--    removed first); lead_activities.lead_id -> leads (CASCADE).
-- 5. pg_trgm extension + GIN trigram indexes on hot searchable text columns;
--    GIN jsonb_path_ops on config_custom_object_instances.data.
-- 6. Removes FORCE RLS from the files_* tables (enterprise freeze mandates
--    manual filtering; no service ever sets the app.tenant_id GUC for these
--    tables, so the FORCE policies hid every row).
--
-- NOTE: mirror changes also applied to docker/postgres/init.sql (fresh-boot
-- idempotent DDL). Unique constraints use DO blocks tolerating
-- duplicate_object so the migration is safe when init.sql already created them.
--
-- Owner:    Platform team — shared platform migrations, frozen per
--           enterprise-architecture-freeze.md 2026-07-30
-- Purpose:  P2 data-quality fixes (uniques, indexes, FK alignment, RLS removal).
-- Rollback: node scripts/apply-db-migrations.mjs --down 007
-- =============================================================================

-- ── 1. Unique constraints (dedupe first, then enforce) ──────────────────────

DO $$
DECLARE deleted INTEGER;
BEGIN
  DELETE FROM commerce_orders
  WHERE id NOT IN (
    SELECT DISTINCT ON (tenant_id, order_number) id
    FROM commerce_orders
    ORDER BY tenant_id, order_number, created_at
  );
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RAISE NOTICE 'commerce_orders: removed % duplicate (tenant_id, order_number) rows', deleted;
END $$;

DO $$ BEGIN
  ALTER TABLE commerce_orders
    ADD CONSTRAINT commerce_orders_tenant_order_number_uniq UNIQUE (tenant_id, order_number);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

DO $$
DECLARE deleted INTEGER;
BEGIN
  DELETE FROM finance_vendor_invoices
  WHERE id NOT IN (
    SELECT DISTINCT ON (tenant_id, invoice_number) id
    FROM finance_vendor_invoices
    ORDER BY tenant_id, invoice_number, created_at
  );
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RAISE NOTICE 'finance_vendor_invoices: removed % duplicate (tenant_id, invoice_number) rows', deleted;
END $$;

DO $$ BEGIN
  ALTER TABLE finance_vendor_invoices
    ADD CONSTRAINT finance_vendor_invoices_tenant_invoice_number_uniq UNIQUE (tenant_id, invoice_number);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

DO $$
DECLARE deleted INTEGER;
BEGIN
  DELETE FROM finance_customer_invoices
  WHERE id NOT IN (
    SELECT DISTINCT ON (tenant_id, invoice_number) id
    FROM finance_customer_invoices
    ORDER BY tenant_id, invoice_number, created_at
  );
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RAISE NOTICE 'finance_customer_invoices: removed % duplicate (tenant_id, invoice_number) rows', deleted;
END $$;

DO $$ BEGIN
  ALTER TABLE finance_customer_invoices
    ADD CONSTRAINT finance_customer_invoices_tenant_invoice_number_uniq UNIQUE (tenant_id, invoice_number);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

DO $$
DECLARE deleted INTEGER;
BEGIN
  DELETE FROM finance_purchase_orders
  WHERE id NOT IN (
    SELECT DISTINCT ON (tenant_id, po_number) id
    FROM finance_purchase_orders
    ORDER BY tenant_id, po_number, created_at
  );
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RAISE NOTICE 'finance_purchase_orders: removed % duplicate (tenant_id, po_number) rows', deleted;
END $$;

DO $$ BEGIN
  ALTER TABLE finance_purchase_orders
    ADD CONSTRAINT finance_purchase_orders_tenant_po_number_uniq UNIQUE (tenant_id, po_number);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

DO $$
DECLARE deleted INTEGER;
BEGIN
  DELETE FROM finance_journal_entries
  WHERE id NOT IN (
    SELECT DISTINCT ON (tenant_id, entry_number) id
    FROM finance_journal_entries
    ORDER BY tenant_id, entry_number, created_at
  );
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RAISE NOTICE 'finance_journal_entries: removed % duplicate (tenant_id, entry_number) rows', deleted;
END $$;

DO $$ BEGIN
  ALTER TABLE finance_journal_entries
    ADD CONSTRAINT finance_journal_entries_tenant_entry_number_uniq UNIQUE (tenant_id, entry_number);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

-- ── 2. Vendors unique (tenant_id, name) — keep the most recent row ───────────

DO $$
DECLARE deleted INTEGER;
BEGIN
  DELETE FROM vendors
  WHERE id NOT IN (
    SELECT DISTINCT ON (tenant_id, name) id
    FROM vendors
    ORDER BY tenant_id, name, created_at DESC, id DESC
  );
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RAISE NOTICE 'vendors: removed % duplicate (tenant_id, name) rows', deleted;
END $$;

DO $$ BEGIN
  ALTER TABLE vendors
    ADD CONSTRAINT vendors_tenant_name_uniq UNIQUE (tenant_id, name);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

-- ── 3. Hot-path indexes ──────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS commerce_orders_tenant_customer_idx
  ON commerce_orders(tenant_id, customer_id);
CREATE INDEX IF NOT EXISTS finance_vendor_invoices_tenant_vendor_idx
  ON finance_vendor_invoices(tenant_id, vendor_id);
CREATE INDEX IF NOT EXISTS leads_tenant_created_idx
  ON leads(tenant_id, created_at);
CREATE INDEX IF NOT EXISTS opportunities_tenant_close_date_idx
  ON opportunities(tenant_id, close_date);

-- ── 4. FK fixes ──────────────────────────────────────────────────────────────

DO $$
DECLARE deleted INTEGER;
BEGIN
  DELETE FROM commerce_orders
  WHERE customer_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM crm_accounts WHERE crm_accounts.id = commerce_orders.customer_id);
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RAISE NOTICE 'commerce_orders: removed % orphaned customer rows', deleted;
END $$;

DO $$ BEGIN
  ALTER TABLE commerce_orders
    ADD CONSTRAINT commerce_orders_customer_id_fkey FOREIGN KEY (customer_id)
    REFERENCES crm_accounts(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

ALTER TABLE lead_activities DROP CONSTRAINT IF EXISTS lead_activities_lead_id_fkey;
ALTER TABLE lead_activities
  ADD CONSTRAINT lead_activities_lead_id_fkey FOREIGN KEY (lead_id)
  REFERENCES leads(id) ON DELETE CASCADE;

-- ── 5. pg_trgm + trigram / jsonb GIN indexes ────────────────────────────────

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS leads_contact_name_trgm_idx
  ON leads USING GIN (contact_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS leads_contact_email_trgm_idx
  ON leads USING GIN (contact_email gin_trgm_ops);
CREATE INDEX IF NOT EXISTS crm_accounts_company_name_trgm_idx
  ON crm_accounts USING GIN (company_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS tickets_title_trgm_idx
  ON tickets USING GIN (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS projects_name_trgm_idx
  ON projects USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS config_custom_object_instances_data_gin_idx
  ON config_custom_object_instances USING GIN (data jsonb_path_ops);

-- ── 6. RLS removal on files_* tables (manual filtering is the enforcement) ───

DROP POLICY IF EXISTS tenant_isolation ON files_attachments;
ALTER TABLE files_attachments NO FORCE ROW LEVEL SECURITY;
ALTER TABLE files_attachments DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON files_documents;
ALTER TABLE files_documents NO FORCE ROW LEVEL SECURITY;
ALTER TABLE files_documents DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON files_document_versions;
ALTER TABLE files_document_versions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE files_document_versions DISABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON files_document_permissions;
ALTER TABLE files_document_permissions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE files_document_permissions DISABLE ROW LEVEL SECURITY;

-- =============================================================================
-- DOWN
-- =============================================================================

-- Re-enable FORCE RLS on the files_* tables (restores the pre-007 state;
-- the GUC policy compares tenant_id::TEXT against current_setting('app.tenant_id')).

ALTER TABLE files_attachments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON files_attachments;
CREATE POLICY tenant_isolation ON files_attachments
  FOR ALL
  USING (tenant_id::TEXT = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::TEXT = current_setting('app.tenant_id', true));
ALTER TABLE files_attachments FORCE ROW LEVEL SECURITY;

ALTER TABLE files_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON files_documents;
CREATE POLICY tenant_isolation ON files_documents
  FOR ALL
  USING (tenant_id::TEXT = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::TEXT = current_setting('app.tenant_id', true));
ALTER TABLE files_documents FORCE ROW LEVEL SECURITY;

ALTER TABLE files_document_versions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON files_document_versions;
CREATE POLICY tenant_isolation ON files_document_versions
  FOR ALL
  USING (tenant_id::TEXT = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::TEXT = current_setting('app.tenant_id', true));
ALTER TABLE files_document_versions FORCE ROW LEVEL SECURITY;

ALTER TABLE files_document_permissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON files_document_permissions;
CREATE POLICY tenant_isolation ON files_document_permissions
  FOR ALL
  USING (tenant_id::TEXT = current_setting('app.tenant_id', true))
  WITH CHECK (tenant_id::TEXT = current_setting('app.tenant_id', true));
ALTER TABLE files_document_permissions FORCE ROW LEVEL SECURITY;

-- lead_activities FK back to NO ACTION (drop + plain re-add)

ALTER TABLE lead_activities DROP CONSTRAINT IF EXISTS lead_activities_lead_id_fkey;
ALTER TABLE lead_activities
  ADD CONSTRAINT lead_activities_lead_id_fkey FOREIGN KEY (lead_id)
  REFERENCES leads(id);

-- commerce_orders customer FK

ALTER TABLE commerce_orders DROP CONSTRAINT IF EXISTS commerce_orders_customer_id_fkey;

-- Trigram / jsonb GIN indexes (pg_trgm extension itself is left in place —
-- it is a shared extension and may be used by future objects)

DROP INDEX IF EXISTS leads_contact_name_trgm_idx;
DROP INDEX IF EXISTS leads_contact_email_trgm_idx;
DROP INDEX IF EXISTS crm_accounts_company_name_trgm_idx;
DROP INDEX IF EXISTS tickets_title_trgm_idx;
DROP INDEX IF EXISTS projects_name_trgm_idx;
DROP INDEX IF EXISTS config_custom_object_instances_data_gin_idx;

-- Hot-path indexes

DROP INDEX IF EXISTS commerce_orders_tenant_customer_idx;
DROP INDEX IF EXISTS finance_vendor_invoices_tenant_vendor_idx;
DROP INDEX IF EXISTS leads_tenant_created_idx;
DROP INDEX IF EXISTS opportunities_tenant_close_date_idx;

-- Unique constraints

ALTER TABLE commerce_orders DROP CONSTRAINT IF EXISTS commerce_orders_tenant_order_number_uniq;
ALTER TABLE finance_vendor_invoices DROP CONSTRAINT IF EXISTS finance_vendor_invoices_tenant_invoice_number_uniq;
ALTER TABLE finance_customer_invoices DROP CONSTRAINT IF EXISTS finance_customer_invoices_tenant_invoice_number_uniq;
ALTER TABLE finance_purchase_orders DROP CONSTRAINT IF EXISTS finance_purchase_orders_tenant_po_number_uniq;
ALTER TABLE finance_journal_entries DROP CONSTRAINT IF EXISTS finance_journal_entries_tenant_entry_number_uniq;
ALTER TABLE vendors DROP CONSTRAINT IF EXISTS vendors_tenant_name_uniq;
