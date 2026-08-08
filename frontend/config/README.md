# @Opseron/frontend-config

**Opseron Configuration & Settings Microfrontend**

The Config microfrontend provides the administration UI for platform-wide settings: custom fields, custom objects, form definitions, approval workflows, feature flags, and scheduled job monitoring. It is one of several microfrontends composing the Opseron shell.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | React 18.3 |
| Language | TypeScript 5.6 |
| Build | Vite 5.4 + `@vitejs/plugin-react` |
| Routing | react-router-dom 6.27 |
| Data Fetching | TanStack React Query (QueryClient) |
| API Client | `@workspace/api-client-react` (workspace) + `customFetch` helper |
| Icons | lucide-react |
| i18n | react-i18next (shared i18n instance at `@shared/src/i18n`) |
| Notifications | sonner (toast library) |
| Dates | date-fns |
| Deployment | nginx (Docker) |

---

## Architecture

```
frontend/config/
├── dist/                  # Production build output
├── node_modules/
├── src/
│   ├── pages/             # Route-level page components
│   ├── widgets/           # Dashboard widget registration
│   ├── widgets.ts         # Insight-style widget registration
│   ├── App.tsx            # Root component: routing, QueryClient, module nav
│   ├── main.tsx           # Entry point
│   └── index.css          # Module-specific CSS (minimal)
├── index.html             # HTML shell
├── nginx.conf             # Docker nginx config
├── package.json
├── tsconfig.json
├── tsconfig.node.json
└── vite.config.ts
```

### Module Layout

The shell provides a `<div class="module-layout">` wrapper. The Config app renders into `<main class="module-content">`. Navigation tabs are registered via the `moduleNavBridge` shared module so the shell's top-level nav displays links to each Config page.

### Lazy Loading

All page components use `React.lazy()` + `<React.Suspense>` for code splitting. Each page is a separate chunk in the production build.

---

## Routes & Pages

All routes are defined in `App.tsx` under the `/config` base path (the shell mounts this microfrontend at `/config`).

| Route | Page Component | Description |
|---|---|---|
| `/config` | redirect → `custom-fields` | Index redirects to Custom Fields |
| `/config/custom-fields` | `CustomFieldsList` | CRUD for tenant-specific custom metadata fields |
| `/config/custom-objects` | `CustomObjectsList` | CRUD for custom data schema definitions |
| `/config/custom-objects/:id` | `CustomObjectDetail` | Edit schema fields for a custom object |
| `/config/forms` | `FormsList` | CRUD for form definitions (published/draft) |
| `/config/forms/:id` | `FormDefinitionDetail` | Visual form builder with field groups + live preview |
| `/config/approval-workflows` | `ApprovalWorkflows` | Manage automated approval workflows with triggers + steps |
| `/config/feature-flags` | `FeatureFlags` | Toggle experimental features per tenant |
| `/config/jobs` | `JobScheduler` | Monitor BullMQ queues + trigger manual runs |

### Navigation Tabs (`CONFIG_SUBNAV`)

Label | Route
---|---
Dashboard | `/config`
Custom Fields | `/config/custom-fields`
Custom Objects | `/config/custom-objects`
Form Builder | `/config/forms`
Approval Workflows | `/config/approval-workflows`
Feature Flags | `/config/feature-flags`
Scheduled Jobs | `/config/jobs`

---

## Pages & Subcomponents

### `CustomFieldsList` (`pages/CustomFieldsList.tsx`)

Lists and creates custom fields (tenant-specific metadata fields attached to platform entities).

**State:** `showForm` (boolean), `form` (field creation form data)

**Columns:** fieldName, entityType, dataType, required, createdAt

**Subcomponents:**
- `DataTable<CustomField>` — shared table component

**Custom Field Data Types:** text, number, date, boolean, select, multi_select

**Supported Entities:** lead, contact, account, opportunity, order, ticket

**API Mutations:** `useCreateCustomField` (auto-invalidates query on success)

---

### `CustomObjectsList` (`pages/CustomObjectsList.tsx`)

Lists, creates, and deletes custom object schemas. Prevents deletion if records exist.

**State:** `showForm` (boolean), `form` (schema creation), `deleteTarget` (schema + record count), `isDeleting`

**Columns:** objectName (link), pluralLabel, fields count, createdAt, delete action

