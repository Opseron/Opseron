# @Opseron/frontend-procurement

Procurement microfrontend for the Opseron ERP platform. Manages the full procurement lifecycle: purchase requests, purchase orders, RFQs, goods receipt, inventory, warehousing, shipments, demand forecasting, 3-way matching, traceability, landed costs, and vendor evaluations.

---

## Tech Stack

| Layer       | Technology                                         |
|-------------|----------------------------------------------------|
| Framework   | React 18.3                                         |
| Language    | TypeScript 5.6 (strict)                            |
| Build       | Vite 5.4 + @vitejs/plugin-react                    |
| Routing     | react-router-dom 6.27                              |
| Data Fetch  | @tanstack/react-query 5 + axios + custom `fetch`   |
| API Client  | `@workspace/api-client-react` (workspace package)  |
| I18n        | react-i18next (shared i18n instance)               |
| Icons       | lucide-react (catalog reference)                   |
| Toasts      | sonner (catalog reference)                         |
| Dates       | date-fns (catalog reference)                       |
| Styling     | Shared CSS tokens (`--op-*` variables) + CSS files |

---

## Architecture

- **Module Federation via Vite**: Standalone SPA served at `/procurement/*`. The shell host embeds it; the module-nav bridge (`useRegisterModuleNav`) registers sub-navigation tabs.
- **Lazy-loaded routes**: All page components use `React.lazy()` + `<React.Suspense>` for code splitting.
- **Shared library**: Heavily relies on `../shared/` for components (`ListPageLayout`, `DataTable`, `KeyboardShortcutsPanel`, widget renderers), hooks (`useRegisterModuleNav`, `useKeyboardShortcutsPanel`), lib (`apiClient`, `authFetch`), i18n, and global styles.
- **Widget system**: Two registration paths — the legacy `widgets/index.ts` (dashboard KPI/list widgets via `widgetRegistry`) and the newer `widgets.ts` (decision-engine insight widgets via `registerModuleWidgets`).
- **State**: Component-local `useState` + TanStack Query cache. No global state library.

---

## Folder Tree

```
frontend/procurement/
├── dist/                          # Build output
├── node_modules/
├── src/
│   ├── pages/
│   │   ├── DemandForecasts.tsx
│   │   ├── GoodsReceipt.tsx
│   │   ├── InventoryLevels.tsx
│   │   ├── LandedCosts.tsx
│   │   ├── PurchaseOrdersList.tsx
│   │   ├── PurchaseRequestsList.tsx
│   │   ├── RfqList.tsx
│   │   ├── Shipments.tsx
│   │   ├── ThreeWayMatch.tsx
│   │   ├── Traceability.tsx
│   │   ├── VendorEvaluations.tsx
│   │   └── Warehouses.tsx
│   ├── widgets/
│   │   ├── index.ts               # Legacy widget registrations (3 widgets)
│   │   ├── InventoryAlertsWidget.tsx
│   │   ├── OpenPOsWidget.tsx
│   │   └── PendingMatchWidget.tsx
│   ├── App.tsx                    # Root: routes, QueryClient, nav registration
│   ├── commands.ts                # Command palette definitions
│   ├── index.css                  # Module-specific styles (empty, uses tokens)
│   ├── main.tsx                   # Entry point
│   └── widgets.ts                 # Insight widget registrations (3 widgets)
├── index.html
├── nginx.conf
├── package.json
├── tsconfig.json
├── tsconfig.node.json
└── vite.config.ts
```

---

## Routes / Pages

