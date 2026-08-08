# @Opseron/frontend-projects

## 1. App Name & Purpose

**Opseron Projects** is a microfrontend for project portfolio management within the Opseron platform. It provides a full suite of project management tools including project CRUD, Kanban boards, Gantt charts, resource planning, budget tracking, milestone management, time logging, profitability reports, and dashboard widgets.

## 2. Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18 |
| Language | TypeScript 5.6 |
| Build | Vite 5.4 |
| Routing | react-router-dom v6 |
| Data Fetching | @tanstack/react-query v5 |
| HTTP Client | `@workspace/api-client-react` + axios |
| i18n | react-i18next (`@shared/src/i18n`) |
| Dates | date-fns |
| Toasts | sonner |
| Icons | lucide-react |
| Styling | Shared Opseron CSS (`global.css`, `components.css`, `utilities.css`) + inline styles |

## 3. Architecture Overview

The app follows a **module-based microfrontend** architecture:

- **Entry point**: `main.tsx` mounts `<App />` inside `<BrowserRouter>` and imports shared i18n + global CSS
- **Routing**: `App.tsx` defines all routes with `React.lazy()` for code-splitting (Vite auto-chunks by page)
- **Layout**: Uses shared `RecordDetailShell` for project detail tabs, `ListPageLayout` for lists
- **Data layer**: API functions in `src/api/index.ts` wrap `customFetch` from `@workspace/api-client-react`; hooks in `src/hooks/index.ts` re-export cached TanStack Query hooks from `@workspace/api-client-react` and add local toast-wrapped mutations
- **State management**: Server state via TanStack Query; local UI state via `useState`/`useRef`
- **Dashboard widgets**: Two registration systems — legacy `widgets/index.ts` and modern `widgets.ts` (both register with the shell's widget registry)
- **Module integration**: Registers nav items (`useRegisterModuleNav`), quick-actions (custom DOM events), and command palette entries (`commands.ts`) with the shell

## 4. Full Folder Structure Tree

```
frontend/projects/
├── dist/                          # Build output
├── node_modules/
├── index.html                     # Vite entry HTML
├── nginx.conf                     # Docker nginx config (SPA fallback)
├── package.json                   # Dependencies & scripts
├── tsconfig.json                  # TypeScript config
├── tsconfig.node.json             # TS config for vite.config.ts
├── vite.config.ts                 # Vite config (alias @, @shared; API proxy)
└── src/
    ├── main.tsx                   # App bootstrap (i18n, BrowserRouter, global CSS)
    ├── App.tsx                    # Route definitions, nav registration, keyboard shortcuts
    ├── index.css                  # Empty (global styles from @shared)
    ├── commands.ts                # Command palette entries
    ├── widgets.ts                 # Dashboard widget registrations (insight + chart widgets)
    ├── api/
    │   └── index.ts              # Raw API functions (fetchProjects, createProject, etc.)
    ├── hooks/
    │   └── index.ts              # Re-exported TanStack Query hooks + local toast mutations
    ├── pages/
    │   ├── ProjectsList.tsx       # /list — Project card grid with filters
    │   ├── ProjectDetail.tsx      # /list/:id — Detail shell with nested tab routing
    │   ├── CreateProject.tsx      # /new — Create project form
    │   ├── KanbanBoard.tsx        # /board — Cross-project Kanban board
    │   ├── TasksOverview.tsx      # /tasks — All tasks across projects
    │   ├── MilestonesBoard.tsx    # /milestones-overview — Multi-project milestones
    │   ├── ProjectGantt.tsx       # /gantt-view — Interactive Gantt chart
    │   ├── ResourceBoard.tsx      # /resource-board — Weekly capacity grid
    │   ├── ResourcePlanning.tsx   # /resources — Detailed resource planning table
    │   ├── BudgetOverview.tsx     # /budget — Cross-project and per-project budget
    │   ├── ProfitabilityOverview.tsx # /profitability — Project profitability table
    │   ├── TimeLogEntry.tsx       # /time/log — Time entry form
    │   └── tabs/                  # Nested tabs inside ProjectDetail
    │       ├── ProjectOverviewTab.tsx    # Health, details, budget, progress
    │       ├── ProjectTasksTab.tsx       # Kanban task board (per project)
    │       ├── ProjectGanttTab.tsx       # Gantt chart (reuses ProjectGantt)
    │       ├── ProjectBudgetTab.tsx      # Budget/variance, cost entries CRUD
    │       ├── ProjectResourcesTab.tsx   # Resource planning (reuses ResourcePlanning)
    │       ├── ProjectMilestonesTab.tsx  # Milestones list with CRUD
    │       ├── ProjectTimeTab.tsx        # Time logging + per-task time summary
    │       ├── ProjectFilesTab.tsx       # Placeholder for file attachments
    │       └── ProjectActivityTab.tsx    # Activity timeline from collab service
    └── widgets/
        ├── index.ts               # Legacy widget registration (ActiveProjects, TasksDue, ProjectHealth)
        ├── ActiveProjectsWidget.tsx # KPI widget: active project count
        ├── TasksDueWidget.tsx      # List widget: tasks due this week
        └── ProjectHealthWidget.tsx # Donut widget: project health distribution
```

## 5. All Routes/Pages

### Top-Level Routes (under `/projects`)

| Path | Component | Description |
|------|-----------|-------------|
| `/` | Redirect → `/list` | Root redirects to list |
| `/list` | `ProjectsList` | Project card grid with status filter, search, stat cards |
| `/new` | `CreateProject` | Create project form (name, customer, dates, description) |
| `/board` | `KanbanBoard` | Cross-project Kanban with project selector, drag-and-drop status updates |
| `/tasks` | `TasksOverview` | All tasks across projects in a table |
| `/milestones-overview` | `MilestonesBoard` | Multi-project milestone board with grouped cards |
| `/gantt-view` | `ProjectGantt` | Interactive Gantt chart with drag-to-reschedule and dependency arrows |
| `/resource-board` | `ResourceBoard` | Weekly resource capacity heatmap |
| `/budget` | `BudgetOverview` | Budget vs actual across all projects or per project |
| `/profitability` | `ProfitabilityOverview` | Project profitability table |
| `/time/log` | `TimeLogEntry` | Time entry form with project/task cascading selects |
| `/resources` | `ResourcePlanning` | Detailed weekly resource planning table |

### Detail Tab Routes (under `/list/:id`)

| Path | Component | Description |
|------|-----------|-------------|
| `/list/:id` | `ProjectDetail` (shell) | Detail shell with breadcrumbs, tabs, conflict resolution |
| `/list/:id/overview` | `ProjectOverviewTab` | Health indicator, details, budget vs actual, progress, milestones |
| `/list/:id/tasks` | `ProjectTasksTab` | Per-project Kanban with task CRUD modal |
| `/list/:id/gantt` | `ProjectGanttTab` | Gantt chart scoped to project (reuses ProjectGantt) |
| `/list/:id/budget` | `ProjectBudgetTab` | Budget breakdown, cost entries CRUD, utilization bar |
| `/list/:id/resources` | `ProjectResourcesTab` | Resource planning (reuses ResourcePlanning) |
| `/list/:id/milestones` | `ProjectMilestonesTab` | Milestone list with add/complete actions |
| `/list/:id/time` | `ProjectTimeTab` | Log time per task + per-task time summary |
| `/list/:id/files` | `ProjectFilesTab` | Placeholder for file attachments |
| `/list/:id/activity` | `ProjectActivityTab` | Activity timeline from collab service |

### Legacy Redirect Routes

| Path | Redirect Target |
|------|----------------|
| `/:id` | `/list/:id/overview` |
| `/:id/gantt` | `/list/:id/gantt` |
| `/:id/resource-board` | `/list/:id/resources` |
| `/:id/budget` | `/list/:id/budget` |
| `/:id/milestones` | `/list/:id/milestones` |

## 6. Components & Props

### Page Components

| Component | Props | Description |
|-----------|-------|-------------|
| `ProjectsList` | none (reads URL search) | Project card grid with status filter, search by name/customer, stat summary |
| `ProjectDetail` | none (reads `:id` param) | Detail shell with breadcrumbs, tabs, conflict resolution modal, collab stream |
| `CreateProject` | none | New project form with `useCreateProject` mutation |
| `KanbanBoard` | none | Cross-project board with `ProjectKanban` inner component |
| `ProjectKanban` | `{ projectId: string }` | Single-project Kanban with drag-and-drop columns (todo/in_progress/review/done/blocked) |
| `TasksOverview` | none | All-tasks table grouped by status |
| `MilestonesBoard` | none | Multi-project milestone board grouped by status (overdue/upcoming/pending/complete) |
| `ProjectGantt` | none (reads `:id` param) | Interactive Gantt chart with dependency arrows, drag-to-reschedule |
| `ResourceBoard` | none | Weekly capacity grid with prev/next/today navigation, color-coded utilization |
| `ResourcePlanning` | none | Weekly resource planning table with grouped tasks per day |
| `BudgetOverview` | none (reads `:id` param) | Budget vs actual — cross-project table or single-project detail view |
| `ProfitabilityOverview` | none | Table of active projects with budget and priority |
| `TimeLogEntry` | none (reads search params) | Time entry form with project/task cascading selects, validation, success state |

### Tab Components (rendered inside `ProjectDetail`)

| Component | Props | Description |
|-----------|-------|-------------|
| `ProjectOverviewTab` | none (reads `:id` param) | Health indicator, project details, budget vs actual, progress bar, milestones |
| `ProjectTasksTab` | none | Per-project Kanban board with add task modal |
| `ProjectGanttTab` | none | Scoped Gantt chart (wraps `ProjectGantt`) |
| `ProjectBudgetTab` | none | Budget summary cards, cost breakdown table, cost entries CRUD, modals for budget/cost |
| `ProjectResourcesTab` | none | Scoped resource planning (wraps `ResourcePlanning`) |
| `ProjectMilestonesTab` | none | Milestone table with add/complete actions |
| `ProjectTimeTab` | none | Log time form + per-task time summary table |
| `ProjectFilesTab` | none | Placeholder for file attachments |
| `ProjectActivityTab` | none | Activity timeline from collab service |

### Internal Components (defined within page files)

| Component | Props | Description |
|-----------|-------|-------------|
| `TaskCard` | `{ task: Task; onDragStart; onClick }` | Draggable Kanban card with priority dot, due date, estimated hours |
| `KanbanColumn` | `{ colKey; label; color; tasks; onDragStart; onDrop; onTaskClick }` | Kanban column with drop zone, task list, count badge |
| `SummaryCard` | `{ label: string; value: string; sub?: string; accent?: string }` | Budget stat card with label, value, optional subtitle and accent color |
| `BudgetBar` | `{ label; budget; spent; color }` | Horizontal progress bar with label, budget/spent values, variance color |
| `LegacyRedirect` | `{ tab: string }` | Redirects legacy `/:id/:tab` routes to `/list/:id/:tab` |

### Widget Components

| Component | Props | Description |
|-----------|-------|-------------|
| `ActiveProjectsWidget` | `{ data: unknown; isLoading: boolean; error: Error \| null }` | KPI widget showing active project count |
| `TasksDueWidget` | `{ data: unknown; isLoading: boolean; error: Error \| null }` | List widget showing tasks due this week (up to 8) |
| `ProjectHealthWidget` | `{ data: unknown; isLoading: boolean; error: Error \| null }` | Donut widget showing project health distribution |

### Shared Components Used (from `@shared`)

| Component | Source | Purpose |
|-----------|--------|---------|
| `ListPageLayout` | `@shared/components/ListPageLayout` | Page layout for list views with title, search, empty state |
| `RecordDetailShell` | `@shared/components/RecordDetailShell` | Detail page shell with breadcrumbs, tabs, actions |
| `FormField` | `@shared/components/forms/FormField` | Form field wrapper with label, error state |
| `CrossModuleLink` | `@shared/components/CrossModuleLink` | Cross-module navigation link (opportunity/order) |
| `ActivityTimeline` | `@shared/components/ActivityTimeline` | Activity timeline display |
| `QueryStaleBanner` | `@shared/components/QueryStaleBanner` | Banner showing stale query state with refresh |
| `ConflictResolutionModal` | `@shared/components/ConflictResolutionModal` | Modal for resolving concurrent edit conflicts |
| `KeyboardShortcutsPanel` | `@shared/components/KeyboardShortcutsPanel` | Keyboard shortcuts help panel |
| `InsightRenderer` | `../../shell/src/...` | Insight-type widget renderer |
| `AreaChartRenderer` | `../../shell/src/...` | Area chart widget renderer |
| `BarChartRenderer` | `../../shell/src/...` | Bar chart widget renderer |
| `DonutRenderer` | `../../shell/src/...` | Donut chart widget renderer |
| `GaugeRenderer` | `../../shell/src/...` | Gauge widget renderer |
| `KpiRenderer` | `../../shell/src/...` | KPI widget renderer |
| `ProgressListRenderer` | `../../shell/src/...` | Progress list widget renderer |
| `FunnelRenderer` | `../../shell/src/...` | Funnel chart widget renderer |
| `KpiRenderer` (widgets/) | `@shared/components/widgets/KpiRenderer` | Legacy KPI renderer |
| `ListRenderer` | `@shared/components/widgets/ListWidget` | Legacy list renderer |
| `DonutRenderer` (widgets/) | `@shared/components/widgets/DonutWidget` | Legacy donut renderer |

## 7. All Contexts/Providers

This microfrontend does not define its own React contexts. It relies on:

| Context/Provider | Source | Purpose |
|-----------------|--------|---------|
| `BrowserRouter` | `react-router-dom` | Client-side routing |
| `QueryClientProvider` | Inherited from shell | TanStack Query cache |
| `I18nextProvider` | Inherited from shell (`@shared/src/i18n`) | Internationalization |
| Shell contexts | Inherited from shell | Theme, permissions, module nav, command palette, workspace |

## 8. All Hooks

### Re-exported from `@workspace/api-client-react` (via `src/hooks/index.ts`)

| Hook | Description |
|------|-------------|
| `useProjects` | Fetch all projects (with optional filter params) |
| `useProject` | Fetch single project by ID |
| `useCreateProject` | Create a new project |
| `useUpdateProject` | Update a project |
| `useDeleteProject` | Delete a project |
| `useProjectTasks` | Fetch tasks for a project |
| `useMyTasks` | Fetch tasks assigned to current user |
| `useCreateProjectTask` | Create a task in a project |
| `useUpdateProjectTask` | Update a task |
| `useDeleteProjectTask` | Delete a task |
| `useProjectMilestones` | Fetch milestones for a project |
| `useCreateProjectMilestone` | Create a milestone |
| `useCompleteProjectMilestone` | Mark milestone complete |
| `useProjectTeam` | Fetch project team |
| `useAddProjectTeamMember` | Add team member |
| `useRemoveProjectTeamMember` | Remove team member |
| `useProjectBudget` | Fetch project budget |
| `useUpsertProjectBudget` | Create/update budget |
| `useProjectCostEntries` | Fetch cost entries |
| `useCreateProjectCostEntry` | Add cost entry |
| `useProjectGantt` | Fetch Gantt data for a project |
| `useProjectProfitability` | Fetch profitability data |
| `useResourceAssignments` | Fetch resource assignments by week |
| `useProjectTimeLogs` | Fetch time logs for a task |
| `useCreateProjectTimeLog` | Create time log entry |
| `useProjectTemplates` | Fetch project templates |
| `useCreateProjectFromTemplate` | Create project from template |
| `projectsKeys` | TanStack Query key factory |

### Local Hooks (defined in `src/hooks/index.ts`)

| Hook | Description |
|------|-------------|
| `useDeleteProject_withToast()` | Delete project with success/error toast notifications |
| `useDeleteTask(projectId)` | Delete task with toast + query invalidation |
| `useDeleteMilestone(projectId)` | Delete milestone with toast + query invalidation |
| `useDeleteCostEntry(projectId)` | Delete cost entry with toast + dual query invalidation |
| `useUsers()` | Fetch all users for team/assignee selectors |
| `useCreateTimeLog(taskId, projectId)` | Create time log with toast + multi-query invalidation |

### Shared Hooks Used (from `@shared`)

| Hook | Source | Used In |
|------|--------|---------|
| `useRegisterModuleNav` | `@shared/hooks/useRegisterModuleNav` | `App.tsx` — registers sub-navigation |
| `useKeyboardShortcutsPanel` | `@shared/components/KeyboardShortcutsPanel` | `App.tsx` — keyboard shortcuts panel state |
| `useCollabStream` | `@shared/hooks/useCollabStream` | `ProjectDetail.tsx` — real-time collaboration events |
| `useOptimisticSave` | `@shared/hooks/useOptimisticSave` | `ProjectDetail.tsx` — optimistic updates with conflict detection |

## 9. State Management Approach

**Server state** is managed exclusively via TanStack Query (react-query v5):

- All data fetching hooks are defined in `@workspace/api-client-react` and re-exported through `src/hooks/index.ts`
- Mutations auto-invalidate related query keys on success
- Query key factory (`projectsKeys`) ensures consistent cache management
- `customFetch` from `@workspace/api-client-react` is the sole HTTP transport

**Local UI state** uses React built-ins:

- `useState` for form inputs, modals, selected project/filters, drag state
- `useRef` for drag task tracking and scroll container refs
- `useSearchParams` for optional pre-selected project/task IDs in `TimeLogEntry`

**Optimistic updates** are used in:

- `KanbanBoard` (`useState` to immediately reflect drag-and-drop status changes, revert on error)
- `ProjectDetail` (`useOptimisticSave` shared hook for project edits with conflict detection)

**No global client state store** (no Redux, Zustand, etc.) — all shared state lives in shell-level React contexts.

## 10. Styling Approach

- **Global design tokens** via CSS custom properties (`var(--op-*)`) from `@shared/styles/global.css`
- **Shared component classes** from `@shared/styles/components.css` and `utilities.css`:
  - `op-btn`, `op-btn--primary/secondary/ghost/sm/xs/icon`
  - `op-input`, `op-select`, `op-badge`, `op-badge--*`
  - `op-section-card`, `op-section-card__header/body`
  - `op-page`, `op-page-header`, `op-page-title`, `op-page-subtitle`
  - `op-table`, `op-spinner`, `op-empty-state__title/description`
  - `op-filter-bar`, `op-stat-card`, `op-detail-grid`, `op-form-group`, `op-form-label`
  - `op-kanban-card`, `op-kanban-col`, `op-kanban-col__header/count`
  - `modal-overlay`, `modal`, `modal-header/body/footer`
  - `op-alert`, `op-alert--warning/danger`
  - `op-flex-center`, `text-muted`
- **Grid utilities**: `grid-2`, `grid-3`, `grid-4`, `grid-weighted` for responsive layouts
- **Inline styles** used extensively for dynamic/conditional values (progress widths, colors, spacing)
- **No CSS modules or CSS-in-JS libraries** — all custom styles are inline

## 11. Configuration

### Vite Config (`vite.config.ts`)

- **Plugins**: `@vitejs/plugin-react`
- **Aliases**: `@` → `./src`, `@shared` → `../shared`
- **Dedupe**: React, react-dom, react-router-dom, react-query, i18next
- **Dev server**: Port 5179, API proxy `/api` → `http://localhost:3000`

### TypeScript Config (`tsconfig.json`)

- Target: ES2020
- JSX: `react-jsx`
- Strict mode enabled
- Path aliases match Vite aliases

### Nginx (`nginx.conf`)

- Serves from `/usr/share/nginx/html`
- SPA fallback: all routes → `index.html`

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_API_URL` | (proxy:3000) | Backend API base URL |

## 12. How to Run Locally & Build

### Prerequisites

- Node.js 18+
- pnpm (workspace root)

### Install

```bash
cd frontend
pnpm install
```

### Development

```bash
cd frontend/projects
pnpm dev
# Starts Vite dev server on http://localhost:5179
# API proxy forwards /api/* to http://localhost:3000
```

### Build

```bash
pnpm build
# Runs tsc && vite build
# Output: dist/
```

### Preview Production Build

```bash
pnpm preview
# Serves dist/ on http://localhost:5179
```

## 13. Dependencies

### Runtime

| Package | Version (catalog) | Purpose |
|---------|-------------------|---------|
| `react` | ^18.3.1 | UI framework |
| `react-dom` | ^18.3.1 | DOM renderer |
| `react-router-dom` | ^6.27.0 | Client-side routing |
| `react-i18next` | catalog:* | Internationalization |
| `@tanstack/react-query` | catalog:* | Server state management |
| `@workspace/api-client-react` | workspace:* | Shared API client + hooks |
| `axios` | catalog:* | HTTP client |
| `sonner` | catalog:* | Toast notifications |
| `date-fns` | catalog:* | Date formatting and utilities |
| `lucide-react` | catalog:* | Icon library |

### Dev Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| `@types/react` | ^18.3.12 | React type definitions |
| `@types/react-dom` | ^18.3.1 | ReactDOM type definitions |
| `@vitejs/plugin-react` | ^4.3.3 | Vite React plugin |
| `typescript` | ^5.6.3 | TypeScript compiler |
| `vite` | ^5.4.10 | Build tool and dev server |

### Shared Workspace Dependencies

| Package | Source | Purpose |
|---------|--------|---------|
| `@workspace/api-client-react` | `packages/api-client-react` | Typed API hooks + query keys |
| `@shared` | `frontend/shared` | Shared components, hooks, styles, lib |

> Note: `catalog:*` versions are resolved by the workspace root's pnpm catalog configuration (see root `pnpm-workspace.yaml`).
