/**
 * Cross-bundle tab registration for pluggable object workspace tabs.
 * Render function uses generic type to avoid React dependency in bridge files.
 */
export const OBJECT_TAB_REGISTER = "op:object-tab:register";
export const OBJECT_TAB_UNREGISTER = "op:object-tab:unregister";

export interface RegisteredTab {
  id: string;
  label: string;
  /** Target object types (empty = all types) */
  objectTypes?: string[];
  /** Target module (empty = all modules) */
  moduleId?: string;
  icon?: string;
  priority?: number;
  /** Permission required to see this tab */
  requiredPermission?: string;
  /** Render function — returns ReactNode at runtime */
  render: () => unknown;
}

export interface ObjectTabBridgePayload {
  moduleId: string;
  tabs: RegisteredTab[];
}

export function emitObjectTabRegistration(payload: ObjectTabBridgePayload): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OBJECT_TAB_REGISTER, { detail: payload }));
}

export function emitObjectTabUnregister(moduleId: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OBJECT_TAB_UNREGISTER, { detail: { moduleId } }));
}
