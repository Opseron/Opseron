# `@Opseron/frontend-knowledge` — Knowledge Management Microfrontend

A microfrontend module for Opseron's knowledge base system. Provides full CRUD for articles and categories, a public-facing knowledge portal, version history with restore, dashboard insight widgets, and shell integration (navigation, command palette, keyboard shortcuts).

---

## Tech Stack

| Layer              | Technology                                                          |
| ------------------ | ------------------------------------------------------------------- |
| Framework          | React 18.3                                                          |
| Language           | TypeScript 5.6 (strict mode)                                        |
| Bundler            | Vite 5.4 + `@vitejs/plugin-react`                                  |
| Routing            | react-router-dom v6 (`BrowserRouter`, `Routes`, `Route`, `Navigate`) |
| Data Fetching      | TanStack React Query (queries + mutations with cache invalidation)  |
| HTTP Client        | Axios (via `@shared/lib/apiClient`), `customFetch` (via `@workspace/api-client-react`) |
| Styling            | Opseron Design System (`--op-*` tokens, `op-*` utility classes)     |
| Internationalisation | react-i18next (i18n shared instance from `@shared/src/i18n`)      |
| Icons              | lucide-react                                                        |
| Dates              | date-fns                                                            |
| Notifications      | sonner (toast)                                                      |
| Widget Renderers   | Shell-hosted components: `InsightRenderer`, `KpiRenderer`, `AreaChartWidget`, `BarChartWidget` |

---

## Architecture

```
knowledge/
├── dist/                              # Vite production build
├── node_modules/                      # Dependencies
├── src/
│   ├── api/
│   │   └── index.ts                   # Low-level API functions (customFetch wrappers)
│   ├── hooks/
│   │   └── index.ts                   # Custom React Query hooks (re-exports + module-specific)
│   ├── pages/
│   │   ├── ArticleEditor.tsx          # Create + Edit article (primary editor)
│   │   ├── ArticlesList.tsx           # Grid article listing with search/filter
│   │   ├── ArticleVersions.tsx        # Version history list with preview + restore
│   │   ├── ArticleView.tsx            # Single article detail with feedback
│   │   ├── CategoryManagement.tsx     # Nested category tree CRUD
│   │   ├── CreateArticle.tsx          # Legacy article creation (simplified)
│   │   └── KnowledgePortal.tsx        # Public-facing (tenant-scoped) help centre
│   ├── widgets/
│   │   └── index.ts                   # KPI + chart widget registrations for dashboard
│   ├── App.tsx                        # Root component, route definitions, nav/command/keyboard setup
│   ├── commands.ts                    # Command palette entries (PlatformCommand[])
│   ├── index.css                      # Module-specific styles (currently empty)
│   ├── main.tsx                       # Entry point (React 18 createRoot + providers)
│   └── widgets.ts                     # Insight-type widget registrations (deflection + content value)
├── index.html                         # SPA entry HTML
├── nginx.conf                         # NGINX config for production SPA serving
├── package.json                       # Dependencies and scripts
├── tsconfig.json                      # TypeScript config (paths @/ → src/, @shared/ → ../shared/)
├── tsconfig.node.json                 # TS config for Vite config file
└── vite.config.ts                     # Vite config (proxy /api → localhost:3000, dedupe, aliases)
```

### Module Integration

The knowledge module integrates into the Opseron shell via:

- **`useRegisterModuleNav("knowledge", ...)`** — registers tab navigation (`Dashboard`, `Articles`, `Categories`, `Portal`) in the shell's module nav bar.
- **`KeyboardShortcutsPanel`** — displays module-specific keyboard shortcuts from `KNOWLEDGE_SHORTCUTS`.
- **`commands.ts`** — exported `PlatformCommand[]` consumed by the shell's command palette.
- **`widgets.ts`** / `src/widgets/index.ts` — registers insight and KPI widgets with the shell's `widgetRegistry` for the dashboard.

---

## Routes / Pages

All routes are declared in `src/App.tsx:44-57` using `React.lazy` for code splitting.

