# @Opseron/frontend-quotations

> Quotations microfrontend — create, manage, preview, and analyze sales quotations with full CPQ (Configure‑Price‑Quote) support.

## Purpose

The Quotations module handles the entire quote lifecycle: creation (multi‑step wizard with template selection, catalog product search, CPQ rule validation), editing (line‑item builder with SKU/pricing‑tier lookup), detail views (overview, line items, approvals, version history, activity), approval workflows (single/bulk approve/reject with comment), template management (library, visual editor with live preview), analytics (win/loss, cycle time, discount, conversion), expiry management, tax rate settings, e‑signature integration, currency conversion, view tracking, and dashboard widgets.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | React 18.3 with JSX |
| Build | Vite 5.4 + TypeScript 5.6 |
| Routing | react-router-dom 6.27 |
| Data Fetching | TanStack React Query (`@tanstack/react-query`) |
| HTTP | Axios (via `@shared/lib/apiClient`) + `@workspace/api-client-react` |
| i18n | react-i18next + shared i18n config |
| Toasts | sonner |
| Icons | lucide-react |
| Dates | date-fns |
| Styling | CSS custom properties (`--op-*`) + shared stylesheets |

## Architecture

```
quotations/
├── dist/                          # Build output
├── nginx.conf                     # SPA fallback config for container deployment
├── index.html                     # Entry HTML with OpenGraph + Schema.org LD+JSON
├── package.json                   # Package manifest (name: @Opseron/frontend-quotations)
├── tsconfig.json                  # TS config (paths: @/* -> src/*, @shared/* -> ../shared/*)
├── tsconfig.node.json             # TS config for vite.config.ts
├── vite.config.ts                 # Vite config (dev proxy /api -> localhost:3000, module dedupe, aliases)
└── src/
    ├── main.tsx                   # Mount point — BrowserRouter, global CSS, shared i18n
    ├── App.tsx                    # Route definitions + module nav registration + keyboard shortcuts
    ├── index.css                  # Module‑specific CSS (empty — uses shared styles)
    ├── commands.ts                # Command palette registrations
    ├── widgets.ts                 # Dashboard widget definitions (decision‑engine style, 3 widgets)
    ├── api/
    │   └── index.ts               # Raw API functions (customFetch wrapper)
    ├── hooks/
    │   └── index.ts               # Custom hooks (re‑exports + module‑specific hooks)
    ├── components/
    │   ├── index.ts               # Barrel export
    │   ├── QuoteTemplateCard.tsx
    │   ├── QuoteCommentThread.tsx
    │   ├── ViewTrackingBadge.tsx
    │   ├── CurrencySwitcher.tsx
    │   ├── TaxShippingRows.tsx
    │   ├── CPQRuleViolationAlert.tsx
    │   ├── CPQRecommendationCard.tsx
    │   ├── QuoteVersionDiff.tsx
    │   ├── ESignaturePanel.tsx
    │   ├── QuoteAnalyticsChart.tsx
    │   ├── DiscountAnalysisTable.tsx
    │   └── ProductConfigurator.tsx
    ├── pages/
    │   ├── QuotationsList.tsx
    │   ├── QuotationDetail.tsx           # Shell + 5 sub‑tabs (overview, line-items, approvals, versions, activity)
    │   ├── CreateQuotation.tsx           # 4-step wizard (Template → Details → Line Items → Review)
    │   ├── QuotationApprovals.tsx        # Approval queue with single/bulk approve/reject
    │   ├── QuoteTemplateLibrary.tsx
    │   ├── QuoteTemplateEditor.tsx       # Side‑by‑side editor + live preview
    │   ├── QuoteAnalytics.tsx            # 4-tab analytics (win/loss, cycle time, discount, conversion)
    │   ├── CPQRuleBuilder.tsx            # CPQ rule CRUD + simulator + analytics KPIs
    │   ├── QuoteExpiryManager.tsx        # Expiring quotes table + extend‑expiry modal
    │   ├── TaxRateSettings.tsx           # Tax rate CRUD
    │   ├── QuoteBuilder.tsx              # Inline line‑item builder with SKU/pricing lookup
    │   ├── QuotePreview.tsx              # Customer‑facing quote preview with accept/decline
    │   ├── WinLossAnalytics.tsx          # Dedicated win/loss dashboard (overview, trend, reasons, reps)
    │   └── ProductConfiguratorPage.tsx   # Route wrapper for ProductConfigurator modal
    └── widgets/
        ├── index.ts                     # KPI widget registration (legacy registry)
        ├── OpenQuotesWidget.tsx
        ├── WinRateWidget.tsx
        ├── ExpiringQuotesWidget.tsx
        └── AvgQuoteValueWidget.tsx
```

