import { Router } from 'express';
import { z } from 'zod';
import { errorResponse } from '@Opseron/shared/errorResponse.js';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { db } from '../db.js';
import {
  getRelationships,
  getGraph,
  findPath,
  createRelationship,
  createRelationshipsBulk,
  deleteRelationship,
  propagateRelationship,
  deriveFkRelationships,
  RelationshipCreateError,
} from '../engine/graphEngine.js';
import { relationshipHooks } from '../engine/hooks.js';
import { objectRelationships, relationshipDefinitions, DEFAULT_PROPAGATION_RULES, type PropagationRule } from '../schema/relationships.js';

export const relationshipRouter = Router();

function getPropagationRules(relationshipType: string): PropagationRule[] {
  return DEFAULT_PROPAGATION_RULES.filter((r) => r.relationshipType === relationshipType);
}

async function applyCascadeDelete(tenantId: string, relationshipId: string, rules: PropagationRule[]): Promise<boolean> {
  const [rel] = await db
    .select()
    .from(objectRelationships)
    .where(and(eq(objectRelationships.id, relationshipId), eq(objectRelationships.tenantId, tenantId)))
    .limit(1);
  if (!rel) return false;

  let selfDeleted = false;
  for (const rule of rules) {
    if (rule.cascade !== 'delete') continue;
    let related: Array<{ id: string }>;
    if (rule.direction === 'forward') {
      related = await db
        .select({ id: objectRelationships.id })
        .from(objectRelationships)
        .where(
          and(
            eq(objectRelationships.tenantId, tenantId),
            eq(objectRelationships.sourceType, rel.sourceType),
            eq(objectRelationships.sourceId, rel.sourceId),
            eq(objectRelationships.relationshipType, rule.relationshipType),
          ),
        );
    } else {
      related = await db
        .select({ id: objectRelationships.id })
        .from(objectRelationships)
        .where(
          and(
            eq(objectRelationships.tenantId, tenantId),
            eq(objectRelationships.targetType, rel.targetType),
            eq(objectRelationships.targetId, rel.targetId),
            eq(objectRelationships.relationshipType, rule.relationshipType),
          ),
        );
    }
    if (related.length > 0) {
      const ids = related.map((r) => r.id);
      selfDeleted = selfDeleted || ids.includes(relationshipId);
      await db.delete(objectRelationships).where(and(eq(objectRelationships.tenantId, tenantId), inArray(objectRelationships.id, ids)));
    }
  }
  return selfDeleted;
}

async function checkRestrictRules(tenantId: string, relationshipId: string, rules: PropagationRule[]): Promise<boolean> {
  const [rel] = await db
    .select()
    .from(objectRelationships)
    .where(and(eq(objectRelationships.id, relationshipId), eq(objectRelationships.tenantId, tenantId)))
    .limit(1);
  if (!rel) return false;

  for (const rule of rules) {
    if (rule.cascade !== 'restrict') continue;
    let related: Array<{ id: string }>;
    if (rule.direction === 'forward') {
      related = await db
        .select({ id: objectRelationships.id })
        .from(objectRelationships)
        .where(
          and(
            eq(objectRelationships.tenantId, tenantId),
            eq(objectRelationships.sourceType, rel.sourceType),
            eq(objectRelationships.sourceId, rel.sourceId),
            eq(objectRelationships.relationshipType, rule.relationshipType),
            ne(objectRelationships.id, relationshipId),
          ),
        );
    } else {
      related = await db
        .select({ id: objectRelationships.id })
        .from(objectRelationships)
        .where(
          and(
            eq(objectRelationships.tenantId, tenantId),
            eq(objectRelationships.targetType, rel.targetType),
            eq(objectRelationships.targetId, rel.targetId),
            eq(objectRelationships.relationshipType, rule.relationshipType),
            ne(objectRelationships.id, relationshipId),
          ),
        );
    }
    if (related.length > 0) return true;
  }
  return false;
}

