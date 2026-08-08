# @Opseron/frontend-reports

> Reports microfrontend — analytics dashboards, custom report builder, scheduled report delivery, and drill-down exploration.

---

## Purpose

The Reports module provides a full reporting lifecycle: defining metric/dimension reports, building custom ad-hoc reports with drag-and-drop fields/filters/aggregates, visualizing results (table, bar, line charts), scheduling automated delivery, and drilling into individual data points. It also exposes shell-level dashboard widgets (pipeline health, schedule compliance, generation volume, usage by module).

---

## Tech Stack

| Concern          | Library / Tool                          |
| ---------------- | --------------------------------------- |
| Framework        | React 18.3                              |
| Language         | TypeScript 5.6                          |
| Build tool       | Vite 5.4                                |
| Routing          | React Router DOM 6.27                   |
| Server state     | TanStack Query 5 (React Query)          |
| i18n             | react-i18next (shared catalog)          |
| Icons            | lucide-react                            |
| HTTP client      | Axios (shared `@shared/lib/apiClient`)  |
| Date formatting  | date-fns                                |
| Toasts           | sonner                                  |
| Charts (widgets) | MUI X-Charts (LineChart, BarChart)      |
| Package manager  | pnpm (workspace)                        |
| Dev server port  | 5191                                    |

---

## Architecture

The Reports app is a **Vite-hosted microfrontend** within the Opseron monorepo (`@Opseron/frontend-reports`). It mounts in a `<BrowserRouter>` from the shell, registers its tab navigation via the **ModuleNavBridge** event system, and uses a local `QueryClientProvider` for server-state caching. Shared UI components (DataTable, KPI renderers, chart widgets) live in `frontend/shared`. Dashboard widgets are registered into the shell's `WidgetRegistry` via `registerModuleWidgets()`.

```
shell (BrowserRouter)
 └─ reports microfrontend
     ├─ QueryClientProvider
     │    └─ module-layout > module-content
     │         ├─ /reports          → ReportsDashboard
     │         ├─ /reports/scheduled → ScheduledReports
     │         ├─ /reports/scheduled/new → ScheduleForm
     │         ├─ /reports/builder   → ReportBuilder
     │         └─ /reports/:id       → ReportDetail
     └─ WidgetRegistry
          ├─ reports-pipeline-health     → InsightRenderer
          ├─ reports-schedule-compliance → InsightRenderer
          ├─ reports.generated-count     → KpiRenderer
          ├─ reports.volume-trend        → AreaChartRenderer
          └─ reports.usage-by-module     → BarChartRenderer
```

---

## Folder Tree

```
frontend/reports/
├── index.html                  # Entry HTML + JSON-LD structured data
├── nginx.conf                  # SPA fallback (try_files → /index.html)
├── package.json                # Deps & scripts
├── tsconfig.json               # TS config (paths: @/, @shared, @workspace/api-client-react)
├── tsconfig.node.json          # TS config for vite.config.ts
├── vite.config.ts              # Vite config (proxy /api + /api/reports, alias, dep dedupe)
├── dist/                       # Production build output
├── node_modules/
└── src/
    ├── main.tsx                # Entry: i18n init, BrowserRouter, style imports
    ├── App.tsx                 # Routes, QueryClientProvider, module nav registration
    ├── index.css               # Module-specific styles (token-based via --op-*)
    ├── widgets.ts              # Shell-level insight widgets (pipeline health, schedule compliance)
    ├── widgets/
    │   └── index.ts            # Legacy widget registrations (KPI, area chart, bar chart)
    └── pages/
        ├── ReportsDashboard.tsx  # Live dashboard of saved reports
        ├── ScheduledReports.tsx  # List of delivery schedules
        ├── ScheduleForm.tsx      # Create new schedule form
        ├── ReportBuilder.tsx     # Custom report builder with drag-and-drop
        └── ReportDetail.tsx      # Single report view with drill-down
```

