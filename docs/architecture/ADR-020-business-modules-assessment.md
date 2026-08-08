# ADR-020: Business Modules Assessment

**Status**: PROPOSED  
**Date**: 2026-07-30  
**Author**: Agent 5 — Business Modules  

## Context

Phase 5 evaluates each business domain against the foundational work done in Phases 0-4. The platform is now frozen, secured, tenant-isolated, standardized, and observable. Business modules can be completed on this solid foundation.

## Mission 5A — CRM Assessment

### Lead Lifecycle

| Question | Answer |
|----------|--------|
| Can Sales finish their job without Excel? | ⚠️ **Almost.** Lead import/export works. Pipeline kanban works. But forecast rollup needs branch-aware filtering, and territory-based assignment is hardcoded (should be workflow-driven). |
| Can Presales collaborate? | ✅ **Yes.** Presales engagements linked to leads. Cross-module activities logged. |
| Can Support inherit context? | ⚠️ **Partial.** Tickets can link to accounts, but context from lead→opportunity→quote→ticket is lost. Relationship Engine (Phase 3.2) will fix this. |
| Can Finance continue automatically? | ⚠️ **Partial.** Lead→opportunity→quote→invoice flow exists but requires manual handoffs. Workflow Engine (Phase 3.3) should automate this. |

**Gaps to Close (Priority 1)**:
1. Branch-aware pipeline funnel (need ADR-010 branch hierarchy)
2. Automated lead-to-opportunity conversion workflow (use ADR-014 workflow engine)
3. Territory-based lead assignment as workflow, not hardcoded logic
4. Cross-object timeline showing lead→opportunity→quote→invoice history

### Customer 360

| Question | Answer |
|----------|--------|
| Can a user see every interaction with a customer? | ⚠️ **Partial.** Notes, activities, and tickets exist but in separate tabs. No unified timeline. |
| Can a user see all relationships? | ⚠️ **Partial.** RelationshipPanel shows direct relationships. Graph (Phase 3.2) will show full context. |
| Can AI recommend next actions? | ✅ **Yes.** AI insights tab works with copilot-service. |

**Gaps to Close**:
1. Unified Customer 360 timeline (universal object capability `timeline` from ADR-012)
2. Full relationship graph on account detail (ADR-013)
3. AI-powered next-best-action for customer retention

## Mission 5B — ERP Assessment

### Finance

| Question | Answer |
|----------|--------|
| Can finance trust the numbers? | ⚠️ **Partial.** Double-entry accounting is implemented (GL, AP/AR). But audit trail is not connected to the centralized audit system (ADR-008). No automated reconciliation with bank feeds. |
| Can procurement finish end-to-end? | ⚠️ **Partial.** Purchase requests → RFQ → PO → goods receipt → invoice matching exists. But 3-way matching is partially implemented. No automated reorder triggers. |

**Gaps to Close (Priority 2)**:
1. Connect finance audit log to centralized audit system (ADR-008)
2. Automated bank reconciliation (Stripe + bank statement import)
3. Workflow-driven dunning/collections (ADR-014)
4. Automated reorder points via inventory threshold workflows
5. 3-way match completion (PO → Receipt → Invoice)

### Procurement & Inventory

| Question | Answer |
|----------|--------|
| Can inventory update automatically? | ⚠️ **Partial.** Inventory adjustments work via API. But real-time updates from MRP/movement are async with potential lag. No real-time stock dashboard. |

**Gaps to Close**:
1. Real-time inventory dashboard with WebSocket/SSE updates
2. Automated replenishment workflows (when stock < threshold → create PO)
3. Lot/serial number traceability (compliance requirement)
4. Warehouse bin location management

## Mission 5C — HRM Assessment

| Question | Answer |
|----------|--------|
| Can HR onboard an employee without emails? | ⚠️ **Partial.** Employee creation works. But notifications to IT, facilities, and payroll are not automated. |
| Can IT be notified automatically? | ❌ **No.** IT account provisioning is manual. Should be workflow-triggered (employee.created → create user → assign roles → notify IT). |
| Can RBAC update automatically? | ❌ **No.** Role changes are manual. Employee termination should auto-deactivate user. New hire in manager role should auto-assign permissions. |

**Gaps to Close (Priority 3)**:
1. Employee onboarding workflow (trigger: `employee.created`)
2. Employee offboarding workflow (trigger: `employee.terminated`) — auto-deactivate user, reassign tasks, notify IT
3. Role auto-assignment based on job title/department
4. Payroll integration with finance (employee → payroll → GL journal entry)
5. Org chart visualization (branch hierarchy from ADR-010)

## Mission 5D — MRP Assessment

| Question | Answer |
|----------|--------|
| Can production run from sales order to shipment without manual handoffs? | ❌ **No.** Sales order → MRP → work order → quality → shipment flow has manual steps at every transition. |

**Gaps to Close (Priority 3)**:
1. Workflow: Sales order → Demand forecast → MRP run → Work order creation (ADR-014)
2. Workflow: Work order completion → Quality inspection → Inventory receipt
3. BOM versioning and engineering change management
4. Capacity planning integration with project resource management
5. Shop floor data collection (mobile interface for technicians)

## Mission 5E — BI Assessment

| Question | Answer |
|----------|--------|
| Can a CEO answer "What happened this week?" in under a minute? | ❌ **No.** Reports exist but are module-specific. No cross-modality BI. No natural language query. No automated weekly digest. |

**Gaps to Close (Priority 2)**:
1. Cross-module dashboard (one view across CRM + Finance + Operations + HR)
2. Natural language BI: "What were our top 5 deals this quarter?" → AI-generated report
3. Scheduled email digests (daily/weekly/monthly)
4. Custom report builder with drag-and-drop
5. KPI alerts (when metric drops below threshold → notify)
6. Embedded analytics in every object detail page

## Implementation Priority

| Domain | Priority | Rationale | Depends On |
|--------|----------|-----------|------------|
| CRM Lead→Quote→Invoice flow | P0 | Core revenue cycle | ADR-012, ADR-013, ADR-014 |
| Customer 360 + Timeline | P0 | Reduces churn, increases upsell | ADR-012 |
| Finance Audit + Dunning | P1 | Regulatory + cash flow | ADR-008, ADR-014 |
| Procurement 3-way match | P1 | Cost control | ADR-014 |
| BI Cross-Module Dashboard | P1 | Executive visibility | ADR-012 |
| HR Onboarding Workflow | P2 | Employee experience | ADR-014 |
| MRP Sales-to-Shipment | P2 | Manufacturing efficiency | ADR-014 |
| Inventory Real-Time | P2 | Operational accuracy | ADR-014 |
| HR Offboarding + RBAC | P3 | Security + compliance | ADR-007, ADR-014 |
| MRP BOM + Capacity | P3 | Production planning | ADR-014 |

## Summary

The platform foundation (Phases 0-4) is sufficient to complete all business modules. CRM is the most mature domain (80% complete). MRP and BI are the least mature (40% complete). The Workflow Engine (ADR-014) is the single highest-leverage investment for Phase 5 — it directly enables automating the handoffs that currently require manual effort across all domains.
