import { and, eq, or } from 'drizzle-orm';
import { db, pool } from '../db.js';
import { objectRelationships, relationshipDefinitions, type ObjectRelationship } from '../schema/relationships.js';

// ── FK-derived relationships ────────────────────────────────────────────────
// Relationships are auto-derived from real foreign-key columns in entity tables
// so the graph is always live with real data — nothing needs to be seeded.
// Each entry: [fromType, sql (tenantId=$1, id=$2), targetType, relType, label, direction, invert]

const FK_RULES: Array<{
  type: string;
  sql: string;
  targetType: string;
  relType: string;
  label: string;
  directionality: 'directed' | 'bidirectional';
  incoming: boolean; // true => the FK lives on the OTHER table pointing AT this record
}> = [
  // account -> projects / opportunities / tickets / child accounts
  { type: 'crm_account', sql: 'SELECT id FROM projects WHERE account_id = $2 AND tenant_id = $1', targetType: 'project', relType: 'has_project', label: 'Project', directionality: 'directed', incoming: false },
  { type: 'crm_account', sql: 'SELECT id FROM opportunities WHERE account_id = $2 AND tenant_id = $1', targetType: 'opportunity', relType: 'has_opportunity', label: 'Opportunity', directionality: 'directed', incoming: false },
  { type: 'crm_account', sql: 'SELECT id FROM tickets WHERE account_id = $2 AND tenant_id = $1', targetType: 'ticket', relType: 'has_ticket', label: 'Ticket', directionality: 'directed', incoming: false },
  { type: 'crm_account', sql: 'SELECT id FROM crm_accounts WHERE parent_account_id = $2 AND tenant_id = $1', targetType: 'crm_account', relType: 'has_child_account', label: 'Child Account', directionality: 'directed', incoming: false },
  { type: 'crm_account', sql: 'SELECT parent_account_id AS id FROM crm_accounts WHERE id = $2 AND tenant_id = $1', targetType: 'crm_account', relType: 'belongs_to_parent', label: 'Parent Account', directionality: 'directed', incoming: false },
  { type: 'crm_account', sql: 'SELECT converted_from_lead_id AS id FROM crm_accounts WHERE id = $2 AND tenant_id = $1', targetType: 'lead', relType: 'converted_from', label: 'Converted from Lead', directionality: 'directed', incoming: false },
  // lead -> opportunity (converted) + incoming from opportunities
  { type: 'lead', sql: 'SELECT converted_opportunity_id AS id FROM leads WHERE id = $2 AND tenant_id = $1', targetType: 'opportunity', relType: 'converted_to', label: 'Converted to', directionality: 'directed', incoming: false },
  { type: 'lead', sql: 'SELECT id FROM opportunities WHERE lead_id = $2 AND tenant_id = $1', targetType: 'opportunity', relType: 'converted_to', label: 'Converted to', directionality: 'directed', incoming: false },
  { type: 'lead', sql: 'SELECT id FROM crm_accounts WHERE converted_from_lead_id = $2 AND tenant_id = $1', targetType: 'crm_account', relType: 'converted_to', label: 'Converted to Account', directionality: 'directed', incoming: false },
  // opportunity -> account / project; incoming from projects / leads
  { type: 'opportunity', sql: 'SELECT account_id AS id FROM opportunities WHERE id = $2 AND tenant_id = $1', targetType: 'crm_account', relType: 'belongs_to', label: 'Account', directionality: 'directed', incoming: false },
  { type: 'opportunity', sql: 'SELECT id FROM projects WHERE opportunity_id = $2 AND tenant_id = $1', targetType: 'project', relType: 'has_project', label: 'Project', directionality: 'directed', incoming: false },
  { type: 'opportunity', sql: 'SELECT id FROM leads WHERE converted_opportunity_id = $2 AND tenant_id = $1', targetType: 'lead', relType: 'converted_from', label: 'Source Lead', directionality: 'directed', incoming: false },
  // project -> account / opportunity / tickets
  { type: 'project', sql: 'SELECT account_id AS id FROM projects WHERE id = $2 AND tenant_id = $1', targetType: 'crm_account', relType: 'belongs_to', label: 'Account', directionality: 'directed', incoming: false },
  { type: 'project', sql: 'SELECT opportunity_id AS id FROM projects WHERE id = $2 AND tenant_id = $1', targetType: 'opportunity', relType: 'related_opportunity', label: 'Opportunity', directionality: 'directed', incoming: false },
  { type: 'project', sql: 'SELECT id FROM tickets WHERE project_id = $2 AND tenant_id = $1', targetType: 'ticket', relType: 'has_ticket', label: 'Ticket', directionality: 'directed', incoming: false },
  // ticket -> account / project
  { type: 'ticket', sql: 'SELECT account_id AS id FROM tickets WHERE id = $2 AND tenant_id = $1', targetType: 'crm_account', relType: 'belongs_to', label: 'Account', directionality: 'directed', incoming: false },
  { type: 'ticket', sql: 'SELECT project_id AS id FROM tickets WHERE id = $2 AND tenant_id = $1', targetType: 'project', relType: 'belongs_to_project', label: 'Project', directionality: 'directed', incoming: false },
];

