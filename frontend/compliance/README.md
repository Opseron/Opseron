# `@Opseron/frontend-compliance` — Compliance Microfrontend

## Purpose

The Compliance microfrontend provides GDPR/regulatory compliance tooling within Opseron. It manages **DSAR (Data Subject Access Requests)**, **Erasure Requests** (Right to Erasure / GDPR Art. 17), **Consent Records**, **Risk Assessments**, **Compliance Checklists**, and an **Audit Log**. It also registers dashboard widgets for compliance posture and audit readiness insights.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | React 18 (JSX, StrictMode) |
| Language | TypeScript (strict mode) |
| Routing | react-router-dom v6 (lazy-loaded routes) |
| Data Fetching | @tanstack/react-query (queries + mutations) |
| API Client | `@workspace/api-client-react` (generated OpenAPI hooks) + `@shared/lib/apiClient` (axios) |
| i18n | `react-i18next` (via `@shared/src/i18n`) |
| UI Kit | Shared `--op-*` design tokens, `global.css`, `components.css`, `utilities.css` |
| Components | `DataTable` from `@shared/components/data/DataTable` |
| Widgets | `InsightRenderer`, `KpiRenderer` from shared dashboard framework |
| Build | Vite + `@vitejs/plugin-react` |
| Lint | TypeScript `strict: true` |
| Test | None (covered by shell integration tests) |

---

## Architecture

```
Browser → Shell (host) → Module Federation or iframe
                             ↓
                    compliance microfrontend
                             ↓
                     BrowserRouter (self-contained)
                             ↓
                    QueryClientProvider (TanStack)
                             ↓
                  React.Suspense + lazy routes
                             ↓
                     Pages → DataTable | custom tables
                             ↓
                  @workspace/api-client-react (generated hooks)
                  @shared/lib/apiClient (axios fallback)
```

- The module is self-routed (owns its `/compliance/*` paths).
- Registers sub-navigation via `useRegisterModuleNav` bridge hook.
- Two widget registration paths: **shell insight widgets** (`widgets.ts` via `registerModuleWidgets`) and **legacy KPI widgets** (`widgets/index.ts` via `registerWidgets`).

---

## Folder Tree

```
frontend/compliance/
├── index.html                      # Vite entry HTML
├── nginx.conf                      # Docker nginx SPA fallback
├── package.json                    # Dependencies & scripts
├── tsconfig.json                   # TypeScript config
├── tsconfig.node.json              # TS config for Vite
├── vite.config.ts                  # Vite config (aliases, proxy, dedupe)
├── dist/                           # Built assets (ignored)
├── node_modules/                   # Dependencies (ignored)
└── src/
    ├── main.tsx                    # App bootstrap (BrowserRouter, i18n, styles)
    ├── App.tsx                     # Root: QueryClientProvider, routes, nav registration
    ├── index.css                   # Module-specific utility classes + stat colors
    ├── widgets.ts                  # Shell insight widget registrations (Compliance Posture, Audit Readiness)
    ├── pages/
    │   ├── AuditLog.tsx            # Immutable audit log with filter/pagination/export
    │   ├── ChecklistsList.tsx      # Compliance checklists CRUD
    │   ├── ConsentRecordsList.tsx   # Consent records CRUD
    │   ├── DsarDetail.tsx          # DSAR detail with service response progress
    │   ├── DsarRequestsList.tsx    # DSAR list + create form
    │   ├── ErasureDetail.tsx       # Erasure detail with per-service status + auto-poll
    │   ├── ErasureRequestsList.tsx  # Erasure list with expandable service responses
    │   ├── RiskAssessmentDetail.tsx # Risk detail with Risk Matrix + edit form
    │   └── RiskAssessmentsList.tsx  # Risk assessments list + create + complete action
    └── widgets/                    # Legacy KPI widget components
        ├── index.ts                # KPI widget registration (Open DSARs, Overdue Risk, Audit Events)
        ├── AuditEventsWidget.tsx
        ├── OpenDSARsWidget.tsx
        └── OverdueRiskWidget.tsx
```

