# @Opseron/frontend-hr

HR module microfrontend for the Opseron platform. Manages employees, payroll, leave, recruitment, performance reviews, org chart, and deduction rules.

## Tech Stack

| Layer          | Technology |
| -------------- | ---------- |
| Framework      | React 18.3 |
| Language       | TypeScript 5.6 |
| Build          | Vite 5.4 + @vitejs/plugin-react |
| Routing        | React Router DOM 6.27 |
| Server State   | @tanstack/react-query |
| i18n           | react-i18next (via shared i18n config) |
| HTTP           | axios + custom `@shared/lib/apiClient` |
| API Client Gen | `@workspace/api-client-react` (generated SDK) |
| Dates          | date-fns |
| Toasts         | sonner |
| Icons          | lucide-react |
| Styles         | CSS custom properties (`--op-*` tokens) + shared CSS |

## Architecture Overview

- **Microfrontend** served independently, shell orchestrates navigation and widget registration
- **Lazy-loaded** routes — every page is `React.lazy()` for code splitting
- **Shared UI Kit** from `frontend/shared` provides `ModuleDashboard`, `ListPageLayout`, `RecordDetailShell`, `DataTable`, `ModuleDashboard`, `op-*` CSS classes, and widget renderers
- **API Client** — generated TanStack Query hooks from `@workspace/api-client-react` (e.g. `useListLeaveRequests`, `useCreatePayrollRun`) alongside direct `api.get/post` calls
- **Widget Registry** — two registration paths: `registerModuleWidgets` (decision-engine insight widgets + chart widgets) and `registerWidgets` (simple bar-chart + KPI widgets)
- **Command Palette** — `commands.ts` exports platform commands for the shell's command palette
- **Navigation** — `useRegisterModuleNav` registers tab-based sub-navigation for the shell

## Folder Structure Tree

```
frontend/hr/
├── dist/                           # Production build output
├── node_modules/
├── src/
│   ├── pages/
│   │   ├── Dashboard.tsx           # HR dashboard with KPIs, chart, activity feed
│   │   ├── EmployeesList.tsx       # Employee list with search, filter, create
│   │   ├── EmployeeDetail.tsx      # Employee detail shell with tabs
│   │   ├── employee-tabs/
│   │   │   ├── EmployeeOverview.tsx    # Employee info, summary sidebar
│   │   │   ├── EmployeePayslips.tsx    # Payslip history table + PDF download
│   │   │   ├── EmployeeLeave.tsx       # Leave balances + requests
│   │   │   ├── EmployeePerformance.tsx # Performance reviews list
│   │   │   └── EmployeeDocuments.tsx   # Contracts & documents list
│   │   ├── LeaveManagement.tsx     # Leave requests with DataTable + approve/reject
│   │   ├── LeaveCalendar.tsx       # Month/week team leave calendar
│   │   ├── LeaveAccrualRules.tsx   # Accrual rule CRUD + simulation tool
│   │   ├── DeductionRules.tsx      # Deduction rule CRUD + bracket editor + preview
│   │   ├── JobPostingsList.tsx     # Job posting list with search, filter, create
│   │   ├── JobPostingDetail.tsx    # Job posting detail view
│   │   ├── PayrollRuns.tsx         # Payroll run list + create/process/mark-paid
│   │   ├── PayslipDetail.tsx       # Payslips per payroll run + PDF download
│   │   ├── OrgChart.tsx            # SVG org chart with pan/zoom/fit, dept CRUD
│   │   ├── RecruitmentBoard.tsx    # Kanban board for applicant pipeline
│   │   └── PerformanceReviews.tsx  # Performance review list + rating distribution
│   ├── widgets/
│   │   ├── index.ts                # Legacy widget registry (bar-chart + 2 KPIs)
│   │   ├── HeadcountWidget.tsx     # Headcount by department bar chart widget
│   │   ├── OpenJobsWidget.tsx      # Open jobs KPI widget
│   │   └── PendingLeaveWidget.tsx  # Pending leave KPI widget
│   ├── widgets.ts                  # Module widget registry (insight + chart widgets)
│   ├── commands.ts                 # Platform command palette registrations
│   ├── App.tsx                     # Root: QueryClientProvider, routes, nav registration
│   ├── main.tsx                    # Entry point: BrowserRouter + shared styles
│   ├── index.css                   # Module-specific CSS (empty, uses shared tokens)
│   └── vite-env.d.ts
├── index.html                      # Vite HTML entry point
├── nginx.conf                      # Nginx config for SPA fallback
├── package.json
├── tsconfig.json                   # TS config with @shared and @ paths
├── tsconfig.node.json              # TS config for vite.config.ts
└── vite.config.ts                  # Vite config: proxy /api, dedupe, aliases
```

