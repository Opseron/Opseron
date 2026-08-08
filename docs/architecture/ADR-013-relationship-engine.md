# ADR-013: Relationship Engine

**Status**: PROPOSED  
**Date**: 2026-07-30  
**Author**: Agent 3.2 — Relationship Engine  

## Context

The `relationshipBridge.ts` and `RelationshipRegistryContext` exist. `RelationshipPanel` and `RelationshipGraph` (SVG) components are built. 18 relationship types are registered across modules. However:

- Relationships are not navigable across module boundaries without custom code
- There is no API endpoint to fetch the full relationship graph for an entity
- Relationship types are registered in frontend only — no backend relationship store
- No relationship CRUD API exists (`/api/relationships` is referenced but may not be fully implemented)
- The navigation path "Lead → Opportunity → Quote → Invoice → Payment → Support → Renewal" loses context at each step

## Decisions

### 1. Centralized Relationship Store

**Decision**: Create a backend relationship store service within `platform-svc`.

```typescript
interface Relationship {
  id: UUID;
  tenantId: UUID;
  sourceType: string;           // "lead"
  sourceId: UUID;               // lead UUID
  targetType: string;           // "opportunity"
  targetId: UUID;               // opportunity UUID
  relationshipType: string;     // "converted_to"
  label: string;                // "Converted To"
  direction: 'directed' | 'bidirectional';
  metadata: Record<string, unknown>;  // conversion date, user, etc.
  createdById: UUID;
  createdAt: Timestamp;
  // Indexes: (sourceType, sourceId), (targetType, targetId), (tenantId, sourceType, targetType)
}
```

**API Endpoints** (`/api/relationships`):

| Method | Route | Purpose |
|--------|-------|---------|
| GET | `/relationships/:type/:id` | Get all relationships for an entity |
| GET | `/relationships/:type/:id/graph` | Get full graph (directed, depth=1, expandable) |
| GET | `/relationships/:type/:id/path?targetType=invoice` | Find path between two entities |
| POST | `/relationships` | Create relationship |
| DELETE | `/relationships/:id` | Remove relationship |
| POST | `/relationships/bulk` | Batch create (for migration) |

### 2. Business Graph Navigation

**Decision**: Enable full graph traversal across object types.

```
Lead ──converted_to──► Opportunity ──won_as──► Quote ──invoiced_as──► Invoice
                                                                        │
                                                                   received_payment
                                                                        │
                                                                        ▼
                                                                     Payment
                                                                        │
                                                              triggers_support
                                                                        │
                                                                        ▼
                                                                     Ticket
                                                                        │
                                                              leads_to_renewal
                                                                        │
                                                                        ▼
                                                                   Renewal Quote
```

**Implementation**: The graph API returns:

```json
{
  "nodes": [
    { "id": "lead-123", "type": "lead", "label": "Acme Corp Lead", "status": "converted" },
    { "id": "opp-456", "type": "opportunity", "label": "Acme Corp - Q3 Deal", "status": "closed_won" },
    { "id": "quote-789", "type": "quotation", "label": "Q-0042", "status": "accepted" },
    { "id": "inv-012", "type": "invoice", "label": "INV-2026-0042", "status": "paid" }
  ],
  "edges": [
    { "source": "lead-123", "target": "opp-456", "type": "converted_to", "label": "Converted" },
    { "source": "opp-456", "target": "quote-789", "type": "won_as", "label": "Won As" },
    { "source": "quote-789", "target": "inv-012", "type": "invoiced_as", "label": "Invoiced As" }
  ],
  "contextPath": [ "lead-123", "opp-456", "quote-789", "inv-012" ]
}
```

### 3. Relationship Lifecycle Hooks

**Decision**: Relationships can trigger actions when created or updated.

```typescript
// Registered via relationshipBridge
registerRelationshipLifecycle('lead.converted_to.opportunity', {
  onCreate: async (relationship, context) => {
    // Auto-create opportunity from lead data
    await createOpportunity(relationship.targetId, mapLeadFields(relationship.sourceId));
    // Notify owner
    await notify(relationship.createdById, 'Lead converted to opportunity');
    // Publish event
    await publish('lead.converted', { leadId: relationship.sourceId, oppId: relationship.targetId });
  },
});
```

### 4. Cross-Module Navigation

**Decision**: Users can navigate from any object to any related object without losing context.

```typescript
// CrossModuleLink component (exists — enhance)
<CrossModuleLink
  objectType="opportunity"
  objectId="opp-456"
  label="View in Sales"
  module="leads"
/>
```

**Context preservation**:
- Navigate from Invoice detail → click "Originating Opportunity" → opens Opportunity detail in Lead module
- The invoice context is preserved in a "back" stack
- Breadcrumb shows: `Opportunities > Acme Corp Q3 > Invoice INV-0042`
- When returning from Opportunity to Invoice, scroll position is preserved

### 5. Relationship Propagation

**Decision**: Relationships can be propagated through the graph.

```
If:  Lead A is_related_to Contact B
AND: Lead A converted_to Opportunity C
THEN: Opportunity C is_related_to Contact B (auto-propagated)
```

**Propagation rules**:
- `is_related_to` relationships propagate through `converted_to`, `won_as`, `invoiced_as` chains
- Propagation depth: 1 level (direct only — no transitive propagation to avoid explosions)
- Propagation is async (Kafka event → relationship consumer)
- Propagation can be opted out via relationship type config

### 6. Relationship Graph Component Enhancement

**Decision**: Enhance the existing `RelationshipGraph` (SVG, 0 deps) with:

- **Expandable nodes**: Click "+" to expand a node's connections (lazy-load)
- **Pathfinding**: "How is this connected to X?" — highlights the shortest path
- **Filtering**: Filter by relationship type, direction, or object type
- **Export**: Export graph as SVG or PNG
- **Interaction**: Click node → navigate to object detail; hover → preview card

### 7. Seed Relationships for Existing Data

**Decision**: Backfill relationships for existing data that has implicit connections.

```sql
-- Convert existing foreign key relationships to graph relationships
INSERT INTO object_relationships (tenant_id, source_type, source_id, target_type, target_id, type, created_by_id)
SELECT 
  l.tenant_id,
  'lead', l.id,
  'opportunity', o.id,
  'converted_to',
  l.updated_by_id
FROM leads l
JOIN opportunities o ON o.lead_id = l.id;
```

**Priority order**:
1. Lead → Opportunity (via `leads` → `opportunities.lead_id`)
2. Quote → Invoice (via `quotations` → `finance_invoices.quote_id`)
3. Ticket → Account (via `tickets.crm_account_id`)
4. Project → Opportunity (via `projects.opportunity_id`)
5. HR → User (via `employees.user_id`)

## Consequences

- +Unified relationship API enables cross-module graph navigation
- +Context preservation keeps users oriented across module boundaries
- +Relationship lifecycle hooks enable automation (e.g., auto-create on conversion)
- -Graph queries on large datasets could be slow (mitigated by depth limits, caching, pagination)
- -Relationship propagation could create unexpected connections (mitigated by single-level propagation)
- -Seeding existing relationships requires careful migration to avoid duplicates
