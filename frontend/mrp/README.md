# @Opseron/frontend-mrp

> Manufacturing Resource Planning (MRP) microfrontend for the Opseron platform.

## Purpose

The MRP module provides a complete manufacturing planning and execution UI covering bills of materials (BOMs), work orders, quality inspections, capacity planning calendars, work center & routing management, capacity utilization Gantt charts, and material requirements planning (MRP) calculation runs with planned order generation.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18 (`react`, `react-dom`) |
| Language | TypeScript (strict mode, ES2020 target) |
| Build | Vite 5 (`@vitejs/plugin-react`) |
| Routing | React Router DOM v6.27 (`react-router-dom`) |
| Data Fetching | TanStack React Query (stale time: 30s, retry: 1) |
| HTTP Client | `@workspace/api-client-react` (`customFetch`) |
| i18n | `react-i18next` (shared i18n from `@shared/src/i18n`) |
| Icons | `lucide-react` |
| Dates | `date-fns` (`format`, `startOfMonth`, `addWeeks`, `eachDayOfInterval`, etc.) |
| Toasts | `sonner` |
| Styling | CSS custom properties via shared UI Kit (`--op-*` tokens) |
| State | Local `useState` + React Query cache; no global state library |
| Module Nav | `useRegisterModuleNav` hook from `@shared/hooks` |
| Command Palette | `KeyboardShortcutsPanel` + `commands.ts` platform commands |
| Widgets | Dashboard widgets registered via shared widget registry |

## Architecture

```
┌─────────────────────────────────────────────────┐
│              Shell (frontend/shell)              │
│  • Dashboard widget registry                     │
│  • Module navigation bar                         │
│  • Command palette / keyboard shortcuts          │
├─────────────────────────────────────────────────┤
│              MRP (frontend/mrp)                  │
│  • App.tsx — routes, QueryClient, keyboard       │
│  • pages/ — 12 lazy-loaded route pages           │
│  • widgets/ — 3 dashboard widgets + 3 insight    │
│  • commands.ts — platform command palette items  │
│  • index.css — module-specific style overrides    │
├─────────────────────────────────────────────────┤
│              Shared (frontend/shared)             │
│  • UI Kit (op-btn, op-card, op-badge, etc.)      │
│  • DataTable, ListPageLayout, Spinner             │
│  • KeyboardShortcutsPanel                        │
│  • Widget renderers (InsightRenderer, etc.)       │
│  • i18n setup                                    │
├─────────────────────────────────────────────────┤
│         Backend API (services/)                   │
│  • /api/mrp/* endpoints                          │
│  • /api/mrp/boms, work-orders, quality-*          │
│  • /api/mrp/capacity-*, mrp-runs, work-centers   │
│  • /api/mrp/routings, stats/*                    │
└─────────────────────────────────────────────────┘
```

- The MRP module is loaded as a microfrontend within the Opseron shell. The shell provides the module navigation bar, dashboard widget grid, and global command palette.
- All pages are **lazy-loaded** via `React.lazy()` + `React.Suspense` for code-splitting.
- API calls go through Vite's `/api` proxy (`http://localhost:3000`) in dev mode, or through the Nginx reverse proxy in production.
- i18n uses the shared i18n instance; translation keys are primarily English with `t()` calls for future localization.

## Folder Tree

