# ADR-019: Engineering Excellence

**Status**: PROPOSED  
**Date**: 2026-07-30  
**Author**: Agent 6 — Engineering Excellence  

## Context

After Phases 0-5 complete, the platform will have stable architecture, enterprise security, tenant isolation, platform core, observability, and complete business modules. Phase 6 focuses on code quality, testing, and documentation to ensure the platform is maintainable and deployable with confidence.

## Part 1: Code Quality

### 1.1 Duplication Analysis

**Decision**: Audit code duplication across services and frontend modules.

**Current known duplications**:
- `finance-service` and `finance-svc` coexist (migration in progress — ADR-001)
- `hr-service` and `people-svc` coexist (migration in progress — ADR-001)
- `sales-svc` contains legacy monolith routes alongside new consolidated routes
- Route ordering fix was needed in 8+ services (same Express bug)
- Multiple services implement their own CSV import logic
- Multiple services implement their own search/query endpoints with similar patterns

**Resolution rules**:
1. Duplication caused by incomplete migration (legacy + new) → resolve by completing the migration
2. Duplication caused by copy-paste → extract to shared library
3. Duplication caused by different implementations of the same concern → standardize via shared lib
4. Intentional duplication (different business rules) → document why it's different

### 1.2 Abstraction Quality

**Decision**: Evaluate each abstraction for usefulness vs. complexity.

**Questions for every abstraction in the codebase**:
1. Does this abstraction reduce code duplication? If not, remove it.
2. Does this abstraction make the code easier to understand? If not, simplify it.
3. Does this abstraction hide complexity or just move it? If it just moves it, inline it.
4. Can a new engineer understand what this abstraction does in under 5 minutes? If not, rename or restructure.
5. Does this abstraction have more than 3 levels of indirection? If so, flatten it.

**Known abstractions to review**:
- `@Opseron/shared` — Is the 37-file library well-factored? Or is it a dumping ground?
- `BaseRepository` patterns — Are they consistent across services?
- Drizzle ORM schema sharing — Is it working well or causing coupling?
- Frontend bridge files (commandBridge, searchBridge, etc.) — Are they all needed?

### 1.3 Code Review Standards

**Decision**: Establish mandatory code review checklist.

```
CODE REVIEW CHECKLIST
======================
□ Architecture: Does this change comply with the frozen architecture (ADR-001 to ADR-019)?
□ Security: Are all inputs validated? Is tenant isolation maintained? Is there proper authorization?
□ Error handling: Are errors using AppError with proper codes and categories?
□ Logging: Are correlation IDs included? Is sensitive data redacted?
□ Testing: Are there unit tests? Integration tests? Are existing tests passing?
□ Documentation: Is the API documented? Is there an ADR if architecture changes?
□ Performance: Could this change cause a performance regression? Are there N+1 queries?
□ Duplication: Is this adding duplication? Could existing code be reused?
□ Breakage: Could this change break the frontend? Is there a contract test?
```

### 1.4 Code Formatting & Linting

**Decision**: Enforce consistent code style automatically.

| Tool | Purpose | Command |
|------|---------|---------|
| ESLint (flat config) | JS/TS linting | `pnpm lint` |
| Prettier | Code formatting | `pnpm format` |
| stylelint | CSS linting | `pnpm lint:css` |
| check-token-usage.mjs | Design token validation | CI only |
| TypeScript strict | Type safety | `pnpm typecheck` |

**CI requirements**:
- `pnpm typecheck` — 0 errors
- `pnpm lint` — 0 errors, warnings reviewed
- `pnpm format:check` — 0 formatting issues
- All `check-*.mjs` scripts pass
- Test coverage meets threshold (TBD)

## Part 2: Testing

### 2.1 Testing Strategy

**Decision**: Multi-level testing pyramid.

```
         ╱─────╲
        ╱  E2E  ╲          < 5% of tests, critical paths only
       ╱──────────╲
      ╱ Integration ╲      15-20% of tests, service interactions
     ╱────────────────╲
    ╱  Component / API  ╲   20-30% of tests, isolated service/component
   ╱────────────────────────╲
  ╱     Unit / Property      ╲  50-60% of tests, pure logic, validation
 ╱──────────────────────────────╲
```

### 2.2 Unit Testing

**Decision**: Vitest for frontend + backend unit tests.

| Layer | Tool | Target Coverage | Priority |
|-------|------|----------------|----------|
| Backend services | Vitest | 70%+ | High |
| Frontend components | Vitest + testing-library | 60%+ | Medium |
| Shared libraries | Vitest | 80%+ | High |
| Zod validation schemas | Vitest (property-based) | 100% of schemas | High |
| Authorization rules | Vitest | 100% of permission matrix | Critical |

