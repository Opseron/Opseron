# Master Data Governance

> Status: **Active** (P2.8 / R27-R30 — established Phase 2, detailed data dictionary for all 280+ tables is Phase 3)
> Applies to: Opseron platform — all services and all tenants.

## 1. Purpose

Define the system of record for every master-data entity, the ownership model, data-classification rules, and the data-quality rules the platform enforces. This document is the authoritative reference for "where does X live" and "who may create/change X".

## 2. Master Data Catalog (System of Record)

| Master entity | System of record | Table | Natural unique key | Lifecycle | Classification |
|---|---|---|---|---|---|
| Tenant | auth-service-go | `auth_tenants` | `tenant_code` (unique) | active / suspended | Restricted |
| Branch | auth-service-go | `tenant_branches` | `(tenant_id, code)` | active / inactive | Restricted |
| User | people-svc / auth-service-go | `auth_users` | `(tenant_id, email)` | active / suspended / deleted | PII |
| Team | people-svc | `user_teams` | `(tenant_id, name)` | active / inactive | Internal |
| Lead | sales-svc | `leads` | `(tenant_id, contact_email)` partial unique | lifecycle status enum + recycle bin | PII |
| Contact | sales-svc | `crm_contacts` | `(tenant_id, LOWER(email))` partial unique | `is_deleted` soft delete | PII |
| Account | sales-svc | `crm_accounts` | `(tenant_id, LOWER(company_name))` unique | lifecycle status enum | Internal |
| Opportunity | sales-svc | `opportunities` | `(tenant_id, lead_id)` | lifecycle status enum + recycle bin | Internal |
| Quotation | sales-svc | `quotations` | `quote_number` (unique) | draft → sent → won/lost; delete restricted to draft/rejected | Internal |
| Vendor | sales-svc | `vendors` | `(tenant_id, name)` — unique `vendors_tenant_name_uniq` (migration 007) | active / inactive | Internal |
| Product / SKU | sales-svc | `catalog_skus` | `(tenant_id, sku_code)` unique | `is_active` toggle | Internal |
| Price list / tier | sales-svc | `catalog_pricing_history` | `(sku_id, effective_date)` | versioned history | Internal |
| Employee | people-svc / hr-service | `hr_employees` | `(tenant_id, employee_number)` partial unique | active / terminated (`terminated_at` + `hr_lifecycle_events`) | PII |
| Project | project-service | `projects` | `(tenant_id, code)` | status enum + recycle bin | Internal |
| Ticket | ticket-service | `tickets` | `ticket_number` (unique) | status enum + recycle bin | PII |
| Knowledge article | platform-svc | `knowledge_articles` | `(tenant_id, slug)` | draft → published → archived; versioned (`knowledge_article_versions`) | Internal |
| File / document | platform-svc | `files_documents` | `(tenant_id, id)` | versioned (`files_document_versions`) | Varies (see §4) |
| Compliance record | compliance-service | `compliance_*` | `(tenant_id, id)` | append-only audit log | Restricted |

## 3. Ownership & Stewardship

- **One service owns each master entity** (see catalog). No other service may write to the owning table directly; cross-service data access is via API or Kafka events.
- `created_by_id` / `updated_at` are tracked on all master tables; mutations emit audit events (`auth_audit_logs`, tamper-evident with Merkle verification) through `emitAuditEvent` (`services/shared/createService.ts`).
- Tenant admins own tenant-level data; platform admins own cross-tenant configuration (tenant provisioning, feature flags, module roles).
- Master-data schema changes are made in `lib/db/src/schema/*.ts` (canonical) and mirrored to `docker/postgres/init.sql` bootstrap DDL (see §6).

## 4. Data Classification

| Label | Definition | Handling |
|---|---|---|
| PII | Personal data (names, emails, phones, compensation, IDs) | Tenant-isolated via manual filtering (`tenant_id` columns in every service query) + gateway enforcement; no RLS (enterprise freeze; ARB decision pending — see ADR-011); erasure support via compliance-service DSAR flow |
| Internal | Business data not public | Tenant-isolated; role-scoped access |
| Restricted | Tenant + platform compliance data | Tenant-isolated; append-only audit; field-security permissions (`migrations/005_field_security.sql`) |

