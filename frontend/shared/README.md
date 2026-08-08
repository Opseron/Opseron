# @Opseron/frontend-shared

**Shared UI Kit, Design System, Utility Library & Microfrontend Bridge** for the Opseron ERP platform.

A single source of truth consumed by all microfrontends (`frontend/shell`, `frontend/leads`, `frontend/tickets`, etc.). Provides React components, CSS design tokens, layout primitives, hooks, contexts, framework-agnostic libraries (EventBus, API client, task orchestrator), an extension framework, a microfrontend bridge protocol (command, search, object type, relationship, AI action registrations), and i18n support across 6 languages.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **UI** | React 19, TypeScript (strict), JSX |
| **Bundling** | Vite (peer, used by consumer microfrontends) |
| **Styling** | CSS custom properties (design tokens), BEM-like classes, `@layer` cascade |
| **State / Data** | TanStack Query v5 (peer dep), EventBus (custom) |
| **Charts** | Recharts, MUI X-Charts |
| **UI Icons** | lucide-react, react-icons |
| **i18n** | i18next, react-i18next, i18next-browser-languagedetector |
| **Virtualization** | @tanstack/react-virtual (v3) |
| **MUI** | @mui/material (v9), @emotion/react, @emotion/styled |
| **HTTP** | Axios (for apiClient) |
| **Forms** | react-i18next (i18n), lucide-react (icons) |
| **Storybook** | storybook v8, @storybook/react-vite, addon-a11y, addon-essentials |
| **API Client** | `@workspace/api-client-react` (generated, workspace dep) |
| **Routing** | react-router-dom v6 (peer dep) |

---

## Architecture Overview

The shared library is organized in **four layers**:

```
┌─────────────────────────────────────────────────────────────────┐
│  LAYER 4: src/ — Public API surface, widgets, top-level hooks  │
│  (index.ts, i18n.ts, tokens.ts, components/, hooks/, widgets/) │
├─────────────────────────────────────────────────────────────────┤
│  LAYER 3: ui-kit/ — React component library                    │
│  (primitives/, patterns/, layout/, hooks/, tokens/, styles.css) │
├─────────────────────────────────────────────────────────────────┤
│  LAYER 2: contexts/ + hooks/ — React state management          │
│  (Theme, Auth, AI, Relationship, Search, Tab, Quick Actions)   │
├─────────────────────────────────────────────────────────────────┤
│  LAYER 1: lib/ — Framework-agnostic utilities & bridges        │
│  (EventBus, API client, bridges, orchestrator, storage)        │
├─────────────────────────────────────────────────────────────────┤
│  LAYER 0: styles/ + ui-kit/tokens/ — CSS design system         │
│  (global.css, components.css, tokens/, slds-tokens.css)        │
└─────────────────────────────────────────────────────────────────┘
```

### Communication Model

Microfrontends communicate with the shell via **window CustomEvent bridges** defined in `lib/*Bridge.ts`. This decouples modules at build time while enabling runtime registration of commands, search providers, object types, relationships, AI actions, tabs, and module nav items.

---

## Folder Structure

