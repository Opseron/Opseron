# @Opseron/frontend-tickets — Support Ticket Management Microfrontend

## 1. App Name & Purpose

**@Opseron/frontend-tickets** is the Support Ticket Management microfrontend for the Opseron all-in-one business platform. It handles the full ticket lifecycle — creation, tracking, prioritization, SLA monitoring, escalation, agent workload distribution, and analytics — along with a customer-facing self-service portal.

---

## 2. Tech Stack

| Layer | Technology |
|---|---|
| **Framework** | React 18.3 |
| **Language** | TypeScript 5.6 |
| **Bundler** | Vite 5.4 |
| **Routing** | React Router DOM v6.27 |
| **Server State** | TanStack Query (React Query) 5.x |
| **API Client** | `@workspace/api-client-react` (workspace package) + raw `axios` via `@shared/lib/apiClient` |
| **HTTP** | `axios` (catalog) |
| **i18n** | react-i18next (catalog) + `@shared/src/i18n` |
| **Icons** | lucide-react (catalog) |
| **Toasts** | sonner (catalog) |
| **Dates** | date-fns (catalog) |
| **Shared UI** | `@shared/components/*`, `@shared/ui-kit/patterns/*`, `@shared/lib/*` |

---

## 3. Architecture Overview

The tickets app is a **microfrontend** served as part of the Opseron shell. It registers itself into several cross-module bridge systems:

- **Navigation Bridge** — Registers 11 sub-nav items under `/tickets/*` via `useRegisterModuleNav`
- **Command Palette** — Registers 13 commands (list, new, SLA, escalation, etc.) via `commands.ts`
- **Widget Engine** — Registers 10 dashboard widgets (insights, area charts, donuts, gauges, bars, progress lists, KPIs) via `widgets.ts` + legacy `widgets/index.ts`
- **Relationship Engine** — Registers 4 relationship types (ticket→account, ticket→contact, ticket→project, ticket→article) via `relationships.ts`
- **Keyboard Shortcuts** — Registers 12 shortcuts displayed in a `KeyboardShortcutsPanel`

All pages are **lazy-loaded** using `React.lazy` + `React.Suspense`. The app uses the shell's shared CSS (`global.css`, `components.css`, `utilities.css`) alongside a minimal `index.css`.

---

## 4. Full Folder Structure