const SERVICE_URLS: Record<string, string> = {
  lead: process.env['LEAD_SERVICE_URL'] ?? 'http://localhost:3003',
  opportunity: process.env['LEAD_SERVICE_URL'] ?? 'http://localhost:3003',
  deal: process.env['CRM_SERVICE_URL'] ?? 'http://localhost:3019',
  task: process.env['PROJECT_SERVICE_URL'] ?? 'http://localhost:3007',
  ticket: process.env['TICKET_SERVICE_URL'] ?? 'http://localhost:3008',
  account: process.env['CRM_SERVICE_URL'] ?? 'http://localhost:3019',
  contact: process.env['CRM_SERVICE_URL'] ?? 'http://localhost:3019',
  invoice: process.env['FINANCE_SERVICE_URL'] ?? 'http://localhost:3015',
  order: process.env['COMMERCE_SERVICE_URL'] ?? 'http://localhost:3021',
  quote: process.env['QUOTATION_SERVICE_URL'] ?? 'http://localhost:3006',
  campaign: process.env['MARKETING_SERVICE_URL'] ?? 'http://localhost:3020',
  vendor: process.env['VENDOR_SERVICE_URL'] ?? 'http://localhost:3005',
  project: process.env['PROJECT_SERVICE_URL'] ?? 'http://localhost:3007',
};

const ENTITY_PATHS: Record<string, string> = {
  lead: 'api/leads/leads',
  opportunity: 'api/leads/opportunities',
  deal: 'api/crm/crm/deals',
  task: 'tasks',
  ticket: 'tickets',
  account: 'api/crm/crm/accounts',
  contact: 'api/crm/crm/contacts',
  invoice: 'api/finance/vendor-invoices',
  order: 'api/commerce/orders',
  quote: 'quotations',
  campaign: 'api/marketing/campaigns',
  vendor: 'vendors',
  project: 'projects',
};

function getTenantId(req: { headers: Record<string, string | string[] | undefined>; query: Record<string, unknown> }): string | null {
  const qv = req.query['tenantId'];
  return (req.headers['x-tenant-id'] as string) || (typeof qv === 'string' ? qv : null) || null;
}

