import type { AuthUser } from "../contexts/AuthContext";

export interface AccessTenantContext {
  selectedModules?: string[] | null;
  allowedRoutes?: string[] | null;
}

export interface AccessCheckInput {
  user: AuthUser | null;
  route: string;
  module?: string | null;
  tenant?: AccessTenantContext | null;
  requiredRoles?: string[];
  requiredPermissions?: string[];
}

function isRouteAllowed(route: string, allowedRoutes?: string[] | null): boolean {
  if (!allowedRoutes) return true;
  return allowedRoutes.some((allowed) => route === allowed || route.startsWith(`${allowed}/`));
}

function isModuleAllowed(module: string | null | undefined, selectedModules?: string[] | null): boolean {
  if (!module) return true;
  if (selectedModules == null) return true;
  // Infrastructure modules are always accessible regardless of plan/selection
  const ALWAYS_ALLOWED = ["config", "reports", "compliance"];
  if (ALWAYS_ALLOWED.includes(module)) return true;
  return selectedModules.includes(module);
}

export function canAccess(
  user: AuthUser | null,
  route: string,
  module?: string | null,
  tenant?: AccessTenantContext | null,
  requiredRoles: string[] = [],
  requiredPermissions: string[] = [],
): boolean {
  if (!user) return false;
  if (!isRouteAllowed(route, tenant?.allowedRoutes)) return false;
  if (!isModuleAllowed(module, tenant?.selectedModules)) return false;

  const effectiveRole = module ? (user.moduleRoles?.[module] ?? user.role) : user.role;
  if (requiredRoles.length > 0 && !requiredRoles.includes(effectiveRole)) return false;

  if (requiredPermissions.length > 0) {
    const perms = user.permissions ?? [];
    if (!requiredPermissions.some((perm) => perms.includes(perm))) return false;
  }

  return true;
}

export function canAccessFrom(input: AccessCheckInput): boolean {
  return canAccess(
    input.user,
    input.route,
    input.module,
    input.tenant,
    input.requiredRoles ?? [],
    input.requiredPermissions ?? [],
  );
}
