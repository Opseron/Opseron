# Technical Debt Register

**Date**: 2026-07-30 | **Author**: Agent 0.1 — Enterprise Architecture  
**Severity**: 🔴 Critical | 🟠 High | 🟡 Medium | 🟢 Low

## Service Architecture Debt

| # | Issue | Severity | Area | Impact | Resolution |
|---|-------|----------|------|--------|------------|
| DEBT-001 | Services consolidated on paper, legacy services still running in production alongside new services | 🔴 Critical | All services | Dual maintenance, route confusion, port conflicts (3015, 3016, 3007) | Complete migration to consolidated services, decommission legacy |
| DEBT-002 | `sales-svc` acts as both legacy monolith AND target consolidated service | 🔴 Critical | sales-svc | Unclear ownership, risk of regression, codebase size | Extract CRM, marketing, commerce, catalog modules clearly |
| DEBT-003 | 30+ container images built per CI run | 🟠 High | CI/CD | 12-minute+ build times, OCI registry bloat | Build only changed services (consolidated to 9 production services) |
| DEBT-004 | No API versioning strategy | 🟠 High | Gateway | Breaking changes affect all clients | Implement Accept-Version header pattern |
| DEBT-005 | Gateway route config duplicated across multiple files | 🟡 Medium | api-gateway | Route mapping drift | Single source-of-truth config with CI validation |
| DEBT-006 | No service mesh (Istio/Linkerd) | 🟡 Medium | Infrastructure | Manual retry/circuit-breaker config | Consider service mesh for Phase 4 |

## Data/Database Debt

| # | Issue | Severity | Area | Impact | Resolution |
|---|-------|----------|------|--------|------------|
| DEBT-010 | No Row-Level Security — all tenant isolation is manual application code | 🔴 Critical | All services | Developer error can leak tenant data | Implement PostgreSQL RLS (Phase 2) |
| DEBT-011 | Single PostgreSQL database for all tenants | 🟠 High | Database | Noisy neighbor, no dedicated resource guarantees | Implement hybrid tier strategy (Phase 2) |
| DEBT-012 | No database migration tooling standardization | 🟠 High | Database | Mixed approaches (Drizzle push, raw SQL, Go migrations) | Standardize on Drizzle Kit + GORM for Go |
| DEBT-013 | 34 database roles, some may be unused after consolidation | 🟡 Medium | Database | Security surface area | Audit and remove unused roles |
| DEBT-014 | No read replicas or connection pooling | 🟡 Medium | Database | Single point of failure, connection exhaustion risk | Deploy PgBouncer + read replicas for reporting |
| DEBT-015 | Cache keys may not include tenant_id everywhere | 🟠 High | Redis | Cross-tenant cache leak possible | Audit all cache key patterns (Phase 2) |

## Security Debt

| # | Issue | Severity | Area | Impact | Resolution |
|---|-------|----------|------|--------|------------|
| DEBT-020 | JWT stored in memory only — no HttpOnly access token | 🟡 Medium | Auth | XSS could leak token | Keep current approach (HttpOnly refresh + in-memory access) |
| DEBT-021 | No MFA/2FA implementation | 🟠 High | Auth | Weak authentication | Phase 1 implementation |
| DEBT-022 | No SAML/OIDC SSO | 🟠 High | Auth | Enterprise customers blocked | Phase 1 implementation |
| DEBT-023 | No session revocation endpoint | 🟠 High | Auth | Can't force logout all sessions | Phase 1 implementation |
| DEBT-024 | No brcypt cost parameter audit | 🟢 Low | Auth | Default cost may be insufficient | Audit and set to 12+ |
| DEBT-025 | Audit log stored in same DB as transactional data | 🟠 High | Compliance | Audit logs could be modified by DB admin | Immutable audit store (Phase 1) |
| DEBT-026 | No field-level security | 🟠 High | All | Can't restrict sensitive fields per role | Phase 1 implementation |

## Event/Messaging Debt

| # | Issue | Severity | Area | Impact | Resolution |
|---|-------|----------|------|--------|------------|
| DEBT-030 | No schema registry enforcement | 🔴 Critical | Kafka | Events can have incompatible schemas | Enforce schema-registry validation |
| DEBT-031 | Event topics not centrally documented | 🟠 High | Kafka | Hard for new services to know what events exist | Maintain event catalog (ADR-003) |
| DEBT-032 | Kafka auto-creates topics with default partitions | 🟡 Medium | Kafka | Single partition = no parallelism | Pre-create topics with 3+ partitions |
| DEBT-033 | No Kafka Connect for DB change data capture | 🟢 Low | Kafka | Manual sync between services | Consider Debezium for CDC |
| DEBT-034 | No event replay mechanism | 🟡 Medium | Kafka | Can't recover from consumer bugs | DLQ replay is partial; needs full replay |