| Route                           | Component              | Description                                              |
|---------------------------------|------------------------|----------------------------------------------------------|
| `/procurement`                  | — (redirect)           | Redirects to `purchase-orders`                           |
| `/procurement/purchase-requests`| `PurchaseRequestsList` | List + inline create form; approve pending requests      |
| `/procurement/purchase-orders`  | `PurchaseOrdersList`   | List + inline create form; supports `?new=1` query param |
| `/procurement/rfq`              | `RfqList`              | RFQ list, status filters, send action, vendor responses modal |
| `/procurement/goods-receipt`    | `GoodsReceipt`         | Receivable POs list; modal form to record goods receipt  |
| `/procurement/inventory-levels` | `InventoryLevels`      | Full inventory grid, warehouse filter, reorder alerts, search |
| `/procurement/shipments`        | `Shipments`            | List + create form; inline status advancement buttons    |
| `/procurement/demand-forecast`  | `DemandForecasts`      | Read-only table of forecast periods w/ reorder indicator |
| `/procurement/three-way-match`  | `ThreeWayMatch`        | PO list; modal for PO/invoice matching with result table |
| `/procurement/traceability`     | `Traceability`         | Search by lot or serial number; timeline + detail view   |
| `/procurement/landed-costs`     | `LandedCosts`          | List + create/validate; filter by goods receipt; detail modal |
| `/procurement/warehouses`       | `Warehouses`           | CRUD warehouses, bin map, putaway rules (sidebar layout) |
| `/procurement/vendor-evaluations`| `VendorEvaluations`   | Vendor search; scorecard modal + evaluation form (1–5 sliders) |

---

## Components & Props

### Page-Level Components (all default-exported via `React.lazy`)

Each page is a default-exported function component with no props — all state is managed internally.

### Shared Components Used

| Shared Component       | Props Used                                                                                 |
|------------------------|--------------------------------------------------------------------------------------------|
| `ListPageLayout`       | `title`, `subtitle`, `icon`, `onCreateNew`, `createButtonLabel`, `isLoading`, `showEmptyState`, `emptyState`, `children` |
| `DataTable<T>`         | `columns: Column<T>[]`, `data: T[]`, `loading`, `emptyMessage`                            |
| `KeyboardShortcutsPanel` | `open`, `onClose`, `moduleName`, `shortcuts`                                             |
| `KpiRenderer`          | `data: { label, value, color?, alertState? }`, `isLoading`, `error`                       |
| `ListRenderer`         | `data: { items: [...] }`, `isLoading`, `error`                                            |

### Internal Page-Scoped Components

| Component                  | Defined In               | Props                                                              |
|----------------------------|--------------------------|--------------------------------------------------------------------|
| `ReceiptForm`              | `GoodsReceipt.tsx`       | `po: PurchaseOrder`, `onClose: () => void`                         |
| `MatchDialog`              | `ThreeWayMatch.tsx`      | `po: PurchaseOrder`, `onClose: () => void`                         |
| `TraceabilityTimeline`     | `Traceability.tsx`       | `events: TimelineEvent[]`                                          |
| `LandedCostDetail`         | `LandedCosts.tsx`        | `id: string`, `onClose: () => void`                                |
| `BinMap`                   | `Warehouses.tsx`         | `bins: WarehouseBin[]`                                             |
| `VendorResponsesPanel`     | `RfqList.tsx`            | `rfq: Rfq`, `onClose: () => void`                                  |
| `VendorScorecardPanel`     | `VendorEvaluations.tsx`  | `vendor: Vendor`, `onClose: () => void`                            |
| `EvaluationForm`           | `VendorEvaluations.tsx`  | `vendor: Vendor`, `onClose: () => void`                            |
| `ScoreStars`               | `VendorEvaluations.tsx`  | `score: number`, `max?: number` (default 5)                        |
| `ScoreBar`                 | `VendorEvaluations.tsx`  | `score: number`, `max?: number` (default 5), `color: string`      |

### Widget Components

| Component                  | Props                                                           |
|----------------------------|-----------------------------------------------------------------|
| `OpenPOsWidget`            | `data: unknown`, `isLoading: boolean`, `error: Error \| null`   |
| `InventoryAlertsWidget`    | `data: unknown`, `isLoading: boolean`, `error: Error \| null`   |
| `PendingMatchWidget`       | `data: unknown`, `isLoading: boolean`, `error: Error \| null`   |

---

## Contexts / Providers

| Provider              | Location                    | Purpose                                  |
|-----------------------|-----------------------------|------------------------------------------|
| `BrowserRouter`       | `main.tsx`                  | Client-side routing                      |
| `QueryClientProvider` | `App.tsx`                   | TanStack Query (30s staleTime, 1 retry)  |
| `React.StrictMode`    | `main.tsx`                  | Development strict-mode checks           |

Shared providers from the shell (`ThemeContext`, `WorkspaceContext`, etc.) are not instantiated here — the shell host provides them.

---

## Hooks

### Local Hooks (used internally by pages)