/** Synthesize relationship records straight from real FK columns. */
export async function deriveFkRelationships(
  tenantId: string,
  objectType: string,
  objectId: string,
): Promise<ObjectRelationship[]> {
  const results: ObjectRelationship[] = [];
  for (const rule of FK_RULES) {
    if (rule.type !== objectType) continue;
    try {
      const rows = await pool.query(rule.sql, [tenantId, objectId]);
      const list = rows.rows as unknown as Array<{ id: string | null }>;
      for (const row of list) {
        if (!row?.id) continue;
        results.push({
          id: `fk-${rule.relType}-${row.id}`,
          tenantId,
          sourceType: objectType,
          sourceId: objectId,
          targetType: rule.targetType,
          targetId: row.id,
          relationshipType: rule.relType,
          label: rule.label,
          directionality: rule.directionality,
          metadata: null,
          createdAt: new Date(0).toISOString(),
          updatedAt: new Date(0).toISOString(),
          createdById: null,
        } as unknown as ObjectRelationship);
      }
    } catch {
      // FK table may not exist for this tenant; skip rule silently
    }
  }
  return results;
}

export class RelationshipCreateError extends Error {
  constructor(
    public code: 'UNKNOWN_RELATIONSHIP_DEFINITION' | 'INACTIVE_RELATIONSHIP_DEFINITION' | 'CARDINALITY_VIOLATED' | 'DUPLICATE_REVERSE_PAIR',
    message: string,
  ) {
    super(message);
    this.name = 'RelationshipCreateError';
  }
}

export interface GraphNode {
  id: string;
  type: string;
  label: string;
  status?: string;
  expandable: boolean;
}

export interface GraphEdge {
  source: string;
  target: string;
  type: string;
  label: string;
  directionality: string;
  relationshipId: string;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  contextPath: string[];
}

function toNodeId(objectType: string, objectId: string): string {
  return `${objectType}-${objectId}`;
}

function parseNodeId(nodeId: string): { type: string; id: string } | null {
  const idx = nodeId.indexOf('-');
  if (idx === -1) return null;
  return { type: nodeId.slice(0, idx), id: nodeId.slice(idx + 1) };
}

// ── getRelationships ───────────────────────────────────────────────────────

export async function getRelationships(
  tenantId: string,
  objectType: string,
  objectId: string,
): Promise<{ incoming: ObjectRelationship[]; outgoing: ObjectRelationship[]; grouped: Record<string, { incoming: ObjectRelationship[]; outgoing: ObjectRelationship[] }> }> {
  const incoming = await db
    .select()
    .from(objectRelationships)
    .where(
      and(
        eq(objectRelationships.tenantId, tenantId),
        eq(objectRelationships.targetType, objectType),
        eq(objectRelationships.targetId, objectId),
      ),
    );

  const outgoing = await db
    .select()
    .from(objectRelationships)
    .where(
      and(
        eq(objectRelationships.tenantId, tenantId),
        eq(objectRelationships.sourceType, objectType),
        eq(objectRelationships.sourceId, objectId),
      ),
    );

  const derived = await deriveFkRelationships(tenantId, objectType, objectId);
  const storedKeys = new Set(outgoing.map(o => `${o.relationshipType}-${o.targetType}-${o.targetId}`));
  const mergedOutgoing = [
    ...outgoing,
    ...derived.filter(d => !storedKeys.has(`${d.relationshipType}-${d.targetType}-${d.targetId}`)),
  ];

  const grouped: Record<string, { incoming: ObjectRelationship[]; outgoing: ObjectRelationship[] }> = {};

  for (const rel of incoming) {
    const key = rel.relationshipType;
    if (!grouped[key]) grouped[key] = { incoming: [], outgoing: [] };
    grouped[key].incoming.push(rel);
  }

  for (const rel of mergedOutgoing) {
    const key = rel.relationshipType;
    if (!grouped[key]) grouped[key] = { incoming: [], outgoing: [] };
    grouped[key].outgoing.push(rel);
  }

  return { incoming, outgoing: mergedOutgoing, grouped };
}