---

## Routes & Pages

All routes are lazy-loaded via `React.lazy()` inside `React.Suspense`.

| Route | Component | Description |
|---|---|---|
| `/compliance` | — | Redirects to `/compliance/dsar-requests` |
| `/compliance/dsar-requests` | `DsarRequestsList` | List DSARs + create form (access/portability) |
| `/compliance/dsar-requests/:id` | `DsarDetail` | DSAR detail, service response progress, download export |
| `/compliance/erasure-requests` | `ErasureRequestsList` | List erasures with expandable per-service rows + create form with confirmation checkbox |
| `/compliance/erasure-requests/:id` | `ErasureDetail` | Erasure detail, per-service status cards, auto-polling (5s) |
| `/compliance/consent-records` | `ConsentRecordsList` | List consent records + create form |
| `/compliance/risk-assessments` | `RiskAssessmentsList` | List risk assessments with stats cards + create form + complete action |
| `/compliance/risk-assessments/:id` | `RiskAssessmentDetail` | Risk detail with Risk Matrix, edit form, mutation |
| `/compliance/checklists` | `ChecklistsList` | List compliance checklists + create form (one item per line) |
| `/compliance/audit-log` | `AuditLog` | Audit log table with filters (action, actor, date range, outcome) + pagination + CSV export |

---

## Components

### Page-Level Components (default exports)

#### `DsarRequestsList` (`pages/DsarRequestsList.tsx`)
- **State**: `showForm`, `form` (subjectIdentifier, requestType), `errors`
- **Data**: `useListDsarRequests()` (generated hook)
- **Mutations**: `useCreateDsarRequest()`
- **Sub-components**: `StatusBadge` — renders `op-badge` with status color mapping

#### `DsarDetail` (`pages/DsarDetail.tsx`)
- **Data**: `useQuery` — fetches DSAR request + service responses
- **Functions**: `handleDownload()` — downloads export blob
- **Sub-components**: `ServiceStatusIcon` — colored status text (responded/timed_out/pending)
- **Types**: `DsarServiceResponse`, `DsarRequestDetail`

#### `ErasureRequestsList` (`pages/ErasureRequestsList.tsx`)
- **State**: `showForm`, `form`, `errors`, `confirmed`, `confirmError`
- **Data**: `useQuery` — fetches erasure requests
- **Mutations**: `useCreateErasureRequest()`
- **Sub-components**: `StatusBadge`, `ServiceStatusBadge`, `ExpandableRow`
- **`ExpandableRow`** props: `{ request: ErasureRequest }` — expandable table row that lazy-fetches service responses

#### `ErasureDetail` (`pages/ErasureDetail.tsx`)
- **Data**: `useQuery` — fetches erasure request + service responses (with `refetchInterval: 5000`)
- **Sub-components**: `ServiceStatusIndicator` — colored card showing service status
- **`ServiceStatusIndicator`** props: `{ response: ErasureServiceResponse }`

#### `ConsentRecordsList` (`pages/ConsentRecordsList.tsx`)
- **State**: `showForm`, `form` (userId, purpose, consentGiven)
- **Data**: `useListConsentRecords()` (generated hook)
- **Mutations**: `useCreateConsentRecord()`
- **Table**: `DataTable<ConsentRecord>` with `Column<ConsentRecord>[]`

#### `ChecklistsList` (`pages/ChecklistsList.tsx`)
- **State**: `showForm`, `form` (title, itemDescriptions)
- **Data**: `useListComplianceChecklists()` (generated hook)
- **Mutations**: `useCreateComplianceChecklist()`
- **Table**: `DataTable<ComplianceChecklist>` with `Column<ComplianceChecklist>[]`

