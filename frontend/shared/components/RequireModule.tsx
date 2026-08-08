import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

interface RequireModuleProps {
  /** One or more module IDs — access is granted if ANY is in the user's allowed set */
  modules: string[];
  /** Set of module IDs the user's role is allowed to access (from backend API).
   *  null = still loading (shows spinner).
   *  Passed from the shell where the hook lives. */
  allowedModules?: Set<string> | null;
  children: React.ReactNode;
}

/**
 * Guards a route using the backend auth_role_module_scope API result.
 *
 * The `allowedModules` set comes from useModulePermissions() (passed as a prop
 * from the shell). Only the backend decides what a role can access.
 * Tenant module entitlements are enforced at the API layer, not here.
 *
 * Admin is always allowed. If allowedModules is null (loading), shows a spinner.
 */
export function RequireModule({ modules, allowedModules, children }: RequireModuleProps) {
  const location = useLocation();
  const { user } = useAuth();

  if (allowedModules === null) {
    return <div className="op-spinner" />;
  }

  // Admin bypass
  if (user?.role === "admin") {
    return <>{children}</>;
  }

  // Check: user's role has at least one of these modules
  const permitted = modules.some((module) => allowedModules?.has(module));

  if (!permitted) {
    return (
      <Navigate
        to={"/403-module?module=" + modules[0]}
        replace
        state={{ from: location }}
      />
    );
  }

  return <>{children}</>;
}