**Subcomponents:**
- `DataTable<CustomObjectSchema>`
- `DeleteDialog` — inline modal, shows alert if records exist

**DeleteDialog Props:**
| Prop | Type | Description |
|---|---|---|
| schema | `CustomObjectSchema` | Schema to delete |
| recordCount | `number` | Existing record count (blocks deletion if > 0) |
| onConfirm | `() => void` | Confirm deletion callback |
| onCancel | `() => void` | Close dialog |
| isDeleting | `boolean` | Loading state |

**API Mutations:** `useCreateCustomObjectSchema`, `DELETE` via `customFetch`

---

### `CustomObjectDetail` (`pages/CustomObjectDetail.tsx`)

Views and edits the field schema for a single custom object. Supports adding, editing, and reordering fields.

**State:** `editingField` (FieldDef or null or "new"), `isSaving`

**Subcomponents:**
- `FieldRow` — table row for a field definition
  - **Props:** `field: FieldDef`, `onEdit: (field: FieldDef) => void`
- `FieldEditor` — inline form for creating/editing a field
  - **Props:** `initial: FieldDef | null`, `onSave: (field: FieldDef) => void`, `onCancel: () => void`, `isSaving: boolean`
  - Shows comma-separated options input when dataType is "select"

**Field Data Types:** text, number, boolean, date, select, relation

**API:** `GET /api/config/custom-objects`, `GET /api/config/custom-objects/:objectName`, `PATCH /api/config/custom-objects/:objectName`

---

### `FormsList` (`pages/FormsList.tsx`)

Lists form definitions with status and publish action.

**State:** `showForm` (boolean), `form` (name), `publishingId` (string | null)

**Columns:** name, fieldGroups count, status (draft/published), createdAt, Publish button

**API Mutations:** `useCreateForm`, `POST /api/config/forms/:id/publish`

---

### `FormDefinitionDetail` (`pages/FormDefinitionDetail.tsx`)

Visual form builder with drag-free reordering (up/down buttons), live preview via `FormRenderer`.

**State:** `groups` (FieldGroup[]), `isSaving`, `isPublishing`, `publishedConfirm`, `newGroupName`, `showAddGroup`

**Subcomponents:**
- `GroupEditor` — collapsible editor for a single field group
  - **Props:**
    | Prop | Type |
    |---|---|
    | group | `FieldGroup` |
    | allFields | `CustomField[]` |
    | isFirst | `boolean` |
    | isLast | `boolean` |
    | onMoveUp | `() => void` |
    | onMoveDown | `() => void` |
    | onRename | `(name: string) => void` |
    | onDelete | `() => void` |
    | onAddField | `(field: CustomField) => void` |
    | onRemoveField | `(memberId: string) => void` |
    | onMoveFieldUp | `(idx: number) => void` |
    | onMoveFieldDown | `(idx: number) => void` |
- `FieldPicker` — modal for selecting fields to add
  - **Props:**
    | Prop | Type |
    |---|---|
    | fields | `CustomField[]` |
    | existingIds | `Set<string>` |
    | onAdd | `(field: CustomField) => void` |
    | onClose | `() => void` |
- `FormRenderer` — shared `@shared/components/forms/FormRenderer`

**API:** `GET /api/config/forms/:id`, `POST /api/config/forms/:id/field-groups`, `PUT /api/config/forms/:id/field-groups/:id`, `DELETE /api/config/forms/:id/field-groups/:id`, `POST /api/config/forms/:id/publish`

---

### `ApprovalWorkflows` (`pages/ApprovalWorkflows.tsx`)

Full CRUD for approval workflows with search, filter, duplicate, and detail view.

**State:** `searchQuery`, `statusFilter` (all/active/inactive), `showCreateModal`, `editingWorkflow`, `viewingWorkflow`

**Columns:** Workflow Name, Entity Type, Status, Escalation (hrs), Created, Actions

**Subcomponents:**
- `WorkflowModal` — create/edit form for workflow
  - **Props:**
    | Prop | Type |
    |---|---|
    | title | `string` |
    | initialData | `Workflow` (optional) |
    | onClose | `() => void` |
    | onSubmit | `(data: { name, entityType, description?, isActive? }) => void` |
    | isLoading | `boolean` |
  - Fields: name, entityType, description, isActive checkbox