#### `RiskAssessmentsList` (`pages/RiskAssessmentsList.tsx`)
- **State**: `showForm`, `form` (title, category, likelihood, impact, mitigationPlan, owner)
- **Data**: `useListRiskAssessments()` (generated hook)
- **Mutations**: `useCreateRiskAssessment()`, `useUpdateRiskAssessment()`
- **Sub-components**: `RiskLevelBadge` props `{ riskLevel?: string; score?: number }`
- **Table**: `DataTable<RiskAssessment>` with actions column for completing assessments

#### `RiskAssessmentDetail` (`pages/RiskAssessmentDetail.tsx`)
- **State**: `editForm`, `formErrors`
- **Data**: `useQuery` — fetches single risk assessment
- **Mutations**: `useMutation` — PUT update with cache invalidation
- **Sub-components**: `RiskMatrix` props `{ likelihood: number; impact: number }` — 5x5 heatmap grid

#### `AuditLog` (`pages/AuditLog.tsx`)
- **State**: `filters`, `appliedFilters` (actionType, actorId, dateFrom, dateTo, outcome, page)
- **Data**: `useQuery` keyed on `appliedFilters`
- **Functions**: `applyFilters()`, `clearFilters()`, `handlePageChange()`, `handleExport()`
- **Sub-components**: `OutcomeBadge` props `{ outcome: string }`
- **Pagination**: Manual prev/next, 50 per page

### Widget Components

#### `OpenDSARsWidget` (`widgets/OpenDSARsWidget.tsx`)
- **Props**: `{ data: unknown; isLoading: boolean; error: Error | null }`
- Renders `KpiRenderer` with label "Open DSARs"

#### `OverdueRiskWidget` (`widgets/OverdueRiskWidget.tsx`)
- **Props**: `{ data: unknown; isLoading: boolean; error: Error | null }`
- Renders `KpiRenderer` with label "Overdue Risk Assessments"

#### `AuditEventsWidget` (`widgets/AuditEventsWidget.tsx`)
- **Props**: `{ data: unknown; isLoading: boolean; error: Error | null }`
- Renders `KpiRenderer` with label "Audit Events This Month"

---

## Contexts & Providers

| Provider | Location | Purpose |
|---|---|---|
| `BrowserRouter` | `main.tsx` | Client-side routing |
| `QueryClientProvider` | `App.tsx` | TanStack React Query (staleTime: 30s, retry: 1) |
| `React.StrictMode` | `main.tsx` | Dev warnings |
| `React.Suspense` | `App.tsx` | Lazy-load fallback spinner |

No custom context providers exist in this module. The shared `ThemeContext`, `WorkspacePersistenceContext`, `AIInteractionContext`, etc. are provided by the shell host.

---

## Hooks

### Custom (in-page, not extracted)

| Hook / Pattern | File | Purpose |
|---|---|---|
| `useRegisterModuleNav("compliance", ...)` | `App.tsx` | Registers tab navigation in the shell |
| `useState` | Multiple | Local form state, filter state, expand/collapse |
| `useQuery` / `useMutation` | All pages | Data fetching & mutations |
| Generated hooks: `useListDsarRequests`, `useCreateDsarRequest`, `useCreateErasureRequest`, `useListConsentRecords`, `useCreateConsentRecord`, `useListRiskAssessments`, `useCreateRiskAssessment`, `useUpdateRiskAssessment`, `useListComplianceChecklists`, `useCreateComplianceChecklist` | Various | Type-safe OpenAPI client hooks from `@workspace/api-client-react` |

### Shared hooks consumed

| Hook | Source |
|---|---|
| `useRegisterModuleNav` | `@shared/hooks/useRegisterModuleNav` |
| `useQueryClient` | `@tanstack/react-query` |
| `useTranslation` | `react-i18next` |
| `useNavigate`, `useParams` | `react-router-dom` |

---

## State Management

All state is **local** (React state + TanStack Query cache):

