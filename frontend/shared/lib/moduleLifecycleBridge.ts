/**
 * Cross-bundle module lifecycle hook registration.
 */
export const MODULE_LIFECYCLE_REGISTER = "op:module-lifecycle:register";
export const MODULE_LIFECYCLE_UNREGISTER = "op:module-lifecycle:unregister";

export interface ModuleLifecycleHandler {
  moduleId: string;
  onWorkspaceEnter?: () => void;
  onWorkspaceLeave?: () => void;
  onWorkspaceFocus?: () => void;
}

export interface ModuleLifecycleBridgePayload {
  moduleId: string;
  handler: ModuleLifecycleHandler;
}

export function emitModuleLifecycleRegister(payload: ModuleLifecycleBridgePayload): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(MODULE_LIFECYCLE_REGISTER, { detail: payload }));
}

export function emitModuleLifecycleUnregister(moduleId: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(MODULE_LIFECYCLE_UNREGISTER, { detail: { moduleId } }));
}