```
frontend/tickets/
├── index.html                          # HTML entry point (SEO meta, JSON-LD schema)
├── nginx.conf                          # Docker nginx config (SPA fallback)
├── package.json                        # Dependencies + scripts
├── tsconfig.json                       # TypeScript config (paths: @, @shared)
├── tsconfig.node.json                  # TS config for vite.config.ts
├── vite.config.ts                      # Vite config (proxy /api → localhost:3000)
│
├── src/
│   ├── main.tsx                        # App bootstrap (i18n, BrowserRouter, styles)
│   ├── App.tsx                         # Root component (routes, nav registration, shortcuts)
│   ├── index.css                       # (empty — reserved for app-specific styles)
│   ├── commands.ts                     # Command palette registrations
│   ├── relationships.ts                # Relationship type registrations
│   ├── widgets.ts                      # Dashboard widget registry (insight + chart widgets)
│   │
│   ├── api/
│   │   └── index.ts                    # API functions (CRUD, comments, files, SLA, users)
│   │
│   ├── hooks/
│   │   └── index.ts                    # Re-exports + custom hooks (users, comments, files)
│   │
│   ├── components/
│   │   └── SlaCountdown.tsx            # Reusable SLA countdown badge
│   │
│   ├── pages/
│   │   ├── Dashboard.tsx               # Main dashboard with KPIs, charts, agent workload
│   │   ├── TicketsList.tsx             # Ticket list + kanban board + bulk actions
│   │   ├── TicketDetail.tsx            # Ticket detail shell with nested tab routing
│   │   ├── CreateTicket.tsx            # New ticket creation form (with template support)
│   │   ├── SlaPage.tsx                 # SLA tracking overview (breached/at-risk/policies)
│   │   ├── SlaConfiguration.tsx        # SLA policy CRUD (response time targets)
│   │   ├── EscalationRules.tsx         # Escalation rule builder (conditions + actions)
│   │   ├── TicketTemplates.tsx         # Ticket template CRUD
│   │   ├── CannedResponses.tsx         # Canned response management with copy
│   │   ├── AgentWorkload.tsx           # Agent workload table with sort & bars
│   │   ├── Analytics.tsx               # Full analytics (volume, status, priority, agents)
│   │   ├── CustomerPortal.tsx          # Customer-facing self-service portal
│   │   └── PortalConfig.tsx            # Portal branding + custom fields config
│   │
│   ├── pages/tabs/
│   │   ├── TicketOverviewTab.tsx       # Summary, tags, resolution, properties sidebar
│   │   ├── TicketCommentsTab.tsx       # Notes/emails/tasks/KB sub-tabs + composer
│   │   ├── TicketRelatedTab.tsx        # Dynamic relationships + stored references
│   │   ├── TicketSuggestedArticlesTab.tsx # Suggested + searchable KB articles
│   │   ├── TicketSLATab.tsx            # SLA status + timeline
│   │   ├── TicketFilesTab.tsx          # File upload/download/delete
│   │   └── TicketActivityTab.tsx       # Activity timeline
│   │
│   └── widgets/
│       ├── index.ts                    # Legacy widget registry (bar, gauge, KPI)
│       ├── TicketsByPriorityWidget.tsx # Priority distribution bar chart
│       ├── SLAComplianceWidget.tsx     # SLA compliance gauge
│       └── AvgResolutionWidget.tsx     # Average resolution time KPI
```

---

## 5. Routes & Pages

All routes are mounted under the shell's `/tickets` prefix (e.g., `/tickets/list`).

| Path | Page Component | Description |
|---|---|---|
| `/` | N/A | Redirects to `/tickets/list` |
| `/dashboard` | `TicketsDashboard` | KPIs, priority bar chart, agent workload feed |
| `/list` | `TicketsList` | Filterable/sortable ticket list + kanban board + bulk actions |
| `/list/:id` | `TicketDetail` | Ticket detail with 7 nested tabs (see below) |
| `/new` | `CreateTicket` | New ticket form with template picker |
| `/sla` | `SlaPage` | SLA overview: breached, at-risk, policies |
| `/sla-configuration` | `SlaConfiguration` | SLA policy CRUD (response hours per priority) |
| `/escalation` | `EscalationRules` | Escalation rule builder (conditions + actions) |
| `/escalation-rules` | `EscalationRules` | Alias for above |
| `/templates` | `TicketTemplates` | Ticket template CRUD |
| `/canned-responses` | `CannedResponses` | Canned response management |
| `/portal-config` | `PortalConfig` | Portal branding + custom fields config |
| `/agent-workload` | `AgentWorkload` | Agent workload table with bars + sorting |
| `/analytics` | `Analytics` | Volume trend, status/priority/type distribution, top agents |
| `/customer-portal/:tenantSlug` | `CustomerPortal` | Customer self-service portal (submit + track) |

**Ticket Detail Tabs** (nested under `/list/:id`):

| Path | Component | Description |
|---|---|---|
| `/list/:id/overview` | `TicketOverviewTab` | Summary, SLA countdown, tags, resolution, properties |
| `/list/:id/comments` | `TicketCommentsTab` | Notes/emails/tasks/KB sub-tabs, reply composer |
| `/list/:id/related` | `TicketRelatedTab` | Dynamic relationships (panel) + stored references |
| `/list/:id/suggested-articles` | `TicketSuggestedArticlesTab` | Suggested KB articles + search |
| `/list/:id/sla` | `TicketSLATab` | SLA status + timeline |
| `/list/:id/files` | `TicketFilesTab` | File upload/download/delete |
| `/list/:id/activity` | `TicketActivityTab` | Activity timeline |

