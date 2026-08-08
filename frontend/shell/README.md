# Shell Frontend

**Port:** 5173 (dev) | **Package:** `@Opseron/frontend-shell`

The main SPA that hosts all micro-frontend domain packages. Users see one unified application; internally it lazy-loads each domain's React components via React Router.

## Architecture

```
Shell (React Router)
├── /auth/*          → @auth-fe (frontend/auth/src/)
├── /leads/*         → @leads (frontend/leads/src/)
├── /presales/*      → @presales (frontend/presales/src/)
├── /vendors/*       → @vendors (frontend/vendors/src/)
├── /quotations/*    → @quotations (frontend/quotations/src/)
├── /projects/*      → @projects (frontend/projects/src/)
├── /tickets/*       → @tickets (frontend/tickets/src/)
├── /knowledge/*     → @knowledge (frontend/knowledge/src/)
├── /notifications/* → @notifications (frontend/notifications/src/)
├── /collaboration/* → @collaboration (frontend/collaboration/src/)
├── /reports/*       → @reports-fe (frontend/reports/src/)
├── /finance/*       → @finance-fe (frontend/finance/src/)
├── /hr/*            → @hr-fe (frontend/hr/src/)
├── /procurement/*   → @procurement-fe (frontend/procurement/src/)
├── /crm/*           → @crm-fe (frontend/crm/src/)
├── /marketing/*     → @marketing-fe (frontend/marketing/src/)
├── /commerce/*      → @commerce-fe (frontend/commerce/src/)
├── /catalog/*       → @catalog-fe (frontend/catalog/src/)
├── /developer/*     → @developer-fe (frontend/developer/src/)
├── /compliance/*    → @compliance-fe (frontend/compliance/src/)
├── /config/*        → @config-fe (frontend/config/src/)
├── /mrp/*           → @mrp-fe (frontend/mrp/src/)
└── /service/*       → @service-fe (frontend/service/src/)
```

All domain packages are compiled together at build time — this is a **build-time micro-frontend**, not a runtime module federation setup.

## Stabilization Architecture (2026)

- Module routes now register through `src/modules/moduleRegistry.ts` and the strict `ModuleDefinition` contract in `src/modules/moduleContract.ts`.
- Access decisions are centralized in `@shared/lib/accessControl.ts` via `canAccess(user, route, module, tenant)`.
- Shell services (notification stream, offline queue, recent tracking, usage analytics) are handled in `src/services/*` and consumed by the layout shell.
- Hero focus is explicitly set to CRM in the module registry (`HERO_FOCUS_MODULE = "crm"`); other modules are marked secondary in navigation prioritization metadata.
- No new modules or major features should be introduced until stabilization tasks are complete and verified.

## Key dependencies

| Package | Purpose |
|---------|---------|
| `@workspace/api-client-react` | Generated React Query hooks for all API endpoints |
| `@tanstack/react-query` | Server state management |
| `react-router-dom` | Client-side routing |
| `recharts` | Charts and data visualization |
| `@xyflow/react` | Node-based workflow editor |
| `sonner` | Toast notifications |
| `date-fns` | Date formatting |
| `lucide-react` | Icon library |

## API client

All API calls go through `@workspace/api-client-react` which provides:
- Type-safe React Query hooks (`useListLeads`, `useCreateQuotation`, etc.)
- Automatic request/response typing from the OpenAPI spec
- Consistent error handling

The base URL is configured via `setBaseUrl()` — in development it proxies to `http://localhost:3000`.

## Development

```bash
pnpm dev  # starts all services + shell
# or just the shell:
pnpm --filter @Opseron/frontend-shell run dev
```

## Build

```bash
pnpm --filter @Opseron/frontend-shell run build
```

The build output goes to `frontend/shell/dist/` and is served by nginx in the Docker container.

## Testing

```bash
pnpm --filter @Opseron/frontend-shell run test
```

Uses Vitest + Testing Library + jsdom.
