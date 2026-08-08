# @Opseron/frontend-marketing

> Marketing Microfrontend — Campaign management, email builder, lead scoring, attribution, and deliverability.

## Purpose

The marketing microfrontend provides a complete suite for managing outbound marketing operations within the Opseron platform. It covers campaign lifecycle (creation, execution, analytics), email design and delivery, lead scoring (rule-based + ML models), multi-touch attribution reporting, A/B testing, deliverability monitoring, and suppression list management.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18.3 |
| Build | Vite 5.4 + TypeScript 5.6 |
| Routing | react-router-dom 6.27 (client-side) |
| Data Fetching | @tanstack/react-query 5.x (`useQuery`, `useMutation`, `useQueries`, `QueryClient`) |
| API Client | `@workspace/api-client-react` (workspace package) + `@shared/lib/apiClient` (axios wrapper) |
| i18n | react-i18next 14.x (with `@shared/src/i18n`) |
| UI Icons | lucide-react |
| Notifications | sonner (`toast`) |
| Dates | date-fns |
| State | React `useState`, `useReducer` (local); TanStack Query (server cache) |
| Styling | CSS custom properties via `--op-*` tokens (UI Kit), inline styles, shared global/component/utility CSS |
| Module Nav | `useRegisterModuleNav` from `@shared/hooks/useRegisterModuleNav` |
| Workflow | @xyflow/react (available, used by shell automation pages) |

## Architecture

The marketing app is a **standalone microfrontend** served independently (port 5184 in dev). It integrates into the Opseron shell via:

- **Module Navigation** — `useRegisterModuleNav("marketing", MARKETING_SUBNAV, "tabs")` registers 13 tab entries in the shell's navigation bridge.
- **Command Palette** — `commands.ts` exports 11 `PlatformCommand` entries scoped to `"marketing"` for the global command palette.
- **Widget System** — `widgets.ts` registers 3 insight-type widgets (`Campaign ROI`, `Lead Quality`, `Channel Health`) via `registerModuleWidgets` with `InsightRenderer`. `widgets/index.ts` registers 5 additional dashboard widgets (Active Campaigns, Lead Score Distribution, Campaign ROI, Email Templates, Attribution Revenue) through a registry pattern.
- **Shared Libraries** — imports from `@shared/*` (aliased to `../shared/`) for components, hooks, libs, and styles.
- **API Proxy** — Vite dev server proxies `/api` to `http://localhost:3000`.

### Folder Structure