## Routes & Pages

### Route Map (defined in `src/App.tsx`)

| Path | Component | Description |
|------|-----------|-------------|
| `/quotations` | `Navigate → /quotations/list` | Dashboard redirect |
| `/quotations/list` | `QuotationsList` | All quotes with search, status filter, stats bar |
| `/quotations/list/:id` | `QuotationDetail` (shell) | Detail shell with tabs |
| `/quotations/list/:id/overview` | `QuotationOverviewTab` | Summary, e‑sign, currency, comments, actions |
| `/quotations/list/:id/line-items` | `QuotationLineItemsTab` | Line items table + add form |
| `/quotations/list/:id/approvals` | `QuotationApprovalsTab` | Approval history timeline |
| `/quotations/list/:id/versions` | `QuotationVersionsTab` | Version history with diff + restore |
| `/quotations/list/:id/activity` | `QuotationActivityTab` | Activity timeline |
| `/quotations/new` | `CreateQuotation` | 4‑step wizard |
| `/quotations/builder` | `QuoteBuilder` | Standalone builder (no quote loaded) |
| `/quotations/configure` | `ProductConfiguratorPage` | Standalone configurator |
| `/quotations/preview/:id` | `QuotePreview` | Customer‑facing preview |
| `/quotations/:id/build` | `QuoteBuilder` | Builder for specific quote |
| `/quotations/:id/preview` | `QuotePreview` | Preview for specific quote |
| `/quotations/:id/configurator` | `ProductConfiguratorPage` | Configurator for specific quote |
| `/quotations/approvals` | `QuotationApprovals` | Approval queue page |
| `/quotations/templates` | `QuoteTemplateLibrary` | Template library |
| `/quotations/templates/:id/edit` | `QuoteTemplateEditor` | Template editor (id="new" for create) |
| `/quotations/analytics` | `QuoteAnalytics` | 4‑tab analytics |
| `/quotations/win-loss` | `WinLossAnalytics` | Win/loss dashboard |
| `/quotations/expiring` | `QuoteExpiryManager` | Expiry manager |
| `/quotations/expiry` | `Navigate → /quotations/expiring` | Legacy redirect |
| `/quotations/cpq-rules` | `CPQRuleBuilder` | CPQ rule builder |
| `/quotations/tax-rates` | `TaxRateSettings` | Tax rate settings |

## Components

### `QuoteTemplateCard` (`components/QuoteTemplateCard.tsx`)
- **Props**: `template: QuoteTemplate`, `onSelect?`, `onEdit?`, `onDelete?`
- **QuoteTemplate**: `{ id, name, layout, logoUrl?, primaryColor?, thumbnailUrl?, isDefault?, createdAt?, sections? }`
- Displays a visual card with inline SVG thumbnail, layout badge, brand color swatch, and hover overlay with action buttons.

### `QuoteCommentThread` (`components/QuoteCommentThread.tsx`)
- **Props**: `quoteId: string`
- Collapsible internal comments section. Fetches/posts/deletes comments via API. Shows user avatar initials, timestamps, and delete button for own comments or admins.

### `ViewTrackingBadge` (`components/ViewTrackingBadge.tsx`)
- **Props**: `quoteId: string`, `viewedAt?: string | null`, `viewCount?: number`
- Renders a pill showing "Not viewed" or "Viewed N times" with last‑viewed date.

### `CurrencySwitcher` (`components/CurrencySwitcher.tsx`)
- **Props**: `quoteId: string`, `value: string`, `onConverted?: (currency: string) => void`
- Currency select dropdown. Fetches rates, posts conversion on change, shows "Converting…" state.