---

## Routes / Pages

| Route                     | Component          | Description                                         |
| ------------------------- | ------------------ | --------------------------------------------------- |
| `/reports`                | `ReportsDashboard` | Grid of saved report cards with auto-refresh polling |
| `/reports/scheduled`      | `ScheduledReports` | Table of delivery schedules with enable/disable toggle |
| `/reports/scheduled/new`  | `ScheduleForm`     | Form to create a new scheduled report delivery       |
| `/reports/builder`        | `ReportBuilder`    | Drag-and-drop custom report builder with preview     |
| `/reports/:id`            | `ReportDetail`     | Single report results with chart toggle + drill-down |

---

## Components

### Page-Level Components

#### `ReportsDashboard`
**Path:** `src/pages/ReportsDashboard.tsx`

Top-level dashboard. Fetches all report definitions and renders them as auto-refreshing cards.

- **State:** `pollInterval` (30s/1m/5m/15m), counts down per card via `useState` + `useEffect`
- **Queries:** `["reports", "definitions"]` — fetches all definitions; `["reports", "result", id]` — per-card results with `refetchInterval`
- **Props:** none (page component)

#### `ReportsDashboard — ReportCard`
Inline sub-component (lines 73–166).

| Prop          | Type               | Description                              |
| ------------- | ------------------ | ---------------------------------------- |
| `report`      | `ReportDefinition` | The report definition to render           |
| `pollInterval`| `number`           | Seconds between auto-refresh queries      |

#### `ScheduledReports`
**Path:** `src/pages/ScheduledReports.tsx`

Lists all delivery schedules in a sortable DataTable with inline toggle (enable/disable).

- **Queries:** `["reports", "schedules"]`
- **Mutation:** `toggleSchedule(id, isEnabled)` — optimistic update via `setQueryData`
- **Props:** none (page component)

#### `ScheduleForm`
**Path:** `src/pages/ScheduleForm.tsx`

Form to create a new scheduled report. Includes report selector, frequency presets (daily/weekly/monthly/custom cron), and email recipient management.

- **State:** `reportId`, `freqPreset`, `customCron`, `emailInput`, `recipients[]`, `formError`
- **Queries:** `["reports", "definitions"]`
- **Mutation:** `createSchedule(payload)` — navigates to `/scheduled` on success
- **Props:** none (page component)

#### `ReportBuilder`
**Path:** `src/pages/ReportBuilder.tsx` (771 lines)

Full-featured ad-hoc report builder with source object selection, drag-and-drop fields, aggregates, group-by, filters, row limit, live preview, exports (CSV/XLSX/PDF), and save modal.

- **State:** `sourceObject`, `selectedFields[]`, `aggregates[]`, `filters[]`, `groupBy[]`, `orderBy[]`, `limit`, `showSaveModal`, `reportName`, `reportDesc`, `saveError`, `autoPreview`
- **Queries:** `["reports", "custom-schema"]`
- **Mutations:** `runCustomReport(payload)`, `saveCustomReport(payload)`
- **Props:** none (page component)

#### `ReportDetail`
**Path:** `src/pages/ReportDetail.tsx` (501 lines)

Single report view with sortable table, chart toggle (table/bar/line), metric drill-down via slide-over panel, and export (CSV/PDF).

- **State:** `chartType`, `sortKey`, `sortDir`, `drilldown`
- **Queries:** `["reports", "definition", id]`, `["reports", "results", id]`, `["reports", "drilldown", ...]`
- **Mutations:** `exportReport(id, format)`, `exportDrilldown(payload)`
- **Props:** none (page component)

### Internal Sub-Components (ReportBuilder)

#### `DraggableFieldList`
| Prop             | Type         | Description                           |
| ---------------- | ------------ | ------------------------------------- |
| `fields`         | `FieldDef[]` | Available fields from the source      |
| `selectedFields` | `string[]`   | Keys already in use (excluded)        |
| `onAdd`          | `(key) => void` | Callback when a field is clicked/dragged |