| Concern | Mechanism |
|---|---|
| Server data | TanStack React Query cache with staleTime 30s |
| Form state | `useState` per page (not lifted) |
| Filter state | `useState` with applied/submit pattern (AuditLog) |
| Mutation cache invalidation | `qc.invalidateQueries` / `qc.setQueryData` on success |
| No redux, zustand, or global state | |

---

## Styling

| Source | Details |
|---|---|
| **Design Tokens** | `--op-*` variables from `shared/styles/global.css` |
| **Shared CSS** | `global.css`, `components.css`, `utilities.css` imported in `main.tsx` |
| **Module CSS** | `src/index.css` — utility classes (`.op-flex-row`, `.op-gap-*`, `.op-mt-*`, `.op-text-*`, `.op-w-full`, etc.) + stat color variants (`.op-stat-value--success`, `--warning`, `--danger`) |
| **Component CSS** | `op-btn`, `op-badge`, `op-page`, `op-page-header`, `op-section-card`, `op-form-group`, `op-input`, `op-select`, `op-table`, `op-alert`, `op-spinner`, `op-stats-grid`, `op-stat-card`, `op-card`, `op-form-actions`, `op-pagination`, `op-table-wrapper`, `op-textarea` |
| **Inline styles** | Used sparingly for dynamic/flex layouts (gaps, wraps, colors) |
| **No CSS modules or styled-components** | |

---

## Configuration

### Vite Config (`vite.config.ts`)

```ts
resolve: {
  dedupe: ["react", "react-dom", "react-router-dom", "@tanstack/react-query", "i18next", "react-i18next"],
  alias: {
    "@shared": path.resolve(__dirname, "../shared"),
    "@": path.resolve(__dirname, "./src"),
  },
},
server: {
  proxy: {
    "/api": { target: "http://localhost:3000", changeOrigin: true, cookieDomainRewrite: { "*": "" } },
  },
},
```

### TypeScript Paths (`tsconfig.json`)

```json
{
  "paths": {
    "@/*": ["./src/*"],
    "@shared/*": ["../shared/*"],
    "@workspace/api-client-react": ["../../lib/api-client-react/src/index.ts"],
    "react": ["./node_modules/@types/react"],
    "react-dom": ["./node_modules/@types/react-dom"]
  }
}
```

### Nginx (`nginx.conf`)

Standard SPA fallback — all routes served `index.html`.

---

## Local Dev

```bash
# Start dev server (port 5188)
npm run dev

# Type-check + build
npm run build

# Preview production build
npm run preview
```

- API proxy: `http://localhost:3000` (backend gateway)
- Dev URL: `http://localhost:5188`
- Hot-reload enabled via Vite

---

## Dependencies

### Runtime

| Package | Version (via catalog) | Purpose |
|---|---|---|
| `react` | catalog:* | UI framework |
| `react-dom` | catalog:* | DOM rendering |
| `react-router-dom` | ^6.27.0 | Client-side routing |
| `@tanstack/react-query` | catalog:* | Server state management |
| `react-i18next` | catalog:* | Internationalization |
| `axios` | catalog:* | HTTP client (fallback API calls) |
| `date-fns` | catalog:* | Date formatting |
| `lucide-react` | catalog:* | Icons |
| `sonner` | catalog:* | Toast notifications |
| `@workspace/api-client-react` | workspace:* | Generated typed API hooks |

### Dev

| Package | Version | Purpose |
|---|---|---|
| `typescript` | ^5.6.3 | Type checking |
| `vite` | catalog:* | Bundler + dev server |
| `@vitejs/plugin-react` | catalog:* | Vite React plugin |
| `@types/react` | catalog:* | React types |
| `@types/react-dom` | catalog:* | ReactDOM types |

---

## Widget Registration

Two parallel widget registration systems exist:

### 1. Shell Insight Widgets (`src/widgets.ts`)

Registered via `registerModuleWidgets("compliance", [...])` from the shell's `widgetRegistry`. Uses `InsightRenderer` to render rich insight cards with metrics, drivers, items, and actions.

