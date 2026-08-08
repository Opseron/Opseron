# Leads Frontend

Lead and opportunity management module for the Opseron CRM platform — handles the full sales cycle from lead ingestion through opportunity close/win-loss.

## Tech Stack

- **Framework**: React 18 + TypeScript
- **Build**: Vite 5 + SWC
- **Routing**: react-router-dom v6 (lazy routes via `React.lazy`)
- **Data Fetching**: @tanstack/react-query v5
- **Forms**: react-hook-form v7 + zod
- **Styling**: Tailwind CSS 3 + CSS custom properties (`--op-*`)
- **i18n**: react-i18next
- **UI Primitives**: `@shared/ui-kit` (shared component library)
- **State**: zustand (local state), TanStack Query (server state)
- **Virtualization**: @tanstack/react-virtual
- **Charts**: recharts
- **Drag & Drop**: react-beautiful-dnd (pipeline kanban)
- **Resizable**: re-resizable (detail panels)
- **Date**: date-fns
- **Animation**: framer-motion

## Architecture

```
leads/
├── src/
│   ├── api/index.ts           — Raw fetch functions
│   ├── hooks/index.ts         — Query/Mutation hooks
│   ├── commands.ts            — Command palette registrations
│   ├── relationships.ts       — Relationship bridge registrations
│   ├── widgets.ts             — Dashboard widget registry
│   ├── widgets/               — 14 widget components
│   ├── components/            — 10 reusable components
│   └── pages/
│       ├── lead-tabs/         — 7 lead detail tabs
│       └── opportunity-tabs/  — 7 opportunity detail tabs
├── nginx.conf                 — SPA fallback config
├── vite.config.ts             — Proxy, aliases, dedupe
├── tsconfig.json              — Path aliases (@/, @shared/)
└── index.html                 — Vite entry
```

### Bridge Files (Integration w/ Shell)

| File | Purpose |
|------|---------|
| `commands.ts` | Registers 14+ command palette entries (R10 sprint) |
| `relationships.ts` | Registers lead/opportunity relationship types + record types |
| `widgets.ts` | Registers 14 dashboard widgets via `widgetFetch` |

## Routes

| Path | Page | Subnav Items |
|------|------|-------------|
| `/` | Dashboard | — |
| `/leads` | LeadsList | Overview, Create |
| `/leads/new` | CreateLead | — |
| `/leads/:id` | LeadDetail | 7 tabs (Overview, Activities, Quotes, Contacts, Files, AI, Timeline) |
| `/opportunities` | OpportunitiesList | Overview, Create |
| `/opportunities/new` | CreateLead | — |
| `/opportunities/:id` | OpportunitiesDetail | 7 tabs (Overview, Activities, Quotes, Projects, Contacts, Team, Files) |
| `/pipeline` | LeadsPipeline | — |
| `/forecasting` | LeadsForecast | Forecasting, Win/Loss |
| `/forecasting/win-loss` | OpportunityWinLoss | — |
| `/scoring` | LeadScoring | — |
| `/import` | LeadImport | — |
| `/duplicates` | LeadDuplicates | — |
| `/assignment-rules` | LeadAssignmentRules | — |

## Pages

### LeadsList (`/leads`)
- **Source**: `src/pages/LeadsList.tsx` (1642 lines)
- **Features**: Filterable/sortable table via `useDataGrid`, kanban toggle, batch delete, column visibility, export modal, `LeadSidePanel` preview on row click
- **Breadcrumb**: Home → Leads

### LeadDetail (`/leads/:id`)
- **Source**: `src/pages/LeadDetail.tsx` (260 lines)
- **Features**: `LeadSidePanel` right sidebar, tab navigation via `lead-tabs/*`
- **Breadcrumb**: Home → Leads → [Lead Name]

### CreateLead (`/leads/new`, `/opportunities/new`)
- **Source**: `src/pages/CreateLead.tsx` (871 lines)
- **Features**: Dual-mode form (lead or opportunity), react-hook-form with zod, contact info grid, description, dynamic save

