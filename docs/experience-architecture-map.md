# Opseron Experience Architecture Map

> **Artifact**: Principal Enterprise Experience Architecture  
> **Scope**: Runtime Shell → Workspace Engine → Object Model → Relationship System → AI Interaction → Command System → Universal Search → Permission UI → Data Grid → Design Tokens  
> **Status**: Architecture specification — ready for implementation sequencing

---

## 1. Shell Runtime Model

### 1.1 Identity

The Shell is the permanent runtime context. It never unmounts. It is the only owner of cross-cutting concerns. Modules are guests within the shell — they mount, render, and unmount without ever owning infrastructure.

### 1.2 Ownership Map

| Concern | Owner | Pattern | Current Status |
|---------|-------|---------|----------------|
| Authentication lifecycle | Shell | `AuthContext` — login, refresh, logout, lock | Implemented |
| Theme computation | Shell | `ThemeContext` — theme × density × accent → CSS vars | Implemented |
| Navigation graph | Shell | `NavRegistryContext` + `ModuleNavContext` | Implemented |
| Module lifecycle | Shell | `React.lazy()` + route matching | Implemented |
| Command bus | Shell | `CommandPalette` (Ctrl+K) | Implemented |
| Notification hub | Shell | Sonner toast + bell icon | Implemented |
| AI conduit | Shell | `CopilotPanel` toggle + context injection | Implemented |
| Global search | Shell | `GlobalSearch` in TopBar | Implemented |
| Layout engine | Shell | sidebar state, breakpoints, responsive grid | Implemented |
| Workspace topology | Shell | active module, subdomain, branch | Implemented |
| Permission evaluation | Shell | `accessControl.ts` + guard components | Implemented |
| Lock screen | Shell | `LockScreen` (Ctrl+L) | Implemented |

### 1.3 Immutable Rules

1. **Never import module code from shell.** Shell references modules only via lazy route definitions in `moduleRegistry.ts`.
2. **Never reimplement shell concerns in modules.** No module creates its own auth, theme, nav, search, or command system.
3. **Contexts are the contract.** The shell provides contexts; modules consume them via hooks. There is no other bridge.
4. **Shell owns the CSS layer stack.** `global.css` → `components.css` → module styles. Module styles cannot override shell layout tokens.

### 1.4 Workspace Lifecycle

A Workspace is: `Module + Subdomain + Branch + Navigation State`.

On workspace transition:

1. User triggers navigation (sidebar click, command, link)
2. Shell validates permissions via `canAccess()`
3. Shell sets loading state on layout
4. Shell lazy-loads module chunk via `React.lazy()`
5. Module registers its subnav via `useRegisterModuleNav()`
6. Shell updates URL, sidebar active indicator, breadcrumbs
7. Module renders its default route
8. AI context updates to reflect new workspace
9. Previous module's effects are cleaned up by React

**Evolution target**: Formalize workspace lifecycle hooks — `onWorkspaceEnter`, `onWorkspaceLeave`, `onWorkspaceFocus`. Workspace should persist scroll position and draft form state during the session (sessionStorage, not Context).

---

## 2. Workspace Engine Specification

### 2.1 Concept

A workspace is a focused business context. Users navigate between workspaces without leaving the shell. The shell provides the chrome; the workspace provides the capability.

### 2.2 Workspace Structure

```
Shell Chrome (persistent)
├── TopBar (global: search, AI, notifications, user menu, app launcher)
├── Sidebar (global: module navigation, pinned items, recent)
├── ModuleNav (workspace-specific: horizontal tabs)
└── Workspace Canvas (lazy-loaded module content)
```

### 2.3 Module Contract (Current)

Defined in `moduleContract.ts`:

```typescript
interface ModuleDefinition {
  id: string;
  routes: ModuleRouteDefinition[];   // path, module, kind, requiredRoles, redirectTo
  nav: ModuleNavDefinition;          // label, href, priority, focusTier (hero|secondary)
  permissions: ModulePermissionDefinition;
}
```

### 2.4 Workspace State Shape

```typescript
interface WorkspaceState {
  activeModuleId: string | null;
  activeRoute: string;
  subdomain: string | null;
  branchId: string | null;
  previousWorkspace: string | null;  // for back-navigation
  workspaceEnteredAt: number;        // timestamp for analytics
}
```