### `TaxShippingRows` (`components/TaxShippingRows.tsx`)
- **Props**: `currency?: string`, `taxAmount: number`, `shippingAmount: number`, `taxLabel?: string`
- Renders formatted tax and shipping lines (conditionally).

### `CPQRuleViolationAlert` (`components/CPQRuleViolationAlert.tsx`)
- **Props**: `violations: CPQViolation[]`, `onDismiss?: () => void`
- **CPQViolation**: `{ ruleId?, ruleName?, message, severity? ("error"|"warning"), suggestedFix? }`
- Separates errors and warnings into styled alert blocks with dismiss button.

### `CPQRecommendationCard` (`components/CPQRecommendationCard.tsx`)
- **Props**: `rec: CPQRecommendation`, `onApply?: (rec) => void`
- **CPQRecommendation**: `{ ruleId?, ruleName?, productId?, productName?, description?, priceImpact?, currency? }`
- Card with left accent border, product name, description, price impact, and Apply button.

### `QuoteVersionDiff` (`components/QuoteVersionDiff.tsx`)
- **Props**: `versionA: { versionNumber, createdAt, snapshot: QuoteSnapshot }`, `versionB: { ... }`
- **QuoteSnapshot**: `{ quote: { id, title, status, total, subtotal, taxAmount, ... }, lineItems: [...] }`
- Side‑by‑side diff view with color‑coded changes (red removed, green added) for quote fields and line items.

### `ESignaturePanel` (`components/ESignaturePanel.tsx`)
- **Props**: `quoteId: string`, `status: string`, `onSent?: () => void`
- Status indicator with color dot (not_sent/sent/viewed/signed/declined) and Send/Resend button with confirmation flow.

### `QuoteAnalyticsChart` (`components/QuoteAnalyticsChart.tsx`)
- **Props**: `type: QuoteChartType`, `data: ChartDataPoint[]`, `title?`, `formatValue?`, `height?`, `showLabels?`, `isLoading?`
- **QuoteChartType**: `"bar" | "horizontal-bar" | "line" | "win-loss" | "funnel" | "conversion"`
- Pure SVG chart component with no external dependencies. Includes skeleton and empty states.

### `DiscountAnalysisTable` (`components/DiscountAnalysisTable.tsx`)
- **Props**: `data?: DiscountAnalyticsData`, `defaultBreakdown? ("product"|"rep"|"segment")`, `showHeader?`
- Tabbed breakdown (product/rep/segment) with colored discount bars and legend.

### `ProductConfigurator` (`components/ProductConfigurator.tsx`)
- **Props**: `quotationId: string`, `onClose: () => void`
- Full modal with bundle selection, component checkboxes/quantities, discount %, real‑time CPQ simulation (debounced), violation/recommendation display, price breakdown with server‑adjusted price impact, and "Add to Quote" submit. Includes send‑for‑signature button.

## Hooks

### Re‑exported from `@workspace/api-client-react` (via `hooks/index.ts`)
`quotationsKeys`, `useQuotations`, `useQuotation`, `useCreateQuotation`, `useUpdateQuotation`, `useDeleteQuotation`, `useAddQuotationLineItem`, `useDeleteQuotationLineItem`, `useSubmitQuotation`, `useApproveQuotation`, `useRejectQuotation`, `useSendQuotation`, `useDuplicateQuotation`, `useQuotationVersions`, `useQuotationApprovals`, `useQuoteTemplates`, `useCreateQuoteTemplate`, `useUpdateQuoteTemplate`, `useDeleteQuoteTemplate`, `useCpqRules`, `useCreateCpqRule`, `useUpdateCpqRule`, `useDeleteCpqRule`, `useTaxRates`, `useCreateTaxRate`, `useUpdateTaxRate`, `useQuoteWinLossAnalytics`, `useQuoteExpiringList`, `useExtendQuoteExpiry`, `useQuoteDiscountRules`, `useApplyQuoteDiscount`

### Module‑specific (defined in `hooks/index.ts`)