```
frontend/shared/
├── .storybook/                    # Storybook configuration
│   ├── main.ts
│   └── preview.ts
│
├── components/                    # [DEPRECATED] Legacy component imports
│   └── (re-exports from ui-kit/ or src/)
│
├── contexts/                      # React Context providers
│   ├── AIInteractionContext.tsx    # AI action execution with SSE streaming
│   ├── AuthContext.tsx             # Authentication, login/logout, user state
│   ├── QueryProvider.tsx           # TanStack Query provider wrapper
│   ├── QuickActionsContext.tsx     # Sidebar quick actions + plugin registry
│   ├── RelationshipRegistryContext.tsx  # Relationship CRUD via API
│   ├── SearchRegistryContext.tsx   # Search provider registration + multi-search
│   ├── TabRegistryContext.tsx      # Plugin tab registration + object tab merging
│   ├── ThemeContext.tsx            # Theme (light/night-shift), density, accent, fontSize
│   └── WorkspacePersistenceContext.tsx  # Workspace state save/restore (localStorage)
│
├── extensions/                    # Extension framework (marketplace/custom)
│   ├── catalog.ts                 # Built-in marketplace catalog
│   ├── ExtensionIcon.tsx          # Icon map for extensions
│   ├── ExtensionSlot.tsx          # Slot renderer (drop-in for any module)
│   ├── index.ts                   # Public exports
│   ├── registerComponents.tsx     # Settings component registration
│   ├── registry.ts                # Extension manifest registry
│   ├── types.ts                   # ExtensionManifest, InstalledExtension, etc.
│   └── useExtensions.ts           # useExtensions, useSlotContributions hooks
│
├── hooks/                         # Top-level React hooks (Layer 3)
│   ├── useAIAction.ts             # Execute AI actions
│   ├── useAIEntity.ts             # Derive AI entity context from URL
│   ├── useAIEntityInsight.ts      # Poll AI insights for current entity
│   ├── useCachedMutation.ts       # Mutation with optimistic updates + invalidation
│   ├── useCachedQuery.ts          # Cached query with defaults
│   ├── useCollabStream.ts         # SSE collaboration stream (presence, comments)
│   ├── useEntityStream.ts         # SSE entity comment/activity stream
│   ├── useEventBus.ts             # Typed EventBus hook
│   ├── useModuleDashboardLayout.ts # Widget visibility per module dashboard
│   ├── useModuleRole.ts           # Effective role for a module
│   ├── useNotificationStream.ts   # SSE notification stream with backoff
│   ├── useOptimisticSave.ts       # Save with 409 conflict handling
│   ├── usePermissions.ts          # Permission checks via accessControl
│   ├── useRegisterCommands.ts     # Register commands with shell
│   ├── useRegisterModuleNav.ts    # Register module nav items
│   ├── useRegisterObjectType.ts   # Register object type definition
│   ├── useRelationship.ts         # Relationship CRUD hook
│   ├── useSearchSuggestions.ts    # Debounced prefix suggestions
│   ├── useSelectedModules.ts      # [re-export] Selected modules
│   ├── useServiceData.ts          # Generic data-fetching with stale indicator
│   ├── useSessionPersistence.ts   # sessionStorage scroll+draft persistence
│   ├── useTaskOrchestration.ts    # DAG task execution with progress
│   └── useWorkspaceLifecycle.ts   # Module lifecycle hooks (enter/leave/focus)
│
├── lib/                           # Framework-agnostic utilities (Layer 1)
│   ├── accessControl.ts           # Route/module/permission access checks
│   ├── aiBridge.ts                # AI action registration events + types
│   ├── apiClient.ts               # Axios instance with auth interceptors
│   ├── authFetch.ts               # fetch() wrapper with Bearer token injection
│   ├── commandBridge.ts           # Command registration events + types
│   ├── commandUsageStorage.ts     # Command usage frequency tracking (localStorage)
│   ├── domain.ts                  # Runtime domain resolution (multi-subdomain)
│   ├── eventBus.ts                # Typed EventBus class + middleware + bridge adapter
│   ├── isUuid.ts                  # UUID validation
│   ├── moduleLifecycleBridge.ts   # Module lifecycle event registration
│   ├── moduleNavBridge.ts         # Module nav registration events
│   ├── objectTypeBridge.ts        # Object type registration + definition types
│   ├── queryClient.ts             # TanStack Query client config + helpers
│   ├── relationshipBridge.ts      # Relationship type registration + record types
│   ├── resolveNotificationRoute.ts # Notification route resolution
│   ├── searchBridge.ts            # Search provider registration + result types
│   ├── shortcutStorage.ts         # Keyboard shortcut persistence
│   ├── tabRegistryBridge.ts       # Plugin tab registration events
│   ├── taskOrchestrator.ts        # DAG task execution with rollback + progress
│   ├── unwrapArray.ts             # Array unwrapping helper
│   └── workspaceStorage.ts        # localStorage workspace persistence
│
├── locales/                       # i18n translation files (split by namespace)
│   ├── en/                        # English (default, source of truth)
│   ├── fr/                        # French
│   ├── zh/                        # Chinese
│   ├── ar/                        # Arabic
│   ├── es/                        # Spanish
│   └── de/                        # German
│   (each language has 50+ namespace files: common.json, nav.json, actions.json, etc.)
│
├── scripts/
│   └── split-locales.mjs          # Locale file splitter
│
├── src/                           # Public API surface (Layer 4)
│   ├── index.ts                   # Main barrel export
│   ├── i18n.ts                    # i18next initialization + resource loading
│   ├── tokens.ts                  # JS token constants mapped to CSS vars
│   ├── components/                # Public composite components
│   │   ├── index.ts
│   │   ├── ActivityTimeline.tsx    # Vertical timeline of events
│   │   ├── ConflictResolutionModal.tsx  # 409 conflict resolver
│   │   ├── CopilotPanel.tsx        # AI copilot chat panel
│   │   ├── CrossModuleLink.tsx     # Link to record in another module
│   │   ├── DataStaleBanner.tsx     # Stale data indicator banner
│   │   ├── KeyboardShortcutsPanel.tsx  # Shortcut reference panel
│   │   ├── KpiStrip.tsx            # Horizontal KPI metric strip
│   │   ├── ListPageLayout.tsx     # List page layout shell
│   │   ├── ModuleDashboard.tsx    # Dashboard with widgets
│   │   ├── ModuleKpiCard.tsx      # Module-level KPI card
│   │   ├── PresenceAvatars.tsx    # Collab presence indicators
│   │   ├── QueryStaleBanner.tsx   # Query stale indicator
│   │   ├── RecordDetailShell.tsx  # Detail page layout shell
│   │   └── RelatedRecordList.tsx  # List of related records
│   │   └── widgets/               # Dashboard widgets
│   │       ├── index.ts
│   │       ├── AreaChartWidget.tsx
│   │       ├── BarChartWidget.tsx
│   │       ├── DonutWidget.tsx
│   │       ├── GaugeRenderer.tsx
│   │       ├── KpiRenderer.tsx
│   │       ├── ListWidget.tsx
│   │       └── ProgressListWidget.tsx
│   ├── hooks/                     # Re-exported hooks
│   │   ├── useCollabStream.ts
│   │   ├── useModuleDashboardLayout.ts
│   │   ├── useOptimisticSave.ts
│   │   ├── useSelectedModules.ts
│   │   └── useServiceData.ts
│   └── lib/
│       └── formatters.ts          # Locale-aware date/number/currency formatters
│
├── styles/                        # CSS design system (Layer 0)
│   ├── global.css                 # Reset, tokens, theme, density, responsive
│   ├── components.css             # BEM component classes (op-* prefixed)
│   ├── utilities.css              # Simple utility classes
│   ├── slds-tokens.css            # Legacy SLDS token aliases
│   ├── module-nav.css             # Module navigation styles
│   └── rtl.css                    # RTL language support
│
├── ui-kit/                        # React component library (Layer 3)
│   ├── index.ts                   # Barrel export
│   ├── styles.css                 # Component classes (op-btn, op-badge, etc.)
│   ├── animations.css             # @keyframes definitions
│   ├── icons/
│   │   └── index.ts               # Re-exports from lucide-react
│   ├── tokens/                    # CSS custom property tokens
│   │   ├── index.css              # Aggregator
│   │   ├── colors.css             # op-* color tokens
│   │   ├── typography.css         # Font, size, weight, leading tokens
│   │   ├── spacing.css            # Space, gap, inset, row height tokens
│   │   ├── radii.css              # Border radius tokens
│   │   ├── shadows.css            # Shadow tokens
│   │   └── motion.css             # Duration, easing, z-index tokens
│   ├── primitives/                # Base UI components
│   │   ├── Badge.tsx              # Status/appearance badges
│   │   ├── Button.tsx             # Button with variants/sizes/loading
│   │   ├── Card.tsx               # Card container with padding/hover
│   │   ├── Input.tsx              # Text input with label/error/hint
│   │   ├── Select.tsx             # Select dropdown with label/error/hint
│   │   ├── Skeleton.tsx           # Loading skeleton
│   │   ├── Spinner.tsx            # Loading spinner
│   │   └── Switch.tsx             # Toggle switch
│   ├── layout/                    # Layout components
│   │   ├── Divider.tsx            # Horizontal rule
│   │   ├── Grid.tsx               # CSS Grid wrapper
│   │   ├── Inline.tsx             # Horizontal flex container
│   │   ├── ListPageLayout.tsx    # Full list page layout
│   │   ├── ObjectWorkspace.tsx    # Object detail workspace with tabs
│   │   ├── PageHeader.tsx         # Page header with breadcrumbs
│   │   ├── RecordDetailShell.tsx # Record detail layout
│   │   ├── Section.tsx            # Content section with header
│   │   └── Stack.tsx              # Vertical flex container
│   ├── patterns/                  # Composite pattern components
│   │   ├── AIActionButton.tsx     # AI action button with input prompt
│   │   ├── DataGrid.tsx           # Virtualized data grid with sort/filter/select/resize
│   │   ├── EmptyState.tsx         # Empty state with icon, title, action
│   │   ├── FilterBar.tsx          # Active filter chips with clear
│   │   ├── Form.tsx               # FormField, FormSection, FormActions, FormGrid
│   │   ├── InsightCard.tsx        # AI insight card with dismiss persistence
│   │   ├── IntegrationIcon.tsx    # Integration brand icon (Slack, Teams, etc.)
│   │   ├── KpiCard.tsx            # KPI metric card with trend
│   │   ├── KpiStrip.tsx           # Strip of KPI cards
│   │   ├── Pagination.tsx         # Pagination with page numbers
│   │   ├── RelationshipGraph.tsx  # SVG relationship graph (zero deps)
│   │   ├── RelationshipPanel.tsx  # Related objects list with link/unlink
│   │   └── Table.tsx              # Standard data table with sort/select/color scale
│   └── hooks/                     # ui-kit-specific hooks
│       ├── useDataGrid.ts         # Data grid state management (sort/filter/select/column)
│       ├── useDataGridExport.ts   # Export DataGrid to CSV
│       ├── useDensity.ts          # Read current density from DOM
│       ├── useDisclosure.ts       # Open/close/toggle state
│       └── usePinnedColumns.ts    # Pinned columns state management
│
├── package.json                   # @Opseron/frontend-shared
├── tsconfig.json                  # TypeScript config (ES2020, bundler resolution)
├── DESIGN_SYSTEM.md               # Design system reference
├── nginx.conf                     # Static file serving config
└── README.md                      # This file
```

