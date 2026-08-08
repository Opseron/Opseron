# @Opseron/frontend-vendors

Vendors microfrontend for the Opseron all-in-one business platform. Manages supplier relationships, contracts, RFQs, purchase orders, evaluations, and vendor self-service portal.

---

## Purpose

This module provides a complete vendor management system covering the full procurement lifecycle:

- **Vendor Directory** — search, filter, create, and manage technology vendors and partners
- **RFQ Management** — create requests for quotation, send to vendors, compare quotes side-by-side
- **Vendor Evaluation** — score vendors on quality, delivery, pricing, and communication with radar charts and 12-month trend lines
- **Vendor Portal** — self-service view for vendors to see their POs, invoices, and RFQs
- **Dashboard Widgets** — KPI cards and insight panels for the shell dashboard (active count, expiring contracts, on-time delivery, quality score, performance health, contract risk)

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18.3 |
| Language | TypeScript 5.6 (strict mode) |
| Build | Vite 5.4 + @vitejs/plugin-react |
| Routing | react-router-dom v6.27 (nested routes, lazy loading) |
| Server State | @tanstack/react-query v5 |
| HTTP Client | axios (via `@workspace/api-client-react` + `@shared/lib/apiClient`) |
| i18n | react-i18next (shared i18n config from `@shared/src/i18n`) |
| Charts | recharts 2.15 (RadarChart, LineChart) |
| Dates | date-fns |
| Icons | lucide-react |
| Toasts | sonner |
| Styles | Opseron design system tokens (`op-*` utility classes) |
| Auth Fetch | `@shared/lib/authFetch` (widget data fetching) |
| Module Nav | `@shared/hooks/useRegisterModuleNav` + `@shared/lib/moduleNavBridge` |

---

## Architecture

```
index.html            → SPA entry (SEO meta, JSON-LD schema)
nginx.conf            → Docker nginx config (SPA fallback)
vite.config.ts        → Vite config (proxy, aliases, dedupe)
tsconfig.json         → TS strict, path aliases @/ and @shared/
src/
├── main.tsx          → Entry: BrowserRouter, i18n, global CSS
├── App.tsx           → QueryClientProvider, Routes, keyboard shortcuts, module nav
├── index.css         → (empty — global styles from @shared)
├── api/index.ts      → Raw API functions (customFetch-based)
├── hooks/index.ts    → Re-exported TanStack Query hooks + module-specific wrappers
├── widgets.ts        → Insight widgets (registry-based, decision-engine style)
├── pages/
│   ├── VendorsList.tsx        → Vendor directory with search, create modal
│   ├── VendorDetail.tsx       → Detail shell with nested tab outlet
│   ├── RFQManagement.tsx      → RFQ list, detail, quote comparison
│   ├── VendorEvaluation.tsx   → Cross-vendor evaluation dashboard
│   ├── EvaluationForm.tsx     → Evaluation submission form (within vendor detail)
│   ├── VendorPortal.tsx       → Self-service portal (POs, invoices, RFQs)
│   └── vendor-tabs/
│       ├── VendorOverview.tsx  → Vendor info fields + quick actions
│       ├── VendorRFQs.tsx      → RFQ history for a vendor
│       ├── VendorPOs.tsx       → Purchase order history
│       ├── VendorEvaluations.tsx → Evaluation history table
│       ├── VendorContacts.tsx  → Contact list with avatars
│       └── VendorActivity.tsx  → Activity timeline
└── widgets/
    ├── index.ts              → Widget registration for shell dashboard
    ├── ActiveVendorsWidget.tsx    → KPI: active vendor count
    ├── ExpiringContractsWidget.tsx → KPI: contracts expiring in 30d
    ├── OnTimeDeliveryWidget.tsx   → Gauge: on-time delivery rate
    └── VendorScoreWidget.tsx      → Gauge: average quality score
```

---

## Routes & Pages

All routes are wrapped in `React.lazy` for code-splitting.