```
frontend/marketing/
├── index.html                    # HTML entry point
├── nginx.conf                    # Nginx SPA fallback config
├── package.json                  # Dependencies / scripts
├── tsconfig.json                 # TypeScript config (paths @/, @shared/, @workspace/)
├── tsconfig.node.json            # TS config for vite.config.ts
├── vite.config.ts                # Vite config (react plugin, dedupe, proxy, aliases)
├── dist/                         # Production build output
├── node_modules/
└── src/
    ├── main.tsx                  # App bootstrap (StrictMode, BrowserRouter, i18n, CSS imports)
    ├── App.tsx                   # Root component: QueryClientProvider, Routes, module nav registration
    ├── index.css                 # Module-specific styles (currently empty — uses UI Kit tokens)
    ├── commands.ts               # Command palette definitions
    ├── widgets.ts                # Insight widget registrations (decision-engine pattern)
    ├── pages/
    │   ├── Dashboard.tsx         # Marketing dashboard with KPI cards, ROI bar chart, activity feed
    │   ├── CampaignsList.tsx     # Campaign list with DataTable, side panel, approval badges, create form
    │   ├── CampaignDetail.tsx    # Multi-tab campaign detail (Overview, Audience, Email, A/B Test, Attribution)
    │   ├── CampaignExecution.tsx # Live send progress, delivery stats, auto-refresh for active campaigns
    │   ├── CampaignComparison.tsx# Side-by-side campaign metric comparison (2+ campaigns)
    │   ├── CampaignCalendar.tsx  # Monthly calendar grid with campaign bars, type/status filters
    │   ├── CampaignAnalytics.tsx # Campaign-level delivery/engagement/revenue analytics
    │   ├── ABTestManager.tsx     # A/B test setup form or results view per campaign
    │   ├── AttributionReport.tsx # Multi-touch attribution report with model picker, date range, bar chart, table
    │   ├── AutomationAnalytics.tsx# Workflow enrollment stats and step funnel
    │   ├── EmailWorkspace.tsx    # Tabbed workspace: Email Builder / Template Library / Deliverability
    │   ├── EmailBuilder.tsx      # Drag-and-drop email builder with block palette, properties panel, schedule
    │   ├── EmailTemplateLibrary.tsx# Grid of email templates with search, category filter, preview modal, CRUD
    │   ├── EmailTemplateEditor.tsx# Rich email template editor with blocks, merge tags, dynamic content, preview
    │   ├── DeliverabilityDashboard.tsx# Delivery health gauges, bounce breakdown, suppression list management
    │   ├── LeadScoresList.tsx    # Lead score computation interface with breakdown table
    │   ├── ScoringWorkspace.tsx  # Tabbed workspace: Rules / Models / Live Scores
    │   ├── ScoringRules.tsx      # Scoring rule CRUD with DataTable
    │   └── ScoringModelBuilder.tsx# Two-panel model builder: model list + rule editor/simulator/analytics
    ├── components/
    │   ├── index.ts              # Barrel re-export of all components + types
    │   ├── ABTestResultsCard.tsx # A/B test variant cards with stats significance, winner picker
    │   ├── ABTestSetupForm.tsx   # Form to create A/B test (variants, split %, winner criteria)
    │   ├── AttributionModelPicker.tsx# First/Last/Linear/Time-Decay model selector
    │   ├── AutomationStepFunnel.tsx# Step-by-step funnel bars with drop-off percentages
    │   ├── BudgetProgressBar.tsx # Horizontal budget utilization bar (compact and full variants)
    │   ├── CampaignFunnelChart.tsx# Engagement funnel (Sent → Delivered → Opened → Clicked → Converted)
    │   ├── DeliverabilityGauge.tsx# SVG arc gauge for delivery/bounce/spam rates
    │   ├── DynamicContentBlock.tsx# Condition-based content block with preview toggle
    │   ├── EmailMergeTagPicker.tsx# Dropdown picker for merge tags with search
    │   ├── ScoreSimulator.tsx    # Lead scoring simulator with attribute inputs and result breakdown
    │   ├── ScoringModelCard.tsx  # Model card with default/duplicate/delete actions
    │   └── SuppressionListTable.tsx# Searchable, filterable, paginated suppression list with add/remove dialogs
    └── widgets/
        ├── index.ts              # Dashboard widget registrations (5 widgets via registry pattern)
        ├── ActiveCampaignsWidget.tsx    # KPI widget showing active campaign count
        ├── CampaignROIWidget.tsx        # Horizontal bar chart of campaign ROI
        └── LeadScoreDistWidget.tsx      # Multi-color bar chart of lead score distribution
```

## Routes & Pages

All routes are defined in `App.tsx` using `React.lazy` for code splitting. The base path is `/marketing`.