#### `SelectedFieldsZone`
| Prop           | Type            | Description                        |
| -------------- | --------------- | ---------------------------------- |
| `fields`       | `FieldDef[]`    | Full field list for label lookup   |
| `selectedKeys` | `string[]`      | Currently selected field keys      |
| `onRemove`     | `(key) => void` | Remove a field                     |
| `onDrop`       | `(key) => void` | Add a dropped field                |
| `label`        | `string`        | Placeholder text ("fields" / "group-by fields") |

#### `FilterBuilder`
| Prop        | Type               | Description                  |
| ----------- | ------------------ | ---------------------------- |
| `filters`   | `ReportFilter[]`   | Current filter clauses       |
| `fields`    | `FieldDef[]`       | Available fields to filter on |
| `operators` | `OperatorDef[]`    | Operators from schema        |
| `onChange`  | `(filters) => void`| Update filters               |

#### `AggregateBuilder`
| Prop                 | Type               | Description                     |
| -------------------- | ------------------ | ------------------------------- |
| `aggregates`         | `AggregateField[]` | Current aggregate clauses       |
| `fields`             | `FieldDef[]`       | Available numeric/date fields   |
| `availableAggregates`| `string[]`         | Aggregate functions (count/sum/avg/etc) |
| `onChange`           | `(aggs) => void`   | Update aggregates               |

#### `ResultsTable`
| Prop   | Type          | Description            |
| ------ | ------------- | ---------------------- |
| `rows` | `ReportRow[]` | Preview result rows    |

### Internal Sub-Components (ReportDetail)

#### `DrilldownSlideOver`
| Prop          | Type      | Description                                |
| ------------- | --------- | ------------------------------------------ |
| `reportId`    | `string`  | Report ID for drill-down API               |
| `metricField` | `string`  | Metric column that was clicked             |
| `metricValue` | `unknown` | The cell value drilled into                |
| `dimensions`  | `string[]`| Report dimensions for filter inputs        |
| `onClose`     | `() => void` | Close the slide-over panel              |

#### `SimpleBarChart`
| Prop     | Type                         | Description           |
| -------- | ---------------------------- | --------------------- |
| `rows`   | `Record<string, unknown>[]`  | Row data              |
| `metric` | `string`                     | Metric column to chart |

#### `SimpleLineChart`
| Prop     | Type                         | Description           |
| -------- | ---------------------------- | --------------------- |
| `rows`   | `Record<string, unknown>[]`  | Row data              |
| `metric` | `string`                     | Metric column to chart |

### Shared Components Used

#### `DataTable<T>` (from `@shared/components/data/DataTable`)

Re-exports `Table` from `@shared/ui-kit/patterns/Table`.

| Prop            | Type                      | Default             | Description                          |
| --------------- | ------------------------- | ------------------- | ------------------------------------ |
| `columns`       | `TableColumn<T>[]`        | required            | Column definitions                   |
| `rows` / `data` | `T[] \| { items: T[] }`  | `[]`                | Row data                             |
| `loading` / `isLoading` | `boolean`        | `false`             | Shows skeleton rows when loading     |
| `emptyMessage`  | `string`                  | `"No data found."`  | Text when no rows                    |
| `onRowClick`    | `(row: T) => void`        | —                   | Row click handler                    |
| `selectedIds`   | `Set<string>`             | —                   | Controlled row selection             |
| `onSelectIds`   | `(ids: Set<string>) => void` | —                | Selection change handler             |
| `getId`         | `(row: T) => string`      | —                   | Row ID extractor                     |

**`TableColumn<T>` interface:**

