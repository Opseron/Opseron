# @Opseron/frontend-notifications

In-app notification center microfrontend for the Opseron platform. Provides a real-time notification inbox, per-event-type delivery preference matrix, and email digest scheduling — plus dashboard widgets for delivery health and engagement analytics.

---

## Tech Stack

| Layer         | Technology |
|---------------|------------|
| Framework     | React 18 |
| Language      | TypeScript (strict) |
| Build         | Vite 5 |
| Routing       | React Router DOM v6 |
| Data Fetching | TanStack React Query (useQuery / useMutation) + direct axios calls |
| HTTP Client   | `apiClient` from `@shared/lib` (axios-based) + `customFetch` from `@workspace/api-client-react` |
| i18n          | react-i18next via `@shared/src/i18n` |
| Notifications | sonner (toast library) |
| Dates         | date-fns |
| Icons         | lucide-react (imported but not directly used; pages use inline SVGs) |
| UI Kit        | Shared primitives (`Switch` from `@shared/ui-kit/primitives/Switch`) |
| Dashboard     | Widgets registered via shell's `widgetRegistry` + `InisghtRenderer`, `KpiRenderer`, `BarChartRenderer`, `AreaChartRenderer` |

---

## Architecture

```
notifications/
├── dist/                          # Built output
├── node_modules/
├── src/
│   ├── api/index.ts               # Standalone API helpers (fetchNotifications, markRead, etc.)
│   ├── hooks/index.ts             # TanStack Query hooks + re-exports from @workspace/api-client-react
│   ├── pages/
│   │   ├── NotificationCenter.tsx  # List view with search, filter, infinite scroll
│   │   ├── NotificationSettings.tsx# Legacy per-type in-app/email toggles
│   │   ├── NotificationPreferences.tsx# Event-type × channel delivery matrix
│   │   └── DigestSettings.tsx      # Daily/weekly digest configuration
│   ├── widgets.ts                 # Dashboard insight widgets (2 "elite" widgets)
│   ├── widgets/index.ts           # Dashboard KPI/chart widgets (4 standard widgets)
│   ├── App.tsx                    # Route definitions + lazy-loaded pages
│   ├── main.tsx                   # Entry point (React.StrictMode, BrowserRouter, global styles)
│   ├── index.css                  # Module-specific CSS (notification cards, digest, preferences, toggles)
│   └── widgets.ts
├── index.html                     # HTML shell
├── package.json
├── tsconfig.json
├── tsconfig.node.json
├── vite.config.ts                 # Vite config with proxy, aliases, deduplication
└── nginx.conf                     # Production nginx config (SPA fallback)
```

### Module Boundaries

This microfrontend follows the same pattern as other Opseron frontend modules (`leads`, `tickets`, etc.):

- **Entry (`main.tsx`)** — mounts a standalone React app inside `<BrowserRouter>` with shared global CSS
- **App (`App.tsx`)** — defines routes with `React.lazy` code-splitting, wrapped in `<React.Suspense>`
- **Pages** — self-contained route-level components
- **Widgets** — registered with the shell's `registerModuleWidgets` / a local `WidgetRegistryLike` interface for dashboard consumption
- **Hooks** — custom TanStack Query hooks for server state
- **API** — thin fetch wrappers

---

## Folder Tree

```
notifications/
├── src/
│   ├── api/
│   │   └── index.ts
│   ├── hooks/
│   │   └── index.ts
│   ├── pages/
│   │   ├── DigestSettings.tsx
│   │   ├── NotificationCenter.tsx
│   │   ├── NotificationPreferences.tsx
│   │   └── NotificationSettings.tsx
│   ├── widgets/
│   │   └── index.ts
│   ├── App.tsx
│   ├── main.tsx
│   ├── index.css
│   └── widgets.ts
├── dist/
├── index.html
├── nginx.conf
├── package.json
├── tsconfig.json
├── tsconfig.node.json
└── vite.config.ts
```

---

## Routes / Pages

| Path             | Component                | Lazy | Purpose |
|------------------|--------------------------|------|---------|
| `/`              | `NotificationCenter`     | Yes  | Paginated notification list with search, type/read/date filters, infinite scroll, grouping |
| `/settings`      | `NotificationSettings`   | Yes  | Legacy notification type toggles (In-App / Email per event type) |
| `preferences`    | `NotificationPreferences`| Yes  | Event-type × channel delivery matrix (TanStack Query, dirty tracking) |
| `digest`         | `DigestSettings`         | Yes  | Email digest frequency/time/timezone config |

All pages are code-split via `React.lazy()` and rendered inside `<React.Suspense fallback={<div className="op-spinner ..."/>}>`.

---

## Components & Props

