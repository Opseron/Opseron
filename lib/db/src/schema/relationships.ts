import { pgTable, uuid, text, timestamp, jsonb, boolean, unique } from 'drizzle-orm/pg-core';

export const objectRelationships = pgTable(
  'object_relationships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull(),
    sourceType: text('source_type').notNull(),
    sourceId: uuid('source_id').notNull(),
    targetType: text('target_type').notNull(),
    targetId: uuid('target_id').notNull(),
    relationshipType: text('relationship_type').notNull(),
    label: text('label').notNull(),
    directionality: text('directionality', { enum: ['directed', 'bidirectional'] }).notNull().default('directed'),
    metadata: jsonb('metadata').default({}),
    createdById: uuid('created_by_id').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [
    {
      // Prevent duplicate links between the same object pair + type.
      objectRelationshipsUniquePair: unique().on(
        t.tenantId,
        t.sourceType,
        t.sourceId,
        t.targetType,
        t.targetId,
        t.relationshipType,
      ),
    },
  ],
);

export const relationshipDefinitions = pgTable(
  'relationship_definitions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull(),
    relationshipType: text('relationship_type').notNull(),
    sourceType: text('source_type').notNull(),
    targetType: text('target_type').notNull(),
    label: text('label').notNull(),
    directionality: text('directionality', { enum: ['directed', 'bidirectional'] }).notNull().default('directed'),
    cardinality: text('cardinality', { enum: ['one_to_one', 'one_to_many', 'many_to_many', 'many_to_one'] }).notNull().default('many_to_many'),
    cascade: text('cascade', { enum: ['delete', 'restrict', 'notify'] }).notNull().default('notify'),
    active: boolean('active').notNull().default(true),
    createdById: uuid('created_by_id').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [
    {
      // One canonical definition per (tenant, type, source, target).
      relationshipDefinitionsUnique: unique().on(
        t.tenantId,
        t.relationshipType,
        t.sourceType,
        t.targetType,
      ),
    },
  ],
);

export type ObjectRelationship = typeof objectRelationships.$inferSelect;
export type NewObjectRelationship = typeof objectRelationships.$inferInsert;
export type RelationshipDefinition = typeof relationshipDefinitions.$inferSelect;
export type NewRelationshipDefinition = typeof relationshipDefinitions.$inferInsert;