| Prop         | Type                             | Description                        |
| ------------ | -------------------------------- | ---------------------------------- |
| `key`        | `keyof T \| string`              | Data field key                     |
| `header`     | `string`                         | Column header text                 |
| `width`      | `string` (optional)              | CSS width                          |
| `sortable`   | `boolean` (optional)             | Enables click-to-sort              |
| `colorScale` | `{ min: number; max: number }` (optional) | Numeric color background  |
| `render`     | `(value, row) => ReactNode` (optional) | Custom cell renderer        |

---

## Contexts / Providers

| Provider              | Source                              | Scope                  | Purpose                                      |
| --------------------- | ----------------------------------- | ---------------------- | -------------------------------------------- |
| `BrowserRouter`       | `react-router-dom`                  | root (in main.tsx)     | Client-side routing                          |
| `QueryClientProvider` | `@tanstack/react-query`             | App (src/App.tsx)      | Server-state cache (staleTime: 30s, retry: 1) |
| `React.StrictMode`    | `react`                             | root (in main.tsx)     | Development strict mode                      |

---

## Hooks

| Hook                    | Source / File                          | Used In                        | Purpose                                |
| ----------------------- | -------------------------------------- | ------------------------------ | -------------------------------------- |
| `useRegisterModuleNav`  | `@shared/hooks/useRegisterModuleNav`   | App.tsx                        | Registers tabs with shell ModuleNavBridge |
| `useTranslation`        | `react-i18next`                        | All pages                      | i18n string lookup                     |
| `useQuery`              | `@tanstack/react-query`                | All pages                      | Fetch & cache server data              |
| `useMutation`           | `@tanstack/react-query`                | ScheduledReports, ScheduleForm, ReportBuilder, ReportDetail | Mutate server data     |
| `useQueryClient`        | `@tanstack/react-query`                | ReportsDashboard, ScheduledReports | Optimistic cache updates           |
| `useNavigate`           | `react-router-dom`                     | ScheduleForm, ReportBuilder    | Programmatic navigation                |
| `useParams`             | `react-router-dom`                     | ReportDetail                   | Extract `:id` route param              |
| `useState`              | `react`                                | All pages                      | Local component state                  |
| `useEffect`             | `react`                                | ReportsDashboard, ReportBuilder | Polling, auto-source-init, preview debounce |
| `useRef`                | `react`                                | ReportBuilder                  | Debounce timer reference               |
| `useMemo`               | `react`                                | ReportDetail (scheduled in ScheduledReports via DataTable) | Memoized sorted rows |
| `useCallback`           | `react`                                | ReportBuilder                  | Memoized payload builder               |

---

## State Management

| Layer             | Mechanism                      | Scope       |
| ----------------- | ------------------------------ | ----------- |
| Server state      | TanStack Query (React Query 5) | Global*     |
| Local UI state    | React `useState` / `useReducer` | Component   |
| Module nav bridge | CustomEvent + `ModuleNavBridge` | Cross-MFE   |

> \* Each microfrontend creates its own `QueryClientProvider`; cache is isolated per MFE but configured identically.

---

## Styling

- **Design tokens:** `--op-*` CSS custom properties defined in `frontend/shared/styles/global.css`
- **Component classes:** `op-page`, `op-page-header`, `op-card`, `op-btn`, `op-select`, `op-input`, `op-badge`, `op-switch`, `op-table`, `op-alert`, `op-spinner`, `op-form-field`, `op-form-actions`, `op-overlay`, `op-slide-over`, `op-drop-zone`, `op-chip`, `op-field-list`, `op-grid`, `op-stack`, `op-inline`, `op-empty-state`, `op-kpi`, `op-bar-chart`, `op-line-chart`, `op-skeleton`, `op-text-*`, `op-font-*`, `op-m-*`, `op-p-*`, `op-w-*`, `op-my-*`, `op-mx-*`, `op-mb-*`, `op-mt-*`, `op-pt-*`, `op-pb-*`, `op-gap-*`, `op-whitespace-*`, `op-overflow-*`, `op-uppercase`, `op-cursor-pointer`, `op-border-*`, `op-truncate`
- **Shared stylesheets:**
  - `@shared/styles/global.css` — Design tokens
  - `@shared/styles/components.css` — Shared component classes
  - `@shared/styles/utilities.css` — Utility classes
  - `./src/index.css` — Module-specific overrides (empty, reserved for future use)
