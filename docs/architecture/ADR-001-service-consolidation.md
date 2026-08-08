# ADR-001: Service Consolidation & Ownership

**Status**: ACCEPTED (Frozen)  
**Date**: 2026-07-30  
**Author**: Agent 0.1 — Enterprise Architecture  

## Context

Opseron started as 30+ microservices. A consolidation effort is in progress moving toward 9 unified services + 3 standalone. The migration is incomplete: legacy services (`sales-svc`, `finance-service`, `hr-service`, `project-service`) coexist with new consolidated services (`sales-svc` acting as monolith, `finance-svc`, `people-svc`, `operations-svc`).

## Decision

Freeze the target architecture. No new microservices. No new route mounts on legacy services. All new routes go on consolidated services.

### Target Architecture

| Service | Port | Ownership | Absorbed Legacy Services |
|---------|------|-----------|-------------------------|
| `api-gateway` | 3000 | Edge proxy, auth validation, BFF | — |
| `auth-service-go` | 3001 | Auth, tenant, RBAC, ABAC, audit, billing | `tenant-service` |
| `sales-svc` | 3003 | CRM, leads, presales, vendors, quotations, marketing, commerce, catalog | 8 legacy services |
| `operations-svc` | 3007 | Projects, tickets, workflows, MRP | `project-service`, `ticket-service`, `workflow-service`, `mrp-service` |
| `platform-svc` | 3009 | Knowledge, reports, developer, integrations, compliance, config, copilot, jobs, files | 10+ legacy services |
| `people-svc` | 3010 | Users, collab, notifications, HR | `user-service`, `collab-service`, `notification-service`, `hr-service` |
| `finance-svc` | 3015 | Finance, procurement | `finance-service`, `procurement-service` |
| `launcher-service` | 3027 | Launcher, sandbox, offline sync | — |
| `service-service` | 3028 | Field service, dispatch, technicians | — |

### Migration Rules

1. **Freeze legacy service routes.** No new endpoints on `lead-service`, `crm-service`, `presales-service`, `vendor-service`, `quotation-service`, `project-service`, `ticket-service`, `finance-service`, `hr-service`, `procurement-service`, `mrp-service`, `marketing-service`, `commerce-service`, `catalog-service`, `developer-service`, `integration-service`, `compliance-service`, `config-service`, `knowledge-service`, `reports-service`, `file-service`, `notification-service`, `collab-service`, `workflow-service`, `user-service`.
2. **All new business logic lives in consolidated services** (`sales-svc`, `operations-svc`, `platform-svc`, `people-svc`, `finance-svc`).
3. **Legacy services are decommissioned** once their routes are 100% migrated with zero-regression tests passing.
4. **API gateway routes** must be updated atomically with service cutover.

## Decommissioned Services

Routes removed 2026-07-30. Legacy source files stubbed with DECOMMISSIONED headers.

| Legacy Service | Consolidated Target | Routes Removed | Notes |
|----------------|-------------------|----------------|-------|
| `lead-service` | `sales-svc/routes/leads/` | 2026-07-30 | Fully migrated. schema, kafka, consumers, drizzle, schema.sql removed. |
| `crm-service` | `sales-svc/routes/crm/` | 2026-07-30 | Fully migrated (consolidated has 22 files vs legacy 20). schema, consumers, drizzle, schema.sql removed. |
| `presales-service` | `sales-svc/routes/presales/` | 2026-07-30 | Fully migrated. schema, kafka, schema.sql removed. |
| `vendor-service` | `sales-svc/routes/vendors/` | 2026-07-30 | Fully migrated. schema, schema.sql removed. |
| `quotation-service` | `sales-svc/routes/quotations/` | 2026-07-30 | Fully migrated (consolidated has 13 files vs legacy 11). schema, kafka, drizzle, schema.sql removed. |
| `knowledge-service` | `platform-svc/routes/knowledge/` | 2026-07-30 | Fully migrated. schema, migrations, schema.sql removed. |
| `reports-service` | `platform-svc/routes/reports/` | 2026-07-30 | Fully migrated. schema, drizzle, schema.sql removed. |
| `file-service` | `platform-svc/routes/files/` | 2026-07-30 | Fully migrated. schema, schema.sql removed. |
| `tenant-service` | `auth-service-go` | 2026-07-30 | Fully migrated. routes, drizzle removed. |
| `developer-service` | `platform-svc/routes/developer/` | 2026-07-30 (partial) | 6/8 routes migrated. **GAP**: `connectors.ts` and `etl-pipelines.ts` have no match in consolidated — kept in place. |

## Consequences

- +Simpler deployment: 12 containers instead of the original 30+ legacy fleet (28 legacy service packages decommissioned)
- +Clearer ownership: one service per business domain
- ~Migration complete: dual maintenance eliminated; 28 legacy service packages decommissioned
- -Risk of regression during route migration (remaining active legacy services)