---

## UI Kit Components

### Primitives

#### Button
```tsx
import { Button } from "@shared/ui-kit";

<Button variant="primary" size="md" loading={false} onClick={handleClick}>
  Save
</Button>
```

| Prop | Type | Default | Description |
|---|---|---|---|
| `variant` | `"primary" \| "secondary" \| "ghost" \| "destructive" \| "link" \| "icon"` | `"secondary"` | Visual style |
| `size` | `"xs" \| "sm" \| "md" \| "lg"` | `"md"` | Button size |
| `loading` | `boolean` | `false` | Shows spinner, disables button |
| ... | `ButtonHTMLAttributes` | — | Native button attrs |

#### Badge
```tsx
import { Badge } from "@shared/ui-kit";

<Badge color="success" size="sm">Active</Badge>
```

| Prop | Type | Default | Description |
|---|---|---|---|
| `color` | `BadgeColor` (20+ options) | `"gray"` | Semantic color |
| `size` | `"sm" \| "md"` | `"md"` | Badge size |
| `children` | `ReactNode` | — | Badge content |

Available colors: `gray`, `blue`, `green`, `yellow`, `red`, `purple`, `teal`, `primary`, `success`, `warning`, `danger`, `info`, `neutral`, `active`, `pending`, `closed`, `draft`, `open`, `new`, `won`, `lost`, `critical`.

#### Card
```tsx
<Card padding="md" hover={false}>
  Content
</Card>
```

| Prop | Type | Default | Description |
|---|---|---|---|
| `padding` | `"none" \| "sm" \| "md" \| "lg"` | `"md"` | Inner padding |
| `hover` | `boolean` | `false` | Show hover effect |
| `className` | `string` | — | Additional classes |
| `style` | `CSSProperties` | — | Inline styles |

#### Input
```tsx
<Input label="Email" hint="Enter your email" error="Required" placeholder="user@example.com" />
```

| Prop | Type | Description |
|---|---|---|
| `label` | `string` | Input label |
| `hint` | `string` | Helper text (shown when no error) |
| `error` | `string` | Error message (replaces hint, adds error style) |
| ... | `InputHTMLAttributes` | Native input attrs |

#### Select
```tsx
<Select label="Status" error="Required">
  <option value="active">Active</option>
</Select>
```

| Prop | Type | Description |
|---|---|---|
| `label` | `string` | Select label |
| `hint` | `string` | Helper text |
| `error` | `string` | Error message |
| ... | `SelectHTMLAttributes` | Native select attrs |

#### Switch
```tsx
<Switch label="Enable notifications" checked={on} onChange={handleToggle} />
```

| Prop | Type | Description |
|---|---|---|
| `label` | `string` | Display label |
| `id` | `string` | Auto-generated from label if omitted |
| ... | `InputHTMLAttributes` (sans `type`) | Native input attrs |

#### Spinner
```tsx
<Spinner size="md" color="var(--op-accent)" />
```

| Prop | Type | Default | Description |
|---|---|---|---|
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Spinner size |
| `color` | `string` | `"var(--op-accent)"` | Spinner accent color |

Also exports `opSpinKeyframes()` helper.

#### Skeleton
```tsx
<Skeleton width="100%" height="1rem" borderRadius="var(--op-radius-md)" />
```

| Prop | Type | Default | Description |
|---|---|---|---|
| `width` | `string \| number` | `"100%"` | Skeleton width |
| `height` | `string \| number` | `"1rem"` | Skeleton height |
| `borderRadius` | `string` | `"var(--op-radius-md)"` | Border radius |
| `style` | `CSSProperties` | — | Additional styles |

Also exports `opShimmerKeyframes()` helper.

---

### Layout Components

#### PageHeader
```tsx
<PageHeader
  title="Leads"
  subtitle="Manage your leads pipeline"
  breadcrumbs={[{ label: "Home", href: "/" }, { label: "Leads" }]}
  actions={<Button variant="primary">New Lead</Button>}
  onBack={() => history.back()}
/>
```

| Prop | Type | Description |
|---|---|---|
| `title` | `string` | Page title |
| `subtitle` | `string` | Optional subtitle |
| `breadcrumbs` | `{ label: string; href?: string }[]` | Breadcrumb trail |
| `actions` | `ReactNode` | Action buttons/controls |
| `onBack` | `() => void` | Show back button |

#### ListPageLayout
```tsx
<ListPageLayout
  title="Accounts"
  subtitle="All CRM accounts"
  actions={<Button>Add Account</Button>}
  filters={<FilterBar ... />}
  loading={false}
  empty={false}
  emptyState={<EmptyState ... />}
>
  <DataGrid ... />
</ListPageLayout>
```