- **Chart widget styling:** MUI `sx` prop (inline MUI styles for AreaChartWidget, BarChartWidget)
- **InsightRenderer styling:** Inline `style` objects + CSS classes `insight-*`, `op-*`

---

## Config

### vite.config.ts

- **Plugin:** `@vitejs/plugin-react`
- **Aliases:**
  - `@shared` → `../shared`
  - `@` → `./src`
- **Dedupe:** react, react-dom, react-router-dom, @tanstack/react-query, i18next, react-i18next
- **Dev proxy:**
  - `/api` → `http://localhost:3000`
  - `/api/reports` → `http://localhost:3014`

### tsconfig.json

- **Target:** ES2020
- **Module:** ESNext (bundler resolution)
- **JSX:** react-jsx
- **Strict:** true
- **Paths:**
  - `@/*` → `./src/*`
  - `@shared/*` → `../shared/*`
  - `@workspace/api-client-react` → `../../lib/api-client-react/src/index.ts`

### nginx.conf

Standard SPA fallback — all paths serve `index.html`.

---

## API Endpoints Consumed

| Endpoint                                          | Method | Used In                |
| ------------------------------------------------- | ------ | ---------------------- |
| `/api/reports/reports`                            | GET    | ReportsDashboard, ScheduleForm, ReportDetail |
| `/api/reports/reports/query`                      | POST   | ReportsDashboard, ReportDetail |
| `/api/reports/reports/custom/schema`              | GET    | ReportBuilder          |
| `/api/reports/reports/custom`                     | POST   | ReportBuilder (preview)|
| `/api/reports/reports/custom/save`                | POST   | ReportBuilder (save)   |
| `/api/reports/reports/custom/export`              | POST   | ReportBuilder          |
| `/api/reports/reports/:id`                        | GET    | ReportDetail           |
| `/api/reports/reports/:id/export`                 | POST   | ReportDetail           |
| `/api/reports/reports/:id/drilldown`              | GET    | ReportDetail           |
| `/api/reports/reports/:id/drilldown/export`       | POST   | ReportDetail           |
| `/api/reports/schedules`                          | GET    | ScheduledReports       |
| `/api/reports/schedules`                          | POST   | ScheduleForm           |
| `/api/reports/schedules/:id`                      | PUT    | ScheduledReports       |
| `/api/reports/stats/generated`                    | GET    | widgets.ts             |
| `/api/reports/stats/failed`                       | GET    | widgets.ts             |
| `/api/reports/stats/avg-generation-time`          | GET    | widgets.ts             |
| `/api/reports/stats/data-freshness`               | GET    | widgets.ts             |
| `/api/reports/stats/usage-by-module`              | GET    | widgets.ts             |
| `/api/reports/stats/generation-volume-trend`      | GET    | widgets/index.ts       |
| `/api/reports/failed`                             | GET    | widgets.ts             |

---

## Widgets (Shell Dashboard)

### Insight Widgets (registered in `src/widgets.ts`)

| Widget ID                     | Title                    | Renderer          | Description                     |
| ----------------------------- | ------------------------ | ----------------- | ------------------------------- |
| `reports-pipeline-health`     | Reporting Pipeline Health| `InsightRenderer` | Failed reports, gen speed, freshness |
| `reports-schedule-compliance` | Schedule Compliance      | `InsightRenderer` | Overdue schedules, usage by module |

### Legacy Chart Widgets (registered in `src/widgets/index.ts`)