async function validateEntityExists(objectType: string, objectId: string, tenantId: string): Promise<boolean> {
  const baseUrl = SERVICE_URLS[objectType];
  if (!baseUrl) return true;

  const path = ENTITY_PATHS[objectType];
  if (!path) return true;

  try {
    const url = `${baseUrl.replace(/\/$/, '')}/${path}/${objectId}`;
    const res = await fetch(url, {
      headers: { 'x-tenant-id': tenantId },
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ── GET /relationships ────────────────────────────────────────────────────
// List/filter relationships by optional query params (sourceType, sourceId,
// targetType, targetId, relationshipType, limit, offset).
// Registered BEFORE /:type/:id so the query-param list is not shadowed.

relationshipRouter.get('/', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  const sourceType = req.query['sourceType'] as string | undefined;
  const sourceId = req.query['sourceId'] as string | undefined;
  const targetType = req.query['targetType'] as string | undefined;
  const targetId = req.query['targetId'] as string | undefined;
  const relationshipType = req.query['relationshipType'] as string | undefined;
  const limit = Math.min(Math.max(parseInt(String(req.query['limit'] ?? '50'), 10) || 50, 1), 200);
  const offset = Math.max(parseInt(String(req.query['offset'] ?? '0'), 10) || 0, 0);

  const conditions = [eq(objectRelationships.tenantId, tenantId)];
  if (sourceType) conditions.push(eq(objectRelationships.sourceType, sourceType));
  if (sourceId) conditions.push(eq(objectRelationships.sourceId, sourceId));
  if (targetType) conditions.push(eq(objectRelationships.targetType, targetType));
  if (targetId) conditions.push(eq(objectRelationships.targetId, targetId));
  if (relationshipType) conditions.push(eq(objectRelationships.relationshipType, relationshipType));

  try {
    const items = await db
      .select()
      .from(objectRelationships)
      .where(and(...conditions))
      .orderBy(objectRelationships.createdAt)
      .limit(limit)
      .offset(offset);

    let all = items;
    if (sourceType && sourceId) {
      const derived = await deriveFkRelationships(tenantId, sourceType, sourceId);
      const storedKeys = new Set(items.map(i => `${i.relationshipType}-${i.targetType}-${i.targetId}`));
      all = [...items, ...derived.filter(d => !storedKeys.has(`${d.relationshipType}-${d.targetType}-${d.targetId}`))];
    }
    res.json({ items: all, limit, offset, count: all.length });
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to list relationships', { err: String(err) });
  }
});

// ── GET /relationships/definitions ────────────────────────────────────────
// List relationship type definitions for the tenant. Registered before /:type/:id.

relationshipRouter.get('/definitions', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }
  try {
    const items = await db
      .select()
      .from(relationshipDefinitions)
      .where(eq(relationshipDefinitions.tenantId, tenantId))
      .orderBy(relationshipDefinitions.relationshipType);
    res.json({ items });
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to list relationship definitions', { err: String(err) });
  }
});

// ── POST /relationships/definitions ───────────────────────────────────────

const relationshipDefinitionSchema = z.object({
  relationshipType: z.string().min(1),
  sourceType: z.string().min(1),
  targetType: z.string().min(1),
  label: z.string().min(1),
  directionality: z.enum(['directed', 'bidirectional']).default('directed'),
  cardinality: z.enum(['one_to_one', 'one_to_many', 'many_to_many', 'many_to_one']).default('many_to_many'),
  cascade: z.enum(['delete', 'restrict', 'notify']).default('notify'),
  active: z.boolean().default(true),
});

relationshipRouter.post('/definitions', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }
  const createdBy = (req.headers['x-user-id'] as string) || 'system';
  const parsed = relationshipDefinitionSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 400, 'VALIDATION_ERROR', 'Invalid request body', { issues: parsed.error.flatten() });
    return;
  }

  try {
    const [existing] = await db
      .select()
      .from(relationshipDefinitions)
      .where(
        and(
          eq(relationshipDefinitions.tenantId, tenantId),
          eq(relationshipDefinitions.relationshipType, parsed.data.relationshipType),
          eq(relationshipDefinitions.sourceType, parsed.data.sourceType),
          eq(relationshipDefinitions.targetType, parsed.data.targetType),
        ),
      )
      .limit(1);
    if (existing) {
      errorResponse(res, 409, 'DEFINITION_EXISTS', 'Relationship definition already exists');
      return;
    }

    const [created] = await db
      .insert(relationshipDefinitions)
      .values({ ...parsed.data, tenantId, createdById: createdBy })
      .returning();
    res.status(201).json(created);
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to create relationship definition', { err: String(err) });
  }
});

// ── PATCH /relationships/definitions/:id ──────────────────────────────────

const relationshipDefinitionPatchSchema = relationshipDefinitionSchema.partial();

relationshipRouter.patch('/definitions/:id', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }
  const parsed = relationshipDefinitionPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 400, 'VALIDATION_ERROR', 'Invalid request body', { issues: parsed.error.flatten() });
    return;
  }

  try {
    const [updated] = await db
      .update(relationshipDefinitions)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(relationshipDefinitions.id, req.params['id']), eq(relationshipDefinitions.tenantId, tenantId)))
      .returning();
    if (!updated) {
      errorResponse(res, 404, 'NOT_FOUND', 'Relationship definition not found');
      return;
    }
    res.json(updated);
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to update relationship definition', { err: String(err) });
  }
});

// ── DELETE /relationships/definitions/:id ─────────────────────────────────

