import React from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { canAccess } from "../lib/accessControl";

interface RequireRoleProps {
  roles: string[];
  children: React.ReactNode;
  route?: string;
  module?: string;
}

/**
 * Guards a route by checking if the authenticated user's role is in the
 * allowed roles list. Redirects to /403 if the user lacks permission.
 */
export function RequireRole({ roles, children, route = "/", module }: RequireRoleProps) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "12rem" }}>
        <div className="op-spinner" />
      </div>
    );
  }

  if (!canAccess(user, route, module, null, roles)) {
    return <Navigate to="/403" replace />;
  }

  return <>{children}</>;
}