| Widget ID | Title | Endpoints |
|---|---|---|
| `compliance-posture-health` | Compliance Posture | `/stats/score`, `/findings`, `/controls/overdue`, `/stats/risk-exposure` |
| `compliance-audit-readiness` | Audit Readiness | `/audits/upcoming`, `/controls/by-status` |

### 2. Legacy KPI Widgets (`src/widgets/index.ts`)

Registered via `registry.register(...)` from the shell's `WidgetRegistryLike` interface. Uses `KpiRenderer`.

| Widget ID | Title | Endpoint |
|---|---|---|
| `compliance.open-dsars` | Open DSARs | `/api/compliance/dsar?status=open` |
| `compliance.overdue-risk` | Overdue Risk Assessments | `/api/compliance/risk-assessments?overdue=true` |
| `compliance.audit-events` | Audit Events This Month | `/api/compliance/audit-log` |

---

## API Endpoints Consumed

| Method | Path | Used By |
|---|---|---|
| GET | `/api/compliance/dsar-requests` | DsarRequestsList |
| POST | `/api/compliance/dsar-requests` | DsarRequestsList (create) |
| GET | `/api/compliance/dsar-requests/:id` | DsarDetail |
| GET | `/api/compliance/dsar-requests/:id/service-responses` | DsarDetail |
| GET | `/api/compliance/dsar-requests/:id/download` | DsarDetail (export) |
| GET | `/api/compliance/erasure-requests` | ErasureRequestsList |
| POST | `/api/compliance/erasure-requests` | ErasureRequestsList (create) |
| GET | `/api/compliance/erasure-requests/:id` | ErasureDetail |
| GET | `/api/compliance/erasure-requests/:id/service-responses` | ErasureDetail, ErasureRequestsList |
| GET | `/api/compliance/consent-records` | ConsentRecordsList |
| POST | `/api/compliance/consent-records` | ConsentRecordsList (create) |
| GET | `/api/compliance/risk-assessments` | RiskAssessmentsList |
| POST | `/api/compliance/risk-assessments` | RiskAssessmentsList (create) |
| GET | `/api/compliance/risk-assessments/:id` | RiskAssessmentDetail |
| PUT | `/api/compliance/risk-assessments/:id` | RiskAssessmentDetail (update) |
| GET | `/api/compliance/checklists` | ChecklistsList |
| POST | `/api/compliance/checklists` | ChecklistsList (create) |
| GET | `/api/compliance/audit-log` | AuditLog |
| GET | `/api/compliance/audit-log/export` | AuditLog (CSV export) |
| GET | `/api/compliance/stats/score` | widgets.ts (posture) |
| GET | `/api/compliance/findings` | widgets.ts (posture) |
| GET | `/api/compliance/controls/overdue` | widgets.ts (posture) |
| GET | `/api/compliance/stats/risk-exposure` | widgets.ts (posture) |
| GET | `/api/compliance/audits/upcoming` | widgets.ts (audit readiness) |
| GET | `/api/compliance/controls/by-status` | widgets.ts (audit readiness) |

---

## i18n Keys

All translatable strings use `t("compliance.*")` or `t("common.*")` or `t("actions.*")` namespaces. No hardcoded user-facing strings (except placeholder/default values in `t()` fallback).

| Prefix | Scope |
|---|---|
| `compliance.dsar*` | DSAR pages |
| `compliance.erasure*` | Erasure pages |
| `compliance.consent*` | Consent records |
| `compliance.risk*` | Risk assessments |
| `compliance.checklist*` | Checklists |
| `compliance.audit*` | Audit log |
| `compliance.fields.*` | Field labels |
| `compliance.validation.*` | Validation errors |
| `common.*` | Shared labels (status, from, to, etc.) |
| `actions.*` | Button labels |
| `status.*` | Status labels |
| `table.*` | Table labels |

---

## Scripts

```bash
npm run dev      # Vite dev server on :5188
npm run build    # tsc && vite build
npm run preview  # Vite preview on :5188
```