**Critical paths to test first**:
1. Permission evaluation matrix (all role + module + action combinations)
2. JWT token generation + validation
3. Tenant isolation queries (ensure RLS works)
4. Error serialization (AppError → ApiError)
5. Lead/opportunity status transitions
6. Invoice payment lifecycle
7. Employee lifecycle (hire → onboard → terminate)

### 2.3 Integration Testing

**Decision**: Dedicated integration test suite in `tests/` directory.

| Scope | Tool | What it tests |
|-------|------|---------------|
| API Gateway → Service | Supertest + Vitest | Route proxying, header injection, auth flow |
| Service → Database | Drizzle + pg | Query correctness, RLS enforcement, migration |
| Service → Kafka | KafkaJS test consumer | Event production, schema validation, DLQ |
| Service → Service | Docker Compose (CI) | Cross-service API calls, event-driven flows |
| Frontend → API | MSW (Mock Service Worker) | API contract, error handling, loading states |

**Integration test scenarios**:
1. Lead creation → conversion → opportunity → quote → invoice (full flow)
2. User login → JWT → API call → tenant-scoped result
3. Branch-scoped query → user sees only authorized branches
4. Permission denial → 403 → audit entry created
5. Kafka event → consumer → workflow trigger → action execution

### 2.4 Contract Testing

**Decision**: Use API contract tests to prevent breaking changes.

- **Provider** (backend): OpenAPI spec defines the contract
- **Consumer** (frontend): MSW handlers match the OpenAPI spec
- **CI**: Verify frontend MSW handlers match backend OpenAPI spec
- **Breaking change detection**: CI fails if OpenAPI change removes/renames a field used by frontend

### 2.5 Load Testing

**Decision**: K6-based load tests for critical paths.

| Scenario | Target | Threshold |
|----------|--------|-----------|
| Concurrent user login | 100 req/s | p99 < 500ms, error rate < 1% |
| Lead list with filters | 50 req/s | p99 < 2s, error rate < 1% |
| Dashboard widget data | 30 req/s | p99 < 3s (multiple services) |
| Report generation | 5 req/s | p99 < 10s, error rate < 1% |
| Kafka event throughput | 1000 events/s | Consumer lag < 1000 |

### 2.6 Resilience Testing (Chaos)

**Decision**: Test failure modes systematically.

| Scenario | Expected Behavior | Validation |
|----------|------------------|------------|
| PostgreSQL restarts | Connection pool reconnects, in-flight requests retry or fail gracefully | Requests after restart succeed |
| Kafka unavailable | Services queue events in-memory (max 1000), resume when Kafka returns | Events are not lost |
| Redis unavailable | Cache degrades gracefully, requests hit database directly | No 5xx errors from cache layer |
| Upstream service down | API gateway returns 502 with retry hint, circuit breaker opens | Client gets meaningful error |
| Pod killed (Kubernetes) | Graceful shutdown completes in-flight requests | No connection resets |
| Network partition | Services handle partial connectivity | No cascading failures |

### 2.7 Test Infrastructure

| Component | Tool | Configuration |
|-----------|------|---------------|
| Test runner | Vitest | `vitest.config.ts` in each package |
| Test DB | Testcontainers (PostgreSQL) | Ephemeral container per test suite |
| Test Kafka | Testcontainers (Kafka) | Ephemeral container per integration test |
| Mock server | MSW (frontend), nock (backend) | API mocking for isolated tests |
| Property testing | fast-check (already configured) | Zod schema validation |
| Coverage | c8 / istanbul | Threshold config in vitest config |
| CI | GitHub Actions | Parallel test execution, 10min max |

## Part 3: Documentation

### 3.1 Documentation Requirements

**Decision**: Every significant component must have documentation.

| Document | Author | Location | Update Frequency |
|----------|--------|----------|-----------------|
| README.md | Project lead | Root | On significant change |
| AGENTS.md | Platform team | Root | On architecture change |
| Architecture ADRs | Architecture team | `docs/architecture/` | On architecture change |
| Service README | Service owner | `services/*/README.md` | On endpoint change |
| Frontend README | Frontend owner | `frontend/*/README.md` | On route change |
| API documentation | Auto-generated from OpenAPI | `docs/api/` | On each build |
| Database schema | Auto-generated from Drizzle | `docs/db/` | On each migration |
| Deployment runbook | DevOps | `docs/deployment.md` | On infrastructure change |
| Onboarding guide | Platform team | `docs/onboarding.md` | Quarterly |
| Runbook for incidents | SRE | `docs/runbook/` | After each incident |
| Design system | UI team | `frontend/shared/DESIGN_SYSTEM.md` | On component change |