None extracted — all state management is done via `useState`, `useMemo`, `useEffect` directly in components.

### Shared Hooks Used

| Hook                        | Source                                              | Usage                                               |
|-----------------------------|-----------------------------------------------------|-----------------------------------------------------|
| `useRegisterModuleNav`      | `@shared/hooks/useRegisterModuleNav`                | Registers sub-navigation tabs for the module        |
| `useKeyboardShortcutsPanel` | `@shared/components/KeyboardShortcutsPanel`         | Manages keyboard shortcuts panel open state         |
| `useQuery` / `useMutation`  | `@tanstack/react-query`                             | Server state fetching and mutations                 |
| `useQueryClient`            | `@tanstack/react-query`                             | Cache invalidation after mutations                  |
| `useTranslation`            | `react-i18next`                                     | String internationalization                         |
| `useSearchParams`           | `react-router-dom`                                  | Read/write URL query params (e.g., `?new=1`)        |

---

## State Management

- **Server state**: TanStack Query with `staleTime: 30_000` and `retry: 1`.
- **UI state**: All component-local via `useState`. No Redux, Zustand, or Context beyond the QueryClient.
- **Cache invalidation**: After every mutation, `invalidateQueries` is called on the relevant query key.
- **Query key conventions**:
  - Auto-generated keys from `@workspace/api-client-react`: `getListPurchaseOrdersQueryKey()`, `getListShipmentsQueryKey()`, etc.
  - Manual keys: `["/api/procurement/rfqs"]`, `["/api/procurement/warehouses"]`, `["procurement-pos"]`, `["vendors-list"]`, `["trace", searchType, submitted]`.

---

## Styling

- **Design tokens**: All via `var(--op-*)` CSS variables from `frontend/shared/styles/`.
- **Global CSS**: Imported in `main.tsx` — `global.css`, `components.css`, `utilities.css` (shared).
- **Module CSS**: `src/index.css` is intentionally empty — the module uses shared tokens directly.
- **Component styling**: Inline `style={{}}` for dynamic values (progress widths, conditional colors, one-off positioning). No CSS modules or styled-components.
- **Class naming**: Uses `op-*` prefixed classes (`op-page`, `op-btn`, `op-badge`, `op-section-card`, `op-stat-card`, `op-form-grid`, `op-table`, `op-overlay`, etc.).
- **Responsive**: Uses shared grid utility classes (`grid-2`, `grid-3`, `grid-4`).

---

## Configuration

### `vite.config.ts`
- Plugins: `@vitejs/plugin-react`
- Dedupes: react, react-dom, react-router-dom, @tanstack/react-query, i18next, react-i18next
- Aliases: `@shared` → `../shared`, `@` → `./src`
- Dev proxy: `/api` → `http://localhost:3000`

### `tsconfig.json`
- Target: ES2020, JSX: react-jsx, strict: true, moduleResolution: bundler
- Path aliases: `@/*`, `@shared/*`, `@workspace/api-client-react`

### `nginx.conf`
- Serves static assets, fallback to `index.html` for SPA routing.

---

## Local Development

```bash
cd frontend/procurement

# Install dependencies (from repo root or workspace)
pnpm install

# Start dev server on port 5182
pnpm dev

# Type-check + build
pnpm build

# Preview production build
pnpm preview
```

The dev server proxies `/api` requests to `http://localhost:3000`.

---

## Dependencies

### Runtime
| Package                          | Via         |
|----------------------------------|-------------|
| react, react-dom                 | ^18.3       |
| react-router-dom                 | ^6.27       |
| @tanstack/react-query            | catalog     |
| react-i18next                    | catalog     |
| lucide-react                     | catalog     |
| axios                            | catalog     |
| sonner                           | catalog     |
| date-fns                         | catalog     |
| @workspace/api-client-react      | workspace:* |

### Dev
| Package                    | Version     |
|----------------------------|-------------|
| @types/react               | ^18.3.12    |
| @types/react-dom           | ^18.3.1     |
| @vitejs/plugin-react       | ^4.3.3      |
| typescript                 | ^5.6.3      |
| vite                       | ^5.4.10     |

---

## Widgets

