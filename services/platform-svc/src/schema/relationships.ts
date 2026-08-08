import type {
  ObjectRelationship,
  NewObjectRelationship,
} from "@workspace/db/schema";

export {
  objectRelationships,
  relationshipDefinitions,
} from "@workspace/db/schema";

export type {
  ObjectRelationship,
  NewObjectRelationship,
  RelationshipDefinition,
  NewRelationshipDefinition,
} from "@workspace/db/schema";

export interface RelationshipHook {
  beforeCreate?: (rel: NewObjectRelationship) => Promise<NewObjectRelationship | null>;
  afterCreate?: (rel: ObjectRelationship) => Promise<void>;
  beforeDelete?: (rel: ObjectRelationship) => Promise<boolean>;
  afterDelete?: (rel: ObjectRelationship) => Promise<void>;
  beforeLink?: (sourceId: string, targetId: string, type: string, tenantId: string) => Promise<boolean>;
  afterLink?: (sourceId: string, targetId: string, type: string, tenantId: string) => Promise<void>;
}

export interface PropagationRule {
  relationshipType: string;
  direction: 'forward' | 'reverse';
  cascade: 'delete' | 'restrict' | 'notify';
}

export const DEFAULT_PROPAGATION_RULES: PropagationRule[] = [
  { relationshipType: 'has_lead', direction: 'forward', cascade: 'notify' },
  { relationshipType: 'has_ticket', direction: 'forward', cascade: 'notify' },
  { relationshipType: 'has_project', direction: 'forward', cascade: 'delete' },
  { relationshipType: 'has_order', direction: 'forward', cascade: 'restrict' },
  { relationshipType: 'has_invoice', direction: 'forward', cascade: 'restrict' },
  { relationshipType: 'has_contact', direction: 'forward', cascade: 'notify' },
  { relationshipType: 'assigned_to', direction: 'forward', cascade: 'notify' },
  { relationshipType: 'reported_by', direction: 'forward', cascade: 'notify' },
  { relationshipType: 'managed_by', direction: 'forward', cascade: 'notify' },
  { relationshipType: 'belongs_to', direction: 'reverse', cascade: 'restrict' },
  { relationshipType: 'created_by', direction: 'forward', cascade: 'notify' },
];