| Prop | Type | Description |
|---|---|---|
| `title` | `string` | Page title |
| `subtitle` | `string` | Optional subtitle |
| `breadcrumbs` | `array` | Breadcrumb trail |
| `actions` | `ReactNode` | Header actions |
| `filters` | `ReactNode` | Filter bar below header |
| `loading` | `boolean` | Show loading skeleton |
| `empty` | `boolean` | Show empty state |
| `emptyState` | `ReactNode` | Custom empty state |
| `onBack` | `() => void` | Show back button |

#### RecordDetailShell
```tsx
<RecordDetailShell
  title={record.name}
  subtitle={record.email}
  breadcrumbs={[...]}
  actions={<Button>Edit</Button>}
  sidebar={<RelatedPanel />}
  tabs={<TabBar />}
  loading={isLoading}
>
  <DetailContent />
</RecordDetailShell>
```

| Prop | Type | Description |
|---|---|---|
| `title` | `string` | Record title |
| `subtitle` | `string` | Optional subtitle |
| `breadcrumbs` | `array` | Breadcrumb trail |
| `actions` | `ReactNode` | Header actions |
| `sidebar` | `ReactNode` | Right sidebar content |
| `tabs` | `ReactNode` | Tab navigation |
| `loading` | `boolean` | Show loading skeleton |
| `onBack` | `() => void` | Show back button |

#### ObjectWorkspace
```tsx
<ObjectWorkspace
  title={record.name}
  subtitle={record.company}
  status={{ label: "Active", color: "green" }}
  actions={<Button>Edit</Button>}
  tabs={[{ id: "overview", label: "Overview", href: "#overview" }]}
  relationshipSummary={<RelationshipSummary />}
>
  <TabContent />
</ObjectWorkspace>
```

| Prop | Type | Description |
|---|---|---|
| `title` | `string` | Object title |
| `subtitle` | `string` | Optional subtitle |
| `breadcrumbs` | `array` | Breadcrumb trail |
| `status` | `{ label: string; color: string }` | Status badge |
| `actions` | `ReactNode` | Header actions |
| `tabs` | `ObjectTabConfig[]` | Tab configuration |
| `loading` | `boolean` | Show loading skeleton |
| `error` | `Error \| null` | Error state |
| `empty` | `boolean` | Empty state |
| `onBack` | `() => void` | Show back button |
| `relationshipSummary` | `ReactNode` | Relationship summary card |

#### Grid
```tsx
<Grid columns={3} gap="md">
  <div>Item 1</div>
  <div>Item 2</div>
  <div>Item 3</div>
</Grid>
```

| Prop | Type | Default | Description |
|---|---|---|---|
| `columns` | `number` | `2` | Number of grid columns |
| `gap` | `"sm" \| "md" \| "lg"` | `"md"` | Gap between cells |

#### Stack
```tsx
<Stack gap="lg">
  <div>Item 1</div>
  <div>Item 2</div>
</Stack>
```

| Prop | Type | Default | Description |
|---|---|---|---|
| `gap` | `"xs" \| "sm" \| "md" \| "lg" \| "xl"` | `"md"` | Vertical gap |

#### Inline
```tsx
<Inline gap="sm" align="center" wrap={true}>
  <Button>Edit</Button>
  <Button variant="danger">Delete</Button>
</Inline>
```

| Prop | Type | Default | Description |
|---|---|---|---|
| `gap` | `"xs" \| "sm" \| "md" \| "lg" \| "xl"` | `"sm"` | Horizontal gap |
| `align` | `"start" \| "center" \| "end" \| "stretch"` | `"center"` | Vertical alignment |
| `wrap` | `boolean` | `true` | Allow wrapping |

#### Section
```tsx
<Section title="Details" description="Key information" actions={<Button>Edit</Button>}>
  <p>Content goes here</p>
</Section>
```

| Prop | Type | Description |
|---|---|---|
| `title` | `string` | Section header title |
| `description` | `string` | Section description |
| `actions` | `ReactNode` | Header action buttons |
| `children` | `ReactNode` | Body content |

#### Divider
```tsx
<Divider />
```

---

### Pattern Components

#### DataGrid
Virtualized data grid with sorting, filtering, selection, column resize, and bulk actions. Uses `@tanstack/react-virtual` for performance.
```tsx
<DataGrid
  columns={[
    { key: "name", label: "Name", sortable: true, filterable: true, width: 200, render: (v, row) => <strong>{v}</strong> },
    { key: "status", label: "Status", width: 120, cellAlign: "center" },
    { key: "amount", label: "Amount", sortable: true, width: 150, valueFormatter: (v) => formatCurrency(v as number) },
  ]}
  data={records}
  getId={(row) => row.id}
  sortState={sortState}
  onSort={setSortState}
  selectionState={selectionState}
  onSelect={handleSelect}
  onSelectAll={handleSelectAll}
  columnState={columnState}
  onColumnWidthChange={handleColumnResize}
  showFilters={true}
  multiSort={false}
  loading={isLoading}
  error={error}
  emptyMessage="No records found"
  onRowClick={(row) => navigate(row.id)}
  rowHeight={36}
  bulkActions={<Button size="sm">Delete Selected</Button>}
/>
```

| Prop | Type | Description |
|---|---|---|
| `columns` | `DataGridColumn<T>[]` | Column definitions |
| `data` | `T[]` | Row data |
| `getId` | `(row: T) => string` | Unique row ID |
| `sortState` | `SortState[]` | Current sort state |
| `onSort` | `(state: SortState[]) => void` | Sort change handler |
| `filterState` | `FilterState` | Current filter state |
| `onFilter` | `(key: string, value: unknown) => void` | Filter change handler |
| `selectionState` | `SelectionState` | Current selection state |
| `onSelect` | `(id: string) => void` | Row select handler |
| `onSelectAll` | `() => void` | Select all handler |
| `columnState` | `ColumnState[]` | Column widths/visibility |
| `onColumnWidthChange` | `(key: string, width: number) => void` | Column resize handler |
| `loading` | `boolean` | Loading state |
| `error` | `Error \| null` | Error state |
| `showFilters` | `boolean` | Show filter row |
| `multiSort` | `boolean` | Enable multi-column sort |
| `bulkActions` | `ReactNode` | Bulk action toolbar |
| `rowHeight` | `number` | Row height in px |
| `onRowClick` | `(row: T) => void` | Row click handler |

#### AIActionButton
Button that triggers an AI action with optional input prompt and streaming output.
```tsx
<AIActionButton
  actionId="summarize-lead"
  defaultInput="Lead summary"
  context={{ leadId: id }}
  variant="primary"
  size="sm"
  label="Summarize"
  onComplete={(text) => console.log(text)}
  onError={(err) => console.error(err)}
/>
```