| Path | Component | Description |
|------|-----------|-------------|
| `/vendors` | — | Redirects to `/vendors/list` |
| `/vendors/list` | `VendorsList` | Vendor directory with stats KPIs, sortable table, search, create modal |
| `/vendors/list/:id` | `VendorDetail` (shell) | Detail layout with breadcrumbs, status badge, tab navigation, action buttons |
| `/vendors/list/:id/overview` | `VendorOverview` | Vendor details fields table + quick actions card |
| `/vendors/list/:id/rfqs` | `VendorRFQs` | RFQ history table |
| `/vendors/list/:id/pos` | `VendorPOs` | Purchase order history table |
| `/vendors/list/:id/evaluations` | `VendorEvaluations` | Evaluation history table |
| `/vendors/list/:id/contacts` | `VendorContacts` | Contact list with avatar circles |
| `/vendors/list/:id/activity` | `VendorActivity` | Activity timeline |
| `/vendors/list/:id/evaluate` | `EvaluationForm` | Evaluation submission form with score buttons |
| `/vendors/rfq` | `RFQManagement` | Full RFQ management (list + detail + quote comparison + create) |
| `/vendors/evaluations` | `VendorEvaluation` | Cross-vendor evaluation dashboard (form + radar + trend chart + history) |
| `/vendors/portal` | `VendorPortal` | Vendor self-service portal (POs / Invoices / RFQs tabs) |
| `/vendors/:id` | — | Legacy redirect to `/vendors/list/:id` |

---

## Components

### Shared (from `@shared/`)

| Component | Props | Notes |
|-----------|-------|-------|
| `ListPageLayout` | `title`, `subtitle`, `icon`, `onCreateNew`, `createButtonLabel`, `searchValue`, `onSearchChange`, `searchPlaceholder`, `isLoading`, `showEmptyState`, `emptyState`, `children` | Wraps list pages with consistent header, search bar, create button, empty state |
| `RecordDetailShell` | `breadcrumbs`, `title`, `subtitle`, `status`, `tabs`, `actions`, `children` | Wraps detail pages with breadcrumbs, tabs, status badge, action buttons |
| `FormField` | `label`, `required`, `children` | Label wrapper for form inputs |
| `EmptyState` | `title`, `description`, `action` | Empty state with optional action button |
| `KeyboardShortcutsPanel` | `open`, `onClose`, `moduleName`, `shortcuts` | Keyboard shortcut cheat sheet |
| `KpiRenderer` | `data`, `isLoading`, `error` | KPI card renderer for dashboard widgets |
| `GaugeRenderer` | `data`, `isLoading`, `error` | Gauge chart renderer for dashboard widgets |
| `InsightRenderer` | `data`, `isLoading`, `error` | Insight panel renderer for decision-engine widgets |

### Internal Helper Components

| Component | File | Props | Description |
|-----------|------|-------|-------------|
| `VendorIcon` | `VendorsList.tsx` | `size?: number`, `color?: string` | SVG diamond icon for vendor avatars |
| `StatusBadge` | `RFQManagement.tsx` | `status: string` | Colored badge with dot indicator |
| `StatusBadge` | `VendorPortal.tsx` | `status: string`, `styleMap: Record<string, {badge, dot}>` | Parametric status badge for POs/invoices/RFQs |
| `ScoreInput` | `VendorEvaluation.tsx` | `label: string`, `value: number`, `onChange: (v: number) => void` | 1-5 circular score selector |
| `ScoreInput` | `EvaluationForm.tsx` | `label: string`, `value: number`, `onChange: (v: number) => void` | Same component duplicated in vendor detail form |
| `RFQComparison` | `RFQManagement.tsx` | `rfq: RFQ`, `vendorOptions: {id, name}[]` | Quote comparison table |

---

## Contexts & Providers

| Provider | Location | Purpose |
|----------|----------|---------|
| `QueryClientProvider` | `App.tsx` | TanStack Query with `staleTime: 30_000`, `retry: 1` |
| `BrowserRouter` | `main.tsx` | Client-side routing |
| `React.StrictMode` | `main.tsx` | Development strict mode |