| Route | Page Component | Description |
|-------|---------------|-------------|
| `/marketing` | `Dashboard` | KPI cards (active campaigns, emails sent, open rate), campaign ROI bar chart, activity feed, quick actions |
| `/marketing/campaigns` | `CampaignsList` | DataTable of all campaigns, stat cards, create form, side panel, approval workflow |
| `/marketing/campaigns/new` | — | Redirect to `/marketing/campaigns?new=1` (triggers create form) |
| `/marketing/campaigns/:id` | `CampaignDetail` | 5-tab detail: Overview (KPI/funnel/budget), Audience, Email (deliverability), A/B Test, Attribution |
| `/marketing/campaigns/:id/execution` | `CampaignExecution` | Live send progress with auto-refresh, delivery statistics |
| `/marketing/campaigns/:id/ab-test` | `ABTestManager` | Create new A/B test or view existing test results |
| `/marketing/campaigns/:id/email` | `EmailBuilder` | Campaign-specific email builder with drag-and-drop, schedule send |
| `/marketing/campaigns/:id/analytics` | `CampaignAnalytics` | Per-campaign funnel, KPI strip, attributed revenue |
| `/marketing/execution` | `CampaignExecution` | Standalone execution view (no campaign context — requires `:id` param to load data) |
| `/marketing/analytics` | `CampaignAnalytics` | Standalone analytics (shows "Select a Campaign" empty state when no `:id`) |
| `/marketing/calendar` | `CampaignCalendar` | Monthly grid calendar with campaign bars, type/status filters, today navigation |
| `/marketing/templates` | `EmailTemplateLibrary` | Template grid with search, category filter, preview modal, duplicate/delete |
| `/marketing/templates/:id/edit` | `EmailTemplateEditor` | Visual block editor with merge tags, dynamic content, HTML preview, contact preview |
| `/marketing/email` | `EmailWorkspace` | Tabbed workspace: Builder / Templates / Deliverability |
| `/marketing/email/builder` | `EmailBuilder` | Standalone email builder |
| `/marketing/automation` | — | Redirect to `/workflows?category=marketing` |
| `/marketing/automation/:id/analytics` | `AutomationAnalytics` | Workflow enrollment stats and step funnel |
| `/marketing/lead-scores` | `LeadScoresList` | Compute lead scores and view breakdown |
| `/marketing/scoring` | `ScoringWorkspace` | Tabbed workspace: Rules / Models / Live Scores |
| `/marketing/scoring-rules` | `ScoringRules` | Standalone scoring rules CRUD |
| `/marketing/scoring/models` | `ScoringModelBuilder` | Two-panel model builder with rule editor, simulator, analytics |
| `/marketing/attribution` | `AttributionReport` | Multi-touch attribution with model picker, date range, revenue chart, breakdown table |
| `/marketing/deliverability` | `DeliverabilityDashboard` | Delivery gauges, bounce breakdown, suppression list with add/remove |
| `/marketing/compare` | `CampaignComparison` | Side-by-side campaign comparison with metric bars and budget table |

## Components

### Shared UI Kit (from `@shared/`)
- `ModuleDashboard` — Dashboard shell with KPI cards, chart slot, activity feed, quick actions
- `DataTable` / `Column<T>` — Typed sortable/filterable data table
- `PageHeader` — Page title + subtitle layout component
- `SidePanel` — Slide-in detail panel
- `ListPageLayout` — Layout wrapper for list pages
- `ModuleDashboard` — Dashboard container
- `InsightRenderer` — Insight widget renderer
- `BarChartRenderer` — Bar chart widget renderer
- `KpiRenderer` — KPI widget renderer

### Marketing Components

| Component | File | Props | Description |
|-----------|------|-------|-------------|
| `ABTestResultsCard` | `components/ABTestResultsCard.tsx` | `{ test: ABTest; campaignId: string }` | Displays A/B test variant cards with open/click rates, statistical significance (z-test), winner picker button |
| `ABTestSetupForm` | `components/ABTestSetupForm.tsx` | `{ campaignId: string }` | Form to create A/B test — variants (2-5), split %, winner metric, auto-pick hours |
| `AttributionModelPicker` | `components/AttributionModelPicker.tsx` | `{ value: AttributionModel; onChange: (model) => void }` | Button group for First Touch / Last Touch / Linear / Time Decay |
| `AutomationStepFunnel` | `components/AutomationStepFunnel.tsx` | `{ steps: FunnelStep[] }` | Horizontal bar chart showing step-by-step funnel with drop-off % |
| `BudgetProgressBar` | `components/BudgetProgressBar.tsx` | `{ budget: number; spent: number; compact?: boolean }` | Budget utilization bar (compact for tables, full for detail views) |
| `CampaignFunnelChart` | `components/CampaignFunnelChart.tsx` | `{ data: CampaignFunnelData }` | Engagement funnel (Sent → Delivered → Opened → Clicked → Converted) |
| `DeliverabilityGauge` | `components/DeliverabilityGauge.tsx` | `{ rate: number; label: string; color?: string; size?: "sm"\|"md"\|"lg"; invertColors?: boolean }` | SVG arc gauge (240° arc) with auto-color based on thresholds |
| `DynamicContentBlock` | `components/DynamicContentBlock.tsx` | `{ condition: string; conditionValue?: string; trueContent?: ReactNode; falseContent?: ReactNode; previewState?: "true"\|"false"; onConditionChange?; onConditionValueChange?; showEditor?: boolean; conditionFields? }` | Condition-based content block with match/default preview toggle |
| `EmailMergeTagPicker` | `components/EmailMergeTagPicker.tsx` | `{ fields?: MergeField[]; onInsert: (tag) => void; label?: string }` | Dropdown merge tag picker with search, accessible listbox |
| `ScoreSimulator` | `components/ScoreSimulator.tsx` | `{ modelId: string }` | Lead scoring simulator with demographic + behavioral attribute inputs, score ring, matched/missed rules |
| `ScoringModelCard` | `components/ScoringModelCard.tsx` | `{ model: ScoringModel; isSelected?: boolean; onSelect; onSetDefault?; onDuplicate?; onDelete? }` | Model card with name, description, rule count, default badge, action buttons |
| `SuppressionListTable` | `components/SuppressionListTable.tsx` | `{ entries: SuppressionEntry[]; onAdd?; onDelete? }` | Searchable, filterable, paginated table with add/remove dialogs |