### Page Components

#### `NotificationCenter`
- **State**: `search`, `type`, `isRead`, `from`, `to`, `rows`, `page`, `hasMore`, `loading`
- **Internal helpers**:
  - `NotifIcon({ type, isRead })` — renders inline SVG by notification type (alert/mention/system/ticket/default)
  - `useDebounced<T>(value, delay)` — generic debounce hook (300ms default)
  - `groupNotifications(items)` — deduplicates notifications by `type:resourceId` within 24h, merging into group cards
- **Lifecycle**: fetches from `GET /api/notifications` on mount and filter change; infinite scroll via scroll listener
- **Actions**: marks single read (`PUT /:id/read`), marks all read (`PATCH /read-all`), navigates via `resolveNotificationRoute`

#### `NotificationSettings`
- **Internal type**: `NotificationSetting { key, label, inApp, email }`
- **Data source**: `GET /api/notifications/settings` (falls back to `NOTIFICATION_TYPES` defaults)
- **Save**: `PATCH /api/notifications/settings` with `{ preferences: [...] }`
- **State**: `settings`, `loading`, `saving`, `error`, `success`
- **Uses `Switch`** from `@shared/ui-kit/primitives/Switch` for toggles
- **8 hardcoded types**: lead_assigned, ticket_updated, ticket_assigned, quote_approved, quote_rejected, project_milestone, mention, system_alert

#### `NotificationPreferences`
- **Data source**: `GET /api/notifications/notification-preferences` via TanStack Query
- **Save**: `PATCH /api/notifications/notification-preferences` via `useMutation`
- **State**: `localPrefs` (editable matrix), `dirty` flag
- **Internal component**: `Toggle({ checked, onChange, label })` — role="switch" button
- **24 event types** defined in `EVENT_TYPE_LABELS` (ticket created/updated/escalated/assigned, deal won/lost, project assigned/updated, comment, mention, presales, quote, system, lead status, invoice, payroll, contract, activity, budget, SLA, NPS)

#### `DigestSettings`
- **Data source**: `GET /api/notifications/digest-schedules` via TanStack Query
- **Save**: `PUT /api/notifications/digest-schedules` via `useMutation`
- **State**: `form` (DigestSchedule), `dirty` flag
- **Internal component**: `EnableToggle({ checked, onChange })` — role="switch" for enabling/disabling digest
- **Fields**: enabled toggle, frequency (daily/weekly), dayOfWeek (weekly only), timeOfDay (HH:MM), timezone (13 preset options)

### Shared Primitives Used

| Component | Source |
|-----------|--------|
| `Switch`  | `@shared/ui-kit/primitives/Switch` (used in NotificationSettings) |

---

## Contexts / Providers

This module does **not** define its own React contexts. It relies on:

- **`BrowserRouter`** — provided in `main.tsx`
- **`QueryClientProvider`** — implicitly from shared infrastructure (via `@workspace/api-client-react` or `@shared/lib/queryClient`)
- **`I18nextProvider`** — initialized by `@shared/src/i18n` (imported in `main.tsx`)

---

## Hooks

### Re-exported from `@workspace/api-client-react`

| Export | Description |
|--------|-------------|
| `notificationKeys` | Query key factory for notifications |
| `useNotifications` | List query |
| `useNotificationUnreadCount` | Unread count query |
| `useMarkNotificationRead` | Mark single notification read |
| `useMarkAllNotificationsRead` | Mark all read mutation |

### Defined in `src/hooks/index.ts`

| Hook | Returns | Description |
|------|---------|-------------|
| `useUnreadCount()` | `UseQueryResult` | Polls `GET /api/notifications/count` every 30s |
| `useMarkRead()` | `UseMutationResult` | PATCH `/:id` with `{ read: true }`, invalidates list |
| `useMarkAllRead()` | `UseMutationResult` | PATCH `/read-all`, invalidates list, shows toast on success |
| `useNotificationSettings()` | `UseQueryResult` | GET `/api/notifications/settings` |
| `useUpdateNotificationSettings()` | `UseMutationResult` | PATCH `/api/notifications/settings`, invalidates, shows toast/error |

### Inline in Components

| Hook | Location | Description |
|------|----------|-------------|
| `useDebounced<T>(value, delay)` | `NotificationCenter.tsx:49` | Generic debounce (300ms default) |
| `useState` + `useCallback` + `useEffect` | `NotificationCenter.tsx` | Infinite scroll, filtering, data loading |
| `useState` + `useEffect` | `NotificationSettings.tsx` | Fetch/save settings |
| `useState` + `useEffect` | `DigestSettings.tsx` | Sync form state from query data |
| `useState` + `useEffect` | `NotificationPreferences.tsx` | Sync localPrefs from query data |