| Prop | Type | Description |
|---|---|---|
| `actionId` | `string` | Registered AI action ID |
| `defaultInput` | `string` | Pre-filled input |
| `context` | `Record<string, unknown>` | Context data |
| `label` | `string` | Button label override |
| `variant` | `"primary" \| "secondary" \| "ghost"` | Button variant |
| `size` | `"sm" \| "md" \| "lg"` | Button size |
| `onComplete` | `(text: string) => void` | Success callback |
| `onError` | `(error: string) => void` | Error callback |

#### RelationshipPanel
Displays related records with link/unlink capabilities.
```tsx
<RelationshipPanel
  sourceType="lead"
  sourceId="lead-123"
  relationshipType="has_contact"
  title="Related Contacts"
  linkTargets={[{ type: "contact", label: "Contact" }]}
  onNavigate={(type, id) => navigate(`/${type}/${id}`)}
/>
```

| Prop | Type | Description |
|---|---|---|
| `sourceType` | `string` | Source object type |
| `sourceId` | `string` | Source object ID |
| `relationshipType` | `string` | Filter by relationship type |
| `title` | `string` | Panel title |
| `onNavigate` | `(targetType, targetId) => void` | Click handler for related items |
| `linkTargets` | `{ type: string; label: string }[]` | Available link targets |

#### RelationshipGraph
SVG-based visual relationship graph (zero external dependencies).
```tsx
<RelationshipGraph
  sourceType="account"
  sourceId="acc-123"
  sourceLabel="Acme Corp"
  relationships={relationships}
  onNavigate={(type, id) => navigate(`/${type}/${id}`)}
  width={400}
  height={400}
/>
```

| Prop | Type | Description |
|---|---|---|
| `sourceType` | `string` | Center node type |
| `sourceId` | `string` | Center node ID |
| `sourceLabel` | `string` | Center node label |
| `relationships` | `RelationshipRecord[]` | Relationship data |
| `loading` | `boolean` | Loading state |
| `error` | `string \| null` | Error message |
| `onNavigate` | `(type, id) => void` | Node click handler |
| `width` | `number` | SVG width |
| `height` | `number` | SVG height |

#### Table
Standard HTML table with sort, select, and color-scale cells.
```tsx
<Table
  columns={[{ key: "name", header: "Name", sortable: true }]}
  data={records}
  isLoading={false}
  emptyMessage="No data"
  onRowClick={(row) => navigate(row.id)}
  selectedIds={selected}
  getId={(row) => row.id}
/>
```

#### Form Components
```tsx
<FormField label="Name" error="Required" helper="Enter the full name" required>
  <Input />
</FormField>

<FormSection title="Details" description="Primary information">
  <FormGrid columns={2}>
    <FormField label="First Name"><Input /></FormField>
    <FormField label="Last Name"><Input /></FormField>
  </FormGrid>
</FormSection>

<FormActions align="right">
  <Button variant="secondary">Cancel</Button>
  <Button variant="primary">Save</Button>
</FormActions>
```

#### EmptyState
```tsx
<EmptyState
  icon={<CustomIcon />}
  title="No results found"
  description="Try adjusting your search or filters."
  action={<Button>Create New</Button>}
/>
```

#### FilterBar
```tsx
<FilterBar
  filters={[{ key: "status", label: "Status", value: "Active" }]}
  onRemove={(key) => removeFilter(key)}
  onClear={() => clearFilters()}
>
  <Select onChange={addFilter} />
</FilterBar>
```

#### Pagination
```tsx
<Pagination
  total={150}
  page={1}
  pageSize={20}
  onPageChange={(p) => setPage(p)}
  onPageSizeChange={(s) => setPageSize(s)}
  pageSizeOptions={[10, 20, 50, 100]}
  label="items"
/>
```

#### KpiCard / KpiStrip
```tsx
<KpiCard label="Revenue" value="$1.2M" trend="up" trendValue="+12%" icon={<DollarSign />} />

<KpiStrip items={[
  { label: "Open Deals", value: 45, trend: "up", trendValue: "+5" },
  { label: "Win Rate", value: "34%", trend: "down", trendValue: "-2%" },
]} columns={4} />
```

#### InsightCard
```tsx
<InsightCard
  title="AI Suggestion"
  confidence={0.85}
  dismissKey="lead-123-insight"
  onDismiss={() => {}}
  actions={[{ label: "Apply", onClick: handleApply, primary: true }]}
>
  This lead shows high intent based on recent website activity.
</InsightCard>
```

---

## Contexts & Providers

### ThemeContext
Manages theme (`light` / `night-shift`), density (`compact` / `default` / `comfortable`), accent color, and font size. Persists to localStorage and cross-subdomain cookies. Applies `data-theme` and `data-density` attributes on `<html>`.

```tsx
import { ThemeProvider, useTheme } from "@shared/contexts/ThemeContext";

<ThemeProvider>
  <App />
</ThemeProvider>

// In any component:
const { theme, toggleTheme, density, setDensity, accent, setAccent, fontSize, setFontSize } = useTheme();
```

### AuthContext
Authentication provider that manages login/logout, user state (id, email, role, permissions, moduleRoles, tenant), token refresh, and session hydration. Emits `op:auth:changed` events. Wires `@workspace/api-client-react` auth getters.

```tsx
import { AuthProvider, useAuth } from "@shared/contexts/AuthContext";

const { user, loading, login, logout, refreshUser, isAuthenticated } = useAuth();
```

### AIInteractionContext
AI action registry and SSE streaming execution engine. Listens for `op:ai:action-register` events from microfrontends.

```tsx
import { AIInteractionProvider, useAIInteraction } from "@shared/contexts/AIInteractionContext";

const { registeredActions, executeAction, executionState, resetExecution } = useAIInteraction();
```

### RelationshipRegistryContext
Relationship type registry and CRUD (link, unlink, update). Listens for `op:rel:type-register` events.

```tsx
import { RelationshipRegistryProvider, useRelationshipRegistry } from "@shared/contexts/RelationshipRegistryContext";

const { registeredTypes, getRelationships, link, unlink, updateRelationship } = useRelationshipRegistry();
```

### SearchRegistryContext
Search provider registration and multi-search aggregation. Modules register providers; the GlobalSearch component calls `multiSearch()`.