- `WorkflowDetailModal` — read-only detail view
  - **Props:**
    | Prop | Type |
    |---|---|
    | workflow | `Workflow` |
    | onClose | `() => void` |
    | onEdit | `() => void` |
    | onDuplicate | `(e) => void` |
    | onDelete | `(e) => void` |
  - Shows: description, entityType, status, escalation timeout, created/updated timestamps

**Supported Entity Types:** Lead, Opportunity, Account, Contact, Task

**API:** `GET /api/config/approval-workflows`, `POST`, `PATCH /:id`, `DELETE /:id`

---

### `FeatureFlags` (`pages/FeatureFlags.tsx`)

Manages per-tenant feature flags consumed by all services via `getFeatureFlag()`.

**State:** `showForm`, `form` (flagKey, enabled, description), `formError`, `deletingKey`

**Subcomponents:**
- `FlagStatusBadge` — clickable badge toggling enabled/disabled
  - **Props:** `enabled: boolean`, `onToggle: () => void`, `disabled: boolean`, `isPending: boolean`
- `DeleteConfirm` — inline confirm/cancel for deletion
  - **Props:** `onConfirm: () => void`, `onCancel: () => void`, `isPending: boolean`
- `EmptyState` — icon + message for empty/error states
- `LoadingState` — spinner + "Loading flags…"
- `AlertBanner` — info banner about flag propagation

**API:** `GET /api/config/feature-flags`, `POST`, `PATCH /:flagKey`, `DELETE /:flagKey`

---

### `JobScheduler` (`pages/JobScheduler.tsx`)

Monitors all BullMQ job queues with KPI cards, category filtering, search, and manual trigger.

**State:** `triggeringQueue`, `triggerError`, `triggerSuccess`, `filterCategory`, `search`

**Subcomponents:**
- `KPICard` — stat card for aggregate metrics
  - **Props:** `label: string`, `value: number`, `color: string`, `isLoading: boolean`
- `StatPill` — colored badge for queue stat counts
  - **Props:** `label: string`, `value: number`, `color: string`
- `CategoryBadge` — colored badge for job category
  - **Props:** `category: string`
- `FilterBar` — search input + category filter buttons
  - **Props:** `search`, `onSearchChange`, `categories: string[]`, `activeCategory`, `onCategoryChange`
- `JobRow` — single queue row with stat pills + run button
  - **Props:** `job`, `category`, `schedule`, `isTriggering`, `triggerMutationPending`, `onTrigger`, `onConfirm`, `onCancel`
- `EmptyState` / `LoadingState` / `AlertBanner`

**Job Categories:** Finance, Commerce, Sales, Reports, Operations, HR, CRM, Service, Config, Notifications, Analytics, Marketing

**Known Jobs (25+):** depreciation-monthly, contract-renewal-check, invoice-overdue-check, lead-score-recompute, report-scheduled-delivery, mrp-demand-refresh, leave-accrual, recurring-entries, activity-due-check, account-health-recompute, maintenance-schedule-check, approval-escalation-check, ai-recommendation-refresh, daily-notification-digest, cash-flow-forecast, anomaly-detection, churn-risk-scoring, inventory-optimization, sales-performance-analysis, exchange-rate-refresh, monthly-revenue-view-refresh, invoice-aging-view-refresh, pipeline-value-view-refresh, stock-valuation-view-refresh, campaign-execution

**API:** `GET /api/admin/jobs`, `POST /api/jobs/:queueName/run`

**Auto-refresh:** Polls every 30s (TanStack Query `refetchInterval`)

---

## Shared Dependencies

The Config microfrontend relies heavily on the shared library at `@shared/`:

| Import | Source | Usage |
|---|---|---|
| `@shared/hooks/useRegisterModuleNav` | `frontend/shared` | Registers tab navigation in shell |
| `@shared/lib/moduleNavBridge` | `frontend/shared` | Navigation bridge types |
| `@shared/components/data/DataTable` | `frontend/shared` | Generic data table with columns, loading, empty state |
| `@shared/components/forms/FormRenderer` | `frontend/shared` | Renders form field groups for live preview |
| `@shared/lib/apiClient` | `frontend/shared` | Axios-based API client |
| `@shared/lib/authFetch` | `frontend/shared` | Authenticated fetch wrapper (widgetFetch) |
| `@shared/components/widgets/KpiRenderer` | `frontend/shared` | KPI card display for dashboard widgets |
| `@shared/components/widgets/BarChartWidget` | `frontend/shared` | Bar chart display |
| `@shared/components/widgets/DonutWidget` | `frontend/shared` | Donut chart display |
| `@shared/styles/*.css` | `frontend/shared` | Global tokens, component styles, utilities |
| `@shared/src/i18n` | `frontend/shared` | i18next instance initialization |
| `@workspace/api-client-react` | `lib/api-client-react` | Auto-generated React hooks + query keys |