The module also calls `useRegisterModuleNav("vendors", VENDORS_SUBNAV, "tabs")` to register the "tabs" sub-navigation in the shell's module nav bridge, and `useKeyboardShortcutsPanel()` for the `?` shortcut sheet.

---

## Hooks

### Re-exported from `@workspace/api-client-react`

Available via `src/hooks/index.ts`:

| Hook | Returns |
|------|---------|
| `useVendors(params?)` | `UseQueryResult` — vendor list |
| `useVendor(id)` | `UseQueryResult` — single vendor |
| `useCreateVendor()` | `UseMutationResult` |
| `useUpdateVendor()` | `UseMutationResult` |
| `useDeleteVendor()` | `UseMutationResult` |
| `useVendorProducts(vendorId)` | `UseQueryResult` |
| `useAddVendorProduct(vendorId)` | `UseMutationResult` |
| `useUpdateVendorProduct(vendorId, productId)` | `UseMutationResult` |
| `useDeleteVendorProduct(vendorId, productId)` | `UseMutationResult` |
| `useVendorContacts(vendorId)` | `UseQueryResult` |
| `useAddVendorContact(vendorId)` | `UseMutationResult` |
| `useVendorRfqs(vendorId)` | `UseQueryResult` |
| `useVendorPurchaseOrders(vendorId)` | `UseQueryResult` |
| `useVendorEvaluationHistory(vendorId)` | `UseQueryResult` |
| `useVendorActivity(vendorId)` | `UseQueryResult` |
| `useSearchVendorProducts(q)` | `UseQueryResult` |

### Module-Specific Hooks (in `src/hooks/index.ts`)

| Hook | Returns | Description |
|------|---------|-------------|
| `useAddVendorProduct_withToast(vendorId)` | `UseMutationResult` | Wraps `customFetch` POST with cache invalidation + sonner toast |
| `useSearchProducts(q)` | `UseQueryResult` | Debounced product search (disabled when `q.length <= 1`) |

### TanStack Query Hooks Used Directly in Pages

Pages use inline `useQuery`/`useMutation` calls (via `@shared/lib/apiClient`) for:

- `["vendors-list"]` → vendor options dropdown
- `["rfqs"]` → RFQ list
- `["rfq", id]` → single RFQ detail
- `["vendor-evaluations", id]` → evaluations by vendor
- `["vendor-scorecard", id]` → scorecard trend data
- `["portal-pos", vendorId]` → portal purchase orders
- `["portal-invoices", vendorId]` → portal invoices
- `["portal-rfqs", vendorId]` → portal RFQs
- `["vendor-rfqs", id]` → vendor-tab RFQs
- `["vendor-purchase-orders", id]` → vendor-tab POs
- `["vendor-activity", id]` → vendor activity timeline

---

## API Layer

### `src/api/index.ts`

