/**
 * Cross-bundle relationship type registration and CRUD events.
 */
export const RELATIONSHIP_TYPE_REGISTER = "op:rel:type-register";
export const RELATIONSHIP_TYPE_UNREGISTER = "op:rel:type-unregister";

export type RelationshipCardinality = "one" | "many" | "one_to_one" | "one_to_many" | "many_to_one" | "many_to_many";

export interface RelationshipServerDefinition {
  id: string;
  tenantId: string;
  relationshipType: string;
  sourceType: string;
  targetType: string;
  label: string;
  directionality: "directed" | "bidirectional";
  cardinality: RelationshipCardinality;
  cascade: "delete" | "restrict" | "notify";
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RelationshipTypeDefinition {
  type: string;
  label: string;
  sourceType: string;
  targetType: string;
  targetLabel?: string;
  cardinality: RelationshipCardinality;
  requiredPermission?: string;
}

export interface RelationshipTypeBridgePayload {
  moduleId: string;
  types: RelationshipTypeDefinition[];
}

export interface RelationshipRecord {
  id: string;
  relationshipType: string;
  sourceType: string;
  sourceId: string;
  targetType: string;
  targetId: string;
  label?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface RelationshipQuery {
  sourceType?: string;
  sourceId?: string;
  targetType?: string;
  targetId?: string;
  relationshipType?: string;
}

export function emitRelationshipTypeRegistration(payload: RelationshipTypeBridgePayload): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(RELATIONSHIP_TYPE_REGISTER, { detail: payload }));
}

export function emitRelationshipTypeUnregister(moduleId: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(RELATIONSHIP_TYPE_UNREGISTER, { detail: { moduleId } }));
}
