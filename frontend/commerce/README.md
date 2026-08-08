# @Opseron/frontend-commerce

Commerce microfrontend for the Opseron platform — manages the full sales order lifecycle, customer contracts, subscriptions, invoices, return orders (RMA), billing schedules, revenue recognition, and advanced usage-based billing.

## Purpose

Provides all commerce-related UI including order management, contract lifecycle (renew/terminate), invoice tracking (issue/pay/credit), return/refund processing, subscription upgrades/downgrades, deferred revenue schedules, and usage-based billing cycle closure.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18.3 |
| Bundler | Vite 5.4 |
| Language | TypeScript 5.6 |
| Routing | react-router-dom 6.27 |
| Data Fetching | @tanstack/react-query (TanStack Query) |
| i18n | react-i18next (via `@shared/src/i18n`) |
| Icons | lucide-react |
| Notifications | sonner |
| HTTP | axios (via `@shared/lib/apiClient`) |
| API Client | `@workspace/api-client-react` (workspace package) |
| Shared UI Kit | `@shared/*` (aliased to `../shared`) |

---

## Architecture

The app is a **remote entry** microfrontend loaded by the Opseron shell. It does **not** define root-level providers for routing or i18n — those are inherited from the shell (`BrowserRouter` in `main.tsx` wraps `<App />`, i18n is imported from `@shared/src/i18n`).

