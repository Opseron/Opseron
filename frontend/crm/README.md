# @Opseron/frontend-crm

CRM module of the Opseron all-in-one business platform. Built with React 18, TypeScript, Vite, and TanStack Query.

## Architecture

- **Framework:** React 18 + TypeScript (strict mode)
- **Build:** Vite 5 with `@vitejs/plugin-react`
- **Routing:** react-router-dom v6 with lazy-loaded routes + nested layouts
- **Data fetching:** TanStack Query via `@workspace/api-client-react` (`customFetch`)
- **Forms:** react-hook-form + zod
- **Drag & drop:** `@dnd-kit` (pipeline kanban)
- **i18n:** react-i18next (shared config)
- **Design tokens:** `--op-*` CSS custom properties from shared UI kit
- **Dev server:** port 5183, proxies `/api` to `localhost:3000`

## Project Structure

```
src/
├── api/             # Raw API functions (customFetch wrappers)
│   └── index.ts     # Accounts, contacts, activities, pipeline, territories, playbooks, NPS, duplicates, segmentation, CSV import, saved views, favorites
├── components/      # UI components
│   ├── Account360Tabs.tsx
│   ├── AccountHierarchyTree.tsx
│   ├── AccountTeamPanel.tsx
│   ├── CrmForm.tsx            # Generic form builder (RHF + zod)
│   ├── CsvImportPanel.tsx
│   ├── EngagementScoreBadge.tsx
│   ├── GdprConsentPanel.tsx
│   ├── HealthTrendChart.tsx
│   └── PrimaryButton.tsx
├── hooks/           # React hooks (TanStack Query wrappers)
│   └── index.ts     # Re-exports from api-client + module-specific hooks (pipeline, NPS, duplicates, territories, playbooks, segments, CSV import, saved views, favorites)
├── pages/           # Route-level page components (19 pages)
│   ├── Dashboard.tsx
│   ├── AccountsList.tsx / AccountDetail.tsx
│   ├── ContactsList.tsx / ContactDetail.tsx
│   ├── Pipeline.tsx / DealDetail.tsx
│   ├── LeadList.tsx
│   ├── ActivityCalendar.tsx
│   ├── AiRecommendations.tsx
│   ├── CsvImport.tsx
│   ├── Duplicates.tsx
│   ├── Favorites.tsx
│   ├── NpsDashboard.tsx
│   ├── Playbooks.tsx
│   ├── Reports.tsx
│   ├── SavedViews.tsx
│   ├── Segmentation.tsx
│   └── Territories.tsx
├── tour/            # Product tour definition
│   └── crmTour.ts   # 7-step guided tour (CRM_TOUR_ID = "crm-v1")
├── widgets/         # Dashboard widgets (registered via widget registry)
│   ├── index.ts     # 11 widget registrations
│   ├── OpportunitiesByStageWidget.tsx
│   ├── WinRateWidget.tsx
│   ├── TopAccountsWidget.tsx
│   ├── AccountHierarchyWidget.tsx
│   ├── AccountTeamWidget.tsx
│   ├── HealthTrendWidget.tsx
│   ├── Account360Widget.tsx
│   ├── ActivityCalendarWidget.tsx
│   ├── GdprConsentWidget.tsx
│   ├── EngagementScoreWidget.tsx
│   ├── ContactOpportunityRolesWidget.tsx
│   └── ContactCampaignHistoryWidget.tsx
├── commands.ts      # Command palette registrations (16 commands)
├── relationships.ts # Relationship type registrations (9 relationships)
├── widgets.ts       # Insight widgets (4 decision-engine widgets via InsightRenderer)
├── App.tsx          # Root component: QueryClientProvider, ErrorBoundary, routes, keyboard shortcuts, product tour, subnav
├── main.tsx         # Entry point: BrowserRouter, shared styles, i18n
└── index.css        # Module-specific CSS (minimal, most styles in shared)
```

## Routes

| Path | Page | Description |
|------|------|-------------|
| `/crm` | Dashboard | KPIs, donut chart, activity feed, AI insights, AI lead insights |
| `/crm/accounts` | AccountsList | Account list with grid/filters |
| `/crm/accounts/:id` | AccountDetail | 360° view (overview, contacts, opps, orders, tickets, invoices, projects, service, activity, files, hierarchy, team) |
| `/crm/contacts` | ContactsList | Contact list with grid/filters |
| `/crm/contacts/:id` | ContactDetail | Overview, accounts, activities, files |
| `/crm/pipeline` | Pipeline | Kanban board with drag-and-drop stages |
| `/crm/opportunities/:id` | DealDetail | Overview, AI insights, timeline |
| `/crm/leads` | LeadList | Lead records list |
| `/crm/activities` | ActivityCalendar | Activity calendar view |
| `/crm/calendar` | ActivityCalendar | Alias for activities |
| `/crm/ai-intelligence` | AiRecommendations | AI-powered recommendations |
| `/crm/import` | CsvImport | CSV data import |
| `/crm/duplicates` | Duplicates | Duplicate detection and merge |
| `/crm/segmentation` | Segmentation | Segment management |
| `/crm/territories` | Territories | Territory management |
| `/crm/playbooks` | Playbooks | Sales playbook management |
| `/crm/nps` | NpsDashboard | NPS survey dashboard |
| `/crm/saved-views` | SavedViews | Saved view presets |
| `/crm/reports` | Reports | Reporting interface |
| `/crm/favorites` | Favorites | Favorite records |

## Key Features

- **Account 360°:** 12 nested tabs per account (overview, contacts, opportunities, orders, tickets, invoices, projects, service, activity, files, hierarchy, team)
- **Pipeline Kanban:** Drag-and-drop deal stages with `@dnd-kit`
- **AI Intelligence:** Copilot insights with dismiss capability, lead scoring, and next-best-action recommendations
- **NPS Surveys:** Send surveys, track promoters/passives/detractors
- **Duplicate Management:** Detect and merge duplicate accounts/contacts with field-level choices
- **Segmentation:** Create and manage contact/account segments
- **Territories:** Geographic territory assignment
- **Playbooks:** Reusable sales playbooks with trigger automation
- **CSV Import:** Bulk import accounts and contacts
- **Saved Views:** Persist filter/sort configurations
- **Favorites:** Bookmark frequently accessed records
- **Product Tour:** 7-step guided onboarding (`data-tour-*` selectors)
- **Keyboard Shortcuts:** `N` (new account), `G+A/C/P/T/I` (go-to navigation), `Ctrl+K` (command palette), `?` (shortcuts panel)
- **Relationship Engine:** Account↔Contact, Account↔Opportunity, Account↔Ticket, Contact↔Opportunity, Lead↔Opportunity (9 relationship types)
- **Command Palette:** 16 navigational commands registered via bridge

## Insight Widgets

Four decision-engine widgets registered via `widgets.ts` using `InsightRenderer`:

1. **Revenue Health** — "Are we on track to hit revenue targets?" (growth rate, closed deals, pipeline coverage, forecast gap)
2. **Pipeline Velocity** — "Is our pipeline moving fast enough to close?" (win rate, stage distribution, top opportunities)
3. **Win/Loss Analysis** — "Why are we winning or losing deals?" (win rate trends, lead sources, win/loss factors)
4. **Account Health** — "Which accounts need attention right now?" (NPS score, promoter/detractor breakdown, at-risk accounts)

## Dashboard Widgets

Eleven rendered widgets registered via `widgets/index.ts`:
- Opportunities by Stage (donut chart)
- Win Rate (gauge)
- Top Accounts (list)
- Account Hierarchy (tree)
- Account Team (list)
- Account Health Trend (chart)
- Account 360° Summary (KPI)
- Activity Calendar Summary (KPI)
- GDPR Consent Overview (KPI)
- Contact Engagement (KPI)
- Contact Opportunity Roles (list)
- Contact Campaign Memberships (KPI)

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server on port 5183 |
| `npm run build` | Type-check + Vite production build |
| `npm run preview` | Preview production build on port 5183 |

## Dependencies

Key runtime deps: `react`, `react-dom`, `react-router-dom`, `react-hook-form`, `zod`, `@tanstack/react-query`, `@dnd-kit/core/sortable/utilities`, `lucide-react`, `date-fns`, `sonner`, `axios`, `react-i18next`. Shared workspace packages: `@workspace/api-client-react`, `@shared/*`.

## Theme

Uses `--op-*` design tokens exclusively. Light mode by default; `[data-theme="night-shift"]` for dark mode. Shared `global.css`, `components.css`, and `utilities.css` imported in `main.tsx`.