```
frontend/mrp/
├── dist/                          # Build output (ignored in VCS)
├── node_modules/                  # Dependencies
├── src/
│   ├── pages/
│   │   ├── BomsList.tsx           # BOM list with create form
│   │   ├── BomDetail.tsx          # BOM detail with components & activation
│   │   ├── WorkOrdersList.tsx     # Work order list with status filter
│   │   ├── WorkOrderDetail.tsx    # Work order detail with status transitions
│   │   ├── WorkOrderBoard.tsx     # Kanban board for work orders
│   │   ├── QualityInspectionsList.tsx  # Quality inspection list with create
│   │   ├── QualityInspectionDetail.tsx # Inspection detail with defects
│   │   ├── CapacityCalendar.tsx   # Calendar configuration (work days, holidays)
│   │   ├── CapacityPlanning.tsx   # Utilization bar chart per work center
│   │   ├── MrpRun.tsx             # Trigger MRP calculation + results
│   │   ├── MrpRunDetail.tsx       # Historical MRP runs, planned orders, demand
│   │   └── WorkCenters.tsx        # Work centers, routings, Gantt chart
│   ├── widgets/
│   │   ├── index.ts               # Widget registration (3 legacy widgets)
│   │   ├── WorkOrdersWidget.tsx   # KPI widget — in-progress count
│   │   ├── CapacityWidget.tsx     # Gauge widget — utilization %
│   │   └── MaterialShortagesWidget.tsx  # List widget — shortage items
│   ├── widgets.ts                 # Insight widgets (3 decision-engine widgets)
│   ├── commands.ts                # Platform command palette entries (11 items)
│   ├── App.tsx                    # Root component: routes, QueryClient, nav
│   ├── main.tsx                   # Entry point: BrowserRouter, CSS imports
│   ├── index.css                  # Module-specific styles (empty/minimal)
│   └── index.html                 # HTML template (title: "Opseron – MRP")
├── nginx.conf                     # Production Nginx config
├── package.json                   # Dependencies & scripts
├── tsconfig.json                  # TypeScript config
├── tsconfig.node.json             # TS config for vite.config
└── vite.config.ts                 # Vite config: proxy, aliases, dedupe
```

## Routes & Pages

All routes are defined in `App.tsx` (lines 62–74) inside `<Routes>`. Each page is lazy-loaded via `React.lazy()`.

| Route | Page Component | Purpose |
|-------|---------------|---------|
| `/mrp` (index) | `<Navigate to="work-orders">` | Redirects to work orders |
| `/mrp/boms` | `BomsList` | Bills of Materials table with stat cards, inline create form |
| `/mrp/boms/:id` | `BomDetail` | Single BOM detail: metadata card, component table, add component form, activate action |
| `/mrp/work-orders` | `WorkOrdersList` | Work orders table with status filter dropdown and summary stat cards |
| `/mrp/work-orders/:id` | `WorkOrderDetail` | Work order detail: metadata grid, status transitions (with "Complete" modal for actual qty), component requirement table with progress bars |
| `/mrp/work-order-board` | `WorkOrderBoard` | Kanban board: 5-column card view grouped by status, inline status move menu |
| `/mrp/quality-inspections` | `QualityInspectionsList` | Inspection list with stat cards, inline create form (outcome, sample size, pass/fail) |
| `/mrp/quality-inspections/:id` | `QualityInspectionDetail` | Inspection detail: outcome, sample info, defect table with add defect form |
| `/mrp/capacity-calendar` | `CapacityCalendarPage` | Multi-calendar configuration: CRUD calendars, month grid view with work-day/holiday/downtime color coding, exception modal |
| `/mrp/capacity-planning` | `CapacityPlanning` | Weekly utilization bars per work center with filtering (WC + horizon 4/8/12 weeks) |
| `/mrp/mrp-run` | `MrpRun` | Trigger MRP calculation (demand source: open sales orders or manual gross requirements), run summary, planned orders table with pagination + "Convert to PR" |
| `/mrp/mrp-run-detail` | `MrpRunDetail` | Historical run selector, run summary, demand forecast inputs table (from procurement via Kafka), planned orders with pagination + "Convert to PR" |
| `/mrp/work-centers` | `WorkCentersPage` | 3-tab page: Work Centers CRUD, Routings CRUD with operations, Capacity Gantt chart with 7/14/30d toggle |

### Module Nav (tabs registered in shell)

Defined in `App.tsx` (lines 8–20), registered via `useRegisterModuleNav("mrp", MRP_SUBNAV, "tabs")`:

Dashboard, BOMs, Work Orders, WO Board, Quality, Capacity, Capacity Calendar, MRP Run, MRP Run Detail, Work Centers, Reports