## Routes / Pages

| Path | Page Component | Description |
|------|---------------|-------------|
| `/hr` | `Dashboard` | KPIs (headcount, open jobs, pending leave), headcount bar chart, recent HR activity feed, quick actions |
| `/hr/employees` | `EmployeesList` | Employee table with search/filter, stats cards, inline create form |
| `/hr/employees/:id` | `EmployeeDetail` | Detail shell with breadcrumbs, status badge, tabs, terminate action |
| `/hr/employees/:id/overview` | `EmployeeOverview` | Employee info grid (dept, manager, hire date, salary band, etc.) + summary card |
| `/hr/employees/:id/payslips` | `EmployeePayslips` | Payslip history table with currency formatting and PDF download |
| `/hr/employees/:id/leave` | `EmployeeLeave` | Leave balances grid + leave requests list with status badges |
| `/hr/employees/:id/performance` | `EmployeePerformance` | Performance reviews timeline with rating badges |
| `/hr/employees/:id/documents` | `EmployeeDocuments` | Contracts & documents list with download links and expiry dates |
| `/hr/leave` | `LeaveManagement` | Leave requests DataTable with approve/reject, create form, stats cards |
| `/hr/leave-calendar` | `LeaveCalendar` | Month/week toggle calendar showing approved leave by type with color legend |
| `/hr/leave-accrual` | `LeaveAccrualRules` | Accrual rule CRUD table, create/edit form with accrual simulation tool |
| `/hr/deduction-rules` | `DeductionRules` | Deduction rule CRUD, bracket editor, live preview calculator |
| `/hr/job-postings` | `JobPostingsList` | Job postings table with search/filter, inline create form |
| `/hr/job-postings/:id` | `JobPostingDetail` | Job posting detail with type, dept, location, description, requirements |
| `/hr/payroll-runs` | `PayrollRuns` | Payroll run DataTable with create/process/mark-paid actions |
| `/hr/payroll-runs/:runId/payslips` | `PayslipDetail` | Payslips per run with summary cards, employee breakdown, PDF download |
| `/hr/org-chart` | `OrgChart` | Interactive SVG org chart with pan/zoom/fit, department create form |
| `/hr/recruitment-board` | `RecruitmentBoard` | Kanban board: applied → screening → interview → offer → hired/rejected |
| `/hr/performance-reviews` | `PerformanceReviews` | Review DataTable with rating distribution bar chart, create form with user lookup |

## Components

### Page Components (default exports, lazy-loaded)

| Component | Props | Description |
|-----------|-------|-------------|
| `HrDashboard` | none | Dashboard with 3 KPIs, headcount bar chart, activity feed, quick actions |
| `EmployeesList` | none | Employee table with search, status filter, inline creation form, stats cards |
| `EmployeeDetail` | none (reads `:id` param) | Detail shell with breadcrumbs, tabs, terminate action, renders child tab routes |
| `EmployeeOverview` | none (reads `:id` param) | Employee info grid and summary sidebar |
| `EmployeePayslips` | none (reads `:id` param) | Payslip history table with `downloadPdf()` |
| `EmployeeLeave` | none (reads `:id` param) | Leave balances grid + leave requests list |
| `EmployeePerformance` | none (reads `:id` param) | Performance reviews timeline with rating badges |
| `EmployeeDocuments` | none (reads `:id` param) | Documents list with download and expiry info |
| `LeaveManagement` | none | Leave requests DataTable, stats, create form, approve/reject actions |
| `DeductionRules` | none | Deduction rule CRUD with bracket editing, live compute preview |
| `OrgChart` | none | SVG org chart with pan/zoom/fit, dept create form |
| `LeaveAccrualRules` | none | Accrual rule CRUD with accrual simulation table |
| `JobPostingsList` | none | Job postings table with search, filter, inline create |
| `JobPostingDetail` | none (reads `:id` param) | Job posting detail view |
| `PayrollRuns` | none | Payroll run DataTable, create/process/mark-paid actions |
| `PayslipDetail` | none (reads `:runId` param) | Payslips per run with summary stats, PDF download |
| `LeaveCalendar` | none | Month/week calendar grid with approved leave, color legend |
| `RecruitmentBoard` | none | Kanban board with 6 stages, stage movement via select, add applicant modal |
| `PerformanceReviews` | none | Review DataTable, rating distribution bar chart, create form with `UserLookup` |

### Internal Components