relationshipRouter.delete('/definitions/:id', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }
  try {
    const [deleted] = await db
      .delete(relationshipDefinitions)
      .where(and(eq(relationshipDefinitions.id, req.params['id']), eq(relationshipDefinitions.tenantId, tenantId)))
      .returning({ id: relationshipDefinitions.id });
    if (!deleted) {
      errorResponse(res, 404, 'NOT_FOUND', 'Relationship definition not found');
      return;
    }
    res.json({ success: true });
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to delete relationship definition', { err: String(err) });
  }
});

// ── GET /relationships/:type/:id ──────────────────────────────────────────

relationshipRouter.get('/:type/:id', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  try {
    const result = await getRelationships(tenantId, req.params['type'], req.params['id']);
    res.json(result);
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to fetch relationships', { err: String(err) });
  }
});

// ── GET /relationships/:type/:id/graph ────────────────────────────────────

relationshipRouter.get('/:type/:id/graph', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  const depth = Math.min(Math.max(parseInt(req.query['depth'] as string) || 1, 1), 3);

  try {
    const graph = await getGraph(tenantId, req.params['type'], req.params['id'], depth);
    res.json(graph);
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to fetch graph', { err: String(err) });
  }
});

// ── GET /relationships/:type/:id/path ─────────────────────────────────────

relationshipRouter.get('/:type/:id/path', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  const targetType = req.query['targetType'] as string;
  const targetId = req.query['targetId'] as string;

  if (!targetType || !targetId) {
    errorResponse(res, 400, 'MISSING_PARAMS', 'targetType and targetId query params are required');
    return;
  }

  try {
    const path = await findPath(
      tenantId,
      req.params['type'],
      req.params['id'],
      targetType,
      targetId,
    );

    if (!path) {
      res.json({ nodes: [], edges: [], contextPath: [] });
      return;
    }

    res.json(path);
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to find path', { err: String(err) });
  }
});

// ── POST /relationships ───────────────────────────────────────────────────

const createRelationshipSchema = z.object({
  sourceType: z.string().min(1),
  sourceId: z.string().uuid(),
  targetType: z.string().min(1),
  targetId: z.string().uuid(),
  relationshipType: z.string().min(1),
  label: z.string().min(1),
  directionality: z.enum(['directed', 'bidirectional']).default('directed'),
  metadata: z.record(z.unknown()).default({}),
}).refine((v) => v.sourceType !== v.targetType || v.sourceId !== v.targetId, {
  path: ['sourceId'],
  message: 'Self-links are not allowed',
});