## Components

### Page Components (exported as defaults)

All pages listed in the Routes table above are default exports. Props: none (they use hooks for routing, data fetching, and translation).

### Internal Components (co-located in page files)

#### WorkOrderCard (`WorkOrderBoard.tsx:54`)

| Prop | Type | Description |
|------|------|-------------|
| `order` | `WorkOrder` | The work order object (id, productSkuId, status, dates, etc.) |
| `onStatusChange` | `(id: string, status: string) => void` | Callback invoked when user selects a new status from the dropdown |
| `isUpdating` | `boolean` | Disables interaction and dims opacity during mutation |

#### WorkCenterForm (`WorkCenters.tsx:83`)

| Prop | Type | Description |
|------|------|-------------|
| `initial` | `typeof EMPTY_WC` | Initial form state (name, code, capacityPerHour, costPerHour, currency, calendarId, isActive) |
| `onSave` | `(d: typeof EMPTY_WC) => void` | Submit handler |
| `onCancel` | `() => void` | Cancel handler |
| `error` | `string \| null` (optional) | Displayed in an error alert |

#### RoutingsTab (`WorkCenters.tsx:199`)

| Prop | Type | Description |
|------|------|-------------|
| `workCenters` | `WorkCenter[]` | Array of work centers used to populate the operation's work center dropdown |

#### CapacityGantt (`WorkCenters.tsx:353`)

| Prop | Type | Description |
|------|------|-------------|
| `workCenters` | `WorkCenter[]` | Work centers to display rows for in the Gantt |

#### UtilizationBar (`CapacityPlanning.tsx:50`)

| Prop | Type | Description |
|------|------|-------------|
| `pct` | `number` | Utilization percentage (0–100+) |
| `scheduledHours` | `number` | Scheduled hours for the period |
| `availableHours` | `number` | Available hours for the period |

### Shared Components Used

| Component | Source | Usage |
|-----------|--------|-------|
| `ListPageLayout` | `@shared/components/ListPageLayout` | BomsList, WorkOrdersList, QualityInspectionsList |
| `DataTable<Row>` | `@shared/components/data/DataTable` | All list and detail pages with tabular data |
| `KeyboardShortcutsPanel` | `@shared/components/KeyboardShortcutsPanel` | App.tsx — modal with MRP-specific shortcuts |
| `KpiRenderer` | `@shared/components/widgets/KpiRenderer` | WorkOrdersWidget |
| `GaugeRenderer` | `@shared/components/widgets/GaugeRenderer` | CapacityWidget |
| `ListRenderer` | `@shared/components/widgets/ListWidget` | MaterialShortagesWidget |
| `InsightRenderer` | `shell/src/components/widgets/renderers/InsightRenderer` | 3 insight widgets in `widgets.ts` |
| `DataTable` Column type | `Column<T>` from `@shared/components/data/DataTable` | Standard column definition interface |

## Contexts & Providers

The MRP module does **not** define any custom React contexts or providers beyond what the shell provides. It relies on:

| Provider | Source | Scope |
|----------|--------|-------|
| `BrowserRouter` | `react-router-dom` | `main.tsx` — wraps entire app |
| `QueryClientProvider` | `@tanstack/react-query` | `App.tsx` — provides caching with `staleTime: 30000, retry: 1` |
| `React.StrictMode` | `react` | `main.tsx` — development checks |

The module consumes shared shell contexts (e.g., module navigation, command palette, keyboard shortcuts) via hooks rather than direct provider usage.

## Hooks

### Custom Hooks (from shared)

| Hook | Source | Usage |
|------|--------|-------|
| `useRegisterModuleNav` | `@shared/hooks/useRegisterModuleNav` | `App.tsx` — registers MRP tab navigation in shell |
| `useKeyboardShortcutsPanel` | `@shared/components/KeyboardShortcutsPanel` | `App.tsx` — manages keyboard shortcuts modal open state |
| `useTranslation` | `react-i18next` | Most pages — for i18n |