### Exported Types

| Type | Source | Fields |
|------|--------|--------|
| `ABTest` | `ABTestResultsCard` | `id, status, variants, splitPct, winnerMetric, winnerAfterHours, winnerVariant?, startedAt?, completedAt?` |
| `ABTestVariant` | `ABTestResultsCard` | `name, subjectLine?, contentHtml?, sentCount, openRate, clickRate` |
| `AttributionModel` | `AttributionModelPicker` | `"first_touch" \| "last_touch" \| "linear" \| "time_decay"` |
| `FunnelStep` | `AutomationStepFunnel` | `step: string, count: number` |
| `CampaignFunnelData` | `CampaignFunnelChart` | `totalSent, delivered?, opened, clicked, converted` |
| `DeliverabilityGaugeProps` | `DeliverabilityGauge` | `rate, label, color?, size?, invertColors?` |
| `DynamicContentBlockProps` | `DynamicContentBlock` | Full props interface for dynamic content |
| `MergeField` | `EmailMergeTagPicker` | `key, label, defaultValue?` |
| `ScoringModel` | `ScoringModelCard` | `id, name, description?, isDefault, ruleCount?, createdAt?` |
| `SuppressionEntry` | `SuppressionListTable` | `id, email, reason, addedAt` |
| `SuppressionReason` | `SuppressionListTable` | `"hard_bounce" \| "unsubscribe" \| "manual" \| "spam_complaint"` |

### Inline Page-Level Components (not exported)

Each page may define its own internal components (not in `components/`):
- **Dashboard**: `CampaignRoiBar`, `CampaignEventFeed`
- **CampaignsList**: `ApprovalBadge`, `CalendarIcon`
- **CampaignDetail**: `Skeleton`, `BudgetProgressBar`, `CampaignFunnelChart`, `ABTestResultsCard`, `AttributionModelPicker`, `KpiCard`, `OverviewTab`, `AudienceTab`, `EmailTab`, `ABTestTab`, `AttributionTab`
- **CampaignExecution**: `Skeleton`, `ProgressBar`, `StatCard`
- **CampaignComparison**: `MetricBar`
- **CampaignCalendar**: `Skeleton`
- **CampaignAnalytics**: `FunnelBar`, `KpiCard`
- **ABTestManager**: `Skeleton`
- **AttributionReport**: `Skeleton`, `RowSkeleton`, `SummaryCard`, `RevenueBarChart`, `AttributionTable`, `ModelDescription`
- **AutomationAnalytics**: `Skeleton`, `StatCard`
- **EmailWorkspace**: none (composes pages)
- **EmailBuilder**: `BlockPreview`
- **EmailTemplateLibrary**: `Skeleton`, `TemplateCardSkeleton`, `PreviewModal`, `TemplateCard`
- **EmailTemplateEditor**: `Skeleton`, `EmailMergeTagPicker`, `DynamicBlockEditor`, `BlockPreview`, `PreviewAsContactPanel`
- **DeliverabilityDashboard**: `Skeleton`, `GaugeSkeleton`, `ReputationCard`, `GaugeCard`
- **ScoringModelBuilder**: `Skeleton`, `NewModelDialog`, `RuleRow`, `AddRuleForm`, `AnalyticsPanel`, `RightPanel`

## Contexts & Providers

| Provider | File (in App.tsx) | Purpose |
|----------|-------------------|---------|
| `QueryClientProvider` | `App.tsx` (inline) | TanStack Query client with `staleTime: 30_000`, `retry: 1` |
| `BrowserRouter` | `main.tsx` | Client-side routing |