| Path                           | Page Component       | Description                                        |
| ------------------------------ | -------------------- | -------------------------------------------------- |
| `/knowledge`                   | Navigate → articles  | Root redirects to `/knowledge/articles`             |
| `/knowledge/articles`          | `ArticlesList`       | Grid of all articles with search + status KPIs      |
| `/knowledge/articles/new`      | `ArticleEditor`      | Full-featured create form (type, category, tags, content, public toggle) |
| `/knowledge/articles/:id`      | `ArticleView`        | Single article detail with metadata, content, feedback buttons |
| `/knowledge/articles/:id/edit` | `ArticleEditor`      | Edit existing article (same component, pre-filled)  |
| `/knowledge/articles/:id/versions` | `ArticleVersions` | Version history list, preview modal, restore with confirmation |
| `/knowledge/categories`        | `CategoryManagement` | Nested category tree (up to 3 levels) with add/edit/delete |
| `/knowledge/portal`            | `KnowledgePortal`    | Public help centre (tenant-scoped, search + article cards) |
| `/knowledge/new`               | `CreateArticle`      | Legacy simplified create form                      |
| `/knowledge/:id`               | `ArticleView`        | Legacy article view                                |
| `/knowledge/:id/edit`          | `CreateArticle`      | Legacy edit (redirects to simpler editor)          |
| `/knowledge/:id/versions`      | `ArticleVersions`    | Legacy versions route                              |

---

## Components

### Page Components (src/pages/)

#### `ArticlesList`
| Prop (via `ListPageLayout`) | Type | Description |
|-----------------------------|------|-------------|
| `title` | `string` | Page heading — "Knowledge Base" |
| `subtitle` | `string` | Subheading text |
| `icon` | `LucideIcon` | `BookOpen` icon |
| `onCreateNew` | `() => void` | Navigates to `/knowledge/new` |
| `createButtonLabel` | `string` | "New Article" |
| `searchValue` | `string` | Bound to search input |
| `onSearchChange` | `(v: string) => void` | Search handler |
| `searchPlaceholder` | `string` | "Search articles…" |
| `isLoading` | `boolean` | Shows spinner when true |
| `showEmptyState` | `boolean` | Shows empty state when true |
| `emptyState` | `{ icon, title, description, actions }` | Empty state content |

Renders a stats strip (total / published / draft counts) then an auto-fill grid of article cards.

#### `ArticleView`
| Internal | Source |
|----------|--------|
| `useParams().id` | Route param `:id` |
| `useArticle(id)` | TanStack Query — fetches article |
| `useSubmitFeedback(id)` | Mutation — POST `/articles/:id/feedback` |

Displays: category badge, tags, title, author, updated date, view count, content (innerHTML with `<br/>` line breaks), helpfulness feedback buttons.

#### `ArticleEditor`
| Internal | Source |
|----------|--------|
| `useParams().id` | Route param `:id` (undefined = create mode) |
| `useArticle(id)` | TanStack Query — fetches existing article |
| `useCreateArticle()` | Mutation — POST |
| `useUpdateArticle()` | Mutation — PATCH |
| `useCategories()` | TanStack Query — fetches category list |

State: `{ title, content, summary, categoryId, tags, isPublic, type, status }` — pre-filled in edit mode via `useEffect`. Submit triggers Save Draft or Publish with cache invalidation and navigation.

#### `CreateArticle` (Legacy)
Simpler form: title, type, category, tags, content, status. Uses `useCreateArticle` + `useCategories`. Navigates to `/knowledge/:id` on success.

#### `ArticleVersions`
| Internal | Source |
|----------|--------|
| `useParams().id` | Route param `:id` |
| `useQuery(["article-versions", id])` | Fetches versions list |
| `restoreMutation` | POST `/versions/:versionId/restore` |

Displays sorted version list (newest first) with "Latest" badge. Two modals: **Preview** (overlay with version content) and **Restore confirm** (creates new version from historic).

#### `CategoryManagement`
| Internal | Source |
|----------|--------|
| `useQuery(["knowledge-categories"])` | Fetches all categories |
| `createMutation` | POST `/api/knowledge/categories` |
| `updateMutation` | PATCH `/api/knowledge/categories/:id` |
| `deleteMutation` | DELETE `/api/knowledge/categories/:id` |

Renders a nested table (up to 3 levels via recursive `CategoryRow`). Inline form for add/edit sub-categories. Fields: name, description, parent category.

#### `KnowledgePortal`
| Internal | Source |
|----------|--------|
| `useParams().tenantSlug` | Route param `:tenantSlug` |
| `useQuery(["knowledge-portal", tenantSlug, ...])` | Fetches public articles with 300ms debounced search |

Renders: hero header with search, article cards (title, summary, type badge, date, helpfulness stats, tags, "Read" link). Handles loading / error / empty states.

### Shared Components Consumed