All TanStack Query hooks used in pages (`NotificationPreferences`, `DigestSettings`) use `useQuery` / `useMutation` / `useQueryClient` directly from `@tanstack/react-query`.

---

## State Management

- **Server state**: TanStack React Query (`useQuery` / `useMutation` / `useQueryClient`)
- **Client state**: React `useState` for ephemeral UI state (filters, form edits, dirty flags, loading/saving toggles)
- **No global state**: no Redux, Zustand, or Context-based state management within this module
- **Cache invalidation**: after mutations, `queryClient.invalidateQueries` refreshes the relevant query key

### Key Cache Keys

| Key | Used By |
|-----|---------|
| `["notification-preferences"]` | `NotificationPreferences` |
| `["digest-schedule"]` | `DigestSettings` |
| `["notification-settings"]` | `NotificationSettings`, `useNotificationSettings` |
| `notificationKeys.list()` | `useNotifications`, `useMarkRead`, `useMarkAllRead` |
| `notificationKeys.unreadCount()` | `useUnreadCount` |

---

## Styling

### CSS Sources (loaded order in `main.tsx`)

1. `@shared/styles/global.css` — design tokens (`--op-*`), global resets
2. `@shared/styles/components.css` — utility classes (`op-grid--*`, `op-btn`, etc.)
3. `@shared/styles/utilities.css` — spacing utilities (`op-flex`, `op-gap-sm`, etc.)
4. `./index.css` — module-specific styles

### `src/index.css` Sections (~294 lines)

| Section | Selector Pattern | Purpose |
|---------|-----------------|---------|
| Notification card | `.notif-card`, `.notif-card--unread`, `.notif-card--read`, `.notif-card__dismiss`, `.notif-card__chevron` | Notification list items |
| Icon wrapper | `.notif-icon-wrap` | 40×40 rounded icon container |
| Empty state | `.notif-empty-box`, `.notif-empty-icon` | Centered empty state |
| Filter bar | `.notif-filter-grid` | Grid layout for search/filter controls |
| List container | `.notif-list` | Scrollable notification list (max 70vh) |
| Loading / skeleton | `.notif-loading`, `.notif-skeleton-card` | Loading indicators |
| Status dot | `.notif-dot` | Small unread indicator dot |
| Digest page | `.digest-page`, `.digest-body`, `.digest-toggle-row`, `digest-toggle-label`, `digest-toggle-desc` | Digest settings layout |
| Digest fields | `.digest-field-label`, `.digest-freq-group`, `.digest-freq-btn`, `.digest-freq-btn--active` | Frequency selector |
| Digest inputs | `.digest-select`, `.digest-select--min`, `.digest-input`, `.digest-preview` | Form controls |
| Digest footer | `.digest-footer`, `.digest-btn`, `.digest-btn--ghost`, `.digest-btn--primary` | Action buttons |
| Preferences | `.prefs-grid`, `.prefs-header-row`, `.prefs-header-label`, `.prefs-row`, `.prefs-row-label`, `.prefs-row-toggle`, `.prefs-footer`, `.prefs-btn`, `.prefs-btn--ghost`, `.prefs-btn--primary` | Event-type preference matrix |
| Toggle switches | `.toggle-switch`, `.toggle-switch--on`, `.toggle-switch--off`, `.toggle-switch__knob` | Smaller toggle (used inline) |
| Enable toggle | `.enable-toggle`, `.enable-toggle--on`, `.enable-toggle--off`, `.enable-toggle__knob` | Larger enable/disable toggle (DigestSettings) |
| Misc | `.notif-settings-max` | Max-width wrapper for settings page |

Styled entirely with `var(--op-*)` design tokens (no hardcoded hex colors except `#fff` for toggle knobs and `#000` shadow fallbacks).

---

## Configuration

### Vite Config (`vite.config.ts`)

| Setting | Value |
|---------|-------|
| Plugins | `@vitejs/plugin-react` |
| Resolve dedupe | `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `i18next`, `react-i18next` |
| Aliases | `@shared` → `../shared`, `@` → `./src` |
| Dev server port | 5183 (`package.json` scripts) |
| Proxy | `/api` → `http://localhost:3000` (gateway) |

### TypeScript (`tsconfig.json`)

- Target: ES2020
- JSX: react-jsx
- Strict: true
- Module resolution: bundler
- Paths: `@/*` → `./src/*`, `@shared/*` → `../shared/*`

### Nginx (`nginx.conf`)

Simple SPA fallback: listens on port 80, serves `/usr/share/nginx/html`, `try_files` to `index.html`.

---

## Local Development