The marketing microfrontend does **not** define its own React Context providers beyond `QueryClientProvider`. It consumes shared contexts from the shell:
- `ThemeContext` (via CSS `--op-*` tokens)
- `AIInteractionContext` (via `@shared`)
- `RelationshipRegistryContext` (via `@shared`)
- Module nav bridge (via `useRegisterModuleNav`)

## Hooks

| Hook | Source | Used In | Purpose |
|------|--------|---------|---------|
| `useRegisterModuleNav` | `@shared/hooks/useRegisterModuleNav` | `App.tsx` | Registers 13 marketing subnav tabs in the shell |
| `useTranslation` | `react-i18next` | Most pages | i18n string lookups |
| `useParams` | `react-router-dom` | Detail pages | Extract `:id` route param |
| `useNavigate` | `react-router-dom` | Navigation pages | Programmatic navigation |
| `useSearchParams` | `react-router-dom` | CampaignsList, Calendar, EmailWorkspace, ScoringWorkspace | Query param state for filters/tabs |
| `useQuery` | `@tanstack/react-query` | Most pages | Server data fetching |
| `useQueries` | `@tanstack/react-query` | Dashboard | Parallel queries (campaigns, email, ROI, activity) |
| `useMutation` | `@tanstack/react-query` | CRUD operations | Create/update/delete with cache invalidation |
| `useQueryClient` | `@tanstack/react-query` | CRUD operations | Cache invalidation, optimistic updates |
| `useState` | `react` | All pages | Local UI state |
| `useEffect` | `react` | Various | Keyboard shortcuts, side effects, URL sync |
| `useRef` | `react` | EmailTemplateLibrary, EmailMergeTagPicker | DOM refs for search focus, click-outside detection |
| `useMemo` | `react` | Calendar, SuppressionListTable, etc. | Derived data (filtered lists, calendar bars) |
| `useCallback` | `react` | EmailTemplateEditor | Memoized save handler |

### API Client Hooks (from `@workspace/api-client-react`)

| Hook | Used In |
|------|---------|
| `useListCampaigns` | CampaignsList |
| `useCreateCampaign` | CampaignsList |
| `useListScoringRules` | ScoringRules |
| `useCreateScoringRule` | ScoringRules |
| `useComputeLeadScore` | LeadScoresList |
| `customFetch` | Dashboard, CampaignComparison, ABTestManager |

## State Management

The marketing app uses a **server-state-driven** architecture with no global client state store (no Redux, Zustand, etc.):

- **Server State**: All data fetched from REST APIs via TanStack Query (`useQuery`/`useMutation`) with automatic caching, background refetching, and cache invalidation on mutations.
- **Local UI State**: React `useState` for form inputs, tab selection, modal visibility, filters, drag-and-drop state, pagination.
- **URL State**: Route params (`:id`), search params (`?tab=`, `?new=1`, `?filter=`) for shareable/deep-linkable state.
- **Optimistic Updates**: EmailTemplateLibrary uses `onMutate` for instant deletion feedback with rollback on error.
- **Auto-refetch**: CampaignExecution polls every 5 seconds when campaign is active via `refetchInterval`.

### Config

- **Vite Config** (`vite.config.ts`):
  - Plugin: `@vitejs/plugin-react`
  - Resolve dedupe: `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `i18next`, `react-i18next`
  - Aliases: `@shared` → `../shared`, `@` → `./src`
  - Dev server proxy: `/api` → `http://localhost:3000` with cookie domain rewrite
- **TypeScript Config** (`tsconfig.json`):
  - Target: ES2020, JSX: react-jsx, strict: true
  - Paths: `@/*` → `./src/*`, `@shared/*` → `../shared/*`, `@workspace/api-client-react` → `../../lib/api-client-react/src/index.ts`
  - `references: [{ path: "./tsconfig.node.json" }]`
- **ESLint**: 1 acceptable warning (`@tanstack/react-virtual` memoization)
- **Nginx** (`nginx.conf`): SPA fallback for production deployment

## Styling

The marketing app uses the **Opseron Design Token System** (`--op-*` CSS custom properties) throughout:

- **Global CSS**: `global.css`, `components.css`, `utilities.css` from `@shared/styles/`
- **Module CSS**: `src/index.css` (placeholder — module-specific overrides go here)
- **Component Classes**: `op-page`, `op-page-header`, `op-page-title`, `op-page-subtitle`, `op-section-card`, `op-btn`, `op-btn--primary/ghost/secondary/sm`, `op-badge--success/info/warning/danger/neutral`, `op-input`, `op-select`, `op-tabs`, `op-tab`, `op-tab--active`, `op-stats-grid`, `op-stat-card`, `op-record-header`, `op-section__title`, `op-form-grid`, `op-form-field`, `op-empty-state`, `op-skeleton`, `op-spinner`, `op-alert`, `op-filter-bar`, `op-table`, `op-overlay`, `op-flex-col`, `op-inline`, `op-detail-grid`
- **Inline Styles**: Many components use inline `style={{}}` for dynamic values (colors, widths, positions). These are explicitly accepted per AGENTS.md for dynamic/positional values.
- **Responsive**: Grid utilities from `components.css` (`grid-2/3/4/5`, `grid-weighted`) with mobile collapse

## Local Development

```bash
# From the marketing directory
npm run dev        # Start dev server on port 5184 with API proxy
npm run build      # TypeScript check + Vite production build
npm run preview    # Preview production build on port 5184
```

### Dependencies

**Runtime:**
- `react` ^18.3.1, `react-dom` ^18.3.1
- `react-router-dom` ^6.27.0
- `react-i18next` (catalog)
- `@tanstack/react-query` (catalog)
- `@workspace/api-client-react` (workspace:*)
- `@xyflow/react` (catalog)
- `axios` (catalog)
- `sonner` (catalog)
- `date-fns` (catalog)
- `lucide-react` (catalog)

**Dev:**
- `@types/react` ^18.3.12, `@types/react-dom` ^18.3.1
- `@vitejs/plugin-react` ^4.3.3
- `typescript` ^5.6.3
- `vite` ^5.4.10

### External API Endpoints

The marketing app communicates with the Opseron backend through these endpoint patterns:

| Endpoint Pattern | Consumer |
|-----------------|----------|
| `GET /api/marketing/campaigns` | CampaignsList, CampaignComparison, Dashboard |
| `POST /api/marketing/campaigns` | CampaignsList (create) |
| `GET /api/marketing/campaigns/:id` | CampaignDetail, CampaignExecution |
| `GET /api/marketing/campaigns/:id/analytics` | CampaignDetail, CampaignAnalytics, CampaignExecution |
| `GET /api/marketing/campaigns/:id/budget` | CampaignDetail |
| `GET /api/marketing/campaigns/:id/roi` | CampaignDetail |
| `GET /api/marketing/campaigns/roi` | Dashboard, widgets |
| `GET /api/marketing/campaigns/activity` | Dashboard |
| `PATCH /api/marketing/campaigns/:id` | CampaignsList (approval) |
| `GET /api/marketing/campaigns/comparison` | CampaignComparison |
| `GET /api/marketing/campaigns/calendar` | CampaignCalendar |
| `GET/POST /api/marketing/campaigns/:id/ab-test` | ABTestManager, ABTestResultsCard |
| `POST /api/marketing/campaigns/:id/ab-test/pick-winner` | ABTestResultsCard |
| `GET /api/marketing/campaigns/:id/email-template` | EmailBuilder |
| `POST /api/marketing/campaigns/:id/email-template` | EmailBuilder |
| `POST /api/marketing/campaigns/:id/schedule` | EmailBuilder |
| `GET /api/marketing/email-templates` | EmailTemplateLibrary, widgets |
| `GET /api/marketing/email-templates/:id` | EmailTemplateEditor |
| `POST /api/marketing/email-templates` | EmailTemplateEditor (create) |
| `PATCH /api/marketing/email-templates/:id` | EmailTemplateEditor (update) |
| `DELETE /api/marketing/email-templates/:id` | EmailTemplateLibrary |
| `POST /api/marketing/email-templates/:id/duplicate` | EmailTemplateLibrary |
| `GET /api/marketing/email-templates/:id/preview` | EmailTemplateLibrary (modal), EmailTemplateEditor |
| `POST /api/marketing/email-templates/:id/preview` | EmailTemplateEditor (contact preview) |
| `GET /api/marketing/scoring-models` | ScoringModelBuilder |
| `POST /api/marketing/scoring-models` | ScoringModelBuilder (create) |
| `DELETE /api/marketing/scoring-models/:id` | ScoringModelBuilder |
| `PATCH /api/marketing/scoring-models/:id` | ScoringModelBuilder (set default) |
| `GET /api/marketing/scoring-models/:id/rules` | ScoringModelBuilder |
| `POST /api/marketing/scoring-models/:id/rules` | ScoringModelBuilder (add rule) |
| `PATCH /api/marketing/scoring-models/:id/rules/:ruleId` | ScoringModelBuilder |
| `DELETE /api/marketing/scoring-models/:id/rules/:ruleId` | ScoringModelBuilder |
| `GET /api/marketing/scoring-models/:id/analytics` | ScoringModelBuilder |
| `POST /api/marketing/scoring-models/:id/simulate` | ScoreSimulator |
| `GET /api/marketing/stats/*` | Dashboard widgets |
| `GET /api/marketing/stats/roas` | Widget: Campaign ROI |
| `GET /api/marketing/stats/cpa` | Widget: Campaign ROI |
| `GET /api/marketing/stats/leads` | Widget: Lead Quality |
| `GET /api/marketing/stats/mql-sql-ratio` | Widget: Lead Quality |
| `GET /api/marketing/stats/email` | Widget: Lead Quality |
| `GET /api/marketing/stats/spend-vs-revenue` | Widget: Lead Quality |
| `GET /api/marketing/stats/channels` | Widget: Channel Health |
| `GET /api/marketing/stats/lead-sources` | Widget: Channel Health |
| `GET /api/marketing/campaigns/roi` | Widget: Campaign ROI |
| `GET /api/marketing/leads/score-distribution` | Widget: Lead Score Distribution |
| `GET /api/marketing/attribution/report` | AttributionReport, widgets |
| `GET /api/marketing/attribution/campaign/:id` | CampaignDetail (Attribution tab) |
| `GET /api/marketing/deliverability/stats` | DeliverabilityDashboard |
| `GET /api/marketing/deliverability/suppression-list` | DeliverabilityDashboard |
| `POST /api/marketing/deliverability/suppression-list` | SuppressionListTable (add) |
| `DELETE /api/marketing/deliverability/suppression-list/:email` | SuppressionListTable |
| `POST /api/marketing/suppression` | DeliverabilityDashboard |
| `GET /api/marketing/automation/:id/analytics` | AutomationAnalytics |
| `GET /api/marketing/metrics/email` | Dashboard |
| `GET /api/crm/contacts` | EmailTemplateEditor (contact search) |
| `GET /api/users/me/preferences` | CampaignDetail (attribution model preference) |
| `PATCH /api/users/me/preferences` | CampaignDetail (save attribution model preference) |
| `GET /api/marketing/internal/campaigns/:id/send-progress` | CampaignExecution (internal endpoint) |
| `GET /api/marketing/leads/score-distribution` | LeadScoreDistWidget |

### Shared Library Dependencies

Located in `../shared/`:
- `@shared/styles/global.css` — Design token variables, theme overrides
- `@shared/styles/components.css` — Utility classes (grids, etc.)
- `@shared/styles/utilities.css` — Additional utilities
- `@shared/components/ModuleDashboard` — Dashboard layout
- `@shared/components/SidePanel` — Slide-in panel
- `@shared/components/layout/PageHeader` — Page header component
- `@shared/components/data/DataTable` — Generic data table with column typing
- `@shared/components/ListPageLayout` — List page layout wrapper
- `@shared/hooks/useRegisterModuleNav` — Module nav registration hook
- `@shared/lib/moduleNavBridge` — Module nav bridge types
- `@shared/lib/apiClient` — Axios-based API client
- `@shared/lib/authFetch` — Authenticated fetch for widgets
- `@shared/src/i18n` — i18n initialization
- `@shared/components/widgets/renderers/InsightRenderer` — Insight widget renderer
- `@shared/components/widgets/BarChartWidget` — Bar chart widget renderer
- `@shared/components/widgets/KpiRenderer` — KPI widget renderer

Located in `../../lib/api-client-react/`:
- `@workspace/api-client-react` — Auto-generated React Query hooks for the API