### Dashboard Insight Widgets (`src/widgets.ts`)
Three decision-engine widgets registered via `registerModuleWidgets` from the shell:
1. **Spend Control** (`procurement-spend-control`) — PO spend, savings, cycle time.
2. **Supplier Reliability** (`procurement-supplier-risk`) — On-time delivery rate, top suppliers.
3. **Procurement Queue** (`procurement-approval-queue`) — Pending/overdue POs blocking flow.

All use `InsightRenderer` from the shell and fetch from `/api/procurement/stats/*` endpoints.

### Dashboard KPI/List Widgets (`src/widgets/index.ts`)
Three legacy widgets registered via `registry.register()`:
1. **Open Purchase Orders** (`procurement.open-pos`) — KPI count via `KpiRenderer`.
2. **Inventory Alerts** (`procurement.inventory-alerts`) — List of low-stock items via `ListRenderer`.
3. **Pending 3-Way Match** (`procurement.pending-match`) — KPI count with warning state via `KpiRenderer`.

---

## Command Palette (`src/commands.ts`)

Exports a `PlatformCommand[]` array with 13 entries covering all procurement pages. Each entry has `id`, `label`, `href`, `icon`, and `keywords` for the shell's command palette integration.

---

## Keyboard Shortcuts (`App.tsx`)

Registered shortcuts:
- `N` — New Purchase Order
- `Ctrl+K` — Command Palette
- `?` — Show shortcuts
- `G P` — Go to Purchase Orders
- `G R` — Go to Purchase Requests
- `G I` — Go to Inventory
- `G F` — Go to Demand Forecast
- `G M` — Go to Three-Way Match
- `Esc` — Close modal/panel
- `/` — Focus search

---

## API Endpoints Referenced

| Endpoint                                            | Pages Using                                   |
|-----------------------------------------------------|-----------------------------------------------|
| `/api/procurement/purchase-orders`                  | PurchaseOrdersList, GoodsReceipt, ThreeWayMatch|
| `/api/procurement/purchase-orders/{id}/goods-receipts` | GoodsReceipt                               |
| `/api/procurement/purchase-orders/{id}/match-invoice`  | ThreeWayMatch                              |
| `/api/procurement/purchase-requests`                | PurchaseRequestsList                          |
| `/api/procurement/rfqs`                             | RfqList                                       |
| `/api/procurement/rfqs/{id}/send`                   | RfqList                                       |
| `/api/procurement/inventory`                        | InventoryLevels                               |
| `/api/procurement/inventory/alerts`                 | InventoryAlertsWidget                         |
| `/api/procurement/shipments`                        | Shipments                                     |
| `/api/procurement/warehouses`                       | Warehouses                                    |
| `/api/procurement/warehouses/{id}/bins`             | Warehouses                                    |
| `/api/procurement/warehouses/{id}/putaway-rules`    | Warehouses                                    |
| `/api/procurement/landed-costs`                     | LandedCosts                                   |
| `/api/procurement/landed-costs/{id}/validate`       | LandedCosts                                   |
| `/api/procurement/goods-receipts`                   | LandedCosts, PendingMatchWidget               |
| `/api/procurement/goods-receipts/unmatched`         | PendingMatchWidget                            |
| `/api/procurement/vendors`                          | PurchaseOrdersList, LandedCosts               |
| `/api/procurement/vendors/{id}/evaluations`         | VendorEvaluations                             |
| `/api/procurement/demand-forecasts`                 | DemandForecasts                               |
| `/api/procurement/lots/{id}/trace`                  | Traceability                                  |
| `/api/procurement/serial-numbers/{id}/trace`        | Traceability                                  |
| `/api/procurement/stats`                            | SpendControl widget                           |
| `/api/procurement/stats/spend`                      | SpendControl widget                           |
| `/api/procurement/stats/savings`                    | SpendControl widget                           |
| `/api/procurement/stats/cycle-time`                 | SpendControl widget                           |
| `/api/procurement/stats/supplier-on-time`           | SupplierRisk widget                           |
| `/api/procurement/stats/top-suppliers`              | SupplierRisk widget                           |
| `/api/procurement/orders/pending-approval`          | ApprovalQueue widget                          |
| `/api/procurement/orders/overdue`                   | ApprovalQueue widget                          |
| `/api/vendors`                                      | VendorEvaluations, SupplierRisk widget        |