The workspace state lives in a `WorkspaceContext` provided by the shell. It is updated on every navigation that crosses module boundaries. Module-internal navigation updates only the URL and the `ModuleNavContext` active tab.

### 2.5 Evolution Path

1. Extract workspace state into `WorkspaceContext` (currently implicit in router + `ModuleNavContext`)
2. Add `onWorkspaceEnter` / `onWorkspaceLeave` callbacks to `ModuleDefinition`
3. Preserve workspace session data in `sessionStorage` keyed by `moduleId`
4. Add workspace transition analytics events

---

## 3. Object Model UX Patterns

### 3.1 Principle

Every business entity in Opseron is an Object. Objects follow a consistent UX pattern so that users never learn per-module UIs — they learn one pattern that applies everywhere.

### 3.2 Object Workspace Pattern

```
┌──────────────────────────────────────────────────────────────┐
│ OBJECT HEADER                                                 │
│ ┌──────┐ [Name]              [● Active]  [Edit] [⋮ Actions] │
│ │ Icon │ ID: OPP-0042         Owner: Jane                    │
│ └──────┘ Account: Acme Corp   Created: 2026-03-15            │
├──────────────────────────────────────────────────────────────┤
│ RELATIONSHIP TABS                                             │
│ [Details] [Contacts] [Opportunities] [Orders] [Timeline]     │
│ [Files] [AI Insights] [Audit]                                 │
├──────────────────────────────────────────────────────────────┤
│ TAB CONTENT                                                   │
│                                                               │
│ (varies by tab)                                               │
│                                                               │
└──────────────────────────────────────────────────────────────┘
```

### 3.3 Object Header

Every object header contains exactly four zones:

| Zone | Content | Rules |
|------|---------|-------|
| **Identity** | Object type icon, name, ID | Always visible. Name is a heading. ID is monospace secondary text. |
| **Lifecycle** | Status badge, key metadata (owner, dates) | Status uses semantic color. Metadata limited to 3-5 fields. |
| **Actions** | Primary action button, overflow menu | One primary action per lifecycle state. Overflow for remaining actions. |
| **Context** | Related object breadcrumb | Optional. Shows placement in business graph. |

### 3.4 Current Implementation

`RecordDetailShell` exists in `frontend/shared/ui-kit/`. It provides the tab-based layout structure. Modules configure it with their specific tabs.

**Evolution target**: Create a generic `ObjectWorkspace` component that:
- Accepts an `ObjectType` configuration (fields, relationships, available tabs, lifecycle states, actions per state)
- Renders the header, relationship tabs, and tab content from configuration
- Handles loading, error, empty, and forbidden states
- Supports pluggable tab renderers via a tab registry

### 3.5 Object List Pattern

```
┌──────────────────────────────────────────────────────────────┐
│ [Title]                          [Search] [+ New] [⋮]       │
│ [Filter Bar: status | owner | date | custom filters]         │
├──────────────────────────────────────────────────────────────┤
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ ☐ Name          Status    Owner    Amount     Date     ⋮ │ │
│ │ ☐ Acme Corp   ● Active   Jane    $50,000   2026-07-01 ⋮ │ │
│ │ ☐ Globex Inc  ● Active   John    $120,000  2026-06-28 ⋮ │ │
│ │ ☐ Initech     ▲ At Risk  Jane    $25,000   2026-06-15 ⋮ │ │
│ │ ...                                                      │ │
│ └──────────────────────────────────────────────────────────┘ │
│ [< Prev] Page 1 of 12 [Next >]    [Rows: 25]                │
└──────────────────────────────────────────────────────────────┘
```

The list pattern is consistent across all objects. Only the columns and filters change. The `DataGrid` engine (see Section 9) serves as the single implementation.

### 3.6 Object-Centric Architecture Rule

Never design: `Module > Page > Form`

Design: `Business Object > Capabilities > Relationships > Actions > Lifecycle`

### 3.7 Object Type Registry

Objects must be registered centrally:

```typescript
interface ObjectTypeDefinition {
  type: string;                       // "account", "opportunity", "invoice"
  label: string;                      // "Account"
  pluralLabel: string;                // "Accounts"
  icon: string;                       // icon component or name
  routes: {
    list: string;                     // /crm/accounts
    detail: string;                   // /crm/accounts/:id
  };
  lifecycles: LifecycleDefinition[];  // states and transitions
  relationships: RelationshipDefinition[];
  permissions: ObjectPermissionDefinition;
}
```