relationshipRouter.post('/', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  const createdBy = (req.headers['x-user-id'] as string) || 'system';
  const parsed = createRelationshipSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 400, 'VALIDATION_ERROR', 'Invalid request body', { issues: parsed.error.flatten() });
    return;
  }

  const { sourceType, sourceId, targetType, targetId, relationshipType, directionality, metadata } = parsed.data;

  // Check beforeLink hooks
  const beforeLinkHooks = relationshipHooks.getBeforeLink();
  for (const hook of beforeLinkHooks) {
    const allowed = await hook(sourceId, targetId, relationshipType, tenantId);
    if (!allowed) {
      errorResponse(res, 403, 'HOOK_BLOCKED', `Link blocked by hook: ${relationshipType}`);
      return;
    }
  }

  const sourceExists = await validateEntityExists(sourceType, sourceId, tenantId);
  if (!sourceExists) {
    errorResponse(res, 404, 'SOURCE_NOT_FOUND', `Source ${sourceType}:${sourceId} not found`);
    return;
  }

  const targetExists = await validateEntityExists(targetType, targetId, tenantId);
  if (!targetExists) {
    errorResponse(res, 404, 'TARGET_NOT_FOUND', `Target ${targetType}:${targetId} not found`);
    return;
  }

  try {
    // Check beforeCreate hooks
    const beforeCreateHooks = relationshipHooks.getBeforeCreate();
    let insertData: typeof parsed.data = parsed.data;
    for (const hook of beforeCreateHooks) {
      const result = await hook({ ...insertData, createdById: createdBy, tenantId, directionality: insertData.directionality ?? 'directed', metadata: insertData.metadata ?? {} });
      if (result === null) {
        errorResponse(res, 403, 'HOOK_BLOCKED', 'Relationship creation blocked by beforeCreate hook');
        return;
      }
      insertData = {
        ...insertData,
        sourceType: result.sourceType,
        sourceId: result.sourceId,
        targetType: result.targetType,
        targetId: result.targetId,
        relationshipType: result.relationshipType,
        label: result.label,
        directionality: result.directionality ?? insertData.directionality ?? 'directed',
        metadata: (result.metadata ?? insertData.metadata ?? {}) as Record<string, unknown>,
      };
    }

    const rel = await createRelationship(
      tenantId,
      insertData.sourceType,
      insertData.sourceId,
      insertData.targetType,
      insertData.targetId,
      insertData.relationshipType,
      insertData.label,
      createdBy,
      insertData.directionality ?? directionality,
      insertData.metadata ?? metadata,
    );

    // Call afterCreate hooks
    const afterCreateHooks = relationshipHooks.getAfterCreate();
    for (const hook of afterCreateHooks) {
      hook(rel).catch((err) => console.error('[hook:afterCreate]', err));
    }

    // Call afterLink hooks
    const afterLinkHooks = relationshipHooks.getAfterLink();
    for (const hook of afterLinkHooks) {
      hook(sourceId, targetId, relationshipType, tenantId).catch((err) => console.error('[hook:afterLink]', err));
    }

    setImmediate(async () => {
      try {
        await propagateRelationship(tenantId, rel.id);
      } catch {
        // Best-effort propagation — the relationship itself is already committed.
      }
    });

    res.status(201).json(rel);
  } catch (err) {
    if (err instanceof RelationshipCreateError) {
      if (err.code === 'UNKNOWN_RELATIONSHIP_DEFINITION') {
        errorResponse(res, 400, 'UNKNOWN_RELATIONSHIP_DEFINITION', err.message);
        return;
      }
      errorResponse(res, 409, err.code, err.message);
      return;
    }
    // Concurrent duplicate: the unique pair constraint on object_relationships
    // is the final arbiter — surface it as 409, not 500 (TOCTOU race between
    // the app-level checks above and the INSERT).
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === '23505'
    ) {
      errorResponse(res, 409, 'DUPLICATE_RELATIONSHIP', 'This relationship already exists');
      return;
    }
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to create relationship', { err: String(err) });
  }
});

// ── POST /relationships/bulk ──────────────────────────────────────────────

const bulkRelationshipSchema = z.object({
  relationships: z.array(
    z.object({
      sourceType: z.string().min(1),
      sourceId: z.string().uuid(),
      targetType: z.string().min(1),
      targetId: z.string().uuid(),
      relationshipType: z.string().min(1),
      label: z.string().min(1),
      directionality: z.enum(['directed', 'bidirectional']).default('directed'),
      metadata: z.record(z.unknown()).default({}),
    }),
  ).min(1).max(100),
});

relationshipRouter.post('/bulk', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  const createdBy = (req.headers['x-user-id'] as string) || 'system';
  const parsed = bulkRelationshipSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 400, 'VALIDATION_ERROR', 'Invalid request body', { issues: parsed.error.flatten() });
    return;
  }

  try {
    const results = await createRelationshipsBulk(tenantId, parsed.data.relationships, createdBy);

    setImmediate(async () => {
      for (const rel of results) {
        try {
          await propagateRelationship(tenantId, rel.id);
        } catch {
          // Best-effort propagation — the relationship itself is already committed.
        }
      }
    });

    res.status(201).json({ created: results.length, relationships: results });
  } catch (err) {
    if (err instanceof RelationshipCreateError) {
      if (err.code === 'UNKNOWN_RELATIONSHIP_DEFINITION') {
        errorResponse(res, 400, 'UNKNOWN_RELATIONSHIP_DEFINITION', err.message);
        return;
      }
      errorResponse(res, 409, err.code, err.message);
      return;
    }
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to bulk create relationships', { err: String(err) });
  }
});