// ── getGraph (BFS, depth-limited) ──────────────────────────────────────────

export async function getGraph(
  tenantId: string,
  objectType: string,
  objectId: string,
  maxDepth = 1,
): Promise<GraphData> {
  const startId = toNodeId(objectType, objectId);
  const visited = new Set<string>();
  const nodeSet = new Map<string, GraphNode>();
  const edgeSet = new Map<string, GraphEdge>();
  const queue: Array<{ nodeId: string; depth: number }> = [{ nodeId: startId, depth: 0 }];

  visited.add(startId);
  nodeSet.set(startId, { id: startId, type: objectType, label: objectType, expandable: maxDepth > 0 });

  while (queue.length > 0) {
    const { nodeId, depth } = queue.shift()!;
    if (depth >= maxDepth) continue;

    const parsed = parseNodeId(nodeId);
    if (!parsed) continue;

    const relationships = await db
      .select()
      .from(objectRelationships)
      .where(
        and(
          eq(objectRelationships.tenantId, tenantId),
          or(
            and(eq(objectRelationships.sourceType, parsed.type), eq(objectRelationships.sourceId, parsed.id)),
            and(eq(objectRelationships.targetType, parsed.type), eq(objectRelationships.targetId, parsed.id)),
          ),
        ),
      );

    const derived = await deriveFkRelationships(tenantId, parsed.type, parsed.id);
    const storedKeys = new Set(relationships.map(r => `${r.relationshipType}-${r.targetType}-${r.targetId}`));
    const allRels = [
      ...relationships,
      ...derived.filter(d => !storedKeys.has(`${d.relationshipType}-${d.targetType}-${d.targetId}`)),
    ];

    for (const rel of allRels) {
      const sourceNodeId = toNodeId(rel.sourceType, rel.sourceId);
      const targetNodeId = toNodeId(rel.targetType, rel.targetId);
      const edgeKey = `${sourceNodeId}->${targetNodeId}-${rel.relationshipType}`;

      if (!edgeSet.has(edgeKey)) {
        edgeSet.set(edgeKey, {
          source: sourceNodeId,
          target: targetNodeId,
          type: rel.relationshipType,
          label: rel.label,
          directionality: rel.directionality,
          relationshipId: rel.id,
        });
      }

      for (const [nid, ntype, nlabel] of [[sourceNodeId, rel.sourceType, rel.sourceType] as const, [targetNodeId, rel.targetType, rel.targetType] as const]) {
        if (!nodeSet.has(nid)) {
          const expandable = depth + 1 < maxDepth;
          nodeSet.set(nid, { id: nid, type: ntype, label: nlabel, expandable });
        }
        if (!visited.has(nid)) {
          visited.add(nid);
          if (depth + 1 < maxDepth) {
            queue.push({ nodeId: nid, depth: depth + 1 });
          }
        }
      }
    }
  }

  return {
    nodes: Array.from(nodeSet.values()),
    edges: Array.from(edgeSet.values()),
    contextPath: [startId],
  };
}

// ── findPath (BFS shortest path, depth-limited) ────────────────────────────

