import type React from "react";

export interface ModuleRouteDefinition {
  path: string;
  module: string;
  kind: "dashboard" | "app" | "alias";
  requiredRoles?: string[];
  redirectTo?: string;
  element?: React.LazyExoticComponent<() => React.ReactElement>;
}

export interface ModuleNavDefinition {
  label: string;
  href: string;
  priority: number;
  focusTier: "hero" | "secondary";
}

export interface ModulePermissionDefinition {
  requiredRoles?: string[];
  requiredPermissions?: string[];
}

export interface ModuleLifecycleHooks {
  onWorkspaceEnter?: () => void;
  onWorkspaceLeave?: () => void;
  onWorkspaceFocus?: () => void;
}

export interface ModuleDefinition {
  id: string;
  routes: ModuleRouteDefinition[];
  nav: ModuleNavDefinition;
  permissions: ModulePermissionDefinition;
  lifecycle?: ModuleLifecycleHooks;
}

export function assertModuleDefinition(input: ModuleDefinition): ModuleDefinition {
  if (!input.id) throw new Error("ModuleDefinition.id is required");
  if (!Array.isArray(input.routes) || input.routes.length === 0) throw new Error(`${input.id}: routes are required`);
  if (!input.nav?.label || !input.nav?.href) throw new Error(`${input.id}: nav config is required`);
  if (!input.permissions) throw new Error(`${input.id}: permissions config is required`);
  return input;
}