## Frontend Debt

| # | Issue | Severity | Area | Impact | Resolution |
|---|-------|----------|------|--------|------------|
| DEBT-040 | Build-time micro-frontends coupling all domains to shell build | 🟠 High | Frontend | Change in any domain rebuilds entire app | Consider module federation for independent deployability |
| DEBT-041 | 100+ inline `style={{}}` instances in leads app | 🟢 Low | Leads | Maintenance overhead, no theming | Migrate to CSS classes gradually |
| DEBT-042 | Single SPA bundle includes all domains at build time | 🟡 Medium | Shell | Large initial bundle, slower cold start | Lazy route-level code splitting is partial; add module-level |
| DEBT-043 | No Storybook for all components | 🟢 Low | Shared | Component discovery is hard | Complete Storybook coverage |
| DEBT-044 | Some domain apps have duplicate QueryClient providers | 🟡 Medium | Multiple FE | Context nesting, potential cache conflicts | Remove duplicate providers (shell is single source) |
| DEBT-045 | Some domain apps use Axios, others use customFetch | 🟡 Medium | API Layer | Two API patterns, inconsistent error handling | Standardize on customFetch |
| DEBT-046 | i18n files have many unused keys | 🟢 Low | Shared | Translation bloat | Audit and remove unused keys |

## Testing Debt

| # | Issue | Severity | Area | Impact | Resolution |
|---|-------|----------|------|--------|------------|
| DEBT-050 | No backend unit tests in most services | 🔴 Critical | All services | Cannot trust deployments | Phase 6 testing initiative |
| DEBT-051 | No integration tests | 🔴 Critical | All | Unknown behavior of service interactions | Phase 6 testing initiative |
| DEBT-052 | No contract tests for API boundaries | 🟠 High | Gateway/Services | API changes can break consumers silently | Pact or similar contract testing |
| DEBT-053 | No load tests | 🟠 High | All | Unknown capacity limits | Phase 4 reliability |
| DEBT-054 | No chaos tests | 🟡 Medium | All | Unknown failure modes | Phase 4 reliability |
| DEBT-055 | Vitest configured but few test files exist | 🟠 High | All | Test infrastructure exists but no coverage | Phase 6 |

## Observability Debt

| # | Issue | Severity | Area | Impact | Resolution |
|---|-------|----------|------|--------|------------|
| DEBT-060 | OpenTelemetry configured but traces may not be complete | 🟡 Medium | All | Partial tracing makes debugging harder | Audit and ensure all services emit complete traces |
| DEBT-061 | No centralized logging platform (ELK/Loki) | 🟠 High | All | Logs in stdout only, no search | Deploy Grafana Loki (Phase 4) |
| DEBT-062 | No Kafka consumer lag monitoring | 🟠 High | Kafka | Can't detect consumer issues | Add consumer lag metrics + alert (Phase 4) |
| DEBT-063 | No dashboard for service health | 🟡 Medium | All | Manual health checks | Deploy Grafana dashboards (Phase 4) |
| DEBT-064 | No alert routing (PagerDuty/Opsgenie) | 🟡 Medium | All | Alerts exist but don't reach on-call | Phase 4 |
| DEBT-065 | No business metrics tracking | 🟡 Medium | All | No visibility into business health | Phase 4 |

## Documentation Debt

| # | Issue | Severity | Area | Impact | Resolution |
|---|-------|----------|------|--------|------------|
| DEBT-070 | No Architecture Decision Records before this freeze | 🟠 High | All | No record of why decisions were made | ADR-001 through ADR-005 (this document set) |
| DEBT-071 | No onboarding guide for new engineers | 🟡 Medium | All | New engineers can't be productive in 1 day | Phase 6 documentation initiative |
| DEBT-072 | No runbook for production incidents | 🟠 High | All | On-call engineers don't know what to do | Phase 4/6 |
| DEBT-073 | API documentation not auto-generated from code | 🟡 Medium | All | API docs out of date | Use OpenAPI + Orval codegen consistently |
| DEBT-074 | No deployment runbook | 🟡 Medium | All | Deployment steps not documented | Phase 6 |
| DEBT-075 | Database schema documentation not generated | 🟡 Medium | Database | Schema understanding requires reading migrations | Generate DBML or similar schema docs |

## Summary

| Severity | Count | Key Areas |
|----------|-------|-----------|
| 🔴 Critical | 5 | Service consolidation, tenant isolation, schema registry, testing |
| 🟠 High | 19 | Security, compliance, observability, CI/CD, data architecture |
| 🟡 Medium | 15 | API versioning, testing, documentation, performance |
| 🟢 Low | 5 | CSS cleanup, unused translations, cost parameters |
| **Total** | **44** | |