| Component | Source | Usage |
|-----------|--------|-------|
| `ListPageLayout` | `@shared/components/ListPageLayout` | ArticlesList layout wrapper |
| `FormField` | `@shared/components/forms/FormField` | CreateArticle, ArticleEditor form fields |
| `InsightRenderer` | Shell's `widgets/renderers/InsightRenderer` | widgets.ts insight widgets |
| `KpiRenderer` | `@shared/components/widgets/KpiRenderer` | total-articles, helpfulness-score |
| `AreaChartWidget` | `@shared/components/widgets/AreaChartWidget` | views-trend chart |
| `BarChartWidget` | `@shared/components/widgets/BarChartWidget` | top-search-terms chart |
| `KeyboardShortcutsPanel` | `@shared/components/KeyboardShortcutsPanel` | Shortcuts modal |

---

## Contexts / Providers

No module-specific contexts are defined. The module relies on these shared providers (set up in the shell or `main.tsx`):

| Provider | Source | Role |
|----------|--------|------|
| `BrowserRouter` | `react-router-dom` | Client-side routing |
| `QueryClientProvider` | `@tanstack/react-query` | Cache + request lifecycle (shell-level) |
| `I18nextProvider` | `react-i18next` | Translation (shared i18n instance) |
| `Toaster` | `sonner` | Toast notifications |

---

## Hooks

### Re-exported from `@workspace/api-client-react`
| Hook | Query Key | Purpose |
|------|-----------|---------|
| `useKnowledgeArticles` | `knowledgeKeys.articles()` | List articles |
| `useKnowledgeArticle` | `knowledgeKeys.article(id)` | Single article |
| `useCreateKnowledgeArticle` | — | Create mutation |
| `useUpdateKnowledgeArticle` | — | Update mutation |
| `useDeleteKnowledgeArticle` | — | Delete mutation |
| `usePublishKnowledgeArticle` | — | Publish mutation |
| `useKnowledgeArticleVersions` | — | Version list |
| `useKnowledgeCategories` | `knowledgeKeys.categories()` | Category list |
| `useCreateKnowledgeCategory` | — | Create category mutation |
| `useKnowledgeSearch` | — | Search query |
| `useKnowledgePortal` | — | Portal listing |

### Module-specific hooks (src/hooks/index.ts)

| Hook | Query/Mutation | Description |
|------|---------------|-------------|
| `useArticles` | Alias for `useKnowledgeArticles` | Convenience re-export |
| `useArticle(id)` | `useQuery` | Fetches single article |
| `useCreateArticle()` | `useMutation` | POST, invalidates articles, toast on success/error |
| `useUpdateArticle()` | `useMutation` | PATCH, invalidates articles, toast |
| `useDeleteArticle()` | `useMutation` | DELETE, invalidates articles, toast |
| `useCategories()` | `useQuery` | Fetches categories |
| `usePublicArticles(params?)` | `useQuery` | Public articles with optional search params |
| `useRelatedArticles(id)` | `useQuery` | Related articles for a given article |
| `useRateArticle(id)` | `useMutation` | POST rating (helpful/not_helpful), toast |
| `useSubmitFeedback(id)` | `useMutation` | POST feedback (boolean), toast |

---

## State Management

- **Server state**: TanStack React Query — all data fetching and mutations go through `useQuery`/`useMutation` with automatic cache invalidation on success.
- **UI state**: Local `useState` for form fields, search inputs, modal visibility, and preview state.
- **No global state** is managed within this module. The shell provides module nav state, command palette state, and user permissions via shared hooks.

---

## Styling

- **Design tokens**: `var(--op-*)` CSS custom properties (colours, spacing, shadows, typography) defined in `frontend/shared/styles/global.css`.
- **Utility classes**: `op-*` classes from `frontend/shared/styles/components.css` and `frontend/shared/styles/utilities.css`.
- **Module-specific CSS**: `src/index.css` is empty (all styling uses shared classes).
- **Pattern**: BEM-like naming (`op-page`, `op-page-header`, `op-card__title`, `op-btn--primary`). No CSS modules or inline styles (except dynamic positioning, progress widths, conditional colours).

---

## Config

### Vite (`vite.config.ts`)
- Plugin: `@vitejs/plugin-react`
- Aliases: `@shared` → `../shared`, `@` → `./src`
- Dedupe: react, react-dom, react-router-dom, @tanstack/react-query, i18next, react-i18next
- Dev proxy: `/api` → `http://localhost:3000` (gateway)
- Default port: 5181

### TypeScript (`tsconfig.json`)
- Target: ES2020, JSX: react-jsx, Module: ESNext, Strict: true
- Paths: `@/*` → `./src/*`, `@shared/*` → `../shared/*`

### NGINX (`nginx.conf`)
- Serves static files, fallback to `index.html` for SPA routing.

