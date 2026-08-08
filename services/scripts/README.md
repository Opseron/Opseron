# Services / Scripts

Database utility scripts for the Opseron platform. All scripts connect via `DATABASE_URL` env var (defaults to `postgresql://db_owner:owner_password@postgres:5432/vadflow`). Requires Node 18+ with `--experimental-modules` support (all `.mjs` files are ESM).

## Requirements

- **Node.js** 18+
- **PostgreSQL** with SSL (Neon-compatible)
- Dependencies: `pg`, `bcryptjs` (install via `npm install` in this directory)

---

## Seed Scripts (Root)

### `opseron-demo.mjs`
**Comprehensive demo seed** for the "Opseron Demo Corporation" tenant (`00000000-0000-0000-0000-000000000001`).

| Item | Details |
|------|---------|
| **Purpose** | Create a complete demo environment with all modules |
| **Actions** | Wipes ALL existing data, creates tenant, 32 users (admin, managers, sales, presales, PMs, support, finance, HR, procurement, MRP, marketing, compliance, dev), teams, leads (150, 20 deterministic + 130 generated), opportunities, projects, tickets, presales requests, vendors, CRM accounts/contacts, HR employees, finance accounts, procurement POs, catalog products/SKUs, marketing campaigns, commerce orders, contracts, MRP BOMs/work orders, notifications, launcher links, and more |
| **Run** | `node services/scripts/opseron-demo.mjs` |
| **Password** | All users: `Demo@1234` (bcrypt hash) |
| **Tenant** | slug: `opseron.demo`, timezone: `UTC`, currency: `USD` |

---

## Migration Scripts (`.mjs/`)

### `apply-all-migrations.mjs`
**Batch migration runner** — applies all pending service Drizzle migrations across all services in dependency order.

| Item | Details |
|------|---------|
| **Purpose** | Apply all service migrations to keep DB schema current |
| **Safe** | Re-runs tolerantly — skips `already exists` errors |
| **Coverage** | auth-service (7 migrations), lead-service (1), finance-service (5), catalog-service (2), compliance-service (1), config-service (1), crm-service (5), developer-service (1), hr-service (4), notification-service (1), procurement-service (4), project-service (1), quotation-service (1), service-service (1) |
| **Run** | `node services/scripts/.mjs/apply-all-migrations.mjs` |

### `apply-auth-migrations.mjs`
**Auth-specific migration runner** — applies only auth-service migrations.

| Item | Details |
|------|---------|
| **Purpose** | Fix accounts created before onboarding columns existed |
| **Files** | `0000` through `0006` |
| **Run** | `node services/scripts/.mjs/apply-auth-migrations.mjs` |

### `apply-schema-fixes.mjs`
**Schema gap fixer** — adds columns present in service schema definitions but missing from tables created by the original `migrate-all.mjs`.

| Item | Details |
|------|---------|
| **Purpose** | Bridge schema drift between original migration and later schema additions |
| **Safe** | Uses `ADD COLUMN IF NOT EXISTS` |
| **Fixes** | `reports_definitions` (7 columns), `integration_pipeline_runs` (2 columns), `opportunities` (forecast_category enum + column, close_probability), `knowledge_articles` (GIN index) |
| **Run** | `node services/scripts/.mjs/apply-schema-fixes.mjs` |

### `apply-schemas.mjs`
**Full schema applier** — reads `schema.sql` from every service directory and applies it.

| Item | Details |
|------|---------|
| **Purpose** | Bootstrap or rebuild the full database schema |
| **Coverage** | All services except `scripts/` and `shared/` |
| **Run** | `node services/scripts/.mjs/apply-schemas.mjs` |

### `check-columns.mjs`
**Column inspector** — lists columns of `finance_journal_entries` table.

| Item | Details |
|------|---------|
| **Purpose** | Quick debugging of schema column state |
| **Run** | `node services/scripts/.mjs/check-columns.mjs` |

### `create-launcher-tables.mjs`
**Launcher schema creator** — creates `launcher_quick_links`, `launcher_recent_items`, and `launcher_pinned_actions` tables.

| Item | Details |
|------|---------|
| **Purpose** | Create app launcher persistence tables |
| **Run** | `node services/scripts/.mjs/create-launcher-tables.mjs` |

### `migrate-all.mjs`
**Legacy initial migration** — creates core service tables (enums + tables for notifications, users, leads, opportunities, presales, vendors, quotations, projects, tickets, collab, knowledge).

| Item | Details |
|------|---------|
| **Purpose** | Original one-shot migration for v1 schema |
| **Coverage** | 29 enums, ~25 tables across 7 services |
| **Run** | `node services/scripts/.mjs/migrate-all.mjs` |

### `migrate-finance.mjs`
**Finance schema migration** — creates finance service tables directly via SQL.

| Item | Details |
|------|---------|
| **Purpose** | Bootstrap finance module schema |
| **Tables** | `finance_accounts`, `finance_journal_entries`, `finance_journal_lines`, `finance_fiscal_periods`, `finance_vendor_invoices`, `finance_customer_invoices`, `finance_fixed_assets`, `finance_bank_accounts`, `finance_expense_reports`, `finance_expense_line_items` |
| **Reads** | `.env` file from project root for `DATABASE_URL` |
| **Run** | `node services/scripts/.mjs/migrate-finance.mjs` |

### `regrant.mjs`
**Permission regrant** — grants ALL privileges on ticket/knowledge/compliance tables to their respective service users.

| Item | Details |
|------|---------|
| **Purpose** | Fix missing or revoked table permissions |
| **Users** | `svc_ticket`, `svc_knowledge`, `svc_compliance` |
| **Run** | `node services/scripts/.mjs/regrant.mjs` |

---

## SQL Scripts (`.sql/`)

### `add-workflow-and-team-hierarchy.sql`
**Schema extension** — adds `parent_team_id` to `user_teams` and creates `workflow_definitions` / `workflow_runs` tables.

| Item | Details |
|------|---------|
| **Purpose** | Add team hierarchy support + workflow engine tables |
| **Run** | `psql $DATABASE_URL -f services/scripts/.sql/add-workflow-and-team-hierarchy.sql` |

---

## Execution Order Reference

### Demo Corporation (Standalone)
```bash
node services/scripts/opseron-demo.mjs        # Complete standalone demo
```

### Schema Management
```bash
node services/scripts/.mjs/migrate-all.mjs                    # Initial core migration
node services/scripts/.mjs/migrate-finance.mjs                # Finance tables
node services/scripts/.mjs/apply-all-migrations.mjs           # Apply all service migrations
node services/scripts/.mjs/apply-schema-fixes.mjs             # Fix schema drift
node services/scripts/.mjs/apply-schemas.mjs                  # Full schema reload
```