export async function findPath(
  tenantId: string,
  fromType: string,
  fromId: string,
  toType: string,
  toId: string,
  maxDepth = 5,
): Promise<GraphData | null> {
  const startId = toNodeId(fromType, fromId);
  const targetId = toNodeId(toType, toId);

  if (startId === targetId) {
    return {
      nodes: [{ id: startId, type: fromType, label: fromType, expandable: false }],
      edges: [],
      contextPath: [startId],
    };
  }

  const parent = new Map<string, { nodeId: string; edge: GraphEdge | null }>();
  const nodeMeta = new Map<string, { type: string; label: string }>();
  const queue: Array<{ nodeId: string; depth: number }> = [{ nodeId: startId, depth: 0 }];
  const visited = new Set<string>([startId]);
  nodeMeta.set(startId, { type: fromType, label: fromType });

  while (queue.length > 0) {
    const { nodeId, depth } = queue.shift()!;
    if (depth >= maxDepth) continue;

    const parsed = parseNodeId(nodeId);
    if (!parsed) continue;

    const relationships = await db
      .select()
      .from(objectRelationships)
      .where(
        and(
          eq(objectRelationships.tenantId, tenantId),
          or(
            and(eq(objectRelationships.sourceType, parsed.type), eq(objectRelationships.sourceId, parsed.id)),
            and(eq(objectRelationships.targetType, parsed.type), eq(objectRelationships.targetId, parsed.id)),
          ),
        ),
      );

    for (const rel of relationships) {
      const sourceNodeId = toNodeId(rel.sourceType, rel.sourceId);
      const targetNodeId = toNodeId(rel.targetType, rel.targetId);
      const isSource = sourceNodeId === nodeId;
      const neighborId = isSource ? targetNodeId : sourceNodeId;

      if (visited.has(neighborId)) continue;
      visited.add(neighborId);

      const neighborParsed = parseNodeId(neighborId);
      if (neighborParsed) {
        nodeMeta.set(neighborId, { type: neighborParsed.type, label: neighborParsed.type });
      }

      const edge: GraphEdge = {
        source: sourceNodeId,
        target: targetNodeId,
        type: rel.relationshipType,
        label: rel.label,
        directionality: rel.directionality,
        relationshipId: rel.id,
      };

      parent.set(neighborId, { nodeId, edge });

      if (neighborId === targetId) {
        return reconstructPath(startId, targetId, parent, nodeMeta);
      }

      queue.push({ nodeId: neighborId, depth: depth + 1 });
    }
  }

  return null;
}

function reconstructPath(
  startId: string,
  targetId: string,
  parent: Map<string, { nodeId: string; edge: GraphEdge | null }>,
  nodeMeta: Map<string, { type: string; label: string }>,
): GraphData {
  const nodes: Map<string, GraphNode> = new Map();
  const edges: GraphEdge[] = [];
  const contextPath: string[] = [];

  let current: string | undefined = targetId;
  while (current) {
    contextPath.unshift(current);
    const meta = nodeMeta.get(current);
    if (meta) {
      nodes.set(current, { id: current, type: meta.type, label: meta.label, expandable: false });
    }
    const p = parent.get(current);
    if (p?.edge) {
      edges.unshift(p.edge);
      if (!nodes.has(p.edge.source)) {
        const s = parseNodeId(p.edge.source);
        if (s) nodes.set(p.edge.source, { id: p.edge.source, type: s.type, label: s.type, expandable: false });
      }
      if (!nodes.has(p.edge.target)) {
        const t = parseNodeId(p.edge.target);
        if (t) nodes.set(p.edge.target, { id: p.edge.target, type: t.type, label: t.type, expandable: false });
      }
    }
    current = p?.nodeId;
    if (current === startId) {
      contextPath.unshift(current);
      const meta0 = nodeMeta.get(current);
      if (meta0) {
        nodes.set(current, { id: current, type: meta0.type, label: meta0.label, expandable: false });
      }
      break;
    }
  }

  return {
    nodes: Array.from(nodes.values()),
    edges,
    contextPath,
  };
}

// ── createRelationship ─────────────────────────────────────────────────────