This registry enables the shell to reason about objects generically — for search, AI context, relationship graphs, and cross-module navigation.

---

## 4. Relationship Visualization System

### 4.1 Principle

Objects are nodes in a business graph. The UI must make relationships visible, navigable, and actionable. A user viewing an Account should immediately see its Contacts, Opportunities, Orders, Tickets, and Projects.

### 4.2 Current State

Relationships are implicit. Related objects appear as tabs in `RecordDetailShell`. Navigation between related objects is via tab switching and linked field clicks.

### 4.3 Relationship Data Model

```typescript
interface RelationshipDefinition {
  sourceType: string;           // "account"
  targetType: string;           // "contact"
  label: string;                // "Contacts"
  cardinality: "one" | "many";
  via: string;                  // "accountId" (field on target)
  inverseLabel: string;         // "Account"
  permission: string;           // required permission to view
}
```

### 4.4 Visualization Patterns

#### 4.4.1 Relationship Card (Compact)

Shown in the object header or sidebar for at-a-glance awareness:

```
┌───────────────────────────────────┐
│ 🔗 Related Objects                │
│                                   │
│ Contacts (3)  ● All active        │
│ Opportunities (2) ▲ 1 high-value  │
│ Orders (1)     ● Processing       │
│ Tickets (1)   ● Open, SLA OK      │
│ Projects (1)  ● On track          │
└───────────────────────────────────┘
```

Each row is clickable — navigates to the filtered list view of that relationship.

#### 4.4.2 Relationship Graph (Exploratory)

A visual graph showing the current object and its connections:

```
      [Contact]───[Account]───[Opportunity]
                      │
              [Order]─┴─[Ticket]
                      │
                 [Project]───[Task]
```

This is an explore mode — toggled from the relationship card or an action. Implements:
- Force-directed or layered layout
- Click node → navigate to object
- Hover node → show summary tooltip
- Filter by relationship type
- Zoom and pan

**Implementation note**: This is a "nice to have" — the relationship card is the primary pattern. The graph view is for complex relationship analysis.

#### 4.4.3 Breadcrumb Navigation

Objects show their place in the business graph as navigable breadcrumbs:

```
Account › Opportunity › Quote › Order
```

Each segment is a link to that object's workspace. Implemented in the object header's Context zone.

### 4.5 Relationship API Contract

The backend should expose a generic relationships endpoint:

```
GET /api/objects/{type}/{id}/relationships
→ {
    relationships: [
      { type: "contact", count: 3, statusSummary: { active: 3 }, href: "/crm/contacts?accountId=..." },
      { type: "opportunity", count: 2, statusSummary: { active: 1, atRisk: 1 }, href: "..." },
      ...
    ]
  }
```

This allows the frontend to render relationship cards generically without per-object-type logic.

---

## 5. AI Interaction Model

### 5.1 Principle

The Copilot is not a chatbot. It is an intelligence layer that augments every screen with contextual awareness, proactive insights, and one-click action execution.

### 5.2 Current State

`CopilotPanel.tsx` provides a slide-in conversation panel with:
- SSE streaming from `/api/copilot/chat`
- Conversation history in localStorage
- Suggestion buttons
- Entity-aware context (entityType, entityId, entityLabel)

### 5.3 AI Output Types

| Type | Description | Placement | Priority |
|------|-------------|-----------|----------|
| Insight Card | Inline data insight within object workspace | Object workspace inline | P0 |
| Recommendation | Actionable suggestion with one-click execution | Object header / CopilotPanel | P0 |
| Explanation | Natural language explanation of data | On-demand from any data point | P1 |
| Anomaly Detection | Highlighted deviation from normal patterns | List views, detail fields | P1 |
| Workflow Suggestion | Proposed next step based on lifecycle state | Object header, timeline | P1 |
| Action Preparation | Pre-filled form for common action | Triggered from recommendation | P2 |

### 5.4 Context Injection

When AI context is computed (on workspace/object change), the shell injects:

```typescript
interface AIContext {
  workspace: {
    moduleId: string;
    activeRoute: string;
  };
  object?: {
    type: string;
    id: string;
    label: string;
    lifecycleState: string;
    recentActivity: ActivityEvent[];     // last 10 events
    relatedObjects: RelationshipSummary[]; // from Section 4
    riskSignals: RiskSignal[];
    openTasks: TaskSummary[];
  };
  user: {
    role: string;
    permissions: string[];
    recentNavigation: string[];
  };
}
```

This context is sent with every AI request and used for proactive insight generation.

### 5.5 Interaction Modes

1. **Proactive** — AI surfaces insights without user request (insight cards, anomaly highlights)
2. **Reactive** — User asks questions via CopilotPanel
3. **Embedded** — AI annotations on specific data values (e.g., a highlighted invoice amount with tooltip "15% above average for this account")
4. **Command** — AI actions triggered via command palette ("summarize this account", "find similar opportunities")

### 5.6 Insight Card Pattern

```
┌─────────────────────────────────────────────┐
│ 🤖 AI Insight                                │
│                                              │
│ This opportunity has been in "Negotiation"   │
│ for 45 days — 2x longer than average.        │
│                                              │
│ [Schedule follow-up] [View similar] [Dismiss]│
└─────────────────────────────────────────────┘
```

Insight cards are:
- Dismissable (hidden for 30 days or permanently)
- Actionable (1-3 primary actions)
- Confidence-indicated (score shown subtly)
- Non-blocking (never block the UI)

### 5.7 Evolution Path

1. Move AI context computation to a `useAIContext()` hook that responds to workspace and object changes
2. Add `InsightCard` component to `ui-kit` as a reusable pattern
3. Implement proactive insight polling at module level
4. Add `useAIEntity()` hook for contextual queries within modules

---

## 6. Command System

### 6.1 Principle

Every action in Opseron can be executed via command. Commands are discoverable, searchable, and shortcut-assignable. The command palette is the universal action interface.

### 6.2 Current State

`CommandPalette.tsx` (Ctrl+K) provides searchable command execution. Commands are registered in a flat array.

### 6.3 Command Registry Architecture

Modules register commands via a shell-provided API:

```typescript
interface Command {
  id: string;                       // "crm.create-opportunity"
  label: string;                    // "Create Opportunity"
  description?: string;             // "Create a new opportunity from an account"
  shortcut?: string;                // "Shift+O"
  keywords: string[];               // ["new", "deal", "opp", "sales"]
  icon?: string;                    // icon component name
  category: CommandCategory;        // "navigation" | "action" | "query" | "ai" | "system"
  moduleId?: string;                // "crm" — for grouping
  execute: (context: CommandContext) => void;
  predicate: (user: User) => boolean;  // permission check
}
```

### 6.4 Command Categories

| Category | Examples | Shortcut Prefix |
|----------|----------|-----------------|
| Navigation | Go to Accounts, Open Dashboard, Go to Settings | — |
| Action | Create Lead, Approve Invoice, Log Call | Shift+ |
| Query | Find Account, Search Opportunities | Ctrl+Shift+ |
| AI | Summarize, Analyze Trends, Draft Email | Alt+ |
| System | Toggle Theme, Lock Screen, Open Preferences | Ctrl+ |

### 6.5 Command Resolution

1. User presses Ctrl+K (or types shortcut)
2. Shell opens CommandPalette overlay
3. User types query (minimum 0 chars — recent commands shown on empty)
4. Search filters commands by: label fuzzy match, keywords, category, module
5. Results grouped by category, sorted by relevance
6. User selects → `execute()` fires
7. If shortcut was pressed → execute immediately without palette

### 6.6 Context-Aware Commands

The command registry filters available commands based on the current workspace:

- In CRM: show CRM commands (Create Lead, Log Call, Send Email)
- In Finance: show Finance commands (Create Invoice, Approve Payment, Run Report)
- Search across all modules if query doesn't match current module commands

### 6.7 Evolution Path

1. Formalize `CommandRegistry` as a shell context with `registerCommand()` / `unregisterCommand()`
2. Add shortcut customization UI in user preferences
3. Add command usage analytics (most used, recent, suggested)
4. Add command execution history and "replay last command"

---

## 7. Universal Search Architecture

### 7.1 Principle

Search is cross-cutting and cross-object. Every object type, action, and help article is searchable from a single entry point. Search results are grouped by type and provide immediate navigation.

### 7.2 Current State

`GlobalSearch.tsx` in the TopBar performs search across objects. Implementation details vary by module.