### React Query Hooks

Every page uses standard TanStack React Query hooks:

| Hook | Pattern |
|------|---------|
| `useQuery` | `useQuery({ queryKey: ["mrp", resource, ...params], queryFn, enabled })` |
| `useMutation` | `useMutation({ mutationFn, onSuccess, onError, onSettled })` |
| `useQueryClient` | `const qc = useQueryClient(); qc.invalidateQueries(...)` |

### React Router Hooks

| Hook | Usage |
|------|-------|
| `useParams` | `BomDetail`, `WorkOrderDetail`, `QualityInspectionDetail` — extract `:id` |
| `useNavigate` | All pages — for programmatic navigation |
| `useLocation` | Not used directly |

### React Built-in Hooks

| Hook | Usage |
|------|-------|
| `useState` | All pages — form state, UI toggles, pagination, filters |
| `useEffect` | `CapacityCalendar.tsx` — auto-select first/default calendar; `MrpRunDetail.tsx` — auto-select latest run |
| `useMemo` | `WorkOrderBoard.tsx` — group work orders by status into column buckets |
| `useRef` | `MrpRun.tsx` — scroll to results after run completes |
| `React.lazy` | `App.tsx` — lazy-load all 12 page components |
| `React.Suspense` | `App.tsx` — loading spinner fallback |
| `React.Fragment` | `WorkCenters.tsx` — keyed fragment for table rows |
| `React.memo` | Not used explicitly |

## Data Fetching

All API calls use `customFetch` from `@workspace/api-client-react`:

```typescript
import { customFetch } from "@workspace/api-client-react";
const data = await customFetch("/api/mrp/work-orders");
const created = await customFetch("/api/mrp/work-orders", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});
```

### API Endpoints Consumed

| Endpoint | Methods | Pages |
|----------|---------|-------|
| `/api/mrp/boms` | GET, POST | BomsList |
| `/api/mrp/boms/:id` | GET | BomDetail |
| `/api/mrp/boms/:id/items` | POST | BomDetail |
| `/api/mrp/boms/:id/activate` | POST | BomDetail |
| `/api/mrp/work-orders` | GET | WorkOrdersList, WorkOrderBoard, CapacityGantt |
| `/api/mrp/work-orders/:id` | GET | WorkOrderDetail |
| `/api/mrp/work-orders/:id/transitions` | POST | WorkOrderDetail, WorkOrderBoard |
| `/api/mrp/work-orders/:id/operations` | GET | CapacityGantt |
| `/api/mrp/quality-inspections` | GET, POST | QualityInspectionsList |
| `/api/mrp/quality-inspections/:id` | GET | QualityInspectionDetail |
| `/api/mrp/quality-inspections/:id/defects` | POST | QualityInspectionDetail |
| `/api/mrp/capacity-calendars` | GET, POST | CapacityCalendar |
| `/api/mrp/capacity-calendars/:id` | PUT | CapacityCalendar |
| `/api/mrp/capacity-calendars/:id/exceptions` | POST | CapacityCalendar |
| `/api/mrp/capacity-calendars/:id/exceptions/:excId` | DELETE | CapacityCalendar |
| `/api/mrp/capacity-planning` | GET | CapacityPlanning |
| `/api/mrp/mrp-runs` | GET, POST | MrpRun, MrpRunDetail |
| `/api/mrp/mrp-runs/:id/planned-orders` | GET | MrpRun, MrpRunDetail |
| `/api/mrp/mrp-runs/:id/planned-orders/:oid/convert` | POST | MrpRun, MrpRunDetail |
| `/api/mrp/mrp-runs/demand-forecast-inputs` | GET | MrpRunDetail |
| `/api/mrp/work-centers` | GET, POST | WorkCenters, CapacityPlanning |
| `/api/mrp/work-centers/:id` | PATCH, DELETE | WorkCenters |
| `/api/mrp/routings` | GET, POST | WorkCenters |
| `/api/mrp/routings/:id` | GET | WorkCenters |
| `/api/mrp/routings/:id/operations` | POST | WorkCenters |
| `/api/mrp/routings/:id/operations/:opId` | DELETE | WorkCenters |
| `/api/mrp/stats/efficiency` | GET | Insight widget (widgets.ts) |
| `/api/mrp/stats/wip` | GET | Insight widget |
| `/api/mrp/stats/on-time-delivery` | GET | Insight widget |
| `/api/mrp/stats/materials/shortages` | GET | Insight widget |
| `/api/mrp/stats/alerts/supply-chain` | GET | Insight widget |
| `/api/mrp/stats/inventory-turns` | GET | Insight widget |
| `/api/mrp/stats/capacity/utilization` | GET | Insight widget, CapacityWidget |
| `/api/mrp/stats/production-schedule` | GET | Insight widget |
| `/api/mrp/stats/demand-forecast` | GET | Insight widget |

