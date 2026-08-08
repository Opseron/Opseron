/**
 * Cross-bundle module tab nav: microfrontends emit events; shell ModuleNavProvider listens.
 */

export const MODULE_NAV_REGISTER = "op:module-nav:register";
export const MODULE_NAV_CLEAR = "op:module-nav:clear";

export interface ModuleNavBridgeItem {
  label: string;
  route: string;
  requiredPermission?: string;
}

export interface ModuleNavBridgePayload {
  moduleId: string;
  items: ModuleNavBridgeItem[];
  /** When set, overrides auto tabs/sidebar choice (item count). */
  layout?: "tabs" | "sidebar";
}

export function emitModuleNavRegistration(payload: ModuleNavBridgePayload): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(MODULE_NAV_REGISTER, { detail: payload }));
}

export function emitModuleNavClear(moduleId: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(MODULE_NAV_CLEAR, { detail: { moduleId } }));
}
