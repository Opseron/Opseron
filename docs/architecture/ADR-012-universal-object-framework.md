# ADR-012: Universal Object Framework

**Status**: PROPOSED  
**Date**: 2026-07-30  
**Author**: Agent 3.1 — Universal Object Framework  

## Context

Currently, business objects in Opseron behave inconsistently across modules:

| Feature | Lead | Account | Ticket | Employee | Invoice |
|---------|------|---------|--------|----------|---------|
| Timeline | ✅ | ❌ | ❌ | ❌ | ❌ |
| Comments | ✅ | ❌ | ✅ | ❌ | ❌ |
| Attachments | ✅ | ❌ | ✅ | ❌ | ✅ |
| Activities | ✅ | ✅ | ❌ | ❌ | ❌ |
| Tasks | ❌ | ❌ | ❌ | ❌ | ❌ |
| Followers | ❌ | ❌ | ✅ | ❌ | ❌ |
| Audit | ❌ | ❌ | ❌ | ❌ | ✅ |
| Relationships | ✅ | ✅ | ✅ | ❌ | ❌ |
| AI Insights | ✅ | ❌ | ❌ | ❌ | ❌ |

The `objectTypeBridge.ts` and `ObjectTypeRegistry` exist but are not universally adopted. Each module implements its own detail page, list page, and form independently.

## Decisions

### 1. Universal Object Contract

**Decision**: Every business object MUST implement the following interface:

```typescript
interface BusinessObject {
  // Identity (required)
  id: string;
  objectType: string;           // "account", "opportunity", "invoice"
  tenantId: string;
  
  // Lifecycle (required)
  status: string;               // Workflow state
  statusCategory: 'active' | 'inactive' | 'closed' | 'draft';
  
  // Ownership (required)
  ownerId: string;
  createdById: string;
  updatedById: string;
  
  // Temporal (required)
  createdAt: Timestamp;
  updatedAt: Timestamp;
  
  // Branch context (required for branch-scoped objects)
  branchId?: string;
  
  // Standard fields (optional per object type)
  name?: string;                // Display name
  description?: string;
  parentId?: string;            // Hierarchical parent
  parentType?: string;          // Parent object type
}
```

**Implementation**: Base columns on all new tables:
```sql
-- Every business object table MUST include:
id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
tenant_id UUID NOT NULL REFERENCES auth_tenants(id),
status VARCHAR(50) NOT NULL DEFAULT 'active',
owner_id UUID REFERENCES auth_users(id),
created_by_id UUID NOT NULL REFERENCES auth_users(id),
updated_by_id UUID NOT NULL REFERENCES auth_users(id),
created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
branch_id UUID REFERENCES auth_tenant_branches(id)
```

### 2. Standard Object Capabilities

**Decision**: Every object type can opt into these capabilities:

| Capability | Enabled By | DB Table(s) | Frontend Component |
|-----------|-----------|-------------|-------------------|
| Timeline | `capability:timeline` | `object_timeline_events` | `ActivityTimeline` |
| Comments | `capability:comments` | `object_comments` | Comments tab |
| Attachments | `capability:attachments` | `files_attachments` | Files tab (existing) |
| Activities | `capability:activities` | `crm_activities` | Activities tab |
| Tasks | `capability:tasks` | `object_tasks` | Tasks tab |
| Followers | `capability:followers` | `object_followers` | Follow button |
| Audit | `capability:audit` | `platform.audit` (Kafka) | Audit tab (ADR-008) |
| Relationships | `capability:relationships` | `object_relationships` | RelationshipPanel |
| AI Insights | `capability:ai` | `copilot-service` | AI Insights tab |
| Saved Views | `capability:saved-views` | `object_saved_views` | SavedViews component |
| Favorites | `capability:favorites` | `auth_user_favorites` | Favorite toggle |
| Tags | `capability:tags` | `object_tags` | Tags input |
| Custom Fields | `capability:custom-fields` | `custom_field_values` | Dynamic form fields |

### 3. Object Type Registration

**Decision**: All object types MUST be registered via `objectTypeBridge.ts`.