---

## 6. Components

### Shared Components (from `@shared/` package)

| Component | Props | Description |
|---|---|---|
| `ModuleDashboard` | `title, breadcrumbs, kpis, isLoading, quickActions, chart, activityFeed` | Standard dashboard layout used in `Dashboard.tsx` |
| `ListPageLayout` | `title, subtitle, icon, onCreateNew, createButtonLabel, searchValue, onSearchChange, searchPlaceholder, isLoading, showEmptyState, emptyState, additionalActions, children` | Standard list page layout used in `TicketsList.tsx` |
| `RecordDetailShell` | `breadcrumbs, title, subtitle, status, actions, tabs, children` | Standard detail page shell used in `TicketDetail.tsx` |
| `RelationshipPanel` | `sourceType, sourceId, title, onNavigate` | Dynamic relationship CRUD panel from `@shared/ui-kit/patterns` |
| `CrossModuleLink` | `module, id, label` | Cross-module navigation link |
| `ActivityTimeline` | `events, isLoading, emptyMessage` | Timeline event display |
| `KeyboardShortcutsPanel` | `open, onClose, moduleName, shortcuts` | Shortcuts overlay |
| `QueryStaleBanner` | `dataUpdatedAt, onRefresh, isFetching` | Stale data refresh banner |

### Local Components

| Component | Props | Description |
|---|---|---|
| `SlaCountdown` | `deadline: Date\|string, createdAt: Date\|string` | Live-updating SLA countdown badge (green/yellow/red) |
| `PriorityDot` | `priority: string` | Priority badge with colored dot (in `TicketsList.tsx`) |
| `StatusBadge` | `status: string` | Status badge (in `TicketsList.tsx`, `CustomerPortal.tsx`) |
| `SlaChip` | `ticket: Ticket, now: number` | SLA status chip (breached/warning/ok) (in `TicketsList.tsx`) |
| `KanbanCard` | `ticket: Ticket, onClick: () => void` | Kanban board card (in `TicketsList.tsx`) |
| `KanbanColumn` | `statusKey: string, tickets: Ticket[], onCardClick` | Kanban column with count (in `TicketsList.tsx`) |
| `SlaCountdown` (overview tab) | `deadline: string, nowMs: number` | Inline SLA countdown card (in `TicketOverviewTab.tsx`) |
| `Avatar` | `name: string, size?: number` | Deterministic color avatar from initials (in `TicketCommentsTab.tsx`) |
| `FeedEntry` | `comment: Comment` | Comment entry with avatar + internal note styling |
| `ReplyComposer` | `ticketId: string` | Comment reply form with internal note toggle |
| `EmailThreadPanel` | `ticketId: string` | Email thread viewer + compose (in `TicketCommentsTab.tsx`) |
| `UserPicker` | `value: string, onChange: (id, name) => void` | Searchable user dropdown (in `EscalationRules.tsx`) |
| `TicketCard` | `ticket: PortalTicket, onClick: () => void` | Portal ticket card (in `CustomerPortal.tsx`) |
| `TicketDetailView` | `ticket, onBack, tenantSlug, refetch` | Portal ticket detail with reply (in `CustomerPortal.tsx`) |
| `KbDeflection` | `subject: string, onDismiss: () => void` | KB article suggestions before submit (in `CustomerPortal.tsx`) |
| `ArticleCard` | `article, onSolved, isSolving, isResolved, isResolvedByThis` | Article card with "solved my issue" button (in `TicketSuggestedArticlesTab.tsx`) |
| `WorkloadBar` | `value, max, color` | Horizontal workload progress bar (in `AgentWorkload.tsx`) |
| `SortButton` | `field, label, sortBy, setSortBy` | Sort toggle button (in `AgentWorkload.tsx`) |
| `MiniBar` | `value, max, color, label` | Mini horizontal bar (in `Analytics.tsx`) |
| `SparkLine` | `data: number[], color?: string` | SVG sparkline chart (in `Analytics.tsx`) |
| `SlaTimelineStep` | `step: TimelineStep, isLast: boolean` | Timeline step with icon + dates (in `TicketSLATab.tsx`) |