### 7.3 Search Flow

```
User types in search bar (≥2 chars)
  → 300ms debounce (reset on each keystroke)
  → Shell dispatches search request
  → Search service queries across object types
  → Results returned grouped by type
  → Shell renders results in a popover
  → User navigates with keyboard or mouse
```

### 7.4 Search Request/Response

```typescript
// Request
GET /api/search?q=acme&types=account,contact,opportunity&limit=5

// Response
{
  results: {
    account: [
      { id: "acc-001", label: "Acme Corp", status: "active", 
        secondary: "San Francisco, CA", href: "/crm/accounts/acc-001" }
    ],
    contact: [
      { id: "con-042", label: "Jane Doe", status: "active",
        secondary: "Acme Corp · VP Sales", href: "/crm/contacts/con-042" }
    ],
    opportunity: [
      { id: "opp-012", label: "Acme Corp — Q3 Renewal", status: "negotiation",
        secondary: "$120,000 · Close: 2026-08-15", href: "/crm/opportunities/opp-012" }
    ]
  },
  total: 12
}
```

### 7.5 Result Rendering

Each result card shows:
- Object type icon (visual category signal)
- Primary label (name/title)
- Status badge (lifecycle state)
- Secondary info (context-specific preview fields)
- Action on click: navigate to object workspace

### 7.6 Search Result Types

| Type | Source | Rendering |
|------|--------|-----------|
| Objects | Search service | Type icon + name + status + preview |
| Commands | Command registry | Command icon + label + shortcut |
| Help articles | Knowledge base | Help icon + title + excerpt |
| AI queries | Copilot | Sparkle icon + "Ask AI: [query]" |

### 7.7 Keyboard Navigation

| Key | Action |
|-----|--------|
| Down | Next result |
| Up | Previous result |
| Enter | Open selected result |
| Esc | Close search |
| Tab | Next result group |

### 7.8 Evolution Path

1. Create a `SearchProvider` context that coordinates search requests, caching, and result rendering
2. Standardize the search API contract across all object types
3. Add recent searches (stored in localStorage, shown on focus)
4. Add search suggestions (popular searches, recently viewed objects)
5. Integrate command palette results into search results

---

## 8. Permission-Aware UI Algorithm

### 8.1 Principle

The UI must adapt to what the user can see and do. Every renderable element has a permission predicate. Elements the user cannot access are hidden, not disabled. Elements the user cannot act on are hidden or disabled with explanation.

### 8.2 Algorithm

```
For every UI element E at render time:

1. Is E a navigation element (sidebar, tab, link)?
   → Check route permission from ModuleDefinition
   → If denied → hide E, return 403 on direct URL access

2. Is E an action button (create, edit, delete, approve)?
   → Check action-specific permission via canAccess()
   → If denied → hide E entirely
   → Exception: if user could have this action with different state, show disabled with tooltip

3. Is E a data field?
   → Check field-level permission (future)
   → If denied → omit E or show "Restricted" placeholder

4. Is E a relationship tab?
   → Check user access to related object type
   → If denied → hide tab entirely

5. Is E a command in the command palette?
   → Check command predicate
   → If denied → omit from command results
```

### 8.3 Implementation

```typescript
// Core evaluation function
function canAccess(options: {
  route?: string;
  module?: string;
  action?: string;
  resource?: string;
  field?: string;
}): boolean;

// Component guards (existing)
<RequireModule module="crm">
  <OpportunityList />
</RequireModule>

// Action guard (target)
<RequireAction action="opportunity.create">
  <Button>Create Opportunity</Button>
</RequireAction>

// Field guard (target)
<RequireField field="opportunity.amount">
  <CurrencyField value={amount} />
</RequireField>
```

### 8.4 Permission Re-evaluation

Permissions are re-evaluated on:
- User context change (session refresh, role change)
- Branch switch (different branch may have different permissions)
- Impersonation start/end

The shell provides a `usePermissions()` hook that returns the current permission set and triggers re-renders on change.

### 8.5 Current State Inventory

| Guard Component | Exists | Usage |
|----------------|--------|-------|
| `AuthGuard` | ✅ | Route-level auth check |
| `RequireModule` | ✅ | Module access gate |
| `RequireModuleRole` | ✅ | Module role check |
| `RequireRole` | ✅ | Global role check |
| `RequireAction` | ❌ | Action-level check |
| `RequireField` | ❌ | Field-level check |
| `usePermissions` | ❌ | Reactive permission hook |