| Widget ID                     | Title                    | Renderer           | Description                  |
| ----------------------------- | ------------------------ | ------------------ | ---------------------------- |
| `reports.generated-count`     | Reports Generated        | `KpiRenderer`      | Total count of reports       |
| `reports.volume-trend`        | Generation Volume Trend  | `AreaChartRenderer`| Daily report volume over time |
| `reports.usage-by-module`     | Usage by Module          | `BarChartRenderer` | Report distribution by module |

---

## Key Types

### ReportDefinition (ReportsDashboard, ScheduleForm, ReportDetail)
```ts
interface ReportDefinition {
  id: string;
  name: string;
  metrics: string[];
  dimensions: string[];
  filters?: Array<{ field: string; operator: string; value: string }>;
  updatedAt?: string;
}
```

### Schedule (ScheduledReports, ScheduleForm)
```ts
interface Schedule {
  id: string;
  reportDefinitionId: string;
  reportName?: string;
  cronExpression: string;
  recipients: string[];
  isEnabled: boolean;
  lastRunAt?: string;
  lastRunStatus?: string;
  nextRunAt?: string;
  createdAt: string;
}
```

### CustomSchema (ReportBuilder)
```ts
interface CustomSchema {
  sourceObjects: Array<{ key: string; label: string; fields: FieldDef[] }>;
  operators: Array<{ key: string; label: string; valueRequired: boolean }>;
  aggregates: string[];
}
```

### InsightData (widgets.ts → InsightRenderer)
```ts
interface InsightData {
  question: string;
  insightSummary?: string;
  metric: InsightMetric;
  confidence?: "high" | "medium" | "low";
  dataFreshness?: string;
  drivers?: InsightDriver[];
  trend?: InsightTrendPoint[];
  items?: InsightItem[];
  actions?: InsightAction[];
  secondary?: { label: string; value: string | number; status?: InsightStatus };
  accentColor?: string;
}
```

---

## Local Development

```bash
# Start dev server at localhost:5191
pnpm dev

# Production build
pnpm build

# Preview production build
pnpm preview
```

The Vite dev server proxies `/api` to `localhost:3000` (API gateway) and `/api/reports` to `localhost:3014` (reports service).

---

## Dependencies

### Runtime
| Package                           | Version/Ref        |
| --------------------------------- | ------------------ |
| `react`                           | ^18.3.1            |
| `react-dom`                       | ^18.3.1            |
| `react-router-dom`                | ^6.27.0            |
| `@tanstack/react-query`           | catalog:*          |
| `react-i18next`                   | catalog:*          |
| `axios`                           | catalog:*          |
| `lucide-react`                    | catalog:*          |
| `sonner`                          | catalog:*          |
| `date-fns`                        | catalog:*          |
| `@workspace/api-client-react`     | workspace:*        |

### Dev
| Package             | Version    |
| ------------------- | ---------- |
| `typescript`        | ^5.6.3     |
| `vite`              | ^5.4.10    |
| `@vitejs/plugin-react` | ^4.3.3  |
| `@types/react`      | ^18.3.12   |
| `@types/react-dom`  | ^18.3.1    |

### Shared Workspace Packages (resolved via path aliases)

| Alias                           | Resolves To                                    |
| ------------------------------- | ---------------------------------------------- |
| `@shared/*`                     | `frontend/shared/*`                            |
| `@workspace/api-client-react`   | `lib/api-client-react/src/index.ts`            |

---

## Module Nav Registration

In `App.tsx`, the reports module registers three tabs with the shell:

```ts
const REPORTS_SUBNAV: ModuleNavBridgeItem[] = [
  { label: "Dashboard",  route: "/reports" },
  { label: "Scheduled",  route: "/reports/scheduled" },
  { label: "Builder",    route: "/reports/builder" },
];
useRegisterModuleNav("reports", REPORTS_SUBNAV, "tabs");
```

This fires a `CustomEvent` (`op:module-nav:register`) consumed by the shell's `ModuleNavProvider`.