---

## Local Development

```bash
# From frontend/knowledge/
npm run dev          # Start dev server on port 5181 with API proxy
npm run build        # TypeScript check + Vite production build
npm run preview      # Preview production build on port 5181
```

The dev server proxies `/api/*` requests to `http://localhost:3000` (the Opseron API gateway). Ensure the gateway and required backend services are running.

---

## Dependencies

### Production
| Package | Role |
|---------|------|
| `@tanstack/react-query` | Server state management |
| `@workspace/api-client-react` | Workspace-level API client + query key factory |
| `axios` | HTTP client (indirect via shared apiClient) |
| `date-fns` | Date formatting |
| `lucide-react` | Icons |
| `react` / `react-dom` | UI framework |
| `react-i18next` | Internationalisation |
| `react-router-dom` | Routing |
| `sonner` | Toast notifications |

### Dev
| Package | Role |
|---------|------|
| `@types/react` / `@types/react-dom` | Type definitions |
| `@vitejs/plugin-react` | Vite React support |
| `typescript` | TypeScript compiler |
| `vite` | Bundler + dev server |

---

## Widgets

### Insight Widgets (src/widgets.ts)

Both use `InsightRenderer` as renderer and require `admin`, `knowledge_manager`, `support_agent` roles with `knowledge:read` permission.

| Widget ID | Title | API Endpoints | Description |
|-----------|-------|---------------|-------------|
| `knowledge-deflection-health` | Self-Service Effectiveness | `/stats/deflection-rate`, `/stats/avg-helpfulness`, `/articles/stale`, `/articles` | Deflection rate vs target (40%), helpfulness score, stale article list with contextual actions |
| `knowledge-content-value` | Content Value | `/articles/most-viewed`, `/stats/views-trend`, `/stats/published-this-month` | Top articles by views, trend chart, new content velocity |

### KPI / Chart Widgets (src/widgets/index.ts)

| Widget ID | Title | Type | API Endpoint |
|-----------|-------|------|--------------|
| `knowledge.total-articles` | Total Articles | `kpi` | `/stats/total-articles` |
| `knowledge.helpfulness-score` | Avg Helpfulness Score | `gauge` (kpi) | `/stats/helpfulness-score` |
| `knowledge.views-trend` | Article Views Trend | `area-chart` | `/stats/views-trend` |
| `knowledge.top-search-terms` | Top Search Terms | `bar-chart` | `/stats/top-search-terms` |

---

## API Endpoints Consumed

All proxied through `/api` to `localhost:3000` in dev.

| Method | Endpoint | Used By |
|--------|----------|---------|
| GET | `/api/knowledge/articles` | ArticlesList, useArticles |
| POST | `/api/knowledge/articles` | CreateArticle, ArticleEditor |
| PATCH | `/api/knowledge/articles/:id` | ArticleEditor |
| DELETE | `/api/knowledge/articles/:id` | useDeleteArticle |
| GET | `/api/knowledge/articles/:id` | ArticleView, ArticleEditor |
| GET | `/api/knowledge/articles/public` | KnowledgePortal |
| POST | `/api/knowledge/articles/:id/rate` | useRateArticle |
| POST | `/api/knowledge/articles/:id/feedback` | ArticleView |
| GET | `/api/knowledge/articles/:id/related` | useRelatedArticles |
| GET | `/api/knowledge/articles/:id/versions` | ArticleVersions |
| POST | `/api/knowledge/articles/:id/versions/:vid/restore` | ArticleVersions |
| GET | `/api/knowledge/categories` | CategoryManagement, CreateArticle, ArticleEditor |
| POST | `/api/knowledge/categories` | CategoryManagement |
| PATCH | `/api/knowledge/categories/:id` | CategoryManagement |
| DELETE | `/api/knowledge/categories/:id` | CategoryManagement |
| GET | `/api/knowledge/stats/deflection-rate` | widgets.ts |
| GET | `/api/knowledge/stats/avg-helpfulness` | widgets.ts |
| GET | `/api/knowledge/stats/views-trend` | widgets.ts |
| GET | `/api/knowledge/stats/published-this-month` | widgets.ts |
| GET | `/api/knowledge/articles/stale` | widgets.ts |
| GET | `/api/knowledge/articles/most-viewed` | widgets.ts |
| GET | `/api/knowledge/stats/total-articles` | widgets/index.ts |
| GET | `/api/knowledge/stats/helpfulness-score` | widgets/index.ts |
| GET | `/api/knowledge/stats/top-search-terms` | widgets/index.ts |