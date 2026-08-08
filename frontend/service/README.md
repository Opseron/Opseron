# @Opseron/frontend-service

> Field Service Management (FSM) microfrontend — schedule, dispatch, and track service orders, equipment, technicians, and SLA compliance.

## Table of Contents

- [Purpose](#purpose)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Folder Tree](#folder-tree)
- [Routes / Pages](#routes--pages)
- [Components](#components)
- [Contexts / Providers](#contexts--providers)
- [Hooks](#hooks)
- [API Layer](#api-layer)
- [State Management](#state-management)
- [Styling](#styling)
- [Configuration](#configuration)
- [Local Development](#local-development)
- [Dependencies](#dependencies)

---

## Purpose

This microfrontend provides the **Service Management** module of the Opseron all-in-one business platform. It covers:

- **Service Orders** — create, list, detail, dispatch, track lifecycle
- **Dispatch Board** — weekly calendar grid with scheduled/unscheduled orders
- **Equipment Management** — track install base, service history, warranties
- **Maintenance Schedules** — recurring preventive maintenance with 30-day calendar
- **Technician Management** — utilization rates, skills, assignments, profiles
- **SLA Tracking** — real-time breach/warning/on-track status per order
- **Saved Views & Favorites** — user-persisted filter sets and starred records
- **AI Insights** — aggregate SLA compliance, CSAT, FCR, resolution time
- **Dashboard** — KPI stats, quick-action nav, widget integration (case load, SLA risk, CSAT, agent efficiency)

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18 with TypeScript |
| Build | Vite 5 + `@vitejs/plugin-react` |
| Routing | react-router-dom v6 (lazy-loaded `React.lazy`) |
| Data Fetching | `@tanstack/react-query` (queries + mutations) |
| HTTP Client | `customFetch` from `@workspace/api-client-react` (shared auth/tenant layer) |
| i18n | `react-i18next` (shared i18n config from `@shared/src/i18n`) |
| Date Formatting | `date-fns` |
| Notifications | `sonner` toasts |
| Icons | `lucide-react` |
| Cross-module API | `useCrmAccounts` from `@workspace/api-client-react` |
| Container | nginx (production), `plugins: [react()]` |

---

## Architecture

```
shell (host) ←→ service (microfrontend)
       ↕
   @shared (UI kit, components, hooks, lib, styles)
       ↕
   @workspace/api-client-react (customFetch, useCrmAccounts, auth)
```

- **Module Registration**: `App.tsx` calls `useRegisterModuleNav`, `emitCommandRegistration`, `emitRelationshipTypeRegistration`, `emitSearchProviderRegistration` to register with the shell's module nav, command palette, relationship engine, and global search.
- **Widget Registration**: `widgets.ts` registers shell dashboard widgets (insight-based via `InsightRenderer`); `widgets/index.ts` registers KPI/gauge/list widgets.
- **Detail Pages**: `ServiceOrderDetail` and `EquipmentDetail` use `RecordDetailShell` from `@shared/components` (breadcrumbs, status badge, tab bar, action buttons) and render child tabs via `<Outlet />`.
- **List Pages**: `ServiceOrdersList` and `EquipmentList` use `ListPageLayout` from `@shared/components`.
- **Legacy Compatibility**: A catch-all `/:id` route redirects to `/service/list/:id`.

---

## Folder Tree

```
frontend/service/
├── index.html                       # Entry HTML (SEO meta, schema.org JSON-LD)
├── package.json                     # Dependencies, scripts (dev port 5195)
├── tsconfig.json                    # Strict TS config, path aliases (@/, @shared/)
├── tsconfig.node.json               # TS config for vite.config.ts
├── vite.config.ts                   # Vite config, proxy /api → :3000, aliases
├── nginx.conf                       # SPA nginx config (try_files /index.html)
├── dist/                            # Production build output
├── node_modules/
└── src/
    ├── main.tsx                      # Entry: i18n init, BrowserRouter, App
    ├── App.tsx                       # Module nav registration, commands,
    │                                   relationships, search, QueryClient, routes
    ├── index.css                     # Module-specific CSS (op-* tokens)
    ├── commands.ts                   # Command palette definitions (standalone file)
    ├── widgets.ts                    # Insight-based dashboard widgets (case load,
    │                                   SLA risk, CSAT, agent efficiency)
    ├── api/
    │   └── index.ts                  # API functions: serviceOrdersApi, equipmentApi,
    │                                   maintenanceApi, saved-views, favorites
    ├── hooks/
    │   └── index.ts                  # TanStack Query hooks: saved-views CRUD,
    │                                   favorites CRUD, stats, SLA stats
    ├── pages/
    │   ├── Dashboard.tsx             # /service — KPI cards, quick actions, AI summary
    │   ├── ServiceOrdersList.tsx     # /service/list — filterable table with stats
    │   ├── ServiceOrderDetail.tsx    # /service/list/:id — RecordDetailShell + Outlet
    │   ├── CreateServiceOrder.tsx    # /service/new — full form with CRM account picker
    │   ├── DispatchBoard.tsx         # /service/dispatch — weekly calendar grid
    │   ├── MaintenanceSchedule.tsx   # /service/maintenance — schedules + 30-day calendar
    │   ├── TechnicianManagement.tsx  # /service/technicians — utilization table + profiles
    │   ├── EquipmentList.tsx         # /service/equipment — list table + add form
    │   ├── EquipmentDetail.tsx       # /service/equipment/:id — RecordDetailShell + Outlet
    │   ├── SLATracking.tsx           # /service/sla — SLA table with breach/warning/ok
    │   ├── SavedViews.tsx            # /service/saved-views — CRUD grouped by entity type
    │   ├── Favorites.tsx             # /service/favorites — starred items by entity type
    │   ├── AiInsights.tsx            # /service/ai-insights — metric cards + insight text
    │   ├── service-order-tabs/
    │   │   ├── ServiceOrderOverview.tsx    # Order info, cost summary, SLA banner
    │   │   ├── ServiceOrderTechnician.tsx  # Assigned tech, dispatch timeline
    │   │   ├── ServiceOrderSLA.tsx         # SLA deadline, resolution notes
    │   │   └── ServiceOrderActivity.tsx     # Reverse-chronological event feed
    │   └── equipment-tabs/
    │       ├── EquipmentOverview.tsx       # Read-only fields + inline edit mode
    │       └── EquipmentServiceOrders.tsx  # Service history table for equipment
    └── widgets/
        ├── index.ts                 # Widget registry (KPI, gauge, list)
        ├── OpenServiceOrdersWidget.tsx
        ├── TechnicianUtilizationWidget.tsx
        └── EquipmentDueWidget.tsx
```

---

## Routes / Pages

All pages are **lazy-loaded** via `React.lazy`. Routes defined in `App.tsx`:

| Route | Page Component | Description |
|-------|---------------|-------------|
| `/service` | `Dashboard` | KPI stat cards, 4 quick-action cards, AI insights mini-section |
| `/service/list` | `ServiceOrdersList` | Filterable table (status, priority, search) with stat bar |
| `/service/list/:id` | `ServiceOrderDetail` | Shell with breadcrumbs, status badge, tabs |
| `/service/list/:id/overview` | `ServiceOrderOverview` | Order info, cost summary (editable), SLA banner, cross-module links |
| `/service/list/:id/technician` | `ServiceOrderTechnician` | Assigned tech info, dispatch timeline with events |
| `/service/list/:id/sla` | `ServiceOrderSLA` | SLA deadline status, resolution notes with Save & Complete |
| `/service/list/:id/activity` | `ServiceOrderActivity` | Reverse-chronological dispatch event feed |
| `/service/new` | `CreateServiceOrder` | Full creation form (title, type, priority, CRM account picker, equipment, scheduling) |
| `/service/dispatch` | `DispatchBoard` | Weekly seven-day calendar grid with day columns, unscheduled list, week nav |
| `/service/maintenance` | `MaintenanceSchedule` | Schedule list (pause/resume), create form, 30-day upcoming calendar |
| `/service/technicians` | `TechnicianManagement` | Utilization table, per-tech detail view, add-technician form with skills |
| `/service/equipment` | `EquipmentList` | Filterable table, inline add-equipment form |
| `/service/equipment/:id` | `EquipmentDetail` | Shell with breadcrumbs, status badge, tabs |
| `/service/equipment/:id/overview` | `EquipmentOverview` | Read-only fields + inline edit mode (CRM account picker) |
| `/service/equipment/:id/service-orders` | `EquipmentServiceOrders` | Service history table for equipment |
| `/service/sla` | `SLATracking` | Aggregate summary strip + SLA table sorted by severity |
| `/service/saved-views` | `SavedViews` | CRUD cards grouped by entity type, modal create, inline edit |
| `/service/favorites` | `Favorites` | Grouped starred items with entity name fetch and delete |
| `/service/ai-insights` | `AiInsights` | 4 metric cards + 3 textual insight cards with severity |
| `/:id` (catch-all) | `LegacyServiceRedirect` → `/service/list/:id` | Backward-compat redirect |

---

## Components

### Internal (co-located in pages)

| Component | File | Props | Description |
|-----------|------|-------|-------------|
| `StatCard` | `pages/Dashboard.tsx` | `{ icon: ReactNode, label: string, value: string, color: string }` | KPI stat card with icon |
| `SkeletonCard` | `pages/Dashboard.tsx` | none | Skeleton placeholder for stats |
| `OrderCard` | `pages/DispatchBoard.tsx` | `{ event: CalendarEvent, onClick: () => void, t: translate fn }` | Dispatch board order card with priority badge |
| `DetailRow` | `pages/service-order-tabs/ServiceOrderOverview.tsx` | `{ label: string, value: ReactNode }` | Label/value row with border |
| `UtilizationBar` | `pages/TechnicianManagement.tsx` | `{ rate: number }` | Color-coded utilization progress bar |
| `Avatar` | `pages/TechnicianManagement.tsx` | `{ name: string, size?: number }` | Initials avatar with deterministic color |
| `EntityIcon` | `pages/SavedViews.tsx` | `{ type: string }` | SVG icon for entity type |
| `CreateViewModal` | `pages/SavedViews.tsx` | `{ onClose, onSave, isPending }` | Modal form for new saved view |
| `SkeletonGrid` | `pages/SavedViews.tsx` | none | Grid of skeleton blocks |
| `FavoriteItem` | `pages/Favorites.tsx` | `{ favorite: Favorite, onRemove }` | Favorite row with auto-fetched entity name |
| `Skeleton` | `pages/Favorites.tsx` | none | Skeleton placeholder |

### Widgets

| Component | File | Props | Description |
|-----------|------|-------|-------------|
| `OpenServiceOrdersWidget` | `widgets/OpenServiceOrdersWidget.tsx` | `{ data, isLoading, error }` | KPI count via `KpiRenderer` |
| `TechnicianUtilizationWidget` | `widgets/TechnicianUtilizationWidget.tsx` | `{ data, isLoading, error }` | Gauge via `GaugeRenderer` |
| `EquipmentDueWidget` | `widgets/EquipmentDueWidget.tsx` | `{ data, isLoading, error }` | List via `ListRenderer` |

### From `@shared` (consumed)

| Component | Origin | Usage |
|-----------|--------|-------|
| `RecordDetailShell` | `@shared/components` | Detail page wrapper with breadcrumbs, status, tabs, actions, `<Outlet />` |
| `ListPageLayout` | `@shared/components` | List page wrapper with title, search, create button, empty state |
| `CrossModuleLink` | `@shared/components` | Cross-module link badge (account, service-order) |
| `InsightRenderer` | `../../shell/src/components/widgets/renderers/InsightRenderer` | Renderer for insight widgets |
| `KpiRenderer` | `@shared/components/widgets/KpiRenderer` | KPI widget renderer |
| `GaugeRenderer` | `@shared/components/widgets/GaugeRenderer` | Gauge widget renderer |
| `ListRenderer` | `@shared/components/widgets/ListWidget` | List widget renderer |

---

## Contexts / Providers

| Provider | Location | Scope | Description |
|----------|----------|-------|-------------|
| `QueryClientProvider` | `App.tsx` | Entire module | TanStack Query client (staleTime 30s, retry 1) |
| `BrowserRouter` | `main.tsx` | Entire app | react-router-dom v6 browser history |

No module-specific React contexts are defined within `frontend/service` itself. The module leverages shell-level contexts (theme, permissions, workspace, command registry, relationship registry, search registry) indirectly via the bridge event system.

---

## Hooks

All custom hooks defined in `src/hooks/index.ts`:

| Hook | Returns | Description |
|------|---------|-------------|
| `useSavedViews(entityType?)` | `UseQueryResult` | Fetch saved views, optionally filtered by entity type |
| `useCreateSavedView()` | `UseMutationResult` | Create saved view (POST), invalidates `service-saved-views`, toasts |
| `useUpdateSavedView()` | `UseMutationResult` | Update saved view (PATCH), invalidates, toasts |
| `useDeleteSavedView()` | `UseMutationResult` | Delete saved view (DELETE), invalidates, toasts |
| `useFavorites(entityType?)` | `UseQueryResult` | Fetch favorites list |
| `useAddFavorite()` | `UseMutationResult` | Add favorite (POST), invalidates `service-favorites`, toasts |
| `useRemoveFavorite()` | `UseMutationResult` | Remove favorite (DELETE), invalidates, toasts |
| `useServiceStats()` | `UseQueryResult` | Fetch `/api/service/stats` |
| `useServiceSlaStats()` | `UseQueryResult` | Fetch `/api/service/stats/sla` |

In-page hooks also include direct `useQuery`/`useMutation` calls in page components for order/dispatch/equipment data.

---

## API Layer

Defined in `src/api/index.ts`, wrapping `customFetch` from `@workspace/api-client-react`:

### Service Orders
- `serviceOrdersApi.list(params?)` — GET `/api/service/orders`
- `serviceOrdersApi.get(id)` — GET `/api/service/orders/:id`
- `serviceOrdersApi.create(data)` — POST `/api/service/orders`
- `serviceOrdersApi.update(id, data)` — PATCH `/api/service/orders/:id`
- `serviceOrdersApi.delete(id)` — DELETE `/api/service/orders/:id`

### Equipment
- `equipmentApi.list(params?)` — GET `/api/service/equipment`
- `equipmentApi.get(id)` — GET `/api/service/equipment/:id`
- `equipmentApi.serviceHistory(id)` — GET `/api/service/equipment/:id/service-history`
- `equipmentApi.create(data)` — POST `/api/service/equipment`
- `equipmentApi.update(id, data)` — PATCH `/api/service/equipment/:id`
- `equipmentApi.delete(id)` — DELETE `/api/service/equipment/:id`

### Saved Views
- `fetchSavedViews(entityType?)` — GET `/api/service/saved-views`
- `createSavedView(data)` — POST `/api/service/saved-views`
- `updateSavedView(id, data)` — PATCH `/api/service/saved-views/:id`
- `deleteSavedView(id)` — DELETE `/api/service/saved-views/:id`

### Favorites
- `fetchFavorites(entityType?)` — GET `/api/service/favorites`
- `addFavorite(entityType, entityId)` — POST `/api/service/favorites`
- `removeFavorite(id)` — DELETE `/api/service/favorites/:id`

### Maintenance
- `maintenanceApi.list(params?)` — GET `/api/service/maintenance-schedules`
- `maintenanceApi.get(id)` — GET `/api/service/maintenance-schedules/:id`
- `maintenanceApi.create(data)` — POST `/api/service/maintenance-schedules`
- `maintenanceApi.update(id, data)` — PATCH `/api/service/maintenance-schedules/:id`
- `maintenanceApi.delete(id)` — DELETE `/api/service/maintenance-schedules/:id`

### Widget Ad-hoc Endpoints (used in `widgets.ts`)
- `GET /api/service/cases` — open cases (filtered)
- `GET /api/service/stats/by-type` — cases by type
- `GET /api/service/cases/escalated` — escalated cases
- `GET /api/service/stats/sla-breach-rate` — SLA breach rate
- `GET /api/service/cases/sla-breached` — breached cases list
- `GET /api/service/stats/avg-resolution-time` — average resolution time
- `GET /api/service/stats/csat` — CSAT score
- `GET /api/service/stats/fcr` — first contact resolution rate
- `GET /api/service/stats/resolution-trend` — resolution trend data
- `GET /api/service/stats/agent-performance` — per-agent stats
- `GET /api/service/technicians/utilization` — utilization rate + per-tech

---

## State Management

State is managed through:

1. **TanStack Query** — server state caching, invalidation, optimistic updates. Query keys include:
   - `["service-orders", params]` / `["service-order", id]`
   - `["equipment", { status }]` / `["equipment", id]`
   - `["maintenance-schedules"]` / `["maintenance-schedules", "upcoming"]`
   - `["service-dispatch-events", id]`
   - `["service-saved-views", entityType]`
   - `["service-favorites", entityType]`
   - `["service-stats"]` / `["service-sla-stats"]` / `["service-utilization"]`
   - `["service", "sla-status"]` / `["service", "technician-utilization"]`
   - `["service-ai-sla"]` / `["service-ai-csat"]` / etc.

2. **React `useState`** — local UI state (filters, form inputs, view toggles, editing modes)

3. **Bridge Events** — module registration (nav, commands, relationships, search) via `emit*` functions on mount

4. **URL State** — `useSearchParams` for edit mode (`?edit=1` in `EquipmentOverview`)

---

## Styling

- **Design System**: Opseron UI Kit — all `op-*` classes (`op-btn`, `op-section-card`, `op-table`, `op-stat-card`, `op-badge`, `op-input`, `op-grid`, `op-stack`, `op-page`, `op-page-header`, etc.)
- **Shared Styles**: Imported in `main.tsx`:
  - `@shared/styles/global.css` — CSS custom properties (`--op-*` tokens)
  - `@shared/styles/components.css` — component classes
  - `@shared/styles/utilities.css` — utility classes
- **Module-Specific**: `src/index.css` — empty placeholder for overrides
- **Tokens**: All color/style references use `var(--op-*)` CSS variables (no hardcoded hex/colors)
- **No runtime CSS-in-JS**: All styling via static class names

---

## Configuration

### `vite.config.ts`
- **Port**: dev server on `5173` (default), overridden to `5195` via `--port` in scripts
- **Proxy**: `/api` → `http://localhost:3000` (with `changeOrigin`, `cookieDomainRewrite`)
- **Dedupe**: react, react-dom, react-router-dom, @tanstack/react-query, i18next, react-i18next
- **Aliases**: `@shared` → `../shared`, `@` → `./src`

### `tsconfig.json`
- Target ES2020, strict mode, bundler module resolution
- Paths: `@/*` → `./src/*`, `@shared/*` → `../shared/*`
- No unused locals/params warnings

### `nginx.conf`
- Serves `dist/` on port 80
- `try_files $uri /index.html` for client-side routing

### `index.html`
- SEO meta tags, canonical URL, Open Graph, `SoftwareApplication` schema.org JSON-LD
- Root div + module script entry

---

## Local Development

```bash
# From frontend/service/
npm run dev          # Vite dev server on port 5195
npm run build        # tsc + vite build
npm run preview      # Preview production build on port 5195
```

The dev server proxies `/api` requests to `http://localhost:3000`. Ensure the backend service is running on that port.

---

## Dependencies

### Runtime (`dependencies`)
| Package | Source | Purpose |
|---------|--------|---------|
| `react` `^18.3.1` | npm | UI library |
| `react-dom` `^18.3.1` | npm | DOM renderer |
| `react-router-dom` `^6.27.0` | npm | Client-side routing |
| `react-i18next` (catalog:) | monorepo | Internationalization |
| `@tanstack/react-query` (catalog:) | monorepo | Server state management |
| `@workspace/api-client-react` `workspace:*` | monorepo | Shared HTTP client + hooks |
| `axios` (catalog:) | monorepo | HTTP client (used by shell's widgetFetch) |
| `lucide-react` (catalog:) | monorepo | Icons |
| `sonner` (catalog:) | monorepo | Toast notifications |
| `date-fns` (catalog:) | monorepo | Date formatting |

### Dev (`devDependencies`)
| Package | Version | Purpose |
|---------|---------|---------|
| `@types/react` | `^18.3.12` | TypeScript types |
| `@types/react-dom` | `^18.3.1` | TypeScript types |
| `@vitejs/plugin-react` | `^4.3.3` | Vite React support |
| `typescript` | `^5.6.3` | TypeScript compiler |
| `vite` | `^5.4.10` | Build tool / dev server |

---

*Generated from source — last updated 2026-07-30.*