```tsx
import { SearchRegistryProvider, useSearchRegistry, useRegisterSearchProvider } from "@shared/contexts/SearchRegistryContext";

const { providers, registerProvider, multiSearch } = useSearchRegistry();
```

### TabRegistryContext
Plugin tab registration and object tab merging with permission filtering.

```tsx
import { TabRegistryProvider, useTabRegistry, useObjectTabs } from "@shared/contexts/TabRegistryContext";

const { registeredTabs } = useTabRegistry();
const tabs = useObjectTabs({ objectType: "lead", moduleId: "leads", defaultTabs });
```

### QuickActionsContext
Sidebar quick actions and plugin entry management. Persists to localStorage. Listens for `op:quick-actions:register` events.

```tsx
import { QuickActionsProvider, useQuickActions } from "@shared/contexts/QuickActionsContext";

const { quickActions, plugins, addQuickAction, removeQuickAction, setPlugins } = useQuickActions();
```

### WorkspacePersistenceContext
Persists workspace state per subdomain (active module, sidebar state, active tabs, branch, recent items) via localStorage with 300ms debounce.

```tsx
import { WorkspacePersistenceProvider, useWorkspacePersistence } from "@shared/contexts/WorkspacePersistenceContext";

const { getLastModule, setLastModule, sidebarCollapsed, getRecentItems, addRecentItem, clearAll } = useWorkspacePersistence();
```

### QueryProvider
TanStack Query provider wrapper with pre-configured client.

```tsx
import { QueryProvider } from "@shared/contexts/QueryProvider";

<QueryProvider>
  <App />
</QueryProvider>
```

---

## Hooks

### Shared Hooks

| Hook | Description |
|---|---|
| `usePermissions()` | Check user permissions via `can(action, { module?, route? })`. Uses `useSyncExternalStore` for auth-change reactivity. |
| `useAIAction(actionId)` | Executes an AI action, returns `{ action, execute, state, reset }`. |
| `useAIEntity()` | Derives `{ entityType, entityId }` from the URL pathname. |
| `useAIEntityInsight()` | Polls AI insights endpoint for the current entity (30s default interval). Returns `{ insights, status, error, dismissInsight, refresh }`. |
| `useCachedQuery(key, fetcher, opts?)` | TanStack Query wrapper with 30s stale time, 2 retries. |
| `useCachedMutation(fn, opts?)` | Mutation with optimistic updates and query invalidation on settle. |
| `useCollabStream(entityType, entityId, opts?)` | SSE stream for collaboration events (presence, comments, updates). |
| `useEntityStream(entityType, entityId)` | SSE stream that appends comments/activity to the query cache. |
| `useEventBus()` | Typed EventBus `emit`/`on` access. |
| `useEvent(event, handler, deps?)` | Auto-cleanup EventBus subscription. |
| `useModuleDashboardLayout(module, defaultWidgetIds)` | Manages widget visibility per module, persisted to API. |
| `useModuleRole(module)` | Returns effective role for a module (moduleRoles > global role). |
| `useHasModuleRole(module, roles)` | Returns true if user has one of the required roles. |
| `useNotificationStream()` | SSE notification stream with exponential backoff (2s-30s). Returns `{ liveCount }`. |
| `useOptimisticSave({ mutationFn, onSuccess, onError })` | Save handler with 409 conflict resolution (returns `{ save, isSaving, conflict, resolveConflict, dismissConflict }`). |
| `useRegisterCommands(moduleId, commands)` | Registers commands with shell via CustomEvent bridge. |
| `useRegisterModuleNav(moduleId, items, layout?)` | Registers module navigation tabs/sidebar items. |
| `useRegisterObjectType(moduleId, definition)` | Registers an object type definition with the shell. |
| `useRelationship({ sourceType, sourceId, ... })` | Relationship CRUD with auto-fetch. Returns `{ relationships, loading, error, link, unlink, refresh, availableTypes }`. |
| `useSearchSuggestions(prefix, limit)` | Debounced (200ms) prefix suggestions from all search providers. |
| `useServiceData(endpoint, opts?)` | Generic fetch with stale indicator (30s TTL), manual refresh, optimistic updates. |
| `useSessionScroll(moduleId, containerRef)` | Preserve/restore scroll position in sessionStorage. |
| `useSessionDraft(moduleId, formId)` | Save/load/clear draft form state in sessionStorage. |
| `useTaskOrchestration(plan)` | DAG task execution with `{ execute, progress, isRunning, reset }`. |
| `useWorkspaceLifecycle(moduleId, hooks)` | Register enter/leave/focus lifecycle callbacks. |
| `useSelectModules()` | Returns currently selected modules. |

### UI Kit Hooks

| Hook | Description |
|---|---|
| `useDataGrid(config)` | Data grid state management: sort, filter, selection, column state, pagination. Returns `{ sortState, filterState, selectionState, columnState, sortedData, ... }`. |
| `useDataGridExport(gridRef, filename?)` | Export DataGrid to CSV. |
| `usePinnedColumns(columns)` | Pinned columns state management. |
| `useDisclosure(initial?)` | `{ isOpen, open, close, toggle }` state. |
| `useDensity()` | Reads `data-density` from DOM via MutationObserver. |
| `useShortcut(keys, handler, modifiers?)` | Global keyboard shortcut listener. |

---

## Utility Functions

### Formatters
```tsx
import { formatDate, formatNumber, formatCurrency } from "@shared/src/lib/formatters";

formatDate("2024-01-15");                      // "Jan 15, 2024" (locale-aware)
formatNumber(1234567.89);                       // "1,234,567.89"
formatCurrency(1234.5, "USD");                  // "$1,234.50"
```

### Access Control
```tsx
import { canAccess, canAccessFrom } from "@shared/lib/accessControl";

canAccess(user, "/leads", "leads", null, ["sales_rep"], ["crm:read"]);
```

### EventBus (Framework-Agnostic)
```tsx
import { appEventBus, emit, on, createBridgeAdapter } from "@shared/lib/eventBus";

const unsub = on("op:my-event", (payload) => console.log(payload));
emit("op:my-event", { id: "123" });
unsub();

// Bridge adapter links EventBus to window CustomEvent
const cleanup = createBridgeAdapter(appEventBus, { prefix: "op:" });
```

### Task Orchestrator (Framework-Agnostic)
```tsx
import { executePlan, TaskDefinition } from "@shared/lib/taskOrchestrator";

const plan = {
  id: "import-contacts",
  label: "Import Contacts",
  tasks: [
    { id: "validate", label: "Validate CSV", execute: async (ctx) => {...} },
    { id: "import", label: "Import", dependsOn: ["validate"], execute: async (ctx) => {...} },
  ],
};
const result = await executePlan(plan, { file: csvData });
```