- **Entry**: `src/main.tsx` — mounts `<App />` inside `<BrowserRouter>` + `React.StrictMode`, imports shared CSS.
- **Root**: `src/App.tsx` — owns a `QueryClientProvider`, registers module navigation via `useRegisterModuleNav`, registers keyboard shortcuts, defines all routes with `React.lazy` for code-splitting.
- **Pages**: `src/pages/` — 10 lazy-loaded route-level components. Order/Contract detail pages export tab subcomponents as named exports.
- **Widgets**: `src/widgets/` — kpi/list widgets registered via shell's widget registry for dashboard embedding.
- **Commands**: `src/commands.ts` — command palette entries for the shell's `CommandPalette`.
- **Shared Dependencies**: Deduped via Vite `resolve.dedupe` for `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `i18next`, `react-i18next`.

### Code Splitting

All pages except `OrderDetail` and `ContractDetail` (which are eagerly imported in `App.tsx` because their tab subcomponents are also imported) use `React.lazy()` with `<React.Suspense>`. Each page becomes a separate chunk in the `dist/` build output.

---

## Folder Tree

```
frontend/commerce/
├── dist/                             # Production build output
│   ├── index.html
│   └── assets/
│       ├── index-DQJjsemg.js         # Main entry chunk
│       ├── index-BL9bIxS9.css        # Main CSS chunk
│       ├── DataGrid-QtPhKumM.js      # Shared DataGrid (common)
│       ├── OrdersList-COKLXSZt.js
│       ├── InvoicesList-lsSC23EQ.js
│       ├── ContractsList-ChRetQct.js
│       ├── SubscriptionManagement-DuD_HpQk.js
│       ├── RevenueRecognition-DNM3hIMO.js
│       ├── ReturnOrders-BD2J9vL1.js
│       ├── BillingSchedules-CioertHk.js
│       └── AdvancedBilling-BppowuC8.js
├── src/
│   ├── main.tsx                      # Application entry
│   ├── App.tsx                       # Root component, routes, providers
│   ├── index.css                     # Module-specific style placeholder
│   ├── commands.ts                   # Command palette registrations
│   ├── widgets.ts                    # Insight-based dashboard widgets (via shell)
│   ├── widgets/
│   │   ├── index.ts                  # KPI/list widget registration
│   │   ├── MRRWidget.tsx             # Monthly Recurring Revenue KPI
│   │   ├── ChurnRateWidget.tsx       # Churn Rate gauge KPI
│   │   └── RenewalsDueWidget.tsx     # Renewals due list widget
│   └── pages/
│       ├── OrdersList.tsx            # Sales orders list + create form
│       ├── OrderDetail.tsx           # Order detail shell + 6 tabs
│       ├── InvoicesList.tsx          # Invoice list + create/pay/credit
│       ├── ContractsList.tsx         # Contract list + create form
│       ├── ContractDetail.tsx        # Contract detail shell + 4 tabs
│       ├── ReturnOrders.tsx          # Return orders list + multi-line create form
│       ├── BillingSchedules.tsx      # Derived schedule list from active contracts
│       ├── SubscriptionManagement.tsx # Subscription table + upgrade modal
│       ├── RevenueRecognition.tsx    # Deferred revenue schedules with timeline
│       └── AdvancedBilling.tsx       # Usage-based billing + close cycle
├── index.html                       # Vite HTML entry
├── nginx.conf                       # SPA fallback nginx config
├── package.json                     # Dependencies & scripts
├── tsconfig.json                    # TypeScript config (paths aliases)
├── tsconfig.node.json               # TypeScript config for vite.config.ts
└── vite.config.ts                   # Vite config (proxy, aliases, dedupe)
```

---

## Routes / Pages

All routes are defined in `src/App.tsx:70-114` under the `/commerce` prefix.

| Route | Page Component | Description |
|-------|---------------|-------------|
| `/commerce` | _redirects_ | Redirects to `/commerce/orders` |
| `/commerce/orders` | `OrdersList` | Sales orders list with stats banner, search, status filter, inline create form, confirm/cancel actions |
| `/commerce/orders/new` | _redirects_ | Redirects to `/commerce/orders?new=1` |
| `/commerce/orders/:id` | `OrderDetail` | Detail shell with status timeline, optimistic save, conflict resolution |
| `/commerce/orders/:id/overview` | `OrderOverviewTab` | Status advancement, order info, confirm/cancel buttons, auto-provisioned project link |
| `/commerce/orders/:id/line-items` | `OrderLineItemsTab` | Line items table with SKU cross-module links |
| `/commerce/orders/:id/invoices` | `OrderInvoicesTab` | Linked invoices via `RelatedRecordList` |
| `/commerce/orders/:id/shipments` | `OrderShipmentsTab` | Shipments via `RelatedRecordList` |
| `/commerce/orders/:id/returns` | `OrderReturnsTab` | Returns via `RelatedRecordList` |
| `/commerce/orders/:id/activity` | `OrderActivityTab` | Activity timeline via `ActivityTimeline` |
| `/commerce/contracts` | `ContractsList` | Contract list with search/filter, inline create form, activate/terminate |
| `/commerce/contracts/:id` | `ContractDetail` | Detail shell with tab navigation, conflict resolution |
| `/commerce/contracts/:id/overview` | `ContractOverviewTab` | Contract details, expiry countdown, activate/renew/terminate |
| `/commerce/contracts/:id/billing` | `ContractBillingTab` | Billing schedules table |
| `/commerce/contracts/:id/invoices` | `ContractInvoicesTab` | Linked invoices via `RelatedRecordList` |
| `/commerce/contracts/:id/activity` | `ContractActivityTab` | Activity timeline |
| `/commerce/invoices` | `InvoicesList` | Invoice list with create form, record payment overlay, credit note |
| `/commerce/return-orders` | `ReturnOrders` | Return orders list with filters, multi-line dynamic create form, receive/cancel actions |
| `/commerce/subscriptions` | `SubscriptionManagement` | Subscription table with upgrade/downgrade modal |
| `/commerce/revenue-recognition` | `RevenueRecognition` | Deferred revenue schedules with expandable recognition timelines |
| `/commerce/billing` | `AdvancedBilling` | Usage-based billing dashboard with per-subscription metrics and close-cycle modal |
| `/commerce/billing-schedules` | `BillingSchedules` | Active contracts displayed as billing schedules |

---

## Components

### Page Components

#### `OrdersList` (`src/pages/OrdersList.tsx`)
- **Props**: none (default export)
- **State**: `showForm`, `search`, `statusFilter`, `form`
- **Data**: `useListSalesOrders`, `useCreateSalesOrder`, `useConfirmSalesOrder`, `useCancelSalesOrder`
- **Sub-components**: `DataTable<SalesOrder>`, stats grid (`op-stat-card` × 4)
- **Features**: Inline create form, search/filter, confirm/cancel actions per row

#### `OrderDetail` (`src/pages/OrderDetail.tsx`)
- **Props**: none (default export)
- **State**: `useOptimisticSave` for conflict resolution
- **Data**: `useCommerceOrder`, `customFetch`
- **Sub-components**: `RecordDetailShell`, `ConflictResolutionModal`, `<Outlet />` for tabs
- **Internal components**: `StatusTimeline` — stepper component showing order status progression
- **Tabs**: `OrderOverviewTab`, `OrderLineItemsTab`, `OrderInvoicesTab`, `OrderShipmentsTab`, `OrderReturnsTab`, `OrderActivityTab`

#### `OrdersList` (`src/pages/InvoicesList.tsx`)
- **Props**: none
- **State**: `showForm`, `payingId`, `payAmount`, `form`
- **Data**: `useListCommerceInvoices`, `useCreateCommerceInvoice`, `useRecordCommercePayment`, `useCreateCommerceCreditNote`
- **Sub-components**: `DataTable<CommerceInvoice>`, create form, payment overlay modal

#### `ContractsList` (`src/pages/ContractsList.tsx`)
- **Props**: none
- **State**: `showForm`, `form`
- **Data**: `useListContracts`, `useCreateContract`, `useUpdateContract`
- **Sub-components**: `DataTable<Contract>`, inline create form

#### `ContractDetail` (`src/pages/ContractDetail.tsx`)
- **Props**: none
- **State**: `useOptimisticSave`
- **Data**: `useCommerceContract`, `useUpdateCommerceContract`, `useCommerceContractBilling`, `useCommerceContractInvoices`, `useMutation`
- **Sub-components**: `RecordDetailShell`, `ConflictResolutionModal`, `RelatedRecordList`, `ActivityTimeline`
- **Internal functions**: `daysUntilExpiry` — date calculation helper
- **Tabs**: `ContractOverviewTab` (includes renew form, expiry countdown), `ContractBillingTab`, `ContractInvoicesTab`, `ContractActivityTab`

#### `ReturnOrders` (`src/pages/ReturnOrders.tsx`)
- **Props**: none
- **State**: `showForm`, `statusFilter`, `reasonFilter`, `search`, `form`, `lines` (dynamic array of `LineForm`)
- **Data**: `useListReturnOrders`, `useCreateReturnOrder`, `useReceiveReturnOrder`, `useCancelReturnOrder`
- **Sub-components**: `DataTable<ReturnOrder>`, dynamic multi-line create form with add/remove line
- **Types**: `LineForm` — `{ originalOrderLineId, skuId, quantity, unitPrice, condition, restockLocation }`

#### `BillingSchedules` (`src/pages/BillingSchedules.tsx`)
- **Props**: none
- **Data**: `useListContracts` (derives from active contracts)
- **Sub-components**: `DataTable<Contract>` filtered to active status

#### `SubscriptionManagement` (`src/pages/SubscriptionManagement.tsx`)
- **Props**: none
- **State**: `upgradeTarget`
- **Data**: `useCommerceSubscriptions`, `useMutation` for upgrade
- **Sub-components**: `StatusBadge`, `UpgradeModal` (modal with plan/seats/MRR form)
- **Types**: `Subscription`, `UpgradeModalProps`

#### `RevenueRecognition` (`src/pages/RevenueRecognition.tsx`)
- **Props**: none
- **Data**: `useCommerceRevenueRecognition`
- **Sub-components**: `ProgressBar`, `StatusBadge`, `ScheduleTimeline` (expandable accordion)
- **Types**: `RecognitionEntry`, `DeferredRevenueSchedule`

#### `AdvancedBilling` (`src/pages/AdvancedBilling.tsx`)
- **Props**: none
- **State**: `closeCycleTarget`, `lastResult`
- **Data**: `useQuery` for usage aggregates, `useMutation` for close cycle
- **Sub-components**: `CloseCycleModal` (period selection modal)
- **Types**: `UsageAggregate`, `UsageEvent`, `CloseCycleResult`

### Internal/Private Components

#### `StatusTimeline` (`OrderDetail.tsx:52-99`)
Stepper visualization of order status progression: draft → confirmed → in_fulfillment → partially_shipped → shipped → delivered (cancelled is handled as a special case).

| Prop | Type | Description |
|------|------|-------------|
| `currentStatus` | `string` | Current order status value |

#### `StatusBadge` (used in multiple files)
Renders `op-badge` with color class derived from a status-to-class map.

| Prop | Type | Description |
|------|------|-------------|
| `status` | `string` | Status value (e.g., "active", "cancelled") |

#### `ProgressBar` (`RevenueRecognition.tsx:34-41`)
Simple progress bar with percentage width.

| Prop | Type | Description |
|------|------|-------------|
| `value` | `number` | Current value |
| `max` | `number` | Maximum value |
| `color` | `string` | CSS color value (optional, default: `var(--op-accent)`) |

#### `ScheduleTimeline` (`RevenueRecognition.tsx:59-171`)
Expandable deferred revenue schedule accordion showing recognition entries per period.

| Prop | Type | Description |
|------|------|-------------|
| `schedule` | `DeferredRevenueSchedule` | The schedule data object |

#### `UpgradeModal` (`SubscriptionManagement.tsx:55-100`)
Modal for upgrading/downgrading a subscription (plan name, seats, MRR).

| Prop | Type | Description |
|------|------|-------------|
| `subscription` | `Subscription` | The subscription to upgrade |
| `onClose` | `() => void` | Close callback |
| `onSuccess` | `() => void` | Success callback |

#### `CloseCycleModal` (`AdvancedBilling.tsx:56-107`)
Modal to close a billing cycle for a subscription, generating an invoice from unbilled usage events.

| Prop | Type | Description |
|------|------|-------------|
| `subscriptionId` | `string` | Target subscription ID |
| `onClose` | `() => void` | Close callback |
| `onSuccess` | `(result: CloseCycleResult) => void` | Callback with result |

---

## Widgets

### Insight Widgets (`src/widgets.ts`)

Registered via `registerModuleWidgets("commerce", [...])` using the shell's `InsightRenderer`. These appear on the dashboard.

| Widget ID | Title | Description |
|-----------|-------|-------------|
| `commerce-revenue-health` | Revenue Health | GMV + AOV + order volume trend + top products |
| `commerce-checkout-health` | Checkout Health | Cart abandonment rate + return rate + recent abandoned carts |

### KPI/List Widgets (`src/widgets/index.ts`)

Registered via `registerWidgets(registry)` for the dashboard grid.

| Widget ID | Title | Type | Component |
|-----------|-------|------|-----------|
| `commerce.mrr` | Monthly Recurring Revenue | kpi | `MRRWidget` |
| `commerce.churn-rate` | Churn Rate | kpi | `ChurnRateWidget` |
| `commerce.renewals-due` | Renewals Due | list | `RenewalsDueWidget` |

#### `MRRWidget` Props
```ts
{ data: unknown; isLoading: boolean; error: Error | null }
```
Renders via `KpiRenderer` with compact currency formatting.

#### `ChurnRateWidget` Props
```ts
{ data: unknown; isLoading: boolean; error: Error | null }
```
Renders via `GaugeRenderer` (max value 20%).

#### `RenewalsDueWidget` Props
```ts
{ data: unknown; isLoading: boolean; error: Error | null }
```
Renders via `ListRenderer` (max 8 items, compact currency formatting).

---

## Commands (`src/commands.ts`)

Exports `commands: PlatformCommand[]` for the shell's command palette:

| ID | Label | Route |
|----|-------|-------|
| `commerce-orders` | Commerce: Sales Orders | `/commerce/orders` |
| `commerce-new-order` | Commerce: New Order | `/commerce/orders?new=1` |
| `commerce-contracts` | Commerce: Contracts | `/commerce/contracts` |
| `commerce-returns` | Commerce: Return Orders | `/commerce/return-orders` |
| `commerce-invoices` | Commerce: Invoices | `/commerce/invoices` |
| `commerce-customers` | Commerce: Customers | `/commerce/contracts` |
| `commerce-pricing` | Commerce: Pricing | `/commerce/billing` |
| `commerce-analytics` | Commerce: Analytics | `/commerce/revenue-recognition` |
| `commerce-new-contract` | Commerce: New Contract | `/commerce/contracts?new=1` |
| `commerce-shipments` | Commerce: Shipments | `/commerce/orders` |

---

## Contexts / Providers

| Context/Provider | Source | Scope | Purpose |
|-----------------|--------|-------|---------|
| `QueryClientProvider` | `@tanstack/react-query` | Entire app in `App.tsx` | Query client with `staleTime: 30_000`, `retry: 1` |
| `BrowserRouter` | `react-router-dom` | Entire app (in `main.tsx`) | Client-side routing |

The microfrontend does **not** define its own i18n, theme, or auth contexts — those are provided by the Opseron shell.

---

## Hooks

### From Shared Library

| Hook | Source | Usage |
|------|--------|-------|
| `useRegisterModuleNav` | `@shared/hooks/useRegisterModuleNav` | Registers commerce sub-navigation tabs in the shell |
| `useKeyboardShortcutsPanel` | `@shared/components/KeyboardShortcutsPanel` | Manages keyboard shortcuts panel open state |
| `useOptimisticSave` | `@shared/hooks/useOptimisticSave` | Optimistic save with conflict resolution (OrderDetail, ContractDetail) |
| `useCollabStream` | `@shared/hooks/useCollabStream` | Real-time collaboration stream for order updates |
| `useCommerceOrder` | `@workspace/api-client-react` | Fetches single order |
| `useCommerceOrderInvoices` | `@workspace/api-client-react` | Fetches order invoices |
| `useCommerceOrderShipments` | `@workspace/api-client-react` | Fetches order shipments |
| `useCommerceOrderReturns` | `@workspace/api-client-react` | Fetches order returns |
| `useCommerceOrderActivity` | `@workspace/api-client-react` | Fetches order activity timeline |
| `useCommerceContract` | `@workspace/api-client-react` | Fetches single contract |
| `useCommerceContractBilling` | `@workspace/api-client-react` | Fetches contract billing schedules |
| `useCommerceContractInvoices` | `@workspace/api-client-react` | Fetches contract invoices |
| `useCommerceSubscriptions` | `@workspace/api-client-react` | Fetches subscriptions |
| `useCommerceRevenueRecognition` | `@workspace/api-client-react` | Fetches revenue recognition schedules |
| `useQueryClient` | `@tanstack/react-query` | Query cache invalidation |
| `useMutation` | `@tanstack/react-query` | Mutations for upgrade/close-cycle |
| `useQuery` | `@tanstack/react-query` | Custom queries (AdvancedBilling usage data) |

### From react-router-dom

| Hook | Usage |
|------|-------|
| `useParams` | Extract `:id` from URL |
| `useNavigate` | Programmatic navigation |
| `useSearchParams` | Read/write URL query params (`?new=1`) |

### Local State (useState)

Local `useState` is used extensively in each page for form fields, filters, modal visibility, and inline editing. No custom local hooks.

---

## State Management

- **Server state**: @tanstack/react-query with query key conventions from `@workspace/api-client-react`. Cache invalidation happens after every mutation via `queryClient.invalidateQueries` with list query keys.
- **Optimistic updates**: Not used directly; `useOptimisticSave` enables conflict resolution by detecting version mismatches between client and server.
- **Local UI state**: React `useState` — forms, filters, modals, expand/collapse toggles.
- **No global state**: No Redux, Zustand, or Context-based state beyond QueryClient and React Router.

---

## Styling

- **CSS Variables**: All tokens use the `var(--op-*)` system (Opseron design tokens).
- **Shared CSS**: Imported from `../../shared/styles/`:
  - `global.css` — design tokens, base resets
  - `components.css` — grid utilities, component classes
  - `utilities.css` — utility classes
- **Module CSS**: `src/index.css` — intentionally empty placeholder for module-specific overrides.
- **Classes used**: `op-page`, `op-page-header`, `op-page-title`, `op-page-subtitle`, `op-section-card` / `__header` / `__body` / `__footer`, `op-btn` / `--primary` / `--secondary` / `--ghost` / `--destructive` / `--sm`, `op-badge` / `--success` / `--info` / `--warning` / `--danger` / `--neutral`, `op-input`, `op-select`, `op-search-input`, `op-search-wrap`, `op-stats-grid`, `op-stat-card` / `__label` / `__value`, `op-form-grid`, `op-form-field` / `__label`, `op-form-actions`, `op-table-wrapper`, `op-table`, `op-section__header` / `__title`, `op-header-actions`, `op-inline`, `op-spinner`, `op-alert` / `--danger` / `--success`, `op-overlay`, `op-empty-state`, `op-form-error`.
- **Inline styles**: Used sparingly for dynamic values (progress widths, conditional colors, spacing).

---

## Config

### `vite.config.ts`
- Plugin: `@vitejs/plugin-react`
- Resolve aliases: `@shared` → `../shared`, `@` → `./src`
- Dedupe: react, react-dom, react-router-dom, @tanstack/react-query, i18next, react-i18next
- Dev proxy: `/api` → `http://localhost:3000` with cookie domain rewrite