## State Management

**No global state library** (no Redux, Zustand, Jotai, etc.).

- **Server state**: TanStack React Query (`QueryClientProvider`) — all API data cached with key pattern `["mrp", resource, ...params]`. Mutations invalidate relevant query keys on success.
- **UI state**: Local `useState` — form inputs, filter values, modals/dialogs, pagination page, selected item, error messages, loading flags.
- **Persistence**: None in the MRP module itself. The shell provides workspace persistence via `WorkspacePersistenceContext`.

## Styling

- **UI Kit tokens**: All styles use CSS custom properties prefixed `--op-*` (defined in `frontend/shared/styles/global.css`). Examples: `--op-accent`, `--op-danger`, `--op-space-3`, `--op-shadow-md`, `--op-radius-md`.
- **CSS imports** (in `main.tsx`):
  - `../../shared/styles/global.css` — design tokens
  - `../../shared/styles/components.css` — component classes (`op-btn`, `op-card`, `op-badge`, etc.)
  - `../../shared/styles/utilities.css` — utility classes
  - `./index.css` — module-specific overrides (currently empty)
- **Class naming**: Op- prefixed BEM-like convention (`op-btn--primary`, `op-section-card`, `op-form-grid`, `op-stats-grid`, `op-filter-bar`, etc.)
- **Inline styles**: Used sparingly for dynamic values (progress bar widths, utilization bar colors, Gantt bar positions, calendar day colors).

## Config

### Vite Config (`vite.config.ts`)

- **Plugins**: `@vitejs/plugin-react`
- **Aliases**:
  - `@shared` → `../shared`
  - `@` → `./src`
- **Dedupe**: `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `i18next`, `react-i18next`
- **Dev server proxy**: `/api` → `http://localhost:3000` with `changeOrigin: true`

### TypeScript (`tsconfig.json`)

- `target: ES2020`, `module: ESNext`
- `strict: true`, `jsx: "react-jsx"`
- `moduleResolution: "bundler"`, `noEmit: true`
- Path aliases: `@/*`, `@shared/*`, `@workspace/api-client-react`
- Type roots: local `node_modules/@types` and workspace root `node_modules/@types`

### Nginx (`nginx.conf`)

- Serves static files with `try_files $uri $uri/ /index.html` for SPA routing.

## Widgets

### Legacy Dashboard Widgets (`src/widgets/index.ts`)

Registered via `registerWidgets(registry)`. Used by the older shell widget grid.

| Widget ID | Type | Component | Position |
|-----------|------|-----------|----------|
| `mrp.work-orders` | kpi | `WorkOrdersWidget` — shows count | col:0 row:12 w:2 h:2 |
| `mrp.capacity` | gauge | `CapacityWidget` — shows utilization % | col:2 row:12 w:3 h:3 |
| `mrp.material-shortages` | list | `MaterialShortagesWidget` — shows shortage items | col:5 row:12 w:4 h:3 |

### Insight Widgets (`src/widgets.ts`)

