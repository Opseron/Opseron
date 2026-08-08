# ADR-004: API Ownership

**Status**: ACCEPTED (Frozen)  
**Date**: 2026-07-30  
**Author**: Agent 0.1 — Enterprise Architecture  

## Context

The API gateway proxies `/api/*` routes to upstream services. Currently:
- Route mappings are duplicated between gateway config and service implementations
- Some routes are still served by legacy services that should be decommissioned
- No API versioning strategy
- No formal API ownership documentation

## Decision

### API Prefix Ownership

Every API path prefix is owned by exactly one service. The gateway's route map is the single source of truth.

| API Prefix | Owner Service | Port | Status |
|------------|--------------|------|--------|
| `/api/auth/*` | `auth-service-go` | 3001 | ✅ Active |
| `/api/users/*` | `people-svc` | 3010 | ✅ Active |
| `/api/leads/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/opportunities/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/presales/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/vendors/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/quotations/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/quotes/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/currencies/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/tax-rates/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/quote-templates/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/cpq-rules/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/crm/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/accounts/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/contacts/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/activities/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/marketing/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/automation/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/attribution/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/commerce/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/catalog/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/email-templates/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/lead-scores/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/scoring-models/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/deliverability/*` | `sales-svc` | 3003 | ✅ Active |
| `/api/projects/*` | `operations-svc` | 3007 | ✅ Active |
| `/api/tickets/*` | `operations-svc` | 3007 | ✅ Active |
| `/api/workflows/*` | `operations-svc` | 3007 | ✅ Active |
| `/api/mrp/*` | `operations-svc` | 3007 | ✅ Active |
| `/api/knowledge/*` | `platform-svc` | 3009 | ✅ Active |
| `/api/reports/*` | `platform-svc` | 3009 | ✅ Active |
| `/api/developer/*` | `platform-svc` | 3009 | ✅ Active |
| `/api/integrations/*` | `platform-svc` | 3009 | ✅ Active |
| `/api/compliance/*` | `platform-svc` | 3009 | ✅ Active |
| `/api/config/*` | `platform-svc` | 3009 | ✅ Active |
| `/api/files/*` | `platform-svc` | 3009 | ✅ Active |
| `/api/copilot/*` | `platform-svc` | 3009 | ✅ Active |
| `/api/jobs/*` | `platform-svc` | 3009 | ✅ Active |
| `/api/tenants/*` | `platform-svc` | 3009 | ✅ Active |
| `/api/hr/*` | `people-svc` | 3010 | ✅ Active |
| `/api/collaboration/*` | `people-svc` | 3010 | ✅ Active |
| `/api/notifications/*` | `people-svc` | 3010 | ✅ Active |
| `/api/collab/*` | `people-svc` | 3010 | ✅ Active |
| `/api/notification-preferences/*` | `people-svc` | 3010 | ✅ Active |
| `/api/finance/*` | `finance-svc` | 3015 | ✅ Active |
| `/api/procurement/*` | `finance-svc` | 3015 | ✅ Active |
| `/api/launcher/*` | `launcher-service` | 3027 | ✅ Active |
| `/api/service/*` | `service-service` | 3028 | ✅ Active |
| `/api/approvals/*` | `platform-svc` | 3009 | ✅ Active |
| `/api/invites/*` | `auth-service-go` | 3001 | ✅ Active |
| `/nav/registry` | `api-gateway` | 3000 | ✅ Active |
| `/nav/create-actions` | `api-gateway` | 3000 | ✅ Active |
| `/nav/favorites` | `auth-service-go` | 3001 | ✅ Active |
| `/api/search` | `api-gateway` | 3000 | ✅ Active |

### API Versioning Strategy

1. **No URL path versioning** (e.g., `/api/v1/leads`). Version via `Accept-Version` header or content negotiation.
2. **Backward-compatible changes only** for existing endpoints. Add new fields, never remove or rename.
3. **Breaking changes** require a new endpoint path prefix (e.g., `/api/leads-v2/*`) and deprecation notice on the old path.
4. **Deprecated endpoints** must serve `Deprecation` and `Sunset` HTTP headers.

### Gateway Route Enforcement

1. The gateway route map in `services/api-gateway/src/proxyConfig.ts` is the **single source of truth** for API ownership.
2. Any new API endpoint must be registered in both the owning service AND the gateway.
3. CI must verify: every route defined in a service's router is reachable through the gateway.

## Consequences

- +Clear API ownership reduces confusion
- +Gateway as single entry point enables auth, rate limiting, and observability
- -Every route change requires gateway config update (+1 deployment step)
- -Versioning strategy needs client adoption