### 8.6 Evolution Path

1. Create `RequireAction` and `RequireField` guard components
2. Create `usePermissions()` hook with reactive updates
3. Document the permission-aware UI algorithm in the design system
4. Create a permission debugging overlay for development

---

## 9. Data Grid Engine

### 9.1 Principle

The DataTable is the most performance-critical component in an enterprise application. It is not HTML — it is a behavioral system that manages virtualized rendering, sorting, filtering, selection, and bulk operations over large datasets.

### 9.2 Current State

A `Table` component exists in `frontend/shared/ui-kit/` but is not virtualized. Modules frequently implement their own table patterns, leading to inconsistency.

### 9.3 Data Grid Contract

```typescript
interface DataGridProps<T extends Record<string, unknown>> {
  // Data
  columns: DataGridColumn<T>[];
  data: T[];
  totalItems: number;
  
  // State
  sortState?: SortState[];
  filterState?: FilterState;
  selectionState?: SelectionState;
  columnState?: ColumnState[];    // visibility, order, width, pin
  
  // Callbacks
  onSort?: (state: SortState[]) => void;
  onFilter?: (state: FilterState) => void;
  onSelect?: (state: SelectionState) => void;
  onColumnChange?: (state: ColumnState[]) => void;
  onRowClick?: (row: T) => void;
  onRowDoubleClick?: (row: T) => void;
  
  // UI State
  loading?: boolean;
  error?: Error | null;
  emptyState?: EmptyStateConfig;
  
  // Features
  pageSize?: number;               // default: 25
  virtualized?: boolean;           // default: true for >100 rows
  inlineEdit?: boolean;
  rowGrouping?: string;            // column key to group by
  exportOptions?: ExportConfig;
  columnPresets?: boolean;         // save/load column config
  
  // Permissions
  permissions?: {
    create?: boolean;
    edit?: boolean;
    delete?: boolean;
    export?: boolean;
  };
}
```

### 9.4 Column Definition

```typescript
interface DataGridColumn<T> {
  key: string;
  label: string;
  sortable?: boolean;
  filterable?: boolean;
  filterType?: "text" | "select" | "date" | "number" | "custom";
  width?: number;                  // px, default: auto
  minWidth?: number;
  maxWidth?: number;
  resizable?: boolean;
  pinned?: "left" | "right";
  hidden?: boolean;
  render?: (value: unknown, row: T) => ReactNode;
  cellAlign?: "left" | "center" | "right";
  valueFormatter?: (value: unknown) => string;
}
```

### 9.5 Feature Matrix

| Feature | Status | Target |
|---------|--------|--------|
| Virtual scrolling | ❌ | 10K rows at 60fps |
| Column resize | ❌ | Drag handle, min/max constraints |
| Column reorder | ❌ | Drag column header |
| Column hide/show | ❌ | Column manager dropdown |
| Column pinning | ❌ | Pin left/right |
| Multi-column sort | ❌ | Priority indicator, shift-click |
| Column filters | ❌ | Text, select, date range, number range |
| Row selection | ❌ | Checkbox, shift-select range, select all |
| Bulk actions bar | ❌ | Appears on selection, configurable |
| Inline editing | ❌ | Click cell → edit → validate → save |
| Row grouping | ❌ | Group by column, expand/collapse |
| Export (CSV) | ❌ | Visible or selected rows |
| Export (Excel) | ❌ | Visible or selected rows |
| Export (PDF) | ❌ | Visible rows with formatting |
| Column presets | ❌ | Save/load user column configurations |
| Keyboard navigation | ❌ | Arrow keys, tab, enter, shortcuts |
| Row context menu | ❌ | Right-click actions |
| Cell rendering cache | ❌ | Memoized cell renderers |

### 9.6 Performance Targets

- 10,000 rows rendered without jank (virtualized with `react-window` or `@tanstack/react-virtual`)
- 100,000 rows sortable via server-side sort API call
- Column resize feedback under 16ms
- Filter application under 100ms (client-side for loaded data, server-side for large datasets)
- Selection state for 10K rows under 50ms

### 9.7 State Externalization

The DataGrid does NOT own sort, filter, or selection state internally. These are lifted to the consuming component, typically backed by URL search params (for shareable state) or TanStack Query (for server-driven state).

