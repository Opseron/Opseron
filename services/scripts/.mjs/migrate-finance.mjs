/**
 * Creates finance service tables directly via SQL.
 * Run: node services/scripts/migrate-finance.mjs
 */
import pg from "pg";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, "../../.env");
const envVars = {};
try {
  const lines = readFileSync(envPath, "utf8").split("\n");
  for (const line of lines) {
    const m = line.match(/^([A-Z_]+)=["']?(.+?)["']?\s*$/);
    if (m) envVars[m[1]] = m[2];
  }
} catch (e) {
  console.error("Could not read .env:", e.message);
}

const { Pool } = pg;
const pool = new Pool({
  connectionString: envVars.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const sql = `
-- Finance enums
DO $$ BEGIN CREATE TYPE finance_account_type AS ENUM ('asset','liability','equity','revenue','expense'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_journal_status AS ENUM ('draft','posted','voided'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_asset_status AS ENUM ('active','disposed','fully_depreciated'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_depreciation_method AS ENUM ('straight_line','declining_balance'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE finance_expense_report_status AS ENUM ('draft','submitted','pending_approval','approved','rejected','paid'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Chart of Accounts
CREATE TABLE IF NOT EXISTS finance_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  type finance_account_type NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  parent_id UUID,
  running_balance NUMERIC(20,4) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Journal Entries
CREATE TABLE IF NOT EXISTS finance_journal_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  entry_number TEXT NOT NULL,
  status finance_journal_status NOT NULL DEFAULT 'draft',
  description TEXT,
  reference_type TEXT,
  reference_id UUID,
  posted_by_id UUID NOT NULL,
  posted_at TIMESTAMPTZ,
  period_year INTEGER NOT NULL,
  period_month INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Journal Lines
CREATE TABLE IF NOT EXISTS finance_journal_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_entry_id UUID NOT NULL REFERENCES finance_journal_entries(id),
  tenant_id UUID NOT NULL,
  account_id UUID NOT NULL REFERENCES finance_accounts(id),
  debit NUMERIC(20,4) NOT NULL DEFAULT 0,
  credit NUMERIC(20,4) NOT NULL DEFAULT 0,
  description TEXT
);

-- Fiscal Periods
CREATE TABLE IF NOT EXISTS finance_fiscal_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL,
  is_locked BOOLEAN NOT NULL DEFAULT false,
  locked_at TIMESTAMPTZ,
  locked_by_id UUID
);

-- Vendor Invoices (AP)
CREATE TABLE IF NOT EXISTS finance_vendor_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  vendor_id UUID NOT NULL,
  invoice_number TEXT NOT NULL,
  invoice_date TIMESTAMPTZ NOT NULL,
  due_date TIMESTAMPTZ NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  subtotal NUMERIC(20,4) NOT NULL,
  tax_amount NUMERIC(20,4) NOT NULL DEFAULT 0,
  total NUMERIC(20,4) NOT NULL,
  outstanding_balance NUMERIC(20,4) NOT NULL,
  exchange_rate NUMERIC(10,6) DEFAULT 1,
  base_currency_total NUMERIC(20,4),
  status TEXT NOT NULL DEFAULT 'pending',
  journal_entry_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Customer Invoices (AR)
CREATE TABLE IF NOT EXISTS finance_customer_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  sales_order_id UUID,
  customer_id UUID,
  invoice_number TEXT NOT NULL,
  invoice_date TIMESTAMPTZ NOT NULL,
  due_date TIMESTAMPTZ NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  subtotal NUMERIC(20,4) NOT NULL,
  tax_amount NUMERIC(20,4) NOT NULL DEFAULT 0,
  total NUMERIC(20,4) NOT NULL,
  outstanding_balance NUMERIC(20,4) NOT NULL,
  status TEXT NOT NULL DEFAULT 'issued',
  journal_entry_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Fixed Assets
CREATE TABLE IF NOT EXISTS finance_fixed_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  acquisition_date TIMESTAMPTZ NOT NULL,
  acquisition_cost NUMERIC(20,4) NOT NULL,
  useful_life_months INTEGER NOT NULL,
  depreciation_method finance_depreciation_method NOT NULL DEFAULT 'straight_line',
  residual_value NUMERIC(20,4) NOT NULL DEFAULT 0,
  accumulated_depreciation NUMERIC(20,4) NOT NULL DEFAULT 0,
  status finance_asset_status NOT NULL DEFAULT 'active',
  disposed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bank Accounts
CREATE TABLE IF NOT EXISTS finance_bank_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  account_name TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  current_balance NUMERIC(20,4) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Expense Reports
CREATE TABLE IF NOT EXISTS finance_expense_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  submitted_by_id UUID NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  total_amount NUMERIC(20,4) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status finance_expense_report_status NOT NULL DEFAULT 'draft',
  approved_by_id UUID,
  approved_at TIMESTAMPTZ,
  rejected_by_id UUID,
  rejected_at TIMESTAMPTZ,
  rejection_reason TEXT,
  workflow_run_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Expense Line Items
CREATE TABLE IF NOT EXISTS finance_expense_line_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  expense_report_id UUID NOT NULL REFERENCES finance_expense_reports(id),
  description TEXT NOT NULL,
  amount NUMERIC(20,4) NOT NULL,
  category TEXT,
  receipt_file_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Grant svc_finance access to its own tables
GRANT SELECT, INSERT, UPDATE, DELETE ON finance_accounts TO svc_finance;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance_journal_entries TO svc_finance;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance_journal_lines TO svc_finance;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance_fiscal_periods TO svc_finance;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance_vendor_invoices TO svc_finance;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance_customer_invoices TO svc_finance;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance_fixed_assets TO svc_finance;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance_bank_accounts TO svc_finance;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance_expense_reports TO svc_finance;
GRANT SELECT, INSERT, UPDATE, DELETE ON finance_expense_line_items TO svc_finance;
`;

try {
  await pool.query(sql);
  console.log("✅ Finance tables created successfully");
} catch (e) {
  console.error("❌ Migration failed:", e.message);
  process.exit(1);
} finally {
  await pool.end();
}