### Query Client
```tsx
import { appQueryClient, queryKey, invalidateModule, invalidateResource } from "@shared/lib/queryClient";

const key = queryKey("leads", "list", { status: "open" });
await invalidateModule("leads");
```

### Workspace Storage (Framework-Agnostic)
```tsx
import { loadWorkspaceState, saveWorkspaceState } from "@shared/lib/workspaceStorage";

const state = loadWorkspaceState("leads");
saveWorkspaceState({ ...state, sidebarCollapsed: true }, "leads");
```

### Domain Utilities
```tsx
import { getBaseDomain, authUrl, redirectToSubdomain, redirectToLogin } from "@shared/lib/domain";

const base = getBaseDomain();                      // "opseron.com"
const url = authUrl("/login");                     // "https://auth.opseron.com/login"
redirectToSubdomain("leads", "/list");             // Navigate to leads subdomain
```

### API Client
```tsx
import api, { setToken, getToken, clearAuth, setTenantId } from "@shared/lib/apiClient";

setToken("eyJ...");
const { data } = await api.get("/api/leads");
const { data: created } = await api.post("/api/leads", { name: "New Lead" });
```

### Auth Fetch
```tsx
import { authFetch, widgetFetch } from "@shared/lib/authFetch";

const res = await authFetch("/api/data");
const widgetRes = await widgetFetch("/api/widget-data", tenantId);
```

### Other Utilities
| Function | Source | Description |
|---|---|---|
| `isUuid(str)` | `lib/isUuid.ts` | Validates UUID format |
| `unwrapArray(value)` | `lib/unwrapArray.ts` | Unwraps nested array responses |

---

## Bridge Protocol (Microfrontend Communication)

All bridges use `window.dispatchEvent` / `window.addEventListener` with `CustomEvent` for cross-bundle communication.

| Bridge | Events | Usage |
|---|---|---|
| `commandBridge.ts` | `op:command:register`, `op:command:unregister` | Command palette registration |
| `searchBridge.ts` | `op:search:provider-register`, `op:search:provider-unregister` | Global search provider registration |
| `objectTypeBridge.ts` | `op:object-type:register`, `op:object-type:unregister` | Object type definition registration |
| `aiBridge.ts` | `op:ai:action-register`, `op:ai:action-unregister` | AI action registration |
| `relationshipBridge.ts` | `op:rel:type-register`, `op:rel:type-unregister` | Relationship type registration |
| `tabRegistryBridge.ts` | `op:object-tab:register`, `op:object-tab:unregister` | Plugin tab registration |
| `moduleNavBridge.ts` | `op:module-nav:register`, `op:module-nav:clear` | Module navigation registration |
| `moduleLifecycleBridge.ts` | `op:module-lifecycle:register`, `op:module-lifecycle:unregister` | Lifecycle hook registration |
| `eventBus.ts` | All `op:*` events | Typed EventBus with bridge adapter |

---

## Styling Approach

The design system uses **CSS custom properties** (`--op-*` tokens) with a **BEM-like class naming convention**.

### Token System (`--op-*`)

Tokens are defined in `ui-kit/tokens/` and loaded via `global.css`:

| Token File | Categories |
|---|---|
| `colors.css` | Brand, accent, surface, text, semantic (success/warning/danger/info), sidebar, gray scale, chart, integration, badge colors |
| `typography.css` | Font families, sizes (xs-3xl), weights, leading, tracking |
| `spacing.css` | Space scale (0-24), gap, inset, row-height, density |
| `radii.css` | Border radius (none-full) |
| `shadows.css` | Shadow elevation (xs-2xl), card, dialog, dropdown, focus |
| `motion.css` | Duration, easing, z-index layers |

### CSS Architecture

- **`global.css`** — `@layer` cascade (reset, tokens, components, utilities, overrides). Includes Inter font, box-sizing reset, body defaults, scrollbar styling, focus-visible ring, Night Shift dark mode, density variants, responsive breakpoints, SLDS legacy utilities, and brute-force inline-style overrides for dark mode.
- **`components.css`** — BEM component classes (`op-section-card`, `op-kanban-*`, `op-btn`, `op-filter-bar`, `op-badge`, `op-skeleton`, grid utilities, spacing/typography utilities, `rds-*` record detail shell classes, night-shift overrides). Also includes all migration utility classes (`op-flex-*`, `op-grid-*`, `op-p-*`, `op-m-*`, etc.).
- **`ui-kit/styles.css`** — Component classes for ui-kit primitives (`op-btn`, `op-badge`, `op-card`, `op-input`, `op-select`, `op-switch`, `op-table`, `op-skeleton`, `op-empty-state`, `op-pagination`, `op-kpi`, `op-spinner`, `op-stack`, `op-inline`, `op-grid`, `op-section`, `op-page-header`, `op-filter-bar`, `op-form-field`, `op-divider`, `op-overlay`, `op-alert`, `op-link`, `op-slide-over`, `op-field-list`, `op-drop-zone`, `op-chip`) plus responsive breakpoints, reduced-motion, and utility classes.
- **`utilities.css`** — Simple flex/gap/text/spacing utilities.
- **`slds-tokens.css`** — Legacy SLDS token aliases.
- **`rtl.css`** — RTL language support.

### Class Naming Convention

```
op-{component}            Block     → .op-card, .op-btn, .op-badge
op-{component}__{element} Element   → .op-card__header, .op-section__body
op-{component}--{modifier}Modifier  → .op-btn--primary, .op-badge--success
op-{property}--{value}    Utility   → .op-grid--3, .op-stack--gap-lg
```

### Theme & Density

- **Light mode** is the default.
- **Night Shift** (`[data-theme="night-shift"]`) — warmer dark palette, activated by `ThemeContext.tsx`.
- **Density** (`[data-density="compact"]` / `[data-density="comfortable"]`) — scales all `--op-*` space and text tokens proportionally.
- **`@media (prefers-color-scheme: dark)`** — fallback system dark mode unless `data-theme="light"` is explicitly set.
- **`@media (prefers-reduced-motion: reduce)`** — disables all animations and transitions.

### Responsive Grids