```typescript
// Consuming component pattern
function AccountList() {
  const [sort, setSort] = useState<SortState[]>([]);
  const [filters, setFilters] = useState<FilterState>({});
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  
  const { data, isLoading } = useQuery({
    queryKey: ["accounts", sort, filters, page, pageSize],
    queryFn: () => api.listAccounts({ sort, filters, page, pageSize }),
  });
  
  return (
    <DataGrid
      columns={ACCOUNT_COLUMNS}
      data={data?.items ?? []}
      totalItems={data?.total ?? 0}
      sortState={sort}
      filterState={filters}
      onSort={setSort}
      onFilter={setFilters}
      loading={isLoading}
    />
  );
}
```

### 9.8 Evolution Path

1. Create a `useDataGrid()` hook that manages sort, filter, selection, pagination state
2. Build virtualized row rendering with `@tanstack/react-virtual`
3. Implement column management (resize, reorder, hide, pin)
4. Add filter row with column-specific filter types
5. Add selection model with bulk actions bar
6. Add export capabilities
7. Add column presets (save/load user preferences via API)

---

## 10. Design Token Architecture

### 10.1 Principle

Tokens are semantic, not visual. They describe what a value means, not what it looks like. This ensures that theme changes (light → night-shift, density changes, accent changes) propagate automatically without component edits.

### 10.2 Current State

`--op-*` tokens exist across:
- `colors.css` — `--op-bg`, `--op-surface`, `--op-text-primary`, `--op-accent`, etc.
- `typography.css` — `--op-font-size-*`, `--op-font-weight-*`
- `spacing.css` — `--op-space-*`
- `shadows.css` — `--op-shadow-*`
- `radii.css` — `--op-radius-*`
- `motion.css` — `--op-duration-*`, `--op-easing-*`

### 10.3 Token Taxonomy

```
op- (namespace)
├── surface           // Background surfaces
│   ├── canvas        // Page background (lowest)
│   ├── workspace     // Module content area
│   ├── panel         // Card/panel background
│   ├── raised        // Elevated elements (modals, popovers)
│   ├── sidebar       // Sidebar background
│   ├── topbar        // TopBar background
│   └── input         // Input field background
├── text              // Typography colors
│   ├── primary
│   ├── secondary
│   ├── tertiary
│   ├── disabled
│   ├── inverse       // On dark surfaces
│   └── link
├── border            // Border colors
│   ├── default
│   ├── strong
│   ├── focus
│   └── input
├── action            // Interactive element colors
│   ├── primary
│   ├── primary-hover
│   ├── primary-active
│   ├── danger
│   ├── danger-hover
│   ├── ghost
│   ├── ghost-hover
│   └── disabled
├── status            // Semantic status colors
│   ├── success
│   ├── warning
│   ├── danger
│   ├── info
│   └── neutral
├── data              // Data visualization colors
│   ├── important     // Highlighted important data
│   ├── highlight     // Search highlight
│   ├── diff-positive // Positive change (green)
│   ├── diff-negative // Negative change (red)
│   └── diff-neutral  // No change
├── chart             // Chart series colors
│   ├── 1 through 8
│   ├── good          // Chart-friendly green
│   ├── bad           // Chart-friendly red
│   └── neutral
├── font              // Typography
│   ├── family
│   ├── family-mono
│   ├── size-xs through size-3xl
│   ├── weight-* (normal, medium, semibold, bold)
│   ├── leading-* (tight, normal, relaxed)
│   └── tracking-* (tight, normal, wide)
├── space             // Spacing scale (4px base)
│   ├── 0 through 16  // 0px, 4px, 8px, ... 64px
│   ├── xs, sm, md, lg, xl  // Semantic aliases
│   └── section, panel, card  // Contextual aliases
├── radius            // Border radius
│   ├── sm (4px)
│   ├── md (8px)
│   ├── lg (12px)
│   ├── xl (16px)
│   ├── full (9999px)
│   ├── card, input, button, panel  // Contextual aliases
├── shadow            // Box shadows
│   ├── card
│   ├── panel
│   ├── modal
│   ├── popover
│   ├── dropdown
│   └── focus-ring
└── motion            // Animation
    ├── duration-* (instant, fast, normal, slow)
    └── easing-* (default, enter, exit)
```

### 10.4 Semantic Aliases

Contextual aliases map generic tokens to specific uses:

```css
:root {
  /* Generic → contextual mapping */
  --op-surface-panel: var(--op-surface-workspace);
  --op-radius-card: var(--op-radius-md);
  --op-radius-input: var(--op-radius-sm);
  --op-shadow-card: var(--op-shadow-card);
  --op-space-card: var(--op-space-md);
  --op-space-section: var(--op-space-4);
}
```

This allows components to reference `--op-space-card` rather than `--op-space-md`, making the intent clear and allowing future overrides without changing components.

### 10.5 Density Adaptation

Density is a token transformation, not a CSS override:

```css
:root {
  --theme-density: 1;   /* multiplier */
  /* default spacing is baseline */
}

[data-density="compact"] {
  --theme-density: 0.75;
  --op-font-size-sm: calc(var(--op-font-size-sm-base) * 0.95);
  /* spacing scale is computed from baseline × density */
}

[data-density="comfortable"] {
  --theme-density: 1.25;
  --op-font-size-sm: calc(var(--op-font-size-sm-base) * 1.05);
}
```

### 10.6 Theme Computation

Theme computation follows this pipeline in `ThemeContext.tsx`:

```
User selects theme (light | night-shift)
  → data-theme attribute on <html>
  → CSS :root / [data-theme] selectors activate

User selects density (compact | default | comfortable)
  → data-density attribute on <html>
  → CSS token overrides via density transformation

User selects accent color (hex)
  → computed: brand range, shadows
  → set on :root as --op-accent, --op-accent-lt, --op-accent-shadow-rgb
```

### 10.7 Evolution Path

1. Add missing semantic tokens: `--op-surface-canvas`, `--op-surface-workspace`, `--op-surface-panel`, `--op-surface-raised`, `--op-text-tertiary`, `--op-action-*` variants
2. Add contextual alias layer in `global.css`
3. Migrate components from generic tokens to contextual aliases
4. Document token architecture in `DESIGN_SYSTEM.md`
5. Add density computation to token pipeline
6. Create token playground in Storybook

---

## Architecture Dependency Graph

```
Shell Runtime Model
├── Layout Engine
├── Theme System (Design Tokens)
├── Navigation Graph
├── Permission Engine → Permission-Aware UI Algorithm
├── Workspace Engine
│   ├── Module Lifecycle
│   └── Workspace State
├── Object Model
│   ├── Object Workspace Pattern
│   ├── Object List Pattern
│   ├── Relationship Engine → Relationship Visualization
│   └── Object Type Registry
├── Command System
│   └── Command Registry
├── Universal Search
│   ├── Search Service Integration
│   └── Search Result Rendering
├── AI Interaction Model
│   ├── Context Injection
│   ├── Insight Cards
│   └── Proactive Intelligence
└── Data Grid Engine
    ├── Virtualization
    ├── Column Management
    ├── Selection & Bulk Actions
    └── Export
```

Each section is independently implementable. Dependencies flow downward — the Data Grid depends on Design Tokens but not on the Relationship Engine.

---

## Implementation Sequencing

| Phase | Components | Dependencies | Effort Estimate |
|-------|-----------|--------------|-----------------|
| **P0** | Design Token Architecture (missing tokens + aliases) | None | 2-3 days |
| **P0** | Permission-Aware UI Algorithm (`RequireAction`, `usePermissions`) | Existing `accessControl.ts` | 3-4 days |
| **P1** | Command System formalization (registry context, module registration) | Existing CommandPalette | 3-5 days |
| **P1** | Object Model — formalize ObjectType registry, generic ObjectWorkspace | Existing RecordDetailShell | 5-7 days |
| **P1** | Universal Search — SearchProvider, standardized API, recent searches | Existing GlobalSearch | 4-6 days |
| **P2** | Data Grid Engine (virtualization first, then features incrementally) | Design Tokens | 10-15 days |
| **P2** | AI Interaction Model (InsightCard, useAIContext, proactive) | Existing CopilotPanel | 5-8 days |
| **P2** | Relationship Engine — RelationshipCard, relationship API | Object Model | 5-7 days |
| **P3** | Relationship Graph visualization | Relationship Engine | 5-8 days |
| **P3** | Workspace session persistence | Workspace Engine | 2-3 days |