---

## 7. Contexts & Providers

The app consumes these shared contexts (all from `@shared/contexts` or shell), none are defined locally:

| Context/Provider | Provided By | Description |
|---|---|---|
| `AuthContext` | `@shared/contexts/AuthContext` | Current user + permissions |
| `ThemeContext` | `@shared/contexts/ThemeContext` | Theme (light/night-shift) |
| `QueryProvider` | `@shared/contexts/QueryProvider` | TanStack Query client |
| `BrowserRouter` | `react-router-dom` | Client-side routing |
| `i18n` | `@shared/src/i18n` | Translation initialization |

The `App.tsx` component initializes relationship registrations on mount via `registerTicketsRelationships()` and registers module nav + keyboard shortcuts. It wraps all routes in a `<div className="module-layout">` with `React.Suspense` for lazy-loaded pages.

---

## 8. Hooks

### Re-exported from `@workspace/api-client-react` (via `hooks/index.ts`)

General hooks for standard CRUD have their query keys prefixed with `ticketsKeys`:

| Hook | Description |
|---|---|
| `useTickets(params?)` | Fetch list of tickets |
| `useTicket(id)` | Fetch single ticket by ID |
| `useCreateTicket()` | Create a new ticket (mutation) |
| `useUpdateTicket()` | Update a ticket (mutation) |
| `useDeleteTicket()` | Delete a ticket (mutation) |
| `useEscalateTicket()` | Escalate a ticket (mutation) |
| `useResolveTicketWithArticle()` | Resolve ticket linked to a KB article (mutation) |
| `useTicketComments(ticketId)` | Fetch comments for a ticket |
| `useAddTicketComment(ticketId)` | Add a comment (mutation) |
| `useDeleteTicketComment()` | Delete a comment (mutation) |
| `useTicketTimeline(ticketId)` | Fetch activity timeline |
| `useTicketSlaBreaches()` | Fetch SLA breaches |
| `useTicketSlaPolicies()` | Fetch SLA policies |
| `useCreateTicketSlaPolicy()` | Create SLA policy (mutation) |
| `useUpdateTicketSlaPolicy()` | Update SLA policy (mutation) |
| `useTicketEscalationRules()` | Fetch escalation rules |
| `useCreateTicketEscalationRule()` | Create escalation rule (mutation) |
| `useTicketTemplates()` | Fetch ticket templates |
| `useCreateTicketTemplate()` | Create ticket template (mutation) |
| `useTicketCannedResponses()` | Fetch canned responses |
| `useCreateTicketCannedResponse()` | Create canned response (mutation) |
| `useTicketAgentWorkload()` | Fetch agent workload data |
| `useTicketAnalytics()` | Fetch analytics data |
| `useTicketPortalConfig()` | Fetch portal configuration |
| `useUpdateTicketPortalConfig()` | Update portal configuration (mutation) |

### Locally Defined in `hooks/index.ts`

| Hook | Description |
|---|---|
| `useUsers()` | Fetch users list (for assignee selectors) |
| `useAddComment(ticketId)` | Add comment with toast feedback (mutation) |
| `useTicketFiles(ticketId)` | Fetch files attached to a ticket |
| `useUploadTicketFile(ticketId)` | Upload a file (mutation with base64 encoding) |
| `useDeleteTicketFile(ticketId)` | Delete a file (mutation) |

### From `@shared/hooks`

| Hook | Used In | Description |
|---|---|---|
| `useRegisterModuleNav` | `App.tsx` | Registers module sub-navigation items |
| `useKeyboardShortcutsPanel` | `App.tsx` | Manages keyboard shortcuts overlay visibility |
| `useCollabStream` | `TicketDetail.tsx` | Real-time collaboration events |

---

## 9. State Management