## 5. Data Quality Rules (Enforced)

### 5.1 Uniqueness (DB-enforced in `docker/postgres/init.sql`)
- `auth_users(tenant_id, email)` — :152
- `leads_tenant_email_uniq` — partial `(tenant_id, contact_email)` where not null
- `crm_accounts_tenant_company_uniq` — `(tenant_id, LOWER(company_name))`
- `crm_contacts_tenant_email_uniq` — partial `(tenant_id, LOWER(email))`
- `hr_employees_tenant_number_uniq` — partial `(tenant_id, employee_number)`
- `vendors_tenant_name_uniq` — `(tenant_id, name)` (migration 007; duplicates deduped before enforcement)
- `commerce_orders_tenant_order_number_uniq` — `(tenant_id, order_number)` (migration 007)
- `finance_customer_invoices_tenant_invoice_number_uniq` / `finance_vendor_invoices_tenant_invoice_number_uniq` — `(tenant_id, invoice_number)` (migration 007)
- `finance_purchase_orders_tenant_po_number_uniq` — `(tenant_id, po_number)` (migration 007)
- `finance_journal_entries_tenant_entry_number_uniq` — `(tenant_id, entry_number)` (migration 007)
- `catalog_skus(tenant_id, sku_code)`, `finance_accounts(tenant_id, code)`, `config_custom_fields(tenant_id, entity_type, field_name)`, `config_custom_field_values(custom_field_id, entity_id)`, relationship pair uniqueness (`object_relationships`), ticket/quote/order number uniqueness
- Kafka idempotency: `kafka_processed_events(event_id, consumer_id)` + `ON CONFLICT DO NOTHING`

### 5.2 Domain constraints (DB-enforced)
- `leads_score_check` (`lead_score >= 0`), `leads_value_check` (`estimated_value >= 0`), `opportunities_probability_check` (`close_probability BETWEEN 0 AND 100`), vendor evaluation score range 1–5, `auth_tenants_tier_check`
- All `created_at`/`updated_at` are `TIMESTAMPTZ`; PKs are UUIDs

### 5.3 Input validation (app-enforced)
- All write endpoints validate bodies with zod; validation is enforced service-wide (project-service, copilot-service, ticket-service, sales-svc, config-service sweep completed P2.11)
- Custom field values are type-checked and `entityType` must match the field definition (422 on mismatch)
- Import pipeline validates schema/type/duplicates during dry-run and enforces `maxErrors` during execution

### 5.4 Deletion lifecycle
- Soft delete preferred; hard deletes snapshot into `recycle_bin` (30-day retention, restorable via `POST /api/lifecycle/recycle-bin/restore`)
- Custom objects, leads, opportunities, tickets, projects, quotations snapshot before delete
- `compliance_audit_log` is append-only (DB trigger blocks UPDATE/DELETE)

## 6. Change Process & Drift Control

1. Change the canonical drizzle definition in `lib/db/src/schema/` (or add a new file + export in `index.ts`).
2. Mirror the DDL into `docker/postgres/init.sql` (fresh-DB bootstrap; migrations folder is NOT auto-applied by compose). Freeze-era delta changes go into `docker/postgres/migrations/` and are applied with `node scripts/apply-db-migrations.mjs` (see `docker/postgres/migrations/README.md`; schema_migrations ledger + SHA-256 checksums).
3. Regenerate API clients from `lib/api-spec/openapi.yaml` (`pnpm --filter @workspace/api-spec run codegen`) — the CI drift check fails if generated output is stale.
4. Run the CI enterprise checks (token usage, shared build, codegen drift, frontend typecheck) before merge.
5. Document user-visible entities in this catalog (§2) and note classification (§4).

## 7. Related References

- `docs/architecture/ADR-009-tenant-isolation-architecture.md`, `ADR-010-branch-hierarchy.md`, `ADR-011-data-isolation-automatic.md`
- `docker/postgres/migrations/001_rls_tenant_isolation.sql`, `005_field_security.sql`
- `services/shared/src/db/Repository.ts` (standardized CRUD + audit + recycle-bin hooks)
- `services/shared/src/lifecycle/RecycleBinService.ts`