### LeadsPipeline (`/pipeline`)
- **Source**: `src/pages/LeadsPipeline.tsx` (312 lines)
- **Features**: Kanban board via `react-beautiful-dnd`, columns per stage, deal cards with value + probability

### LeadsForecast (`/forecasting`)
- **Source**: `src/pages/LeadsForecast.tsx` (277 lines)
- **Features**: Team/department/monthly filters, summary cards (commit, upside, pipeline), scrollable opportunity table with stage badges

### OpportunityWinLoss (`/forecasting/win-loss`)
- **Source**: `src/pages/OpportunityWinLoss.tsx` (322 lines)
- **Features**: Side-by-side comparison form, reason selection, competitor tracking, loss-amount analytics

### OpportunitiesList (`/opportunities`)
- **Source**: `src/pages/OpportunitiesList.tsx` (1200 lines)
- **Features**: Filterable table, kanban toggle, batch delete, column visibility, export, `LeadSidePanel` preview
- **Breadcrumb**: Home → Opportunities

### OpportunitiesDetail (`/opportunities/:id`)
- **Source**: `src/pages/OpportunitiesDetail.tsx` (260 lines)
- **Features**: `LeadSidePanel` right sidebar, tab navigation via `opportunity-tabs/*`
- **Breadcrumb**: Home → Opportunities → [Opportunity Name]

### Dashboard (`/`)
- **Source**: `src/pages/Dashboard.tsx` (30 lines)
- **Features**: Renders shell-registered widgets; passes `registerWidgets` from `widgets.ts`

### LeadScoring (`/scoring`)
- **Source**: `src/pages/LeadScoring.tsx` (95 lines)
- **Features**: Lead score distribution chart, high-intent lead table, filter by score range

### LeadImport (`/import`)
- **Source**: `src/pages/LeadImport.tsx` (228 lines)
- **Features**: CSV upload with column mapping preview, required field validation, import progress

### LeadDuplicates (`/duplicates`)
- **Source**: `src/pages/LeadDuplicates.tsx` (64 lines)
- **Features**: Table of potential duplicates with merge action

### LeadAssignmentRules (`/assignment-rules`)
- **Source**: `src/pages/LeadAssignmentRules.tsx` (220 lines)
- **Features**: Rule list with criteria display, add/edit rule modal, round-robin toggle, enable/disable

## Lead Detail Tabs

| Tab | File | Features |
|-----|------|----------|
| Overview | `lead-tabs/LeadOverview.tsx` | Contact info card, stage progress bar, deal risk badge, next best action, activity timeline (preview) |
| Activities | `lead-tabs/LeadActivities.tsx` | Full `ActivityTimeline` + `FieldHistoryTable`, filters |
| Quotes | `lead-tabs/LeadQuotes.tsx` | Quote list with status, amounts, versioning |
| Contacts | `lead-tabs/LeadContacts.tsx` | `ContactRoleTable`, add contact modal |
| Files | `lead-tabs/LeadFiles.tsx` | `FileAttachments` component, upload button |
| AI | `lead-tabs/LeadAiTab.tsx` | `AIActionButton` for generative AI actions |
| Timeline | `lead-tabs/LeadTimelineTab.tsx` | Chronological event stream (system + manual entries) |

## Opportunity Detail Tabs

| Tab | File | Features |
|-----|------|----------|
| Overview | `opportunity-tabs/OpportunityOverview.tsx` | Deal value card, stage progress, risk badge, next action, team panel, contacts |
| Activities | `opportunity-tabs/OpportunityActivities.tsx` | `ActivityTimeline` + `FieldHistoryTable`, filters |
| Quotes | `opportunity-tabs/OpportunityQuotes.tsx` | Quote list with status + amounts |
| Projects | `opportunity-tabs/OpportunityProjects.tsx` | Related projects list |
| Contacts | `opportunity-tabs/OpportunityContacts.tsx` | `ContactRoleTable`, add modal |
| Team | `opportunity-tabs/OpportunityTeam.tsx` | `DealTeamPanel`, add/remove team members |
| Files | `opportunity-tabs/OpportunityFiles.tsx` | `FileAttachments`, upload |

