import { db } from '../db.js';
import { relationshipDefinitions } from '../schema/relationships.js';
import { tenants } from '@workspace/db/schema';

const SYSTEM_USER_ID = '00000000-0000-0000-0000-000000000000';

export interface DefaultRelationshipDefinition {
  relationshipType: string;
  sourceType: string;
  targetType: string;
  label: string;
  directionality: 'directed' | 'bidirectional';
  cardinality: 'one_to_one' | 'one_to_many' | 'many_to_many' | 'many_to_one';
  cascade: 'delete' | 'restrict' | 'notify';
}

export const DEFAULT_RELATIONSHIP_DEFINITIONS: DefaultRelationshipDefinition[] = [
  { relationshipType: 'converted_to', sourceType: 'lead', targetType: 'opportunity', label: 'Converted to', directionality: 'directed', cardinality: 'one_to_one', cascade: 'notify' },
  { relationshipType: 'converted_to', sourceType: 'lead', targetType: 'account', label: 'Converted to', directionality: 'directed', cardinality: 'one_to_one', cascade: 'notify' },
  { relationshipType: 'is_related_to', sourceType: '*', targetType: '*', label: 'Related to', directionality: 'bidirectional', cardinality: 'many_to_many', cascade: 'notify' },
  { relationshipType: 'has_lead', sourceType: 'account', targetType: 'lead', label: 'Has lead', directionality: 'directed', cardinality: 'one_to_many', cascade: 'notify' },
  { relationshipType: 'has_ticket', sourceType: 'account', targetType: 'ticket', label: 'Has ticket', directionality: 'directed', cardinality: 'one_to_many', cascade: 'notify' },
  { relationshipType: 'has_project', sourceType: 'account', targetType: 'project', label: 'Has project', directionality: 'directed', cardinality: 'one_to_many', cascade: 'delete' },
  { relationshipType: 'has_order', sourceType: 'account', targetType: 'order', label: 'Has order', directionality: 'directed', cardinality: 'one_to_many', cascade: 'restrict' },
  { relationshipType: 'has_invoice', sourceType: 'account', targetType: 'invoice', label: 'Has invoice', directionality: 'directed', cardinality: 'one_to_many', cascade: 'restrict' },
  { relationshipType: 'has_contact', sourceType: 'account', targetType: 'contact', label: 'Has contact', directionality: 'directed', cardinality: 'one_to_many', cascade: 'notify' },
  { relationshipType: 'assigned_to', sourceType: 'ticket', targetType: 'user', label: 'Assigned to', directionality: 'directed', cardinality: 'many_to_one', cascade: 'notify' },
  { relationshipType: 'reported_by', sourceType: 'ticket', targetType: 'user', label: 'Reported by', directionality: 'directed', cardinality: 'many_to_one', cascade: 'notify' },
  { relationshipType: 'managed_by', sourceType: 'account', targetType: 'user', label: 'Managed by', directionality: 'directed', cardinality: 'many_to_one', cascade: 'notify' },
  { relationshipType: 'belongs_to', sourceType: 'contact', targetType: 'account', label: 'Belongs to', directionality: 'directed', cardinality: 'many_to_one', cascade: 'restrict' },
  { relationshipType: 'created_by', sourceType: 'lead', targetType: 'user', label: 'Created by', directionality: 'directed', cardinality: 'many_to_one', cascade: 'notify' },
];

/** Idempotent per-tenant seed of default relationship definitions. */
export async function seedRelationshipDefinitionsForTenant(tenantId: string): Promise<number> {
  let seeded = 0;
  for (const def of DEFAULT_RELATIONSHIP_DEFINITIONS) {
    const [inserted] = await db
      .insert(relationshipDefinitions)
      .values({
        tenantId,
        relationshipType: def.relationshipType,
        sourceType: def.sourceType,
        targetType: def.targetType,
        label: def.label,
        directionality: def.directionality,
        cardinality: def.cardinality,
        cascade: def.cascade,
        active: true,
        createdById: SYSTEM_USER_ID,
      })
      .onConflictDoNothing({
        target: [
          relationshipDefinitions.tenantId,
          relationshipDefinitions.relationshipType,
          relationshipDefinitions.sourceType,
          relationshipDefinitions.targetType,
        ],
      })
      .returning({ id: relationshipDefinitions.id });
    if (inserted) seeded++;
  }
  return seeded;
}

/** Seed defaults for every provisioned tenant at startup. */
export async function seedRelationshipDefinitionsForAllTenants(): Promise<{ tenants: number; seeded: number }> {
  const tenantRows = await db.select({ id: tenants.id }).from(tenants);
  let seeded = 0;
  for (const t of tenantRows) {
    seeded += await seedRelationshipDefinitionsForTenant(t.id);
  }
  return { tenants: tenantRows.length, seeded };
}