### 3.2 Architecture Decision Records (ADRs)

**Decision**: All future architecture decisions must follow the ADR format.

Every ADR lives in `docs/architecture/ADR-NNN-title.md`, uses a sequential number, and states its **Status** (PROPOSED | ACCEPTED | DEPRECATED | SUPERSEDED), **Date**, and **Author** in the header. The body covers **Context** (why the decision is needed), **Decision** (what was decided and what alternatives were considered), and **Consequences** (positive and negative effects). See `docs/architecture/ADR-001-service-consolidation.md` as the canonical example, and `docs/architecture/enterprise-architecture-freeze.md` §9.2 for the review process.

### 3.3 Onboarding Guide

**Decision**: Create an onboarding guide that enables a new engineer to be productive in one day.

**Minimum content**:
1. Development environment setup (5 steps)
2. Architecture overview (link to enterprise-architecture-freeze.md)
3. How to run the entire stack locally (docker-compose)
4. How to run a single service for development
5. How to run frontend in development mode
6. How to add a new API endpoint (step-by-step)
7. How to add a new frontend page (step-by-step)
8. How to create a database migration
9. How to run tests
10. How to deploy
11. Key contacts (who owns what service, who to ask for help)

### 3.4 Deployment Runbook

**Decision**: Document the deployment process so any engineer can deploy without asking.

**Content**:
1. Pre-deployment checklist (health checks, migrations, feature flags)
2. Build process (CI pipeline, expected duration)
3. Deployment steps (k3s kubectl apply, Helm upgrade)
4. Post-deployment verification (health endpoints, smoke tests)
5. Rollback procedure (kubectl rollout undo)
6. Canary deployment process (if applicable)
7. Emergency hotfix process

### 3.5 Incident Runbook

**Decision**: Create runbook entries for known failure modes.

| Incident | Detection | Response | Resolution |
|----------|-----------|----------|------------|
| Service down | Alert: service down | Check pod status, logs, recent deployments | kubectl rollout undo or fix + redeploy |
| High error rate | Alert: error rate > 5% | Check error codes, correlate with deploys | Hotfix or rollback |
| Slow queries | Alert: p99 > 2s | Check slow query log, identify missing index | Add index, optimize query |
| Kafka consumer lag | Alert: lag > 10000 | Check consumer logs, identify slow processor | Restart consumer, increase partitions |
| DB connection exhaustion | Alert: pool exhausted | Check active connections, identify leak | Kill idle connections, fix connection leak |
| Cache stampede | Alert: cache miss rate spike | Check cache keys, identify thundering herd | Add jitter to TTLs, pre-warm cache |
| Tenant data leak | Manual report | Verify scope, revoke access, notify affected | Fix query, RLS enforcement, audit |

## Implementation Roadmap

| Step | Time | Effort | Dependencies |
|------|------|--------|-------------|
| 1. Code quality audit | 1 week | All teams | Phase 0-5 completion |
| 2. Critical unit tests (auth, permissions, tenants) | 2 weeks | Backend team | Step 1 |
| 3. Integration test framework | 2 weeks | Platform team | Testcontainers setup |
| 4. Integration tests for critical paths | 3 weeks | All teams | Step 3 |
| 5. Contract tests (frontend-backend) | 2 weeks | Frontend + Backend | OpenAPI complete, MSW setup |
| 6. Load tests (K6) | 1 week | DevOps | Production-like environment |
| 7. Chaos tests | 1 week | DevOps | Step 6 completion |
| 8. Onboarding guide | 3 days | Platform lead | — |
| 9. Deployment runbook | 2 days | DevOps | — |
| 10. Incident runbooks | 3 days | SRE | — |
| 11. Service READMEs | 1 week | Each service owner | — |
| 12. Frontend component documentation | 2 weeks | Frontend team | Storybook completion |

## Consequences

- +Tests enable confident deployments — every developer can deploy without fear
- +Documentation enables new engineers to be productive in one day
- +Code quality standards prevent architectural drift
- -Testing infrastructure (Testcontainers, K6) adds CI time and cost
- -Documentation maintenance is ongoing effort (not once-and-done)
- -Code quality audits can be demoralizing if done punitively (focus on improvement, not blame)