## Components

All components in `src/components/` accept typed props:

| Component | Props | Purpose |
|-----------|-------|---------|
| `LeadScoreBadge` | `score: number` | Color-coded score badge (hot/warm/cold) |
| `FieldHistoryTable` | `history: FieldChange[]` | Table of field changes with old/new values, user, timestamp |
| `ActivityTimeline` | `activities: Activity[], onLogActivity?: () => void` | Chronological activity feed with type icons, log button |
| `FileAttachments` | `files: FileAttachment[], onUpload: (files: FileList) => void, onDelete: (id: string) => void` | File grid with preview, upload, delete |
| `StageProgressBar` | `stages: Stage[], current: string, probability?: number` | Pipeline stage progress indicator with probability |
| `DealRiskBadge` | `risk: 'low' \| 'medium' \| 'high'` | Color-coded risk indicator |
| `NextActionCard` | `action: { title, description, dueDate?, priority?, onComplete }` | Next best action card with completion |
| `ContactRoleTable` | `contacts: ContactRole[], onAdd, onRemove, readonly?` | Editable contact-role assignment table |
| `DealTeamPanel` | `members: TeamMember[], onAdd, onRemove, readonly?` | Team member list with role badges |
| `LeadSidePanel` | `open, onClose, leadId?, opportunityId?` | Slide-over detail panel with tabs (details, activities, related) |

## Dashboard Widgets

All 14 widgets live in `src/widgets/` and follow the same contract:

```ts
interface WidgetProps {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
}
```

| Widget ID | Type | Position | Display |
|-----------|------|----------|---------|
| `leads.new-leads` | kpi | (0,27) 2×2 | New leads count this month |
| `leads.pipeline-summary` | list | (2,27) 4×3 | Pipeline summary table |
| `leads.conversion-rate` | kpi | (6,27) 2×2 | Lead→opportunity conversion % |
| `leads.opportunity-risk` | kpi | (0,30) 3×2 | Deal risk breakdown |
| `leads.pipeline-stage-value` | chart | (3,30) 5×4 | Pipeline value by stage (bar) |
| `leads.forecast-quota` | kpi | (0,34) 3×3 | Forecast vs quota progress |
| `leads.forecast-trend` | chart | (3,34) 5×3 | 8-week pipeline trend (line) |
| `leads.lead-score-overview` | kpi | (0,37) 3×3 | Score distribution summary |
| `leads.next-action` | kpi | (3,37) 3×3 | Top next best action |
| `leads.stage-progress` | chart | (6,37) 6×3 | Top deal stage progress (bar) |
| `leads.activity-timeline` | list | (0,40) 6×5 | Recent activity entries |
| `leads.field-history` | list | (6,40) 6×5 | Recent field changes |
| `leads.contact-roles` | list | (0,45) 6×4 | Contact-role assignments |
| `leads.deal-team` | list | (6,45) 6×4 | Deal team members |
| `leads.file-attachments` | list | (0,49) 6×4 | Recent file attachments |

## API Layer

**File**: `src/api/index.ts`

All functions accept `(tenantId: string)` context. Exported functions:

- `fetchLeads`, `fetchLeadById`, `createLead`, `updateLead`, `deleteLead`, `bulkDeleteLeads`
- `fetchOpportunities`, `fetchOpportunityById`, `createOpportunity`, `updateOpportunity`, `deleteOpportunity`, `bulkDeleteOpportunities`
- `fetchPipelineSummary`
- `fetchForecast`, `fetchWinLossReasons`
- `fetchLeadScores`, `fetchScoreSummary`
- `fetchImportHistory`, `importLeads` (multipart upload)
- `fetchDuplicates`, `mergeLeads`
- `fetchAssignmentRules`, `updateAssignmentRule`
- `uploadFile` (multipart), `deleteFile`
- `fetchRelatedContacts`, `addContactRole`, `removeContactRole`
- `fetchDealTeam`, `addTeamMember`, `removeTeamMember`
- `fetchActivities`, `logActivity`
- `fetchFieldHistory`
- `fetchActivityTypes`