- `.grid-2` through `.grid-5` — equal-column grids, collapse to 1 column on mobile.
- `.grid-weighted` — preserves inline `gridTemplateColumns` on desktop, collapses on mobile.
- `.layout-sidebar`, `.grid-detail`, `.version-list-*` — predefined grid templates.
- Mobile breakpoint: `@media (max-width: 767px)` with `!important` overrides.

---

## Extension Framework

The extension framework supports pluggable modules (marketplace, custom, private) that inject UI into defined slots.

### Types
- **`ExtensionManifest`** — id, name, version, publisher, category, source, icon, contributions (routes, slots, webhooks, scopes, settingsPanel).
- **`ExtensionSlotId`** — predefined slots like `"topbar.right"`, `"record.lead.sidebar"`, `"dashboard.widgets"`, `"settings.section"`, `"command.palette"`, etc.
- **`ExtensionContribution`** — routes, slots, webhooks, scopes, settingsPanel.

### Usage
```tsx
// Host module rendering extensible slots
import { ExtensionSlot } from "@shared/extensions";

<ExtensionSlot slot="record.lead.sidebar" context={{ leadId: id }} fallback={<DefaultSidebar />} />

// Consuming extensions
import { useExtensions } from "@shared/extensions";

const { installed, install, uninstall, enable, disable } = useExtensions();
```

---

## i18n / Localization

Powered by **i18next** + **react-i18next** with **browser language detection**.

- **6 languages**: en, fr, zh, ar, es, de
- **Split namespaces**: ~50 namespace files per language (nav.json, actions.json, common.json, settings.json, etc.)
- **Backward compatibility**: All split namespaces are merged into the `common` namespace for `t("nav.home")` syntax
- **RTL support**: Arabic (`ar`) uses RTL direction via `dir` attribute on `<html>`
- **Language persistence**: Stored in `localStorage` key `i18n_language`; synced with auth service on login

```tsx
import { useTranslation } from "react-i18next";
import { setLanguage, SUPPORTED_LANGUAGES } from "@shared/src/i18n";

const { t } = useTranslation();
const { t: dashboardT } = useTranslation("dashboard");

setLanguage("fr");  // Persists to localStorage
```

---

## Configuration

### package.json
- **Name**: `@Opseron/frontend-shared`
- **Private**: `true`
- **Scripts**: `storybook`, `build-storybook`

### tsconfig.json
- **Target**: ES2020
- **Module**: ESNext
- **Module Resolution**: bundler
- **JSX**: react-jsx
- **Strict**: true
- **Paths**: `@workspace/api-client-react` aliased, `@shared/*` aliased to project root

### Build
This is a **source-level shared library** consumed directly by microfrontends via Vite's module resolution (not built as a separate package). Each microfrontend's Vite build resolves imports from `frontend/shared/` directly.

### Peer Dependencies
- `@tanstack/react-query ^5.0.0`
- `react`, `react-dom`
- `react-router-dom ^6.0.0`

---

## How to Use

### Importing Styles
In the microfrontend's `main.tsx` (or root entry):
```tsx
import "../../shared/styles/global.css";
```

Or for individual layers:
```tsx
import "../../shared/styles/global.css";      // Tokens, reset, theme
import "../../shared/styles/components.css";   // BEM component classes
import "../../shared/styles/utilities.css";    // Simple utilities
```

### Importing Components
```tsx
// From ui-kit (preferred for new code)
import { Button, Card, Badge, DataGrid, AIActionButton } from "@shared/ui-kit";
import { PageHeader, Stack, Grid, Section } from "@shared/ui-kit";

// From src index (legacy/deprecated surface)
import { RecordDetailShell, CopilotPanel, ActivityTimeline, useOptimisticSave } from "@shared/src";
```

### Importing Contexts
```tsx
import { ThemeProvider, useTheme } from "@shared/contexts/ThemeContext";
import { AuthProvider, useAuth } from "@shared/contexts/AuthContext";
import { QueryProvider } from "@shared/contexts/QueryProvider";
```

### Importing Hooks
```tsx
import { usePermissions, useCachedQuery, useRelationship } from "@shared/hooks";
import { useDisclosure, useShortcut, useDataGrid } from "@shared/ui-kit";
```

### Importing Lib Utilities
```tsx
import { appEventBus, emit, on } from "@shared/lib/eventBus";
import { executePlan } from "@shared/lib/taskOrchestrator";
import { appQueryClient, queryKey } from "@shared/lib/queryClient";
import { getBaseDomain, redirectToSubdomain } from "@shared/lib/domain";
import { formatDate, formatCurrency } from "@shared/src/lib/formatters";
```

### Importing Extensions
```tsx
import { ExtensionSlot, useExtensions } from "@shared/extensions";
```

---

## Dependencies

### Runtime Dependencies
| Package | Version | Purpose |
|---|---|---|
| `@emotion/react` | ^11.14.0 | MUI styling engine |
| `@emotion/styled` | ^11.14.1 | MUI styled API |
| `@mui/material` | ^9.2.0 | MUI components |
| `@mui/system` | ^9.2.0 | MUI system utilities |
| `@mui/x-charts` | ^9.10.0 | MUI X charts |
| `@workspace/api-client-react` | workspace:* | Generated API client |
| `date-fns` | catalog: | Date manipulation |
| `i18next` | ^23.0.0 | Internationalization |
| `i18next-browser-languagedetector` | ^8.0.0 | Language detection |
| `lucide-react` | catalog: | Icons |
| `react-i18next` | catalog: | React i18n binding |
| `react-icons` | ^5.7.0 | Additional icons |
| `react-markdown` | ^10.1.0 | Markdown rendering |
| `recharts` | ^2.15.4 | Charting library |

### Dev Dependencies
| Package | Version | Purpose |
|---|---|---|
| `@storybook/addon-a11y` | ^8.6.0 | Accessibility checks |
| `@storybook/addon-essentials` | ^8.6.0 | Storybook essentials |
| `@storybook/react` | ^8.6.0 | React renderer |
| `@storybook/react-vite` | ^8.6.0 | Vite integration |
| `@tanstack/react-query` | catalog: | Data fetching |
| `@tanstack/react-virtual` | ^3.14.6 | Virtualization |
| `@types/react` | catalog: | React types |
| `@vitejs/plugin-react` | catalog: | Vite React plugin |
| `react-router-dom` | ^6.27.0 | Routing |
| `storybook` | ^8.6.0 | Component explorer |
| `vite` | catalog: | Bundler |

### Peer Dependencies (must be provided by consumer)
- `@tanstack/react-query ^5.0.0`
- `react` (any)
- `react-dom` (any)
- `react-router-dom ^6.0.0`
