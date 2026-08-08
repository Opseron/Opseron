import { useCallback, useSyncExternalStore } from "react";
import { useAuth } from "../contexts/AuthContext";
import { canAccess } from "../lib/accessControl";

function subscribeToAuthChanges(callback: () => void) {
  window.addEventListener("op:auth:changed", callback);
  return () => window.removeEventListener("op:auth:changed", callback);
}

function getAuthSnapshot(user: { id?: string; role?: string; permissions?: string[] } | null) {
  return user ? `${user.id}:${user.role}:${(user.permissions ?? []).join(",")}` : "null";
}

export function usePermissions() {
  const { user } = useAuth();

  useSyncExternalStore(
    subscribeToAuthChanges,
    () => getAuthSnapshot(user),
    () => getAuthSnapshot(user),
  );

  const can = useCallback(
    (action: string, options?: { module?: string; route?: string }): boolean => {
      if (!user) return false;
      const module = options?.module;
      const route = options?.route ?? "/";

      return canAccess(
        user,
        route,
        module,
        null,
        [],
        [action],
      );
    },
    [user],
  );

  return { can, user };
}