export async function createRelationship(
  tenantId: string,
  sourceType: string,
  sourceId: string,
  targetType: string,
  targetId: string,
  relationshipType: string,
  label: string,
  createdBy: string,
  directionality: 'directed' | 'bidirectional' = 'directed',
  metadata: Record<string, unknown> = {},
): Promise<ObjectRelationship> {
  const [definition] = await db
    .select()
    .from(relationshipDefinitions)
    .where(
      and(
        eq(relationshipDefinitions.tenantId, tenantId),
        eq(relationshipDefinitions.relationshipType, relationshipType),
        eq(relationshipDefinitions.sourceType, sourceType),
        eq(relationshipDefinitions.targetType, targetType),
      ),
    )
    .limit(1);

  const [wildcardDefinition] = !definition
    ? await db
        .select()
        .from(relationshipDefinitions)
        .where(
          and(
            eq(relationshipDefinitions.tenantId, tenantId),
            eq(relationshipDefinitions.relationshipType, relationshipType),
            eq(relationshipDefinitions.sourceType, '*'),
            eq(relationshipDefinitions.targetType, '*'),
          ),
        )
        .limit(1)
    : [undefined];

  const activeDefinition = definition ?? wildcardDefinition ?? undefined;

  if (!activeDefinition) {
    throw new RelationshipCreateError(
      'UNKNOWN_RELATIONSHIP_DEFINITION',
      `No relationship definition for ${relationshipType} (${sourceType} -> ${targetType})`,
    );
  }

  if (activeDefinition.active === false) {
    throw new RelationshipCreateError(
      'INACTIVE_RELATIONSHIP_DEFINITION',
      `Relationship definition for ${relationshipType} (${sourceType} -> ${targetType}) is inactive`,
    );
  }

  const [existing] = await db
    .select()
    .from(objectRelationships)
    .where(
      and(
        eq(objectRelationships.tenantId, tenantId),
        eq(objectRelationships.sourceType, sourceType),
        eq(objectRelationships.sourceId, sourceId),
        eq(objectRelationships.targetType, targetType),
        eq(objectRelationships.targetId, targetId),
        eq(objectRelationships.relationshipType, relationshipType),
      ),
    )
    .limit(1);

  if (existing) {
    return existing;
  }

  if (activeDefinition.directionality === 'bidirectional') {
    const [reversePair] = await db
      .select({ id: objectRelationships.id })
      .from(objectRelationships)
      .where(
        and(
          eq(objectRelationships.tenantId, tenantId),
          eq(objectRelationships.sourceType, targetType),
          eq(objectRelationships.sourceId, targetId),
          eq(objectRelationships.targetType, sourceType),
          eq(objectRelationships.targetId, sourceId),
          eq(objectRelationships.relationshipType, relationshipType),
        ),
      )
      .limit(1);
    if (reversePair) {
      throw new RelationshipCreateError(
        'DUPLICATE_REVERSE_PAIR',
        `Reverse relationship ${sourceType}:${sourceId} <-> ${targetType}:${targetId} (${relationshipType}) already exists`,
      );
    }
  }

  if (activeDefinition.cardinality === 'one_to_one' || activeDefinition.cardinality === 'many_to_one') {
    const [conflict] = await db
      .select({ id: objectRelationships.id })
      .from(objectRelationships)
      .where(
        and(
          eq(objectRelationships.tenantId, tenantId),
          eq(objectRelationships.sourceType, sourceType),
          eq(objectRelationships.sourceId, sourceId),
          eq(objectRelationships.relationshipType, relationshipType),
        ),
      )
      .limit(1);
    if (conflict) {
      throw new RelationshipCreateError(
        'CARDINALITY_VIOLATED',
        `Cardinality ${activeDefinition.cardinality} violated: ${sourceType}:${sourceId} already has a ${relationshipType} relationship`,
      );
    }
  }

  // one_to_one is bidirectional-single: the target side must also be unique,
  // otherwise a target can accumulate multiple incoming 1:1 links.
  if (activeDefinition.cardinality === 'one_to_one') {
    const [conflict] = await db
      .select({ id: objectRelationships.id })
      .from(objectRelationships)
      .where(
        and(
          eq(objectRelationships.tenantId, tenantId),
          eq(objectRelationships.targetType, targetType),
          eq(objectRelationships.targetId, targetId),
          eq(objectRelationships.relationshipType, relationshipType),
        ),
      )
      .limit(1);
    if (conflict) {
      throw new RelationshipCreateError(
        'CARDINALITY_VIOLATED',
        `Cardinality one_to_one violated: ${targetType}:${targetId} already has an incoming ${relationshipType} relationship`,
      );
    }
  }

  if (activeDefinition.cardinality === 'one_to_many') {
    const [conflict] = await db
      .select({ id: objectRelationships.id })
      .from(objectRelationships)
      .where(
        and(
          eq(objectRelationships.tenantId, tenantId),
          eq(objectRelationships.targetType, targetType),
          eq(objectRelationships.targetId, targetId),
          eq(objectRelationships.relationshipType, relationshipType),
        ),
      )
      .limit(1);
    if (conflict) {
      throw new RelationshipCreateError(
        'CARDINALITY_VIOLATED',
        `Cardinality one_to_many violated: ${targetType}:${targetId} already has a ${relationshipType} relationship`,
      );
    }
  }

  const [created] = await db
    .insert(objectRelationships)
    .values({
      tenantId,
      sourceType,
      sourceId,
      targetType,
      targetId,
      relationshipType,
      label,
      directionality,
      metadata,
      createdById: createdBy,
    })
    .returning();

  return created;
}