## Hooks

**File**: `src/hooks/index.ts`

Custom hooks wrapping TanStack Query:

- `useLeads(params?)`, `useLead(id)`, `useCreateLead`, `useUpdateLead`, `useDeleteLead`, `useBulkDeleteLeads`
- `useOpportunities(params?)`, `useOpportunity(id)`, `useCreateOpportunity`, `useUpdateOpportunity`, `useDeleteOpportunity`, `useBulkDeleteOpportunities`
- `usePipelineSummary`
- `useForecast(params?)`, `useWinLossReasons`
- `useLeadScores`, `useScoreSummary`
- `useImportHistory`, `useImportLeads`
- `useDuplicates`, `useMergeLeads`
- `useAssignmentRules`, `useUpdateAssignmentRule`
- `useFileUpload`, `useFileDelete`
- `useRelatedContacts(resourceType, resourceId)`, `useAddContactRole`, `useRemoveContactRole`
- `useDealTeam(resourceType, resourceId)`, `useAddTeamMember`, `useRemoveTeamMember`
- `useActivities(resourceType, resourceId)`, `useLogActivity`
- `useFieldHistory(resourceType, resourceId)`
- `useActivityTypes`

All mutations use `useCachedMutation` (from `@shared/lib/queryClient`) with optimistic updates and cache invalidation.

## Configuration

### Vite Config (`vite.config.ts`)

- **Proxy**: `/api` → `http://localhost:4080`, `/uploads` → `http://localhost:4080`
- **Aliases**: `@/` → `./src`, `@shared/` → `../shared`
- **Dedupe**: `react`, `react-dom`

### TypeScript (`tsconfig.json`)

- Path aliases: `@/*` → `./src/*`, `@shared/*` → `../shared/*`

### Nginx (`nginx.conf`)

- SPA fallback: all routes served `index.html`

## Local Development

```bash
# Install dependencies
cd frontend/leads
npm install

# Start dev server (port 5173)
npm run dev

# Type check
npx tsc --noEmit

# Build
npm run build

# Lint
npm run lint
```

Ensure the backend API is running on `http://localhost:4080` (proxy target).

## Dependencies

### Production

| Package | Purpose |
|---------|---------|
| `react`, `react-dom` | UI framework |
| `react-router-dom` | Routing |
| `@tanstack/react-query` | Server state management |
| `react-hook-form` + `@hookform/resolvers` + `zod` | Forms + validation |
| `react-i18next` + `i18next` | Internationalization |
| `recharts` | Charts (pipeline, forecast, scoring) |
| `react-beautiful-dnd` | Kanban pipeline drag & drop |
| `re-resizable` | Resizable side panels |
| `@tanstack/react-virtual` | Virtualized lists |
| `zustand` | Local/UI state |
| `date-fns` | Date formatting |
| `framer-motion` | Animations |
| `clsx` | Conditional class composition |
| `react-hot-toast` | Toast notifications |

### Dev

| Package | Purpose |
|---------|---------|
| `vite` + `@vitejs/plugin-react-swc` | Build tool + SWC transform |
| `typescript` | Type checking |
| `tailwindcss` + `postcss` + `autoprefixer` | Utility CSS |
| `eslint` + `eslint-plugin-react-hooks` | Linting |

## Styling

- **Tailwind CSS** for utility classes
- **CSS custom properties** via `--op-*` tokens (defined in `@shared/styles/global.css`)
- **Component classes** in `@shared/styles/components.css` and `@shared/ui-kit/styles.css`
- **Dark mode**: `[data-theme="night-shift"]` overrides in `global.css`
- **Grid utilities**: `.op-grid--*` classes from ui-kit; mobile collapse via `@media (max-width: 767px)`