```bash
# From frontend/notifications/
npm run dev       # starts Vite on port 5183 with hot-reload
npm run build     # tsc && vite build
npm run preview   # serves built output on port 5183
```

The dev server proxies `/api` requests to the gateway at `http://localhost:3000` (avoids CORS in development).

---

## Dependencies

### Production

| Package | Source |
|---------|--------|
| `@tanstack/react-query` | Catalog (workspace) |
| `@workspace/api-client-react` | Workspace (local) |
| `axios` | Catalog |
| `date-fns` | Catalog |
| `lucide-react` | Catalog |
| `react` ^18.3.1 | — |
| `react-dom` ^18.3.1 | — |
| `react-i18next` | Catalog |
| `react-router-dom` ^6.27.0 | — |
| `sonner` | Catalog |

### Dev

| Package | Version |
|---------|---------|
| `@types/react` | ^18.3.12 |
| `@types/react-dom` | ^18.3.1 |
| `@vitejs/plugin-react` | ^4.3.3 |
| `typescript` | ^5.6.3 |
| `vite` | ^5.4.10 |

---

## Dashboard Widgets

Two registration mechanisms exist:

### "Elite" Insight Widgets (`src/widgets.ts`)

Registered via `registerModuleWidgets("notifications", [...])` from the shell's `widgetRegistry`. Uses `InsightRenderer`.

| Widget ID | Title | Type | Position | Endpoints |
|-----------|-------|------|----------|-----------|
| `notifications-delivery-health` | Delivery Health | insight | col:0, row:0, w:6, h:8 | `/stats/delivery-rate`, `/stats/failed`, `/stats/sent-today`, `/stats/delivery-trend`, `/failed` |
| `notifications-engagement-health` | Notification Engagement | insight | col:6, row:0, w:6, h:8 | `/stats/open-rate`, `/stats/by-channel`, `/subscriptions` |

### Standard KPI/Chart Widgets (`src/widgets/index.ts`)

Registered via a local `WidgetRegistryLike` interface. Uses `KpiRenderer`, `BarChartRenderer`, `AreaChartRenderer`.

| Widget ID | Title | Type | Position |
|-----------|-------|------|----------|
| `notifications.sent-today` | Sent Today | kpi | col:0, row:0, w:3, h:2 |
| `notifications.delivery-rate` | Delivery Rate | kpi | col:3, row:0, w:3, h:2 |
| `notifications.channel-volume` | Volume by Channel | bar-chart | col:0, row:2, w:8, h:3 |
| `notifications.delivery-trend` | Delivery Rate Trend | area-chart | col:8, row:2, w:4, h:3 |

---

## API Endpoints Consumed

| Method | Path | Used By |
|--------|------|---------|
| GET | `/api/notifications` | NotificationCenter, fetchNotifications |
| GET | `/api/notifications/count` | hooks/useUnreadCount, api/fetchUnreadCount |
| PATCH | `/api/notifications/read-all` | NotificationCenter, hooks/useMarkAllRead, api/markAllRead |
| PATCH | `/api/notifications/:id` | hooks/useMarkRead, api/markRead |
| PUT | `/api/notifications/:id/read` | NotificationCenter (local API call) |
| GET | `/api/notifications/settings` | NotificationSettings, hooks/useNotificationSettings, api/fetchSettings |
| PATCH | `/api/notifications/settings` | NotificationSettings, hooks/useUpdateNotificationSettings, api/updateSettings |
| GET | `/api/notifications/notification-preferences` | NotificationPreferences |
| PATCH | `/api/notifications/notification-preferences` | NotificationPreferences |
| GET | `/api/notifications/digest-schedules` | DigestSettings |
| PUT | `/api/notifications/digest-schedules` | DigestSettings |
| GET | `/api/notifications/stats/*` | Dashboard widgets (delivery-rate, failed, sent-today, delivery-trend, open-rate, by-channel, volume-by-channel, delivery-rate-trend) |
| GET | `/api/notifications/failed` | Widget delivery health |
| GET | `/api/notifications/subscriptions` | Widget engagement health |

---

## Notes

- The `NotificationCenter` page uses **direct API calls** (axios `api.get`/`api.put`/`api.patch`) rather than the TanStack Query hooks. It manages its own loading/pagination state with `useState`.
- `NotificationSettings` (legacy) and `NotificationPreferences` (newer) serve similar purposes but with different UX and data models. The preferences page uses TanStack Query and offers a wider event-type set.
- All pages use `op-*` CSS classes and `var(--op-*)` design tokens. No hardcoded colors (except toggle knob `#fff` and `rgba(0,0,0,0.2)` shadow).
- The module requires the shared workspace packages (`@shared/*`, `@workspace/api-client-react`) to be built or linked.