// ── createRelationshipsBulk ────────────────────────────────────────────────

export async function createRelationshipsBulk(
  tenantId: string,
  relationships: Array<{
    sourceType: string;
    sourceId: string;
    targetType: string;
    targetId: string;
    relationshipType: string;
    label: string;
    directionality?: 'directed' | 'bidirectional';
    metadata?: Record<string, unknown>;
  }>,
  createdBy: string,
): Promise<ObjectRelationship[]> {
  const results: ObjectRelationship[] = [];

  for (const rel of relationships) {
    const created = await createRelationship(
      tenantId,
      rel.sourceType,
      rel.sourceId,
      rel.targetType,
      rel.targetId,
      rel.relationshipType,
      rel.label,
      createdBy,
      rel.directionality,
      rel.metadata,
    );
    results.push(created);
  }

  return results;
}

// ── deleteRelationship ─────────────────────────────────────────────────────

export async function deleteRelationship(tenantId: string, relationshipId: string): Promise<boolean> {
  const [deleted] = await db
    .delete(objectRelationships)
    .where(
      and(
        eq(objectRelationships.id, relationshipId),
        eq(objectRelationships.tenantId, tenantId),
      ),
    )
    .returning({ id: objectRelationships.id });

  return !!deleted;
}

// ── propagateRelationship ──────────────────────────────────────────────────

/**
 * Auto-propagate is_related_to through conversion chains (depth 1).
 * When a relationship is created, if either endpoint has existing relationships
 * of the same type, create reciprocal is_related_to links.
 */
export async function propagateRelationship(
  tenantId: string,
  relationshipId: string,
): Promise<void> {
  const [rel] = await db
    .select()
    .from(objectRelationships)
    .where(
      and(
        eq(objectRelationships.id, relationshipId),
        eq(objectRelationships.tenantId, tenantId),
      ),
    );

  if (!rel) return;

  if (rel.relationshipType === 'is_related_to') return;

  const relatedToSource = await db
    .select()
    .from(objectRelationships)
    .where(
      and(
        eq(objectRelationships.tenantId, tenantId),
        or(
          and(eq(objectRelationships.sourceType, rel.sourceType), eq(objectRelationships.sourceId, rel.sourceId)),
          and(eq(objectRelationships.targetType, rel.sourceType), eq(objectRelationships.targetId, rel.sourceId)),
        ),
        eq(objectRelationships.relationshipType, 'is_related_to'),
      ),
    )
    .limit(5);

  const relatedToTarget = await db
    .select()
    .from(objectRelationships)
    .where(
      and(
        eq(objectRelationships.tenantId, tenantId),
        or(
          and(eq(objectRelationships.sourceType, rel.targetType), eq(objectRelationships.sourceId, rel.targetId)),
          and(eq(objectRelationships.targetType, rel.targetType), eq(objectRelationships.targetId, rel.targetId)),
        ),
        eq(objectRelationships.relationshipType, 'is_related_to'),
      ),
    )
    .limit(5);

  const propagateTo = new Set<string>();
  for (const r of relatedToSource) {
    const otherId = r.sourceType === rel.sourceType && r.sourceId === rel.sourceId
      ? toNodeId(r.targetType, r.targetId)
      : toNodeId(r.sourceType, r.sourceId);
    propagateTo.add(otherId);
  }
  for (const r of relatedToTarget) {
    const otherId = r.sourceType === rel.targetType && r.sourceId === rel.targetId
      ? toNodeId(r.targetType, r.targetId)
      : toNodeId(r.sourceType, r.sourceId);
    propagateTo.add(otherId);
  }

  for (const nodeId of propagateTo) {
    const parsed = parseNodeId(nodeId);
    if (!parsed) continue;

    try {
      await createRelationship(
        tenantId,
        rel.targetType,
        rel.targetId,
        parsed.type,
        parsed.id,
        'is_related_to',
        `Related to ${parsed.type}`,
        rel.createdById,
        'bidirectional',
      );
    } catch (err) {
      console.error('[graphEngine:propagate] failed to create is_related_to link:', err);
    }
  }
}