| Hook | Returns | Description |
|------|---------|-------------|
| `useAddLineItem(quotationId)` | `UseMutationResult` | Adds line item, invalidates detail query, toast on success/error |
| `useDeleteLineItem(quotationId)` | `UseMutationResult` | Removes line item, invalidates detail, toast |
| `useBundles()` | `UseQueryResult` | Fetches catalog bundles (`/api/catalog/bundles`) |
| `useConfigureBundle(quotationId)` | `UseMutationResult` | Configures a bundle on a quote, toast |
| `useApplyDiscount(quotationId)` | `UseMutationResult` | Applies discount, warns if approval required |
| `useQuoteTemplate(id)` | `UseQueryResult` | Single template fetch (enabled only when id truthy) |
| `useCpqRule(id)` | `UseQueryResult` | Single CPQ rule fetch (enabled only when id truthy) |
| `useSimulateCpqRules()` | `UseMutationResult` | Simulates CPQ rules against line items + config |
| `useCpqRuleAnalytics()` | `UseQueryResult<CpqAnalyticsData>` | CPQ analytics (mostTriggered, violationRate, avgPriceImpact) |
| `useWinLossAnalytics()` | `UseQueryResult<WinLossData>` | Win/loss analytics with breakdowns |
| `useCycleTimeAnalytics()` | `UseQueryResult<CycleTimeData>` | Cycle time by stage |
| `useDiscountAnalytics()` | `UseQueryResult<DiscountData>` | Discount analytics by product/rep/segment |
| `useConversionRateAnalytics()` | `UseQueryResult<ConversionData>` | Quote‑to‑order conversion rates |
| `useExpiringQuotes()` | `UseQueryResult` | Expiring quotes list |
| `useExtendQuoteExpiry_withToast()` | `UseMutationResult` | Extend expiry with toast feedback |
| `useDeleteTaxRate()` | `UseMutationResult` | Delete tax rate with toast |

## API Layer (`src/api/index.ts`)

All functions use `customFetch` from `@workspace/api-client-react`.

**Quotations CRUD**: `fetchQuotations`, `fetchQuotation`, `createQuotation`, `updateQuotation`, `deleteQuotation`
**Line Items**: `addLineItem`, `updateLineItem`, `deleteLineItem`
**Workflow**: `submitQuotation`, `approveQuotation`, `rejectQuotation`, `sendQuotation`, `duplicateQuotation`
**Bundles/Config**: `fetchBundles`, `configureBundle`
**Discounts**: `fetchDiscountRules`, `applyDiscount`
**Templates**: `fetchQuoteTemplates`, `fetchQuoteTemplate`, `createQuoteTemplate`, `updateQuoteTemplate`, `deleteQuoteTemplate`, `applyQuoteTemplate`
**Analytics**: `fetchWinLossAnalytics`, `fetchCycleTimeAnalytics`, `fetchDiscountAnalytics`, `fetchConversionRateAnalytics`
**CPQ Rules**: `fetchCpqRules`, `fetchCpqRule`, `createCpqRule`, `updateCpqRule`, `deleteCpqRule`, `simulateCpqRules`, `fetchCpqRuleAnalytics`
**Expiry**: `fetchExpiringQuotes`, `extendQuoteExpiry`
**Tax**: `fetchTaxRates`, `createTaxRate`, `updateTaxRate`, `deleteTaxRate`
**Comments**: `fetchQuoteComments`, `addQuoteComment`, `deleteQuoteComment`
**Tracking**: `fetchQuoteViewEvents`, `trackQuoteView`
**Currency**: `fetchCurrencies`, `convertQuoteCurrency`
**Tax Calc**: `calculateQuoteTax`
**E‑Sign**: `sendESignRequest`

## State Management

- **Server state**: TanStack React Query (query keys follow the pattern `["quotations", ...]`, `["quote-templates", ...]`, `["cpq-rules", ...]`, etc.)
- **Query key helpers**: `quotationsKeys` from `@workspace/api-client-react` (provides `.all()`, `.detail(id)`, `.templates()`, `.cpqRules()`, `.analytics(type)`, `.taxRates()`, `.expiring()`)
- **Local UI state**: `useState` for wizard steps, form fields, filters, modals, selections
- **Mutations** use `onSuccess`/`onError` callbacks with `queryClient.invalidateQueries` and `toast` notifications

## Styling