| Component | Props | Description |
|-----------|-------|-------------|
| `HeadcountBarChart` | `{ data: HeadcountResult \| undefined }` | Horizontal bar chart for headcount by department (used in Dashboard) |
| `HrActivityFeed` | `{ items: HrEvent[]; isError: boolean }` | Recent HR events list (used in Dashboard) |
| `SvgOrgChart` | `{ employees: Employee[] }` | Pure SVG org chart with pan/zoom/fit controls (used in OrgChart) |
| `SvgAvatar` | `{ name: string; cx: number; cy: number; r: number; isManager: boolean; uid: string }` | SVG circle avatar with initials (used in OrgChart) |
| `UserLookup` | `{ label: string; value: string; onChange: (userId: string) => void; required?: boolean }` | Debounced user search with dropdown (used in PerformanceReviews) |
| `RatingStars` | `{ rating?: number \| null }` | Display rating with star count (used in PerformanceReviews) |

### Widget Components

| Component | Props | Description |
|-----------|-------|-------------|
| `HeadcountWidget` | `{ data: unknown; isLoading: boolean; error: Error \| null }` | Bar chart widget for headcount by department |
| `OpenJobsWidget` | `{ data: unknown; isLoading: boolean; error: Error \| null }` | KPI widget showing open positions count |
| `PendingLeaveWidget` | `{ data: unknown; isLoading: boolean; error: Error \| null }` | KPI widget showing pending leave request count |

### Shared Components Used

| Component | Source | Usage |
|-----------|--------|-------|
| `ModuleDashboard` | `@shared/components/ModuleDashboard` | Dashboard layout with KPIs, chart, activity |
| `ListPageLayout` | `@shared/components/ListPageLayout` | List pages with search, create button, empty states |
| `RecordDetailShell` | `@shared/components` | Detail page shell with breadcrumbs, tabs, actions |
| `DataTable` | `@shared/components/data/DataTable` | Generic data table with sorting |
| `KeyboardShortcutsPanel` | `@shared/components/KeyboardShortcutsPanel` | Keyboard shortcuts panel |
| `InsightRenderer` | shell widget renderers | Renders insight-type widgets |
| `AreaChartRenderer` | shell widget renderers | Headcount trend area chart |
| `BarChartRenderer` | shell widget renderers | Headcount by department bar chart |
| `FunnelRenderer` | shell widget renderers | Recruitment funnel |
| `DonutRenderer` | shell widget renderers | Tenure distribution donut |
| `GaugeRenderer` | shell widget renderers | Employee satisfaction gauge |
| `KpiRenderer` | shell widget renderers | Total headcount / turnover rate KPIs |
| `ProgressListRenderer` | shell widget renderers | Review completion by department |
| `CalendarRenderer` | shell widget renderers | Leave calendar mini widget |
| `OrgChartRenderer` | shell widget renderers | Widget-based org chart |
| `BranchesMapRenderer` | shell widget renderers | Branch locations map |

## Contexts / Providers

| Provider | Location | Description |
|----------|----------|-------------|
| `BrowserRouter` | `main.tsx` | Client-side routing from react-router-dom |
| `QueryClientProvider` | `App.tsx` | TanStack Query provider (staleTime: 30s, retry: 1) |

Context hooks used from shared lib: `useKeyboardShortcutsPanel`, `useRegisterModuleNav`.

## Hooks

All hooks come from shared libraries or TanStack Query:

| Hook | Source | Usage |
|------|--------|-------|
| `useQuery` / `useQueries` | `@tanstack/react-query` | Server state fetching |
| `useMutation` | `@tanstack/react-query` | Server mutations |
| `useQueryClient` | `@tanstack/react-query` | Cache invalidation |
| `useTranslation` | `react-i18next` | i18n strings |
| `useNavigate` | `react-router-dom` | Programmatic navigation |
| `useParams` | `react-router-dom` | URL parameter extraction |
| `useListLeaveRequests` | `@workspace/api-client-react` | Auto-generated list query |
| `useCreateLeaveRequest` | `@workspace/api-client-react` | Auto-generated create mutation |
| `useUpdateLeaveRequest` | `@workspace/api-client-react` | Auto-generated update mutation |
| `useListPayrollRuns` | `@workspace/api-client-react` | Auto-generated list query |
| `useCreatePayrollRun` | `@workspace/api-client-react` | Auto-generated create mutation |
| `useProcessPayrollRun` | `@workspace/api-client-react` | Auto-generated process mutation |
| `useMarkPayrollRunPaid` | `@workspace/api-client-react` | Auto-generated mark-paid mutation |
| `useListApplicants` | `@workspace/api-client-react` | Auto-generated list query |
| `useUpdateApplicant` | `@workspace/api-client-react` | Auto-generated update mutation |
| `useListPerformanceReviews` | `@workspace/api-client-react` | Auto-generated list query |
| `useCreatePerformanceReview` | `@workspace/api-client-react` | Auto-generated create mutation |
| `getListLeaveRequestsQueryKey` | `@workspace/api-client-react` | Query key helper for invalidation |
| `getListPayrollRunsQueryKey` | `@workspace/api-client-react` | Query key helper for invalidation |
| `getListApplicantsQueryKey` | `@workspace/api-client-react` | Query key helper for invalidation |
| `getListPerformanceReviewsQueryKey` | `@workspace/api-client-react` | Query key helper for invalidation |
| `useKeyboardShortcutsPanel` | `@shared/components/KeyboardShortcutsPanel` | Keyboard shortcuts panel state |
| `useRegisterModuleNav` | `@shared/hooks/useRegisterModuleNav` | Module sub-navigation registration |
| `customFetch` | `@workspace/api-client-react` | Typed fetch helper |
| `widgetFetch` | `@shared/lib/authFetch` | Authenticated fetch for widget data |
| `api` default | `@shared/lib/apiClient` | Axios-based API client |