// ── PATCH /relationships/:id ─────────────────────────────────────────────
// Update label, directionality, and/or metadata on an existing relationship.

const updateRelationshipSchema = z.object({
  label: z.string().min(1).optional(),
  directionality: z.enum(['directed', 'bidirectional']).optional(),
  metadata: z.record(z.unknown()).optional(),
});

relationshipRouter.patch('/:id', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  const parsed = updateRelationshipSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 400, 'VALIDATION_ERROR', 'Invalid request body', { issues: parsed.error.flatten() });
    return;
  }

  try {
    const [existing] = await db
      .select()
      .from(objectRelationships)
      .where(and(eq(objectRelationships.id, req.params['id']), eq(objectRelationships.tenantId, tenantId)))
      .limit(1);
    if (!existing) {
      errorResponse(res, 404, 'NOT_FOUND', 'Relationship not found');
      return;
    }

    const [updated] = await db
      .update(objectRelationships)
      .set({
        label: parsed.data.label ?? existing.label,
        directionality: parsed.data.directionality ?? existing.directionality,
        metadata: parsed.data.metadata ?? existing.metadata,
      })
      .where(and(eq(objectRelationships.id, existing.id), eq(objectRelationships.tenantId, tenantId)))
      .returning();

    res.json(updated);
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to update relationship', { err: String(err) });
  }
});

// ── DELETE /relationships/:id ─────────────────────────────────────────────

relationshipRouter.delete('/:id', async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, 'MISSING_TENANT', 'Missing tenantId');
    return;
  }

  try {
    // Fetch the relationship before deletion for hook evaluation
    const [existing] = await db
      .select()
      .from(objectRelationships)
      .where(and(eq(objectRelationships.id, req.params['id']), eq(objectRelationships.tenantId, tenantId)))
      .limit(1);
    if (!existing) {
      errorResponse(res, 404, 'NOT_FOUND', 'Relationship not found');
      return;
    }

    // Check beforeDelete hooks
    const beforeDeleteHooks = relationshipHooks.getBeforeDelete();
    for (const hook of beforeDeleteHooks) {
      const allowed = await hook(existing);
      if (!allowed) {
        errorResponse(res, 403, 'HOOK_BLOCKED', 'Deletion blocked by beforeDelete hook');
        return;
      }
    }

    // Check propagation restrict rules
    const rules = getPropagationRules(existing.relationshipType);
    const hasRestricted = await checkRestrictRules(tenantId, existing.id, rules);
    if (hasRestricted) {
      errorResponse(res, 409, 'PROPAGATION_RESTRICT', `Cannot delete: ${existing.relationshipType} has restricted related relationships`);
      return;
    }

    // Apply cascade delete propagation
    const cascadeDeletedSelf = await applyCascadeDelete(tenantId, existing.id, rules);

    const deleted = await deleteRelationship(tenantId, req.params['id']);
    if (!deleted && !cascadeDeletedSelf) {
      errorResponse(res, 404, 'NOT_FOUND', 'Relationship not found');
      return;
    }

    // Call afterDelete hooks
    const afterDeleteHooks = relationshipHooks.getAfterDelete();
    for (const hook of afterDeleteHooks) {
      hook(existing).catch((err) => console.error('[hook:afterDelete]', err));
    }

    res.json({ success: true });
  } catch (err) {
    errorResponse(res, 500, 'INTERNAL_ERROR', 'Failed to delete relationship', { err: String(err) });
  }
});
