import { useAuth } from "../contexts/AuthContext";

/**
 * Returns the effective role for a given module.
 * Priority: moduleRoles[module] > global role
 * Admin always returns "admin".
 */
export function useModuleRole(module: string): string {
  const { user } = useAuth();
  if (!user) return "";
  if (user.role === "admin") return "admin";
  return user.moduleRoles?.[module] ?? user.role;
}

/**
 * Returns true if the user has one of the required roles for the given module.
 */
export function useHasModuleRole(module: string, roles: string[]): boolean {
  const effectiveRole = useModuleRole(module);
  if (effectiveRole === "admin") return true;
  return roles.includes(effectiveRole);
}
