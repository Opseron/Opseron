# ADR-002: Entity Ownership

**Status**: ACCEPTED (Frozen)  
**Date**: 2026-07-30  
**Author**: Agent 0.1 — Enterprise Architecture  

## Context

Multiple services previously managed overlapping entities. `lead-service` and `crm-service` both had lead/opportunity endpoints. `finance-service` and `commerce-service` both had invoices. `hr-service` and `people-svc` both managed employees. This caused inconsistent data, split ownership, and unclear source of truth.

## Decision

Every business entity has exactly one **source-of-truth service**. Other services may only read via API calls or consume events.

### Entity Ownership Table

| Entity | Source of Truth | Service Owner | Read Via |
|--------|----------------|---------------|----------|
| Tenant | `auth_tenants` | `auth-service-go` | API / Event |
| User | `auth_users` | `auth-service-go` | API |
| User Profile | `user_profiles` | `people-svc` | API |
| User Preferences | `user_preferences` | `people-svc` | API |
| Branch | `auth_tenant_branches` | `auth-service-go` | API / Event |
| Role | `auth_role_module_scope` | `auth-service-go` | API |
| Permission Policy | `auth_permission_policies` | `auth-service-go` | API |
| ABAC Policy | `auth_abac_policies` | `auth-service-go` | API |
| Audit Log | `auth_audit_logs` | `auth-service-go` | API |
| Subscription / Billing | Stripe + local | `auth-service-go` | API |
| **Lead** | `leads` | **sales-svc** | API / Event |
| **Opportunity** | `opportunities` | **sales-svc** | API / Event |
| CRM Account | `crm_accounts` | **sales-svc** | API / Event |
| CRM Contact | `crm_contacts` | **sales-svc** | API / Event |
| CRM Activity | `crm_activities` | **sales-svc** | API |
| CRM Territory | `crm_territories` | **sales-svc** | API |
| Campaign | `campaigns` | **sales-svc** | API |
| Presales Request | `presales_requests` | **sales-svc** | API |
| Vendor | `vendors` | **sales-svc** | API |
| Quotation | `quotations` | **sales-svc** | API / Event |
| Product / SKU | `catalog_products` | **sales-svc** | API |
| Order | `commerce_orders` | **sales-svc** | API |
| Subscription | `commerce_subscriptions` | **sales-svc** | API |
| **Project** | `projects` | **operations-svc** | API / Event |
| Project Task | `project_tasks` | **operations-svc** | API |
| Project Milestone | `project_milestones` | **operations-svc** | API |
| **Ticket** | `tickets` | **operations-svc** | API / Event |
| Ticket SLA Policy | `ticket_sla_policies` | **operations-svc** | API |
| Workflow | `workflows` | **operations-svc** | API / Event |
| BOM | `mrp_boms` | **operations-svc** | API |
| Work Order | `mrp_work_orders` | **operations-svc** | API / Event |
| Quality Inspection | `mrp_quality_inspections` | **operations-svc** | API |
| **Knowledge Article** | `knowledge_articles` | **platform-svc** | API |
| Report | `reports` | **platform-svc** | API |
| Custom Field Def | `custom_fields` | **platform-svc** | API |
| Approval Workflow | `approval_workflows` | **platform-svc** | API |
| API Key | `developer_api_keys` | **platform-svc** | API |
| Webhook | `developer_webhooks` | **platform-svc** | API / Event |
| Integration Config | `integrations` | **platform-svc** | API |
| Compliance Record | `compliance` | **platform-svc** | API |
| File / Attachment | `files` | **platform-svc** | API |
| Job | `jobs` | **platform-svc** | API |
| AI Chat Session | `copilot_sessions` | **platform-svc** | API |
| **Employee** | `employees` | **people-svc** | API / Event |
| Contract | `hr_contracts` | **people-svc** | API |
| Payroll | `payroll` | **people-svc** | API |
| Time Entry | `time_entries` | **people-svc** | API |
| Team | `user_teams` | **people-svc** | API |
| Collaboration Thread | `collab_threads` | **people-svc** | API |
| Notification | `notifications` | **people-svc** | API / Event |
| **Invoice** | `finance_invoices` | **finance-svc** | API / Event |
| GL Account | `finance_accounts` | **finance-svc** | API |
| Journal Entry | `journal_entries` | **finance-svc** | API |
| Fixed Asset | `fixed_assets` | **finance-svc** | API |
| Purchase Order | `procurement_orders` | **finance-svc** | API / Event |
| Inventory | `inventory` | **finance-svc** | API / Event |
| Supplier | `suppliers` | **finance-svc** | API |
| Launcher Config | `launcher_config` | `launcher-service` | API |
| Field Service Order | `service_orders` | `service-service` | API |

### Overlap Resolution Rules

1. If two services write the same entity type, the **legacy** service must be decommissioned and all writes routed to the **source-of-truth** service.
2. Services that need read access to another service's entities must use:
   - **Synchronous**: API call through the gateway (preferred for UI-facing reads)
   - **Asynchronous**: Kafka event consumption (preferred for workflow triggers and cache updates)
3. No service may directly query another service's database tables. All cross-service reads go through the owning service's API.
4. Entity schema changes must be coordinated through the owning service's migration process.

## Consequences

- +Clear ownership eliminates data inconsistency
- +Decomissionable legacy services
- -Services must coordinate on event schemas for cross-service reads
- -Migration requires: legacy routes → consolidated service routes → API gateway updates → decommission