```typescript
// In each module's entry point:
import { registerObjectType } from '@shared/lib/objectTypeBridge';

registerObjectType({
  type: 'opportunity',
  label: 'Opportunity',
  pluralLabel: 'Opportunities',
  icon: 'TrendingUp',
  capabilities: ['timeline', 'comments', 'attachments', 'activities', 'tasks', 
                 'followers', 'audit', 'relationships', 'ai', 'saved-views', 
                 'favorites', 'tags', 'custom-fields'],
  routes: {
    list: '/leads/opportunities',
    detail: '/leads/opportunities/:id',
    create: '/leads/opportunities/new',
  },
  lifecycleStates: [
    { status: 'prospecting', category: 'active', label: 'Prospecting' },
    { status: 'qualification', category: 'active', label: 'Qualification' },
    { status: 'proposal', category: 'active', label: 'Proposal' },
    { status: 'negotiation', category: 'active', label: 'Negotiation' },
    { status: 'closed_won', category: 'closed', label: 'Closed Won' },
    { status: 'closed_lost', category: 'closed', label: 'Closed Lost' },
  ],
  defaultColumns: ['name', 'status', 'owner', 'amount', 'close_date'],
});
```

### 4. Generic Object Detail Page

**Decision**: Replace per-module detail pages with a single `ObjectWorkspace` component that renders based on object type configuration.

```
ObjectWorkspace
  ├── ObjectHeader (identity, lifecycle, actions, context)
  ├── CapabilityTabs (dynamically rendered from registered capabilities)
  │   ├── Details (field renderer from config)
  │   ├── Timeline (if enabled)
  │   ├── Comments (if enabled)
  │   ├── Attachments (if enabled)
  │   ├── Activities (if enabled)
  │   ├── Tasks (if enabled)
  │   ├── Relationships (if enabled)
  │   ├── AI Insights (if enabled)
  │   └── Audit (if enabled)
  └── QuickActions (contextual actions based on lifecycle state)
```

**Migration strategy**:
1. Build `ObjectWorkspace` with `RecordDetailShell` as the base (exists)
2. One module at a time: convert custom detail page → ObjectWorkspace configuration
3. Start with leads/opportunities (most mature), then tickets, then CRM accounts
4. Module retains ability to add custom tabs via `TabRegistryContext`

### 5. Generic List Page

**Decision**: Standardize on `DataGrid` + `ListPageLayout` for all list pages.

```typescript
// Module configures:
const listConfig = {
  objectType: 'opportunity',
  columns: [
    { field: 'name', label: 'Name', sortable: true, filterable: true },
    { field: 'status', label: 'Status', sortable: true, filterable: true },
    { field: 'amount', label: 'Amount', sortable: true, render: CurrencyRenderer },
    { field: 'owner', label: 'Owner', sortable: true, render: UserRenderer },
    { field: 'closeDate', label: 'Close Date', sortable: true },
  ],
  filters: [
    { field: 'status', type: 'select', options: lifecycleStates },
    { field: 'owner', type: 'user-picker' },
    { field: 'amount', type: 'range' },
    { field: 'createdAt', type: 'date-range' },
  ],
  bulkActions: ['delete', 'export', 'assign'],
  rowActions: ['edit', 'convert', 'delete'],
  defaultSort: { field: 'createdAt', direction: 'desc' },
};
```

### 6. Migration Sequence

**Decision**: Phase migration by module, prioritizing the most-used objects.

| Phase | Objects | Timeline | Effort |
|-------|---------|----------|--------|
| 1 | Lead, Opportunity, Account, Contact | 2 weeks | High reuse |
| 2 | Ticket, Project, Employee | 2 weeks | Medium |
| 3 | Invoice, Purchase Order, Quotation | 2 weeks | Medium |
| 4 | All remaining objects | 3 weeks | Low (mostly config) |

## Consequences

- +Consistent UX across all modules — users learn once, use everywhere
- +New objects are configuration, not code — reduces time to add new entity types
- +Capabilities are opt-in — modules can adopt at their own pace
- -Requires migration of existing detail/list pages to the new framework
- -`ObjectWorkspace` must be flexible enough to handle edge cases per object type
- -Generic components may be less performant than hand-optimized pages (mitigated by virtualization and memoization)
