# @Opseron/frontend-presales

Presales microfrontend for the Opseron platform. Manages presales engagements — technical assessments, solution designs, bill of materials (BOM), RFP tracking, and SE (Sales Engineer) workload monitoring.

---

## Purpose

Enables presales teams to:

- Track engagements (demos, POCs, RFPs, workshops, pilots, technical reviews) through stages from discovery to won/lost
- Create and manage presales requests
- Perform structured technical assessments with scoring matrix and competitive analysis
- Build architecture solution designs with linked knowledge base articles and diagram attachments
- Construct bills of materials from a catalog SKU database
- Monitor RFP deadlines and urgency
- Visualize SE workload distribution and utilization

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18.3 |
| Language | TypeScript 5.6 |
| Build | Vite 5.4 |
| Routing | react-router-dom v6 |
| Data Fetching | @tanstack/react-query v5 |
| API Client | `@workspace/api-client-react` (workspace-wide) + `@shared/lib/apiClient` (axios) |
| i18n | react-i18next |
| Toasts | sonner |
| Icons | lucide-react |
| Dates | date-fns |
| Styling | CSS custom properties via `@shared/styles/` (global.css, components.css, utilities.css) + inline |

---

## Architecture

```
index.html              HTML entry, mounts <div id="root">
vite.config.ts          Vite config, path aliases @/, @shared, dev proxy /api → :3000
nginx.conf              Production nginx config (SPA fallback)
tsconfig.json           TS config with path aliases
package.json            Dependencies + scripts

src/
  main.tsx              React root — StrictMode, BrowserRouter, global CSS imports
  App.tsx               Route definitions, module nav registration, React.lazy code splitting
  index.css             Empty (global styles inherited from @shared)

  api/index.ts          Raw fetch wrappers using customFetch
  hooks/index.ts        Custom hooks (useQuery + useMutation + toast)
  widgets.ts            Insight widget registrations (dashboard decision engine)

  pages/
    PresalesList.tsx        List presales requests with status filter + DataTable
    PresalesDetail.tsx      Detail view with tabs: Overview, Bill of Materials, Activity
    CreatePresales.tsx      Create presales request form
    EngagementList.tsx      Engagement pipeline — KPIs, stage/type filters, table, create modal
    EngagementDetail.tsx    Full engagement view — timeline, scope/effort, BOM, linked quotes/opportunity
    TechnicalAssessment.tsx Structured assessment — requirements, solution, scoring matrix, competitive analysis
    SolutionDesign.tsx      Solution design — overview, architecture notes, diagrams, implementation plan, KB articles
    BOMBuilder.tsx          Catalog SKU search + BOM table with discounts, CSV export, save to engagement
    SEWorkload.tsx          SE workload grouped by engineer with utilization bars
    RFPTracker.tsx          RFP list with deadline urgency badges, stage filter, create modal

  widgets/
    index.ts                registerWidgets() — registers ActiveDemos, POCSuccess, DemoConversion KPI widgets
    ActiveDemosWidget.tsx   KPI: active demo count
    POCSuccessWidget.tsx    Gauge: POC success rate %
    DemoConversionWidget.tsx Gauge: demo-to-opportunity rate %
```

---

## Routes

All routes are **lazy-loaded** via `React.lazy`.

| Path | Component | Description |
|------|-----------|-------------|
| `/presales` | Redirect → `/presales/list` | |
| `/presales/list` | `PresalesList` | Presales request list with status filter |
| `/presales/new` | `CreatePresales` | Create new presales request |
| `/presales/engagements` | `EngagementList` | Engagement pipeline dashboard |
| `/presales/engagements/:id` | `EngagementDetail` | Single engagement detail with tabs |
| `/presales/engagements/:id/assessment` | `TechnicalAssessment` | Technical assessment for engagement |
| `/presales/engagements/:id/solution-design` | `SolutionDesign` | Solution design for engagement |
| `/presales/se-workload` | `SEWorkload` | SE workload distribution |
| `/presales/rfp-tracker` | `RFPTracker` | RFP deadline tracker |
| `/presales/bom-builder` | `BOMBuilder` | Standalone BOM builder |
| `/presales/:id` | `PresalesDetail` | Presales request detail (legacy) |
| `/presales/:id/assessment` | `TechnicalAssessment` | Assessment by presales ID (legacy) |
| `/presales/:id/bom` | `BOMBuilder` | BOM by presales ID (legacy) |
| `/presales/:id/solution` | `SolutionDesign` | Solution design by presales ID (legacy) |

