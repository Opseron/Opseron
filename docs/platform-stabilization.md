# Platform Stabilization Program

## Team Principle

"We’re not building more—we’re stabilizing the platform: standardize modules, centralize permissions, simplify the shell, and focus on one core strength."

## Ground Rule

No new modules or major features are allowed until the stabilization directives are complete, tested, and documented.

## Stabilization Directives

1. Standardize route registration through module definitions.
2. Centralize authorization with `canAccess(user, route, module, tenant)`.
3. Keep `AppLayout` focused on shell rendering; move service orchestration out of UI concerns.
4. Enforce the `ModuleDefinition` contract for every registered module.
5. Prioritize one hero area: **CRM** (primary), while all other areas remain secondary.
6. Track module usage, feature clicks, and route drop-offs with privacy-safe, pluggable analytics.

## Enterprise Enhancements V2 (Req 0-2)

- Added SLDS token baseline in `frontend/shared/styles/slds-tokens.css` and wired it into global styles.
- Extended Auth service data model and JWT claims for tier entitlements (`tier`, `tierAllowedModules`, filtered `selectedModules`).
- Added tenant tier/domain migration `services/auth-service-go/migrations/0003_tier_domain_entitlements.sql`.
- Enforced free-tier limits for user growth in registration and invite flows.
- Enforced free-tier branch restriction (`tier.multi_branch_not_available`).
- Added Config Service entitlements endpoint `GET /api/config/tier`.
- Added File Service storage quota checks against `auth_tenants` and usage counters on upload/delete.
- Added Workflow Service automation quota checks for create/activate.