The app uses a **server-state-driven approach** — no local state management library (Redux, Zustand, etc.):

- **Server State**: All data from REST API endpoints is managed by **TanStack Query** (React Query). Query keys follow a flat convention (e.g., `["tickets"]`, `["tickets", "by-priority"]`, `["ticket-email-threads", ticketId]`). Mutations invalidate related keys to trigger refetches.
- **Local UI State**: Component-local `useState` for form inputs, filter values, sort preferences, view mode (list/kanban), selection state, modal visibility.
- **URL State**: Filters from URL search params (status, assignedToId, bulk mode) synced via `useSearchParams`.
- **Auth State**: Consumed from `AuthContext` (shared context).
- **Persistent State**: Theme from `ThemeContext`.

---

## 10. Styling Approach

- **Design Tokens**: All colors, spacing, shadows use `var(--op-*)` custom properties defined in the shared design token system ("Opseron tokens"). No hardcoded colors or `var(--c-*)` legacy aliases.
- **Global Styles**: Imported from `@shared/styles/global.css`, `components.css`, `utilities.css` — provides standard classes like `op-btn`, `op-btn--primary`, `op-section-card`, `op-table`, `op-badge`, `op-kanban-*`, `op-page`, `op-page-header`, `op-input`, `op-select`, `op-tab`, `op-alert`, `op-stats-grid`, `op-stat-card`, `op-filter-bar`, `op-spinner`, `op-empty-state`, `op-grid-*`.
- **Local Styles**: Minimal `index.css` (empty). Inline `style={{}}` props are used extensively for dynamic/positional styling (conditional colors, widths, progress bars) — acceptable per conventions as described in AGENTS.md.
- **Responsive**: Shared utility classes handle responsive grid collapse at 767px breakpoint.

---

## 11. Configuration

### Environment Variables

| Variable | Description | Default |
|---|---|---|
| `VITE_API_URL` | API base URL (used in `CustomerPortal.tsx` for direct fetch calls) | `""` |

The Vite dev server proxies `/api/*` requests to `http://localhost:3000` (configured in `vite.config.ts`).

### Build Configuration

| Setting | File | Value |
|---|---|---|
| Build tool | `package.json` | Vite 5.4 |
| TypeScript target | `tsconfig.json` | ES2020 |
| Module resolution | `tsconfig.json` | bundler |
| JSX | `tsconfig.json` | react-jsx |
| Aliases | `vite.config.ts` | `@shared` → `../shared`, `@` → `./src` |
| Deduped modules | `vite.config.ts` | react, react-dom, react-router-dom, @tanstack/react-query, i18next, react-i18next |
| Dev port | `package.json` | 5180 |

---

## 12. How to Run Locally & Build

```bash
# Install dependencies (from workspace root)
cd frontend/tickets
npm install

# Development server (port 5180 with API proxy to localhost:3000)
npm run dev

# TypeScript check + production build
npm run build

# Preview production build
npm run preview
```

The app is served within the shell at `/tickets/*`. It expects the gateway at `http://localhost:3000` to proxy API calls.

---

## 13. Dependencies

### Production

| Package | Version | Workspace/Catalog |
|---|---|---|
| `react` | ^18.3.1 | direct |
| `react-dom` | ^18.3.1 | direct |
| `react-router-dom` | ^6.27.0 | direct |
| `react-i18next` | catalog:* | catalog |
| `@tanstack/react-query` | catalog:* | catalog |
| `@workspace/api-client-react` | workspace:* | workspace |
| `axios` | catalog:* | catalog |
| `lucide-react` | catalog:* | catalog |
| `sonner` | catalog:* | catalog |
| `date-fns` | catalog:* | catalog |

### Dev

| Package | Version |
|---|---|
| `@types/react` | ^18.3.12 |
| `@types/react-dom` | ^18.3.1 |
| `@vitejs/plugin-react` | ^4.3.3 |
| `typescript` | ^5.6.3 |
| `vite` | ^5.4.10 |