---

## State Management

- **Server state:** TanStack React Query (`QueryClient` in `App.tsx`)
  - Defaults: `staleTime: 30_000` (30s), `retry: 1`
  - Each page manages its own query keys and mutations
- **Local UI state:** React `useState` within page components
- **No global state library** (no Redux, Zustand, etc.)

---

## Styling

- **CSS Custom Properties:** All tokens use `var(--op-*)` convention
- **Global styles:** `global.css`, `components.css`, `utilities.css` from shared
- **Module styles:** Minimal `index.css` (mostly placeholder)
- **Op pattern classes:** `op-page`, `op-page-header`, `op-page-title`, `op-page-subtitle`, `op-section-card`, `op-btn`/`op-btn--*`, `op-badge`/`op-badge--*`, `op-input`, `op-form-grid`, `op-form-field`, `op-modal`, `op-data-table`, `op-filter-bar`, `op-alert`, `op-empty-state`, `op-stat-card`, `op-spinner`, `op-text-muted`, `op-code`, etc.
- **Inline styles:** Limited to dynamic values (colors, spacing via `var(--op-space-*)`)

---

## Dashboard Widgets

Two widget registration files exist:

### `src/widgets.ts` — Insight Widgets (shell's `widgetRegistry`)

| Widget ID | Title | Type | Description |
|---|---|---|---|
| `config-platform-health` | Platform Health | insight | Module count, users, onboarding status, storage usage |
| `config-integration-health` | Integration Health | insight | Integration status, API key count, audit log |

Both require `admin` role + `config:read` permission. Uses `InsightRenderer` component.

### `src/widgets/index.ts` — Legacy Widgets (KPI/Bar/Donut renderers)

| Widget ID | Title | Type |
|---|---|---|
| `config.active-modules` | Active Modules | kpi |
| `config.module-adoption` | Module Adoption | bar-chart |
| `config.role-distribution` | User Role Distribution | donut |

Uses `widgetFetch` for auth + `KpiRenderer`/`BarChartWidget`/`DonutWidget` from shared.

---

## Configuration

### Vite Config (`vite.config.ts`)
- **Plugin:** `@vitejs/plugin-react`
- **Aliases:** `@shared` → `../shared`, `@` → `./src`
- **Dedupe:** react, react-dom, react-router-dom, @tanstack/react-query, i18next, react-i18next
- **Proxy:** `/api` → `http://localhost:3000` (dev server)

### TypeScript (`tsconfig.json`)
- Target: ES2020, JSX: react-jsx
- Module resolution: bundler
- Paths: `@/*` → `./src/*`, `@shared/*` → `../shared/*`, `@workspace/api-client-react` → workspace lib
- Strict mode enabled

### Docker / Production (`nginx.conf`)
- Serves static files from `/usr/share/nginx/html`
- SPA fallback: `try_files $uri $uri/ /index.html`
- Listens on port 80

---

## Local Development

```bash
# Start dev server (port 5189)
npm run dev

# Type check + build
npm run build

# Preview production build
npm run preview
```

The dev server runs on port **5189** and proxies `/api` requests to `http://localhost:3000`.

---

## Dependencies

### Production
| Package | Source |
|---|---|
| react, react-dom | npm (^18.3.1) |
| react-router-dom | npm (^6.27.0) |
| @tanstack/react-query | catalog (shared workspace version) |
| react-i18next | catalog |
| lucide-react | catalog |
| @workspace/api-client-react | workspace link |
| axios | catalog |
| sonner | catalog |
| date-fns | catalog |

### Dev
| Package | Version |
|---|---|
| @types/react | ^18.3.12 |
| @types/react-dom | ^18.3.1 |
| @vitejs/plugin-react | ^4.3.3 |
| typescript | ^5.6.3 |
| vite | ^5.4.10 |
