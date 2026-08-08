/**
 * Cross-bundle object type registration.
 */
export type LifecycleState = "active" | "inactive" | "draft" | "pending" | "approved" | "rejected" | "archived" | string;

export interface LifecycleTransition {
  from: LifecycleState[];
  to: LifecycleState;
  label: string;
  requiredPermission?: string;
}

export interface ObjectRelationship {
  type: string;
  label: string;
  targetType: string;
  cardinality: "one" | "many";
  route: string;
}

export interface ObjectTab {
  id: string;
  label: string;
  route: string;
  /** Icon identifier for the tab */
  icon?: string;
  /** If true, this tab shows the relationship panel */
  isRelationship?: boolean;
}

export interface ObjectAction {
  id: string;
  label: string;
  variant?: "primary" | "secondary" | "danger";
  icon?: string;
  requiredPermission?: string;
  /** For lifecycle-dependent visibility */
  showInStates?: LifecycleState[];
}

export interface ObjectTypeDefinition {
  type: string;
  label: string;
  pluralLabel: string;
  icon: string;
  moduleId: string;
  routes: {
    list: string;
    detail: string;
  };
  lifecycles?: {
    states: LifecycleState[];
    transitions: LifecycleTransition[];
  };
  relationships?: ObjectRelationship[];
  tabs: ObjectTab[];
  sidebarSections?: { id: string; label: string }[];
  defaultActions?: ObjectAction[];
}

export const OBJECT_TYPE_REGISTER = "op:object-type:register";
export const OBJECT_TYPE_UNREGISTER = "op:object-type:unregister";

export interface ObjectTypeBridgePayload {
  moduleId: string;
  definition: ObjectTypeDefinition;
}

export function emitObjectTypeRegistration(payload: ObjectTypeBridgePayload): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OBJECT_TYPE_REGISTER, { detail: payload }));
}

export function emitObjectTypeUnregister(moduleId: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OBJECT_TYPE_UNREGISTER, { detail: { moduleId } }));
}