Registered via `registerModuleWidgets("mrp", [...])`. Decision-engine approach with question-based summaries, used by the newer shell dashboard.

| Widget ID | Question | Fetch Endpoints |
|-----------|----------|-----------------|
| `mrp-production-efficiency` | "Are we producing efficiently?" | efficiency, wip, on-time-delivery, work-orders |
| `mrp-supply-chain-risk` | "Are we at risk of running out of materials?" | materials/shortages, alerts/supply-chain, inventory-turns |
| `mrp-capacity-utilization` | "Are we using our production capacity optimally?" | capacity/utilization, production-schedule, demand-forecast |

All three use `InsightRenderer` as the `RenderComponent` and require roles `admin` / `mrp_manager` and permission `mrp:read`.

## Keyboard Shortcuts

Defined in `App.tsx` (lines 38–49) and rendered via `KeyboardShortcutsPanel`:

| Keys | Description |
|------|-------------|
| `N` | New Work Order |
| `Ctrl + K` | Open Command Palette |
| `?` | Show Keyboard Shortcuts |
| `G` then `B` | Go to BOM Browser |
| `G` then `W` | Go to Work Orders |
| `G` then `C` | Go to Capacity Planning |
| `G` then `M` | Go to MRP Run |
| `G` then `Q` | Go to Quality Inspections |
| `Esc` | Close modal / panel |
| `/` | Focus search |

## Command Palette Entries (`src/commands.ts`)

11 items registered with IDs, labels, hrefs, icons, and keywords:

| ID | Label | Route |
|----|-------|-------|
| `mrp-dashboard` | MRP: Dashboard | `/mrp` |
| `mrp-boms` | MRP: Bill of Materials | `/mrp/boms` |
| `mrp-new-bom` | MRP: New BOM | `/mrp/boms?new=1` |
| `mrp-workorders` | MRP: Work Orders | `/mrp/work-orders` |
| `mrp-capacity` | MRP: Capacity Planning | `/mrp/capacity-planning` |
| `mrp-runs` | MRP: MRP Runs | `/mrp/mrp-run` |
| `mrp-quality` | MRP: Quality Inspections | `/mrp/quality-inspections` |
| `mrp-workcenters` | MRP: Work Centers | `/mrp/work-centers` |
| `mrp-new-wo` | MRP: New Work Order | `/mrp/work-orders?new=1` |
| `mrp-calendar` | MRP: Capacity Calendar | `/mrp/capacity-calendar` |
| `mrp-reports` | MRP: Production Board | `/mrp/work-order-board` |

## Local Development

```bash
# From frontend/mrp/
npm run dev       # Starts Vite dev server on port 5190
npm run build     # TypeScript check + Vite production build
npm run preview   # Preview production build on port 5190
```

The dev server proxies `/api` requests to `http://localhost:3000` (the API gateway).

## Dependencies

### Runtime (`dependencies`)

| Package | Version | Purpose |
|---------|---------|---------|
| `@tanstack/react-query` | catalog:* | Server state management, caching |
| `@workspace/api-client-react` | workspace:* | Typed `customFetch` API client |
| `axios` | catalog:* | HTTP client (dependency of api-client) |
| `date-fns` | catalog:* | Date formatting and manipulation |
| `lucide-react` | catalog:* | Icon library |
| `react` | catalog:* | UI framework |
| `react-dom` | catalog:* | DOM renderer |
| `react-i18next` | catalog:* | Internationalization |
| `react-router-dom` | ^6.27.0 | Client-side routing |
| `sonner` | catalog:* | Toast notifications |

### Dev Dependencies (`devDependencies`)

| Package | Version | Purpose |
|---------|---------|---------|
| `@types/react` | catalog:* | React type definitions |
| `@types/react-dom` | catalog:* | React DOM type definitions |
| `@vitejs/plugin-react` | catalog:* | Vite React plugin (HMR, JSX transform) |
| `typescript` | ^5.6.3 | TypeScript compiler |
| `vite` | catalog:* | Build tool and dev server |
