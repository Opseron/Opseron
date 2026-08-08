# Coding Standards

## TypeScript
- Use `import` not `require`
- Use `const`/`let` not `var`
- Use `async/await` not raw promises
- Use Zod for request validation
- Use Drizzle ORM for DB queries (not raw SQL except for complex queries)
- Use shared AppError not raw `throw Error`
- Use shared middleware (requirePermission, requireTenant, requireAudit)
- Barrel exports via `index.ts`
- All service code under `src/` — no `internal/` convention (Go uses `internal/`)

## Go (auth-service-go)
- Use `internal/` packages for private code
- Use `pgx` not `database/sql`
- Use `zerolog` for logging
- Use `gin` for HTTP routing
- Use `ShouldBindJSON` for request validation
- Repository pattern: one file per entity in `internal/repository/`

## API Conventions
- RESTful: `GET /resource`, `GET /resource/:id`, `POST /resource`, `PATCH /resource/:id`, `DELETE /resource/:id`
- Plural resource names
- `/api/` prefix for all public endpoints (except auth-service short routes)
- `/internal/` prefix for inter-service endpoints
- Error format: `{ error: { code, message, category, status, requestId, timestamp } }`
- Pagination: `?page=1&pageSize=50` (offset-based) or `?cursor=...` (cursor-based for large sets)

## Database
- Multi-tenant isolation via manual filtering: every query filters `tenant_id` (and `branch_id` where applicable) — enforced by the gateway tenant/branch middleware (fail-closed) and service-layer filters. No RLS on tenant tables (enterprise architecture freeze; an ARB decision on RLS per ADR-011 is pending — do not add RLS policies to new tables)
- `tenant_id UUID NOT NULL` on all multi-tenant tables
- `deleted_at TIMESTAMPTZ` for soft delete
- Migrations: numbered files with `-- DOWN` section
- All migration files in `docker/postgres/migrations/` or service-level `migrations/`
- No cross-service direct DB reads — use API calls

## Testing
- Vitest for TypeScript
- `go test` for Go
- Test files co-located with source: `__tests__/*.test.ts`
- Minimum 60% line coverage
- Mock external services, not internal dependencies