## State Management Approach

- **Server state**: TanStack Query with 30s default staleTime. Mutations invalidate related query keys to refetch. Local `useState` for form inputs, filters, UI toggles.
- **No global state** (Redux/Zustand) — all shared data lives in TanStack Query cache.
- **Widget data** fetched per-widget via `fetchFn` passed to the widget registry, with `Promise.allSettled` for parallel independent requests.

## Styling Approach

- **CSS custom property tokens** — all visual properties use `--op-*` variables (colors, spacing, shadows, text sizes) defined in `frontend/shared/styles/global.css`
- **Shared utility classes** — `op-btn`, `op-badge`, `op-input`, `op-select`, `op-section-card`, `op-stat-card`, `op-page-header`, `op-stats-grid`, `op-filter-bar`, `op-form-group`, `op-table`, `op-kanban-board`/`op-kanban-column`/`op-kanban-card`, `op-spinner`, `op-dropdown-menu`, `op-alert`, `op-overlay`, layout grids
- **Grid system** — `op-grid--2`, `op-grid--3`, `op-grid--4`, `op-grid--sidebar` for responsive layouts
- **Module-specific styles** — `src/index.css` is intentionally minimal (just a comment)
- **No CSS-in-JS** or Tailwind — purely traditional CSS with BEM-like naming

## Configuration

### Vite (`vite.config.ts`)

- Plugin: `@vitejs/plugin-react`
- Server proxy: `/api` → `http://localhost:3000` with cookie domain rewrite
- Dedupe: react, react-dom, react-router-dom, @tanstack/react-query, i18next, react-i18next
- Aliases: `@shared` → `../shared`, `@` → `./src`

### TypeScript (`tsconfig.json`)

- Target: ES2020, JSX: react-jsx, Module: ESNext bundler
- Paths: `@/*` → `./src/*`, `@shared/*` → `../shared/*`
- Project references: `tsconfig.node.json` for Vite config

### NGINX (`nginx.conf`)

- Serves static files from `/usr/share/nginx/html`
- SPA fallback: `try_files $uri $uri/ /index.html`

## How to Run Locally & Build

```bash
# Development (port 5181)
cd frontend/hr
npm run dev

# Type-check + production build
npm run build

# Preview production build locally
npm run preview
```

The dev server proxies `/api` requests to `http://localhost:3000` (the API gateway).

## Dependencies

### Runtime

| Package | Version (catalog) | Purpose |
|---------|-------------------|---------|
| `react` | ^18.3.1 | UI framework |
| `react-dom` | ^18.3.1 | DOM rendering |
| `react-router-dom` | ^6.27.0 | Client-side routing |
| `@tanstack/react-query` | catalog:* | Server state management |
| `react-i18next` | catalog:* | Internationalization |
| `axios` | catalog:* | HTTP client |
| `lucide-react` | catalog:* | Icon library |
| `date-fns` | catalog:* | Date formatting/utilities |
| `sonner` | catalog:* | Toast notifications |
| `@workspace/api-client-react` | workspace:* | Auto-generated API SDK |

### Dev

| Package | Version | Purpose |
|---------|---------|---------|
| `typescript` | ^5.6.3 | Type checking |
| `vite` | ^5.4.10 | Build tool / dev server |
| `@vitejs/plugin-react` | ^4.3.3 | Vite React plugin |
| `@types/react` | ^18.3.12 | React type definitions |
| `@types/react-dom` | ^18.3.1 | ReactDOM type definitions |