---

## Pages

### PresalesList
Status-filtered table of presales requests. Uses `DataTable` from shared components. Columns: Title, Customer, Status (badge), Assigned SE, Created date. Rows link to `/presales/:id`.

**Imported hooks:** `usePresales`

### PresalesDetail
Tabbed detail view (Overview / Bill of Materials / Activity).

| Tab | Content |
|-----|---------|
| Overview | Detail grid: customer, status, assigned SE, close date, description |
| Bill of Materials | Flat BOM table with item add form (description, vendor, part #, qty, unit price), total line, delete button |
| Activity | `ActivityFeed` component from shared |

**Actions:** Submit for Review (draft → submitted), Approve (admin only, submitted → approved).

**Imported hooks:** `usePresale`, `useSubmitPresale`, `useApprovePresale`, `useBOM`, `useAddBOMItem`, `useDeleteBOMItem`

### CreatePresales
Form: title, customer name, expected close date, technical requirements textarea. On submit navigates to newly created presales detail.

**Imported hooks:** `useCreatePresale`

### EngagementList
Full pipeline dashboard with KPI cards (Total, Active, Won, Pipeline Value), stage & type filter buttons, search input, and a sortable/filterable table. Includes `CreateEngagementModal` dialog.

**Columns:** Title, Customer, Type (badge), Stage (badge), Est. Value, Scheduled, SE/Owner, Created date, Actions (View, Advance →).

**Inline hook:** `useCreateEngagement` mutation with toast. Advance stage mutation.

### EngagementDetail (843 lines)
The richest page. Sections:

| Tab | Content |
|-----|---------|
| Overview | Status badges (type, stage, deadline urgency), title/header, stage timeline (visual dot connector), detail grid (type, stage, customer, value, scheduled, RFP deadline, created/updated), demo notes & competitor intel cards, quick actions |
| Assessment | `ScopeEffortSection` — editable form for customer requirements, technical constraints, recommended solution, notes |
| BOM | `BomSection` — table of saved BOM items with total |
| Quotes | `LinkedOpportunitySection` + `LinkedQuotesSection` — opportunity details with stage dot, quotes table with view action |

**Actions:** Edit (modal), Advance stage, Mark Lost (with reason prompt), Convert to Quote (auto-marks Won), navigate to Assessment, navigate to Solution Design.

**Inline components:** `StageTimeline`, `EditEngagementModal`, `ScopeEffortSection`, `BomSection`, `LinkedOpportunitySection`, `LinkedQuotesSection`

**Inline hooks:** `useEngagement`, `useEngagementAssessment`, `useEngagementBom`, `useLinkedQuotes`, `useLinkedOpportunity`, `useApproveEngagement`, `useUpdateEngagement`, `useSaveAssessment`, `advance` mutation, `markLost` mutation, `convertToQuote` mutation

### TechnicalAssessment (424 lines)
Structured form with 4 sections:

| Section | Content |
|---------|---------|
| Requirements & Constraints | Customer requirements + technical constraints textareas |
| Recommended Solution | Solution overview + additional notes textareas |
| Scoring Matrix | 5-dimension score selectors (1–5): Complexity, Risk, Effort, Strategic Fit, Competitive Strength. Shows average score, win probability, and recommendation (Pursue / Qualify further / Reconsider) |
| Competitive Analysis | Add/remove competitor entries (name, their strength, their weakness) displayed as a table |

Scores and competitors are serialized into the `notes` field as `__SCORES__{json}__END__` prefix.

**Actions:** Save Assessment (submit form), Back.

**Import from shared:** `api` (axios)

### SolutionDesign (536 lines)
Solution design document with sections:

| Section | Content |
|---------|---------|
| Solution Overview | High-level description textarea |
| Architecture Notes | Technical architecture textarea |
| Architecture Diagrams | Upload images/PDFs/SVGs → sent to `/api/files/upload`, displayed as thumbnails with remove |
| Implementation Plan | Phases/milestones textarea |
| Linked Knowledge Base Articles | Search articles via `/api/knowledge/articles/search`, link/unlink from dropdown |

**Import from shared:** `api` (axios), `customFetch` (for file upload)

### BOMBuilder (321 lines)
Catalog SKU search with debounced input (300ms) → dropdown results showing name, code, category, price, stock status. BOM table with qty/discount/notes per line. Runs totals (subtotal, discounts, total) in real-time. CSV export. Save to engagement when `:id` is present (delete-and-replace strategy).

**Import from shared:** `api` (axios)

### SEWorkload (186 lines)
KPI cards (Active Engagements, SEs Assigned, Avg Load/SE, Overloaded >4). Groups engagements by SE/owner ID. Batches user profile fetches to show display names. For each engineer: initials avatar, name, engagement count, utilization percentage bar, engagement table.

**Import from hooks:** none (inline `useQuery` calls)

### RFPTracker (205 lines)
RFP-specific view. KPI cards (Total RFPs, Overdue, Due This Week, Pipeline Value). Stage filter buttons. Table sorted by deadline urgency with colored urgency badges (Overdue, Due in N days). Create RFP modal. Advance stage action.

---

## Widgets

### Dashboard Insight Widgets (`src/widgets.ts`)

Registered via `registerModuleWidgets("presales", [...])` from shell's widget registry. All use `InsightRenderer`.

| Widget ID | Title | Question | Endpoints |
|-----------|-------|----------|-----------|
| `presales-demo-effectiveness` | Demo Effectiveness | "Are our demos converting to opportunities?" | demo-to-opportunity-rate, poc-success-rate, technical-win-rate, upcoming demos |
| `presales-pipeline-health` | Presales Pipeline | "Is our presales pipeline moving forward?" | stats, demo-pipeline, demo-activity-trend, pocs |
| `presales-team-capacity` | SE Team Capacity | "Can our SE team handle the current workload?" | se-workload, proposals/stats/sent, rfps |

### KPI Widgets (`src/widgets/index.ts`)

Registered via `registerWidgets(registry)`. Use `KpiRenderer` / `GaugeRenderer`.

| Widget ID | Title | Renderer |
|-----------|-------|----------|
| `presales.active-demos` | Active Demos | `ActiveDemosWidget` → `KpiRenderer` |
| `presales.poc-success` | POC Success Rate | `POCSuccessWidget` → `GaugeRenderer` |
| `presales.demo-conversion` | Demo-to-Opportunity Rate | `DemoConversionWidget` → `GaugeRenderer` |

---

## API Layer

### `src/api/index.ts`

Raw `customFetch` wrappers from `@workspace/api-client-react`. All endpoints under `/api/presales/`.

| Function | Method | Endpoint |
|----------|--------|----------|
| `fetchPresales(params?)` | GET | `/api/presales/engagements` |
| `fetchPresale(id)` | GET | `/api/presales/engagements/:id` |
| `createPresale(data)` | POST | `/api/presales/engagements` |
| `updatePresale(id, data)` | PATCH | `/api/presales/engagements/:id` |
| `deletePresale(id)` | DELETE | `/api/presales/engagements/:id` |
| `submitPresale(id)` | POST | `/api/presales/engagements/:id/submit` |
| `approvePresale(id)` | POST | `/api/presales/engagements/:id/approve` |
| `rejectPresale(id, reason)` | POST | `/api/presales/engagements/:id/reject` |
| `fetchBOM(presalesId)` | GET | `/api/presales/engagements/:presalesId/bom` |
| `addBOMItem(presalesId, data)` | POST | `/api/presales/engagements/:presalesId/bom` |
| `updateBOMItem(presalesId, itemId, data)` | PATCH | `/api/presales/engagements/:presalesId/bom/:itemId` |
| `deleteBOMItem(presalesId, itemId)` | DELETE | `/api/presales/engagements/:presalesId/bom/:itemId` |

### Additional endpoints used inline (via `api` or `customFetch`)

- `GET /api/presales/stats` — aggregate stats
- `GET /api/presales/stats/demo-to-opportunity-rate` — demo conversion
- `GET /api/presales/stats/poc-success-rate` — POC success
- `GET /api/presales/stats/technical-win-rate` — technical win rate
- `GET /api/presales/stats/active-demos` — active demo count
- `GET /api/presales/stats/demo-pipeline` — pipeline distribution
- `GET /api/presales/stats/demo-activity-trend` — activity trend points
- `GET /api/presales/se-workload` — SE workload data
- `GET /api/presales/proposals/stats/sent` — proposal count
- `GET /api/presales/demos/upcoming` — upcoming demos list
- `GET /api/presales/pocs` — active POCs
- `GET /api/presales/rfps` — RFP list
- `POST /api/presales/engagements/:id/advance` — advance stage
- `POST /api/presales/engagements/:id/lost` — mark as lost
- `POST /api/presales/engagements/:id/approve` — approve engagement
- `POST /api/presales/engagements/:id/convert-to-quote` — convert to quote
- `POST /api/presales/engagements/:id/assessment` — save assessment
- `POST /api/presales/engagements/:id/solution-design` — save solution design
- `GET /api/presales/engagements/:id/assessment` — get assessment
- `GET /api/presales/engagements/:id/solution-design` — get solution design
- `GET /api/presales/engagements/:id/bom` — get BOM
- `GET /api/presales/engagements/:id/linked-quotes` — linked quotes
- `GET /api/presales/engagements/:id/linked-opportunity` — linked opportunity
- `PATCH /api/presales/engagements/:id` — update engagement
- `POST /api/files/upload` — upload diagrams (SolutionDesign)
- `GET /api/catalog/skus` — search SKUs (BOMBuilder)
- `GET /api/knowledge/articles/search` — search KB articles (SolutionDesign)
- `GET /api/users` — batch fetch user profiles (SEWorkload)

---

## Hooks

All in `src/hooks/index.ts`. Re-exports from `@workspace/api-client-react`:

| Export | Source |
|--------|--------|
| `presalesKeys` | `@workspace/api-client-react` |
| `usePresalesEngagements` | `@workspace/api-client-react` |
| `usePresalesEngagement` | `@workspace/api-client-react` |
| `useCreatePresalesEngagement` | `@workspace/api-client-react` |
| `useUpdatePresalesEngagement` | `@workspace/api-client-react` |
| `usePresalesDemos` | `@workspace/api-client-react` |
| `usePresalesProposals` | `@workspace/api-client-react` |
| `usePresalesTechnicalRequirements` | `@workspace/api-client-react` |

### Module-specific hooks (with toast notifications)

| Hook | Returns | Description |
|------|---------|-------------|
| `usePresales(params?)` | `UseQueryResult` | Fetch presales list (alias) |
| `usePresale(id)` | `UseQueryResult<PresaleRecord>` | Fetch single presale by ID |
| `useCreatePresale()` | `UseMutationResult` | Create presale → toast + invalidate |
| `useUpdatePresale()` | `UseMutationResult` | Update presale → toast + invalidate |
| `useSubmitPresale()` | `UseMutationResult` | Submit for review → toast |
| `useApprovePresale()` | `UseMutationResult` | Approve presale → toast |
| `useBOM(presalesId)` | `UseQueryResult` | Fetch BOM for presales request |
| `useAddBOMItem(presalesId)` | `UseMutationResult` | Add BOM item → toast |
| `useDeleteBOMItem(presalesId)` | `UseMutationResult` | Delete BOM item → toast |

### Types

```typescript
interface PresaleRecord {
  id: string;
  title?: string;
  customerName?: string;
  status?: string;
  assignedTo?: string;
  expectedCloseDate?: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: unknown;
}
```

---

## Contexts / Providers

No module-specific React contexts. The module relies on:

| Context/Provider | Source | Used In |
|-----------------|--------|---------|
| `BrowserRouter` | react-router-dom | `main.tsx` |
| `AuthContext` (`useAuth`) | `@shared/contexts/AuthContext` | `PresalesDetail` (role check for approve) |
| i18n instance | `@shared/src/i18n` | `main.tsx` import |
| React Query internals | `@tanstack/react-query` | Throughout |

---

## State Management

- **Server state:** All data fetched via `@tanstack/react-query` with automatic caching, invalidation, and background refetching
- **UI state:** Local `useState` per component (form fields, active tabs, filter values, search queries, modals)
- **No Redux, Zustand, or other global state** in this module

---

## Styling

- **Global design tokens** from `@shared/styles/global.css` — `--op-*` CSS custom properties (spacing, colors, typography, shadows)
- **Component classes** from `@shared/styles/components.css` — `.op-page`, `.op-page-header`, `.op-page-title`, `.op-section-card` (with `__header`, `__body`, `__footer`), `.op-btn` (`--primary`, `--secondary`, `--ghost`, `--destructive`, `--sm`, `--xs`), `.op-badge` (`--blue`, `--yellow`, `--purple`, `--info`, `--orange`, `--success`, `--danger`, `--teal`, `--neutral`, `--gray`), `.op-tabs`, `.op-tab`, `.op-tab--active`, `.op-input`, `.op-select`, `.op-table`, `.op-skeleton`, `.op-spinner`, `.op-alert`, `.op-overlay`, `.op-breadcrumb`, `.op-detail-grid`, `.op-stats-grid`, `.op-stat-card`, `.op-search-wrap`, `.op-empty-state`, `.op-form-group`, `.op-form-row`, `.op-form-field`
- **`grid-2` / `grid-weighted`** classes from `@shared/styles/components.css` for responsive grids
- **`moduletabs`** layout class from shell module nav system
- **`op-page-subtitle`** custom class defined in shell
- **Inline styles** used extensively for dynamic spacing, colors, layout overrides

---

## Configuration

### Vite (`vite.config.ts`)

```typescript
resolve: {
  alias: {
    "@shared": path.resolve(__dirname, "../shared"),
    "@": path.resolve(__dirname, "./src"),
  },
  dedupe: ["react", "react-dom", "react-router-dom", "@tanstack/react-query", "i18next", "react-i18next"],
},
server: {
  proxy: {
    "/api": {
      target: "http://localhost:3000",   // gateway
      changeOrigin: true,
      cookieDomainRewrite: { "*": "" },
    },
  },
},
```

### TypeScript (`tsconfig.json`)

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "strict": true,
    "paths": {
      "@/*": ["./src/*"],
      "@shared/*": ["../shared/*"]
    }
  }
}
```

### Nginx (`nginx.conf`)

Single-page fallback: `try_files $uri $uri/ /index.html;`

---

## Local Development

```bash
# From frontend/presales
npm run dev       # Vite dev server on :5176, proxies /api → :3000
npm run build     # tsc && vite build
npm run preview   # Preview production build on :5176
```

---

## Dependencies

### Runtime

| Package | Version |
|---------|---------|
| `react` | ^18.3.1 |
| `react-dom` | ^18.3.1 |
| `react-router-dom` | ^6.27.0 |
| `@tanstack/react-query` | catalog |
| `react-i18next` | catalog |
| `@workspace/api-client-react` | workspace:* |
| `lucide-react` | catalog |
| `axios` | catalog |
| `sonner` | catalog |
| `date-fns` | catalog |

### Dev

| Package | Version |
|---------|---------|
| `typescript` | ^5.6.3 |
| `vite` | ^5.4.10 |
| `@vitejs/plugin-react` | ^4.3.3 |
| `@types/react` | ^18.3.12 |
| `@types/react-dom` | ^18.3.1 |

---

## Module Sub-Navigation

Registered in `App.tsx` via `useRegisterModuleNav`:

| Label | Route |
|-------|-------|
| Dashboard | `/presales` |
| Engagements | `/presales/engagements` |
| BOM Builder | `/presales/bom-builder` |
| SE Workload | `/presales/se-workload` |
| RFP Tracker | `/presales/rfp-tracker` |