Uses `customFetch` from `@workspace/api-client-react` (the workspace's typed fetch wrapper). Endpoints:

| Function | Method | Endpoint |
|----------|--------|----------|
| `fetchVendors(params?)` | GET | `/api/vendors` |
| `fetchVendor(id)` | GET | `/api/vendors/:id` |
| `createVendor(data)` | POST | `/api/vendors` |
| `updateVendor(id, data)` | PATCH | `/api/vendors/:id` |
| `deleteVendor(id)` | DELETE | `/api/vendors/:id` |
| `fetchVendorProducts(vendorId)` | GET | `/api/vendors/:vendorId/products` |
| `addVendorProduct(vendorId, data)` | POST | `/api/vendors/:vendorId/products` |
| `updateVendorProduct(vendorId, productId, data)` | PATCH | `/api/vendors/:vendorId/products/:productId` |
| `deleteVendorProduct(vendorId, productId)` | DELETE | `/api/vendors/:vendorId/products/:productId` |
| `fetchVendorContacts(vendorId)` | GET | `/api/vendors/:vendorId/contacts` |
| `addVendorContact(vendorId, data)` | POST | `/api/vendors/:vendorId/contacts` |
| `searchProducts(q)` | GET | `/api/vendors/products/search?q=...` |

### `@shared/lib/apiClient` (used directly in pages)

Pages that need procurement, finance, or cross-module data use the shared `api` client directly (axios-based). Endpoints consumed:

| Endpoint | Used By |
|----------|---------|
| `/api/procurement/vendors` | RFQManagement (vendor dropdown) |
| `/api/procurement/rfq` | RFQManagement, VendorPortal |
| `/api/procurement/rfq/:id/send` | RFQManagement |
| `/api/procurement/purchase-orders` | VendorPOs, VendorPortal |
| `/api/procurement/vendors/:id/evaluations` | VendorEvaluation, EvaluationForm |
| `/api/procurement/vendors/:id/evaluations/scorecard` | VendorEvaluation |
| `/api/finance/vendor-invoices` | VendorPortal |
| `/api/vendors/:id/evaluations` | VendorEvaluations (tab) |
| `/api/vendors/:id/activity` | VendorActivity |

### Widget API Endpoints (via `widgetFetch`)

| Endpoint | Widget |
|----------|--------|
| `/api/vendors/stats/active` | ActiveVendorsWidget |
| `/api/vendors/stats/contracts-expiring` | ExpiringContractsWidget |
| `/api/vendors/stats/on-time-delivery` | OnTimeDeliveryWidget |
| `/api/vendors/stats/quality-score` | VendorScoreWidget |

### Insight Widget Endpoints (via `api.get`)

| Endpoint | Widget |
|----------|--------|
| `/api/vendors` (limit:200) | vendors-performance-health |
| `/api/vendors/performance` | vendors-performance-health |
| `/api/vendors/contracts/expiring-soon` (limit:5) | vendors-contract-risk |

---

## State Management

The microfrontend has no global state store (no Redux, Zustand, etc.). All state is managed via:

- **TanStack Query** — server cache for all API data with `staleTime: 30_000` (queries) and automatic invalidation on mutations
- **React `useState`** — local UI state (search text, form values, modals, selected RFQ, active portal tab)
- **React Router** — URL-driven state (vendor `:id`, active sub-tab via path)
- **Module Nav Bridge** — shell-level navigation state via `useRegisterModuleNav`
- **Keyboard Shortcuts Panel** — shell-level shared panel state via `useKeyboardShortcutsPanel`

---

## Styling

- **Utility-first**: all styles use the Opseron design system classes (`op-*` tokens/classes from `@shared/styles/global.css`, `components.css`, `utilities.css`)
- **No CSS modules or styled-components**: inline styles used for dynamic values (colors, widths, conditional display)
- **Chart colors**: chart elements use CSS variable tokens (`var(--op-accent)`, `var(--op-success)`, `var(--op-warning)`, `var(--op-chart-1)`, `var(--op-chart-6)`)
- **Typography/Spacing**: design system space tokens (`var(--op-space-*)`) and text size tokens (`var(--op-text-*)`)
- **Consistent page layout**: `op-page` > `op-page-header` > content sections (cards, grids, tables)

---

## Configuration

### Vite Config (`vite.config.ts`)

- **Plugins**: `@vitejs/plugin-react`
- **Aliases**: `@shared` → `../shared`, `@` → `./src`
- **Dedupe**: react, react-dom, react-router-dom, @tanstack/react-query, i18next, react-i18next
- **Dev proxy**: `/api` → `http://localhost:3000` (gateway), with cookie domain rewrite

### TypeScript (`tsconfig.json`)

- Target: ES2020, JSX: react-jsx
- Strict mode enabled
- Path aliases matching Vite aliases
- References `tsconfig.node.json` for Vite config

### Nginx (`nginx.conf`)

- Serves static SPA with `try_files $uri $uri/ /index.html` fallback
- Listens on port 80, root at `/usr/share/nginx/html`

---

## Local Development

```bash
# Install dependencies (from workspace root)
pnpm install

# Start dev server (port 5177)
pnpm --filter @Opseron/frontend-vendors dev

# Build for production
pnpm --filter @Opseron/frontend-vendors build

# Preview production build
pnpm --filter @Opseron/frontend-vendors preview
```

The dev server proxies `/api` requests to `http://localhost:3000` (API gateway).

---

## Dependencies

### Runtime

| Package | Catalog/Version | Usage |
|---------|----------------|-------|
| `react` | ^18.3.1 | UI framework |
| `react-dom` | ^18.3.1 | DOM rendering |
| `react-router-dom` | ^6.27.0 | Client-side routing |
| `@tanstack/react-query` | catalog:* | Server state management |
| `axios` | catalog:* | HTTP client (shared) |
| `@workspace/api-client-react` | workspace:* | Typed API client + query hooks |
| `react-i18next` | catalog:* | Internationalization |
| `date-fns` | catalog:* | Date formatting |
| `lucide-react` | catalog:* | Icons |
| `recharts` | ^2.15.4 | Charts (radar, line) |
| `sonner` | catalog:* | Toast notifications |

### Dev

| Package | Version | Usage |
|---------|---------|-------|
| `typescript` | ^5.6.3 | Type checking |
| `vite` | ^5.4.10 | Build tool |
| `@vitejs/plugin-react` | ^4.3.3 | React Fast Refresh |
| `@types/react` | ^18.3.12 | Type definitions |
| `@types/react-dom` | ^18.3.1 | Type definitions |

---

## Widget Registry

### KPI Widgets (registered via `registerWidgets` in `src/widgets/index.ts`)

| ID | Title | Position | Renderer | Endpoint |
|----|-------|----------|----------|----------|
| `vendors.active-count` | Active Vendors | (0,0) 3x2 | `ActiveVendorsWidget` (`KpiRenderer`) | `/api/vendors/stats/active` |
| `vendors.expiring-contracts` | Contracts Expiring | (3,0) 3x2 | `ExpiringContractsWidget` (`KpiRenderer`) | `/api/vendors/stats/contracts-expiring` |
| `vendors.on-time-delivery` | On-Time Delivery | (6,0) 3x2 | `OnTimeDeliveryWidget` (`GaugeRenderer`) | `/api/vendors/stats/on-time-delivery` |
| `vendors.quality-score` | Quality Score | (9,0) 3x2 | `VendorScoreWidget` (`GaugeRenderer`) | `/api/vendors/stats/quality-score` |

### Insight Widgets (registered via `registerModuleWidgets` in `src/widgets.ts`)

| ID | Title | Position | Renderer | Question |
|----|-------|----------|----------|----------|
| `vendors-performance-health` | Vendor Performance | (0,0) 6x7 | `InsightRenderer` | "Are our vendors performing to standard?" |
| `vendors-contract-risk` | Contract Risk | (6,0) 6x7 | `InsightRenderer` | "Are any vendor contracts at risk?" |

Insight widgets follow the decision-engine pattern: they fetch data, compute a metric + drivers + action items + CTA buttons, and render via `InsightRenderer`. Both include error fallback states.

---

## Shell Integration

The microfrontend integrates with the Opseron shell through:

1. **Module Nav Registration** (`useRegisterModuleNav`): registers "Dashboard", "Vendors", "RFQ", "Evaluations", "Portal" tabs
2. **Widget Registry** (`registerModuleWidgets`): two decision-engine insight widgets
3. **Widget Registration** (`registerWidgets`): four KPI/gauge widgets for the shell dashboard
4. **Keyboard Shortcuts Panel** (`useKeyboardShortcutsPanel`): global shortcuts for navigation
5. **Shared Styles**: imports `global.css`, `components.css`, `utilities.css` from `@shared/styles/`
6. **Shared i18n**: imports `@shared/src/i18n` for consistent translation setup
7. **Shared Components**: `ListPageLayout`, `RecordDetailShell`, `FormField`, `EmptyState`, `KpiRenderer`, `GaugeRenderer`, `InsightRenderer`, `KeyboardShortcutsPanel`
