# @Opseron/frontend-catalog

Product Catalog microfrontend for the Opseron platform. Manages products, SKUs, variants, pricing tiers, volume (quantity-based) pricing, product bundles, and bulk import/export operations.

---

## Tech Stack

| Layer           | Technology |
|-----------------|------------|
| Framework       | React 18 |
| Language        | TypeScript 5 (strict mode) |
| Bundler         | Vite 5 |
| Routing         | react-router-dom 6 (BrowserRouter) |
| Server State    | @tanstack/react-query 5 |
| API Client      | `@workspace/api-client-react` (auto-generated, `customFetch`) |
| HTTP            | Axios (via `@shared/lib/apiClient`) |
| i18n            | react-i18next (shared i18n instance from `@shared/src/i18n`) |
| Icons           | lucide-react |
| Toasts          | sonner |
| Dates           | date-fns |
| Widget System   | KPI widgets via `@shared/components/widgets/KpiRenderer`, insight widgets via `InsightRenderer` |

---

## Architecture Overview

The catalog app is a **lazy-loaded microfrontend** within the Opseron shell. It registers its navigation tabs via `useRegisterModuleNav` bridge hook and renders inside a `<div className="module-layout">` provided by the shell.

- **Entry**: `src/main.tsx` mounts `<App />` inside `<BrowserRouter>` with shared CSS imports.
- **Shell Integration**: `App.tsx` calls `useRegisterModuleNav("catalog", CATALOG_SUBNAV, "tabs")` to inject tab navigation into the shell's nav bar.
- **Code Splitting**: Every page is `React.lazy()` loaded — chunks are emitted as separate JS files at build time.
- **Shared Dependencies**: Vite deduplicates `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `i18next`, `react-i18next` across microfrontends.
- **Widgets**: Two widget registration paths exist:
  1. `src/widgets/index.ts` — Legacy KPI widgets (Total Products, Active Listings, Out of Stock) registered with a local `WidgetRegistryLike` interface.
  2. `src/widgets.ts` — Insight widgets (Catalog Availability, Product Performance) registered via the shell's `registerModuleWidgets` system with `InsightRenderer`.

---

## Folder Structure

```
frontend/catalog/
├── dist/                          # Build output
├── node_modules/
├── src/
│   ├── components/
│   │   └── VariantForm.tsx        # Shared variant add/edit modal form
│   ├── pages/
│   │   ├── ProductsList.tsx       # Product list with create, filter, search
│   │   ├── ProductDetail.tsx      # Product detail with variants & pricing tabs
│   │   ├── SkusList.tsx           # SKU list with create & deactivate
│   │   ├── PricingTiers.tsx       # SKU pricing tier list & create
│   │   ├── PricingTierEditor.tsx  # Volume (quantity-based) pricing management
│   │   ├── BundleBuilder.tsx      # Product bundle creation & listing
│   │   ├── BulkImport.tsx         # CSV/JSON file import with validation errors
│   │   ├── BulkExport.tsx         # Filtered catalog export as CSV/JSON
│   │   └── VariantFormPage.tsx    # Standalone variant form route wrapper
│   ├── widgets/
│   │   ├── index.ts               # KPI widget registrations
│   │   ├── TotalProductsWidget.tsx
│   │   ├── ActiveListingsWidget.tsx
│   │   └── OutOfStockWidget.tsx
│   ├── widgets.ts                 # Insight widget registrations (shell bridge)
│   ├── App.tsx                    # Root component: query client + routes
│   ├── main.tsx                   # Entry point
│   └── index.css                  # Module-specific styles (empty, uses UI Kit)
├── index.html                     # HTML entry
├── nginx.conf                     # SPA nginx config (try_files /index.html)
├── package.json
├── tsconfig.json
├── tsconfig.node.json
└── vite.config.ts
```

---

## Routes / Pages

| Path | Component | Description |
|------|-----------|-------------|
| `/catalog` | `Navigate` → `/catalog/products` | Dashboard redirect |
| `/catalog/products` | `ProductsList` | List all products with search, lifecycle filter, inline create form, and stat cards |
| `/catalog/products/:id` | `ProductDetail` | Single product view with two tabs: **Variants** (CRUD table + modal form) and **Pricing History** (date-filtered table) |
| `/catalog/products/:id/variants/new` | `VariantFormPage` | Standalone route to add a new variant to a product |
| `/catalog/products/:id/variants/:variantId` | `VariantFormPage` | Standalone route to edit an existing variant |
| `/catalog/skus` | `SkusList` | List all SKUs with inline create form and deactivate action |
| `/catalog/pricing-tiers` | `PricingTiers` | List pricing tiers (list/partner/distributor/end_customer) with inline create form |
| `/catalog/volume-pricing` | `PricingTierEditor` | Manage quantity-based volume pricing tiers, grouped by product, with product filter |
| `/catalog/bundles` | `BundleBuilder` | Create product bundles (add/search components, set quantities) and view existing bundles |
| `/catalog/bulk-import` | `BulkImport` | Upload CSV/JSON file for bulk product/SKU import; shows validation error table or success stats |
| `/catalog/bulk-export` | `BulkExport` | Filter products by category/status/date range and download as CSV or JSON |

### Navigation Tabs (registered with shell)

| Label | Route |
|-------|-------|
| Dashboard | `/catalog` |
| Products | `/catalog/products` |
| SKUs | `/catalog/skus` |
| Pricing Tiers | `/catalog/pricing-tiers` |
| Volume Pricing | `/catalog/volume-pricing` |
| Bundles | `/catalog/bundles` |
| Import | `/catalog/bulk-import` |
| Bulk Export | `/catalog/bulk-export` |

---

## Components

### `VariantForm` (`src/components/VariantForm.tsx`)

A modal dialog for creating or editing a product variant.

| Prop | Type | Description |
|------|------|-------------|
| `productId` | `string` | UUID of the parent product |
| `variant` | `{ id, skuCode, stockStatus, variantAttributes? } \| null` | Existing variant data for edit mode; `null` for create mode |
| `onClose` | `() => void` | Callback when the modal is dismissed (backdrop click or close button) |
| `onSaved` | `() => void` | Callback after successful create/update (triggers query invalidation externally) |

**Internal state**: `skuCode`, `stockStatus`, dynamic list of key-value `variantAttributes` (add/remove rows), inline validation, server error display.

---

## Contexts / Providers

### `QueryClientProvider` (`@tanstack/react-query`)

Created in `App.tsx` with:
- `staleTime: 30_000` (30s)
- `retry: 1`

Wraps the entire app.

### `BrowserRouter` (`react-router-dom`)

Created in `main.tsx`. Wraps the app at the top level.

---

## Hooks

### Internal (used in pages)

| Hook | Source | Used In |
|------|--------|---------|
| `useListProducts` | `@workspace/api-client-react` | `ProductsList`, `PricingTierEditor`, `BundleBuilder` |
| `useCreateProduct` | `@workspace/api-client-react` | `ProductsList` |
| `useUpdateProduct` | `@workspace/api-client-react` | `ProductsList` |
| `useListSkus` | `@workspace/api-client-react` | `SkusList` |
| `useCreateSku` | `@workspace/api-client-react` | `SkusList` |
| `useDeactivateSku` | `@workspace/api-client-react` | `SkusList` |
| `useListPricingTiers` | `@workspace/api-client-react` | `PricingTiers` |
| `useCreatePricingTier` | `@workspace/api-client-react` | `PricingTiers` |
| `useQuery` | `@tanstack/react-query` | `ProductDetail`, `PricingTierEditor`, `BundleBuilder` |
| `useMutation` | `@tanstack/react-query` | `ProductDetail`, `PricingTierEditor`, `BundleBuilder` |
| `useQueryClient` | `@tanstack/react-query` | All pages (invalidation) |
| `useTranslation` | `react-i18next` | All pages and components |
| `useNavigate` | `react-router-dom` | Navigation across pages |
| `useParams` | `react-router-dom` | `ProductDetail`, `VariantFormPage` |

### Shared Bridge Hook

| Hook | Source | Purpose |
|------|--------|---------|
| `useRegisterModuleNav` | `@shared/hooks/useRegisterModuleNav` | Registers catalog tabs in the shell navigation |

---

## State Management

**No global state library** (no Redux, Zustand, etc.). Two approaches are used:

1. **Server State** — All API data is managed via TanStack Query with automatic caching, background refetching, and manual invalidation on mutations. Query keys follow the pattern `["catalog", resource, ...params]`.
2. **Local UI State** — React `useState` for forms, filters, modals, tabs, and file upload state. All forms use uncontrolled or simply controlled inputs (no react-hook-form).

---

## Styling Approach

- **Design Token System**: All colors, spacing, shadows, and border radii use `--op-*` CSS custom properties defined in the shared UI Kit (e.g., `var(--op-accent)`, `var(--op-space-3)`, `var(--op-border)`).
- **CSS Classes**: Opseron UI Kit class system throughout:
  - Layout: `op-page`, `op-page-header`, `op-page-title`, `op-page-subtitle`, `op-header-actions`, `op-section-card`, `op-card__header`
  - Tables: `DataTable` component from `@shared/components/data/DataTable`
  - Forms: `op-input`, `op-select`, `op-form-group`, `op-form-label`, `op-form-field`, `op-form-field__label`, `op-form-grid--{2,3}`, `op-form-actions`
  - Buttons: `op-btn`, `op-btn--{primary,ghost,sm}`
  - Badges: `op-badge`, `op-badge--{success,warning,danger,neutral,info}`
  - Stats: `op-stats-grid`, `op-stat-card`, `op-stat-card__label`, `op-stat-card__value`
  - Filters: `op-filter-bar`
  - Feedback: `op-alert--danger`, `op-spinner`, `op-empty-state`
  - Text: `op-text-base`, `op-text-sm`, `op-text-muted`, `op-font-semibold`
  - Grid: `op-grid--{2,3}`
- **Shared CSS**: `global.css`, `components.css`, `utilities.css` from `@shared/styles`.
- **Inline styles**: Used sparingly for dynamic/proportional values (e.g., tab underlines, gap spacing in complex layouts).

---

## Configuration

### Path Aliases (`tsconfig.json` + `vite.config.ts`)

| Alias | Resolves to |
|-------|-------------|
| `@/*` | `./src/*` |
| `@shared/*` | `../shared/*` |
| `@workspace/api-client-react` | `../../lib/api-client-react/src/index.ts` |

### Vite Proxy (`vite.config.ts`)

```
/api → http://localhost:3000
```

All `/api/*` requests are proxied to the backend server at port 3000 during development.

### Vite Deduplication

Shared dependencies are deduplicated to ensure a single React/Router/Query/i18n instance across microfrontends:
`react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `i18next`, `react-i18next`

---

## How to Run Locally & Build

```bash
# Development server (port 5186)
npm run dev

# Type-check + production build
npm run build

# Preview production build (port 5186)
npm run preview
```

The dev server proxies `/api` requests to `localhost:3000`. Ensure the backend service is running.

---

## Dependencies

### Runtime

| Package | Version | Notes |
|---------|---------|-------|
| `react` | ^18.3.1 | |
| `react-dom` | ^18.3.1 | |
| `react-router-dom` | ^6.27.0 | |
| `react-i18next` | catalog:* | Resolved by workspace catalog |
| `@tanstack/react-query` | catalog:* | Resolved by workspace catalog |
| `@workspace/api-client-react` | workspace:* | Auto-generated API hooks (`useListProducts`, `useListSkus`, `useCreateProduct`, etc.) |
| `axios` | catalog:* | HTTP client for legacy API calls |
| `lucide-react` | catalog:* | Icons |
| `sonner` | catalog:* | Toast notifications |
| `date-fns` | catalog:* | Date formatting (available but not directly imported in catalog code) |

### Dev

| Package | Version |
|---------|---------|
| `@types/react` | ^18.3.12 |
| `@types/react-dom` | ^18.3.1 |
| `@vitejs/plugin-react` | ^4.3.3 |
| `typescript` | ^5.6.3 |
| `vite` | ^5.4.10 |

---

## Widgets

### KPI Widgets (legacy, `src/widgets/index.ts`)

| Widget ID | Display | Endpoint |
|-----------|---------|----------|
| `catalog.total-products` | Total Products count | `GET /api/catalog/stats/total-products` |
| `catalog.active-listings` | Active Listings count | `GET /api/catalog/stats/active-listings` |
| `catalog.out-of-stock` | Out of Stock count | `GET /api/catalog/stats/out-of-stock` |

### Insight Widgets (`src/widgets.ts`)

| Widget ID | Display | Endpoints |
|-----------|---------|-----------|
| `catalog-availability-health` | Catalog Availability (insight with metric, drivers, OOS items, actions) | `/api/catalog/products`, `/api/catalog/products/out-of-stock`, `/api/catalog/products/low-stock`, `/api/catalog/stats/new-this-month` |
| `catalog-product-performance` | Product Performance (ratings, category breakdown, top-rated items) | `/api/catalog/products/top-rated`, `/api/catalog/stats/by-category`, `/api/catalog/products?status=active` |