### `tsconfig.json`
- Target: ES2020, JSX: `react-jsx`
- Path aliases: `@/*` → `./src/*`, `@shared/*` → `../shared/*`, `@workspace/api-client-react` → `../../lib/api-client-react/src/index.ts`
- Includes `src/`, references `tsconfig.node.json`

### `tsconfig.node.json`
- For `vite.config.ts` — bundler module resolution, composite project

### `nginx.conf`
- SPA fallback: all requests serve `index.html`

### `package.json`
- **Scripts**:
  - `dev` — `vite --port 5185`
  - `build` — `tsc && vite build`
  - `preview` — `vite preview --port 5185`

---

## Local Dev

```bash
# Start dev server on port 5185
npm run dev

# Production build
npm run build

# Preview production build
npm run preview
```

The dev server proxies `/api` to `http://localhost:3000` (the backend gateway).

---

## Dependencies

### Production

| Package | Catalog / Version |
|---------|------------------|
| `react` | ^18.3.1 |
| `react-dom` | ^18.3.1 |
| `react-router-dom` | ^6.27.0 |
| `react-i18next` | catalog |
| `@tanstack/react-query` | catalog |
| `@workspace/api-client-react` | workspace:* |
| `lucide-react` | catalog |
| `axios` | catalog |
| `sonner` | catalog |
| `date-fns` | catalog |

### Dev

| Package | Version |
|---------|---------|
| `@types/react` | ^18.3.12 |
| `@types/react-dom` | ^18.3.1 |
| `@vitejs/plugin-react` | ^4.3.3 |
| `typescript` | ^5.6.3 |
| `vite` | ^5.4.10 |

### Shared Workspace Dependencies

All `@shared/*` imports resolve to `../shared/` in the monorepo (e.g., `@shared/components/data/DataTable`, `@shared/components/RecordDetailShell`, `@shared/components/RelatedRecordList`, `@shared/components/ActivityTimeline`, `@shared/hooks/*`, `@shared/lib/apiClient`). These are not listed in `package.json` but resolved via TypeScript path aliases and Vite resolve aliases.