- **Global tokens**: `--op-*` CSS custom properties from shared global CSS
- **Utility classes**: `op-section-card`, `op-btn`, `op-btn--*`, `op-badge`, `op-input`, `op-table`, `op-modal-*`, `op-page-*`, `op-filter-bar`, `op-grid--*`, `op-skeleton`, `op-spinner`, `op-empty-state`, `op-stats-bar`, etc.
- **Module‑specific CSS**: `src/index.css` (empty — overrides intentionally avoided)
- **No CSS‑in‑JS**: All components use inline `style` props with CSS variable references
- **Component library grid**: responsive grid utilities (`grid-2`, `grid-3`, `grid-4`, `grid-weighted`, `layout-sidebar`)

## Configuration

### Vite (`vite.config.ts`)
- Dev server on port `5178`
- API proxy: `/api` → `http://localhost:3000`
- Module dedupe: react, react-dom, react-router-dom, @tanstack/react-query, i18next, react-i18next
- Aliases: `@` → `./src`, `@shared` → `../shared`

### TypeScript (`tsconfig.json`)
- Target: ES2020, JSX: react-jsx
- Path aliases: `@/*` → `./src/*`, `@shared/*` → `../shared/*`
- Strict mode enabled

### Nginx (`nginx.conf`)
- SPA fallback (all routes serve `index.html`)

## Dashboard Widgets

### Legacy KPI Widgets (registered via `widgets/index.ts`)

| Widget ID | Title | Type | Fetch Endpoint | Renderer |
|-----------|-------|------|---------------|----------|
| `quotations.open-quotes` | Open Quotes | kpi | `/api/quotations/stats/open` | `OpenQuotesWidget` (KpiRenderer) |
| `quotations.win-rate` | Win Rate | kpi | `/api/quotations/stats/win-rate` | `WinRateWidget` (GaugeRenderer) |
| `quotations.expiring-soon` | Expiring Soon | kpi | `/api/quotations/stats/expiring-soon` | `ExpiringQuotesWidget` (KpiRenderer) |
| `quotations.avg-value` | Avg Quote Value | kpi | `/api/quotations/stats/avg-value` | `AvgQuoteValueWidget` (KpiRenderer) |

### Decision‑Engine Insight Widgets (registered via `widgets.ts`)

| Widget ID | Title | Fetch Strategy | Renderer |
|-----------|-------|---------------|----------|
| `quotations-pipeline-health` | Quote Pipeline Health | 5 parallel API calls | `InsightRenderer` |
| `quotations-win-rate` | Quote Win Rate | 3 parallel API calls | `InsightRenderer` |
| `quotations-expiry-risk` | Expiry Risk | 3 parallel API calls | `InsightRenderer` |

## Commands (`commands.ts`)

14 command palette entries covering navigation to list, new, builder, preview, approvals, expiring, analytics, win/loss, templates, filtered views, and CPQ rules.

## Keyboard Shortcuts (`App.tsx`)

| Keys | Description |
|------|-------------|
| `N` | New Quote |
| `Ctrl+K` | Command Palette |
| `?` | Keyboard Shortcuts |
| `G then L` | Go to List |
| `G then A` | Go to Approvals |
| `G then T` | Go to Templates |
| `G then W` | Go to Win/Loss |
| `G then R` | Go to CPQ Rules |
| `Esc` | Close modal/panel |
| `/` | Focus search |

## Local Development

```bash
# Start dev server (port 5178)
npm run dev

# Type-check + build
npm run build

# Preview production build
npm run preview
```

The dev server proxies `/api` requests to `http://localhost:3000` (the API gateway).

## Dependencies

### Production
- `@tanstack/react-query` — server state management
- `@workspace/api-client-react` — workspace‑scoped React Query hooks + customFetch
- `axios` — HTTP client
- `date-fns` — date formatting/calculation
- `lucide-react` — icon library
- `react`, `react-dom` — v18.3
- `react-i18next` — internationalization
- `react-router-dom` — v6 routing
- `sonner` — toast notifications

### Development
- `@types/react`, `@types/react-dom` — type definitions
- `@vitejs/plugin-react` — Vite React plugin
- `typescript` — v5.6
- `vite` — v5.4 build tool
