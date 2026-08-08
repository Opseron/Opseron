# @Opseron/frontend-developer

The **Developer** microfrontend for the Opseron platform — a comprehensive toolkit for managing platform extensions, integrations, and developer resources. Exposes a tabbed navigation under the `/developer` route in the shell.

---

## Table of Contents

- [Purpose](#purpose)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Folder Tree](#folder-tree)
- [Routes / Pages](#routes--pages)
- [Components](#components)
- [Contexts / Providers](#contexts--providers)
- [Hooks](#hooks)
- [State Management](#state-management)
- [Styling](#styling)
- [Widgets](#widgets)
- [Configuration](#configuration)
- [Local Development](#local-development)
- [Dependencies](#dependencies)

---

## Purpose

This microfrontend enables developers and admins to:

- **API Keys** — Create, list, detail, revoke, and manage rate limits for programmatic access credentials.
- **Webhooks** — Register outbound webhooks, view delivery history, replay deliveries, manage a dead-letter queue.
- **Plugins** — Browse available/installed/marketplace plugins, install with scope consent, disable, deactivate, uninstall, view events.
- **OAuth Apps** — Register OAuth 2.0 applications with redirect URIs and scopes.
- **Integrations** — Connect external services (Microsoft 365, Outlook, Teams, Salesforce, Slack, Stripe, Xero, Discord, Telegram, WhatsApp, Gmail) with credential management, test, sync, and disconnect.
- **ETL Pipelines** — Visual data pipeline builder using React Flow with source/transform/destination nodes, run, and status tracking.
- **Event Stream** — Live platform event feed with cursor-based pagination, filtering (event type, aggregate type), and replay-to-webhook.
- **Extensions** — Marketplace browsing, install/uninstall/toggle, custom extension builder with JSON manifest + runtime code editor and live preview.

---

## Tech Stack

| Layer           | Technology                                                   |
|-----------------|--------------------------------------------------------------|
| Framework       | React 18.3, TypeScript 5.6                                   |
| Build           | Vite 5.4, `@vitejs/plugin-react`                             |
| Routing         | React Router DOM v6                                          |
| Data Fetching   | TanStack React Query v5 (`@tanstack/react-query`)            |
| HTTP            | Axios (custom instances via `@shared/lib/apiClient`)         |
| i18n            | react-i18next with shared i18n config                        |
| Flow Builder    | `@xyflow/react` (React Flow v12)                             |
| UI Framework    | Shared Opseron UI Kit (`--op-*` design tokens)               |
| Notifications   | sonner                                                       |
| Date Utils      | date-fns                                                     |
| Icons           | lucide-react + custom `IntegrationIcon` / `ExtensionIcon`    |

---

## Architecture

The developer module is a **Vite-based microfrontend** loaded inside the Opseron shell (`frontend/shell`).

### Integration Points

- **Shell Layout**: Renders inside `<div className="module-layout">` with `<main className="module-content">`.
- **Nav Registration**: `useRegisterModuleNav("developer", DEVELOPER_SUBNAV, "tabs")` registers tab navigation in the shell.
- **Widget Registration**: `widgets.ts` and `widgets/index.ts` register dashboard widgets via `registerModuleWidgets` from the shell.
- **Shared Libraries**: Uses `@shared/` aliases for UI kit components, hooks, API client, extensions registry, and authentication.
- **API Client**: Auto-generated React Query hooks from `@workspace/api-client-react` for CRUD endpoints.
- **Backend Proxy**: Vite dev server proxies `/api` to `http://localhost:3000`.

### Lazy Loading

All 15 page components are imported via `React.lazy()` for code splitting. Each page produces its own chunk in the production build.

---

## Folder Tree

```
frontend/developer/
├── dist/                        # Production build output
├── node_modules/
├── src/
│   ├── pages/
│   │   ├── ApiKeysList.tsx           # List + create API keys
│   │   ├── ApiKeyDetail.tsx          # Single API key detail, rate limit, usage
│   │   ├── WebhooksList.tsx          # List + create webhooks, send test
│   │   ├── WebhookDetail.tsx         # Webhook detail + delivery history + replay
│   │   ├── WebhookDlq.tsx            # Dead-letter queue for failed deliveries
│   │   ├── PluginsList.tsx           # Plugin grid + install/register modals + side panel
│   │   ├── PluginDetail.tsx          # Plugin detail + activity log + SDK info
│   │   ├── IntegrationsList.tsx      # Connector catalogue grid + config modal
│   │   ├── OAuthAppsList.tsx         # OAuth app list + create form
│   │   ├── ExtensionsMarketplace.tsx # Marketplace grid with search + category filters
│   │   ├── ExtensionDetail.tsx       # Extension detail with install/uninstall/toggle
│   │   ├── ExtensionBuilder.tsx      # Custom extension code editor + JSON manifest + preview
│   │   ├── CustomExtensions.tsx      # List of installed/custom extensions
│   │   ├── EventStream.tsx           # Live event feed with cursor pagination + replay
│   │   ├── ETLPipelineList.tsx       # Pipeline list with create modal + status indicators
│   │   └── ETLBuilder.tsx            # Visual pipeline builder (React Flow canvas)
│   ├── widgets.ts                    # Insight-style dashboard widgets (decision engine)
│   ├── widgets/
│   │   └── index.ts                  # KPI/chart dashboard widgets
│   ├── App.tsx                       # Root: QueryClientProvider + Routes + nav registration
│   ├── main.tsx                      # Entry: StrictMode + BrowserRouter + shared CSS imports
│   └── index.css                     # Module-specific token-based styles (minimal)
├── index.html                        # Vite entry HTML
├── nginx.conf                        # Nginx SPA fallback config
├── package.json
├── tsconfig.json
├── tsconfig.node.json
└── vite.config.ts
```

---

## Routes / Pages

All routes are nested under `/developer`. The index route (`/developer`) redirects to `/developer/api-keys`.

| Route                          | Page                  | Description                                            |
|--------------------------------|-----------------------|--------------------------------------------------------|
| `/developer`                   | —                     | Redirects to `/developer/api-keys`                     |
| `/developer/api-keys`          | ApiKeysList           | List, create, revoke API keys                          |
| `/developer/api-keys/:id`      | ApiKeyDetail          | Detail view, rate limit editing, usage window          |
| `/developer/webhooks`          | WebhooksList          | List, create, delete, send test delivery               |
| `/developer/webhooks/:id`      | WebhookDetail         | Delivery history table + replay per delivery           |
| `/developer/webhooks/dlq`      | WebhookDlq            | Dead-letter queue entries with resolve action          |
| `/developer/plugins`           | PluginsList           | Tabbed grid (available/installed/marketplace)          |
| `/developer/plugins/:id`       | PluginDetail          | Scopes, activity log, SDK resources, disable/uninstall |
| `/developer/integrations`      | IntegrationsList      | Connector catalogue by category + config modal          |
| `/developer/etl`               | ETLPipelineList       | Pipeline cards with create modal + delete              |
| `/developer/etl/:id`           | ETLBuilder            | Visual React Flow canvas with node palette + config    |
| `/developer/events`            | EventStream           | Live event feed with filters + replay-to-webhook       |
| `/developer/extensions`        | ExtensionsMarketplace | Marketplace grid with search + category pills          |
| `/developer/extensions/:id`    | ExtensionDetail       | Manifest info, slots, enable/disable, install/uninstall|
| `/developer/extensions/custom` | CustomExtensions      | Installed extensions list, enable/disable, edit        |
| `/developer/extensions/builder`| ExtensionBuilder      | JSON manifest + code editors with live preview         |
| `/developer/oauth-apps`        | OAuthAppsList         | OAuth2 app registration + list                         |

---

## Components

### Page-Level Components

#### `ApiKeysList`
| Prop/State   | Type            | Description                     |
|-------------|-----------------|----------------------------------|
| `form`       | `{ name, description, scopes, rateLimit }` | New key creation form state |
| `showForm`   | `boolean`       | Toggle create form visibility   |
| `createdKey` | `string \| null` | Displays newly created key once |
| `scopeError` | `boolean`       | Validation: at least 1 scope    |

#### `ApiKeyDetail`
| State     | Type     | Description                   |
|-----------|----------|-------------------------------|
| `editingLimit` | `boolean` | Inline rate limit editing |
| `limitValue`   | `number`  | Editable rate limit value |

#### `WebhooksList`
| State      | Type                            | Description                         |
|------------|---------------------------------|-------------------------------------|
| `form`     | `{ targetUrl, eventTypes, signingSecret }` | New webhook form        |
| `testModal`| `TestModalState`                | Send test delivery modal state      |
| `testResult`| `{ success, message } \| null` | Test delivery result alert          |

#### `WebhookDetail`
| State            | Type                  | Description                         |
|------------------|-----------------------|-------------------------------------|
| `localDeliveries`| `WebhookDelivery[]`   | Optimistic prepend on replay        |

#### `WebhookDlq`
| State     | Type     | Description                   |
|-----------|----------|-------------------------------|
| `entries` | `DlqEntry[]` | DLQ entries fetched from API |

#### `PluginsList`
| Prop/State      | Type                   | Description                           |
|-----------------|------------------------|---------------------------------------|
| `tab`           | `"available" \| "installed" \| "marketplace"` | Tab filter for plugin grid |
| `selected`      | `PluginRec \| null`    | Currently selected plugin (side panel)|
| `modal`         | `InstallModalState`    | Install confirmation + scope consent  |
| `registerModal` | `RegisterModalState`   | Register new plugin form              |

#### `PluginCard` (internal, rendered inside `PluginsList`)
| Prop       | Type         | Description               |
|------------|--------------|---------------------------|
| `plugin`   | `PluginRec`  | Plugin record             |
| `onInstall`| `() => void` | Trigger install flow      |
| `onManage` | `() => void` | Navigate to detail        |
| `onDisable`| `() => void` | Disable plugin            |
| `onOpen`   | `() => void` | Open side panel           |

#### `PluginDetail`
| State           | Type                    | Description                     |
|-----------------|-------------------------|----------------------------------|
| `confirmAction` | `"disable" \| "uninstall" \| null` | Confirmation dialog action |

#### `IntegrationsList`
| State         | Type                              | Description                        |
|---------------|-----------------------------------|------------------------------------|
| `configuring` | `ConnectorDef \| null`            | Currently configuring connector    |
| `form`        | `Record<string, string>`          | Credential field values            |
| `testResult`  | `{ ok, message } \| null`        | Test connection result             |
| `testing`     | `string \| null`                  | Connector ID being tested          |

#### `IntegrationCard` (internal)
| Prop         | Type         | Description                 |
|--------------|--------------|-----------------------------|
| `def`        | `ConnectorDef` | Connector definition      |
| `connected`  | `boolean`    | Is connected?               |
| `testing`    | `boolean`    | Currently testing           |
| `syncing`    | `boolean`    | Currently syncing           |
| `onConnect`  | `() => void` | Open config modal           |
| `onTest`     | `() => void` | Test connection             |
| `onSync`     | `() => void` | Trigger sync                |
| `onDisconnect`| `() => void`| Delete connector            |

#### `OAuthAppsList`
| State       | Type                                    | Description                     |
|-------------|-----------------------------------------|---------------------------------|
| `form`      | `{ name, description, redirectUris, scopes, isPublic }` | Create form |
| `createdApp`| `{ clientId, clientSecret } \| null`   | Show credentials once           |

#### `ExtensionsMarketplace`
| State/Prop | Type                                    | Description                      |
|------------|-----------------------------------------|----------------------------------|
| `query`    | `string`                                | Search filter text               |
| `cat`      | `"All" \| ExtensionCategory`            | Active category pill             |
| `filtered` | `ExtensionManifest[]`                   | Filtered/sorted extension list   |
| `installedIds` | `Set<string>`                     | IDs of installed extensions      |

#### `ExtensionCard` (internal)
| Prop         | Type                                                  | Description             |
|--------------|-------------------------------------------------------|-------------------------|
| `ext`        | `ExtensionManifest`                                   | Extension manifest      |
| `installed`  | `boolean`                                             | Installation status     |
| `onClick`    | `() => void`                                          | Navigate to detail      |
| `onInstall`  | `(e, ext) => void`                                    | Install handler         |
| `onUninstall`| `(e, ext) => void`                                    | Uninstall handler       |

#### `ExtensionDetail`
No local state beyond derived memoized values. Uses `confirm()` dialog for uninstall.

#### `ExtensionBuilder`
| State         | Type                  | Description                    |
|---------------|-----------------------|--------------------------------|
| `manifestJson`| `string`              | Editable JSON manifest         |
| `code`        | `string`              | Editable runtime JS code       |
| `error`       | `string \| null`      | Compile/save error             |
| `preview`     | `string`              | Rendered preview HTML          |

#### `Pane` (internal helper)
| Prop      | Type                     | Description            |
|-----------|--------------------------|------------------------|
| `title`   | `string`                 | Section heading        |
| `icon`    | `React.ReactNode` (opt)  | Icon before title      |
| `children`| `React.ReactNode`        | Content                |

#### `CustomExtensions`
No per-component props (page-level). Uses shared extension hooks.

#### `EventStream`
| State            | Type                                 | Description                           |
|------------------|--------------------------------------|---------------------------------------|
| `filters`        | `{ eventType, aggregateType }`       | Unapplied filter values               |
| `applied`        | `{ eventType, aggregateType }`       | Applied filter values                 |
| `cursor`         | `string \| undefined`                | Pagination cursor                     |
| `allEvents`      | `PlatformEvent[]`                    | Accumulated events list               |
| `nextCursor`     | `string \| null`                     | Next page cursor                      |
| `replayModal`    | `{ open, event }`                    | Replay event modal state              |
| `selectedWebhookId` | `string`                          | Webhook target for replay             |
| `replayResult`   | `{ success, message } \| null`       | Replay result alert                   |

#### `ETLPipelineList`
| State     | Type     | Description                    |
|-----------|----------|--------------------------------|
| `showCreate`| `boolean` | Toggle create modal          |
| `newName` | `string` | New pipeline name              |
| `newDesc` | `string` | New pipeline description       |

#### `ETLBuilder`
| State            | Type                              | Description                          |
|------------------|-----------------------------------|--------------------------------------|
| `nodes`          | `Node<PipelineNodeData>[]`        | React Flow nodes                     |
| `edges`          | `Edge[]`                          | React Flow edges                     |
| `pipelineName`   | `string`                          | Editable pipeline name               |
| `selectedNodeId` | `string \| null`                  | Selected node for config panel       |
| `runResult`      | `{ status, recordsProcessed, errorCount } \| null` | Last run result |
| `running`        | `boolean`                         | Pipeline execution in progress       |

#### `ETLNode` (custom React Flow node)
| Prop       | Type              | Description              |
|------------|-------------------|--------------------------|
| `data`     | `PipelineNodeData`| Node type, label, config |
| `selected` | `boolean` (opt)   | Selection state          |
| `getIcon`  | `(type) => string`| Icon resolver            |
| `getLabel` | `(type) => string`| Label resolver           |

#### `NodeConfigPanel` (right sidebar in ETLBuilder)
| Prop       | Type                                    | Description               |
|------------|-----------------------------------------|---------------------------|
| `node`     | `Node<PipelineNodeData>`                | Selected node             |
| `onChange` | `(id, config) => void`                  | Update node config        |
| `onClose`  | `() => void`                            | Close panel               |

#### `Field`, `SelectField`, `TextareaField`, `NodeLabelField` (form helpers in ETLBuilder)
| Prop         | Type       | Description                 |
|--------------|------------|-----------------------------|
| `label`      | `string`   | Field label                 |
| `value`      | `string`   | Current value               |
| `onChange`   | `(v: string) => void` | Value change handler |
| `placeholder`| `string` (opt) | Placeholder text       |

#### `MappingsEditor`, `ConditionsEditor`, `AggregatesEditor` (ETLBuilder sub-editors)
| Prop       | Type                                                                 | Description            |
|------------|----------------------------------------------------------------------|------------------------|
| `mappings` / `conditions` / `aggregates` | Array of field mapping/condition/aggregate objects | Editable list |
| `onChange` | `(v) => void`                                                        | Change handler         |

---

## Contexts / Providers

The module wraps its content in one provider:

| Provider              | Location in tree    | Purpose                                |
|-----------------------|---------------------|----------------------------------------|
| `QueryClientProvider`  | `App.tsx`           | TanStack React Query context           |

The module consumes these shared contexts/providers (imported from `@shared/`):

| Context/Provider         | Source                                      | Used By                    |
|--------------------------|---------------------------------------------|----------------------------|
| `AuthContext`            | `@shared/contexts/AuthContext`              | IntegrationsList, ETLPipelineList, ETLBuilder |
| `BrowserRouter`          | react-router-dom (in `main.tsx`)            | Entire app                 |

---

## Hooks

### Internal (no custom hooks — all logic uses shared libraries)

### Shared hooks consumed

| Hook                      | Source                                      | Used In                                   |
|---------------------------|---------------------------------------------|-------------------------------------------|
| `useRegisterModuleNav`    | `@shared/hooks/useRegisterModuleNav`        | `App.tsx`                                 |
| `useAuth`                 | `@shared/contexts/AuthContext`              | `IntegrationsList`, `ETLPipelineList`, `ETLBuilder` |
| `useTranslation`          | `react-i18next`                             | All pages                                 |
| `useNavigate`, `useParams`, `useSearchParams` | `react-router-dom` | All pages                        |
| `useQuery`, `useMutation`, `useQueryClient` | `@tanstack/react-query` | All data-fetching pages         |
| `useListApiKeys`, `useCreateApiKey`, `useRevokeApiKey` | `@workspace/api-client-react` | ApiKeysList     |
| `useListWebhooks`, `useCreateWebhook`, `useDeleteWebhook` | `@workspace/api-client-react` | WebhooksList |
| `useInstallPlugin`, `useDisablePlugin` | `@workspace/api-client-react` | PluginsList, PluginDetail |
| `useInstalledExtensions`, `useInstallExtension`, `useUninstallExtension`, `useToggleExtension` | `@shared/extensions/useExtensions` | All extensions pages |
| `customFetch`             | `@workspace/api-client-react`              | ApiKeyDetail, WebhookDetail, EventStream  |
| `useNodesState`, `useEdgesState`, `addEdge` | `@xyflow/react`                 | ETLBuilder                  |

---

## State Management

All server state is managed via **TanStack React Query**:

- **Query keys** use string-based conventions:
  - `developer-api-keys-*`
  - `developer-webhooks-*`
  - `developer-plugins-*`
  - `developer-oauth-apps`
  - `developer-*`
  - `etl-pipelines-*`
  - `etl-pipeline-*`
  - `integrations-*`
  - `platform-events`
  - `webhooks-for-replay`

- **Mutations** invalidate the relevant query keys on success to keep the UI in sync.
- **Optimistic updates**: `WebhookDetail` prepends replayed deliveries locally via `localDeliveries` state array.
- **Refetch intervals**: `EventStream` auto-refreshes every 5 seconds (`refetchInterval: 5000`).
- **Stale time**: Default `staleTime: 30_000` (30s) set globally in `App.tsx`.
- **Retry**: Default `retry: 1`.

Local UI-only state uses `useState` per component (form inputs, modal visibility, selected items, result banners).

---

## Styling

- **Design Tokens**: Uses the Opseron design token system (`--op-*` CSS custom properties).
- **Shared UI Kit CSS**:
  - `frontend/shared/styles/global.css` — Design token definitions and reset
  - `frontend/shared/styles/components.css` — Component-level utility classes
  - `frontend/shared/styles/utilities.css` — Layout helper classes
- **Module-specific**:
  - `src/index.css` — Minimal (only a comment referencing token usage)
  - All styles are applied inline (`style={{}}`) or via shared OP classes (`op-page`, `op-page-header`, `op-section-card`, `op-btn`, `op-btn--*`, `op-badge`, `op-badge--*`, `op-input`, `op-form-group`, `op-alert`, `op-spinner`, `op-table`, `op-page-title`, `op-page-subtitle`, `op-header-actions`, `op-form-label`, `op-form-actions`, `op-section-card__header`, `op-section-card__title`)
- **Grid classes used**: `grid-2` for the ExtensionBuilder two-column layout

---

## Widgets

Two widget registration entry points for the dashboard:

### `src/widgets.ts` — Insight widgets (decision engine)
| Widget ID                    | Type     | Description                          |
|------------------------------|----------|--------------------------------------|
| `developer-api-health`       | `insight`| API health: calls, error rate, latency, trend, drivers |
| `developer-integration-risk` | `insight`| Integration risk: webhooks, API keys, recent errors |

Both use `InsightRenderer` and `registerModuleWidgets` with required roles `["admin", "developer"]` and permissions `["developer:read"]`.

### `src/widgets/index.ts` — KPI/Chart widgets (legacy registry)
| Widget ID                     | Type           | Description                |
|-------------------------------|----------------|----------------------------|
| `developer.api-calls-24h`     | `kpi`          | API calls count (24h)      |
| `developer.error-rate`        | `kpi`          | Error rate percentage      |
| `developer.call-volume-trend` | `area-chart`   | Call volume over time      |
| `developer.endpoint-usage`    | `bar-chart`    | Top endpoints by calls     |

Uses `KpiRenderer`, `AreaChartRenderer`, `BarChartRenderer` from shared widget components.

---

## Configuration

### `vite.config.ts`
- **Plugin**: `@vitejs/plugin-react`
- **Aliases**: `@shared` → `../shared`, `@` → `./src`
- **Dedupe**: Ensures singleton instances of `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `i18next`, `react-i18next`
- **Dev proxy**: `/api → http://localhost:3000`

### `tsconfig.json`
- Target: `ES2020`, JSX: `react-jsx`, strict mode
- Path aliases: `@shared/*` → `../shared/*`, `@workspace/api-client-react` → `../../lib/api-client-react/src/index.ts`

### `nginx.conf`
- Single-page app fallback: serves `index.html` for all routes

### `index.html`
- Title: "Opseron – Developer"
- Entry: `/src/main.tsx`

---

## Local Development

```bash
# From frontend/developer/
npm run dev      # Starts Vite dev server on port 5187
npm run build    # TypeScript check + Vite production build
npm run preview  # Preview production build on port 5187
```

The dev server proxies `/api` requests to `http://localhost:3000`.

### Module Discovery

The shell loads this microfrontend as a federated module. The developer module registers:
- Navigation tabs via `useRegisterModuleNav("developer", ...)`
- Dashboard widgets via `registerModuleWidgets("developer", ...)`
- Extension components via `import "@shared/extensions/registerComponents"`

---

## Dependencies

### Runtime (`dependencies`)
| Package                          | Version   | Purpose                          |
|----------------------------------|-----------|----------------------------------|
| `@tanstack/react-query`          | catalog:* | Server state management          |
| `@workspace/api-client-react`    | workspace:* | Auto-generated API React hooks |
| `@xyflow/react`                  | catalog:* | Visual pipeline builder canvas   |
| `axios`                          | catalog:* | HTTP client                      |
| `date-fns`                       | catalog:* | Date formatting utilities        |
| `lucide-react`                   | catalog:* | Icon library                     |
| `react`                          | ^18.3.1   | UI framework                     |
| `react-dom`                      | ^18.3.1   | DOM renderer                     |
| `react-i18next`                  | catalog:* | Internationalization             |
| `react-router-dom`               | ^6.27.0   | Routing                          |
| `sonner`                         | catalog:* | Toast notifications              |

### Dev Dependencies
| Package                          | Version   | Purpose                          |
|----------------------------------|-----------|----------------------------------|
| `@types/react`                   | ^18.3.12  | React type definitions           |
| `@types/react-dom`               | ^18.3.1   | ReactDOM type definitions        |
| `@vitejs/plugin-react`           | ^4.3.3    | Vite React plugin                |
| `typescript`                     | ^5.6.3    | TypeScript compiler              |
| `vite`                           | ^5.4.10   | Build tool and dev server        |
