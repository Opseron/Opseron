/**
 * Derives a deterministic execution order from stored graph nodes + edges (Kahn topological sort).
 * Used for test-run preview so links between nodes are validated as a real DAG.
 */

export interface GraphPreview {
  orderedNodeIds: string[];
  unreachableNodeIds: string[];
  warnings: string[];
  edgeCount: number;
}

function nodeId(n: unknown): string | null {
  if (!n || typeof n !== "object" || !("id" in n)) return null;
  const id = (n as { id: unknown }).id;
  return id == null ? null : String(id);
}

function edgeEndpoints(e: unknown): { source: string; target: string } | null {
  if (!e || typeof e !== "object") return null;
  const o = e as { source?: unknown; target?: unknown };
  if (o.source == null || o.target == null) return null;
  return { source: String(o.source), target: String(o.target) };
}

export function previewGraphExecution(nodes: unknown[], edges: unknown[]): GraphPreview {
  const nodeIds = new Set<string>();
  for (const n of nodes) {
    const id = nodeId(n);
    if (id) nodeIds.add(id);
  }

  const adj = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const id of nodeIds) {
    adj.set(id, []);
    indegree.set(id, 0);
  }

  let edgeCount = 0;
  for (const e of edges) {
    const ep = edgeEndpoints(e);
    if (!ep) continue;
    if (!nodeIds.has(ep.source) || !nodeIds.has(ep.target)) continue;
    adj.get(ep.source)!.push(ep.target);
    indegree.set(ep.target, (indegree.get(ep.target) ?? 0) + 1);
    edgeCount++;
  }

  const queue = [...nodeIds].filter((id) => (indegree.get(id) ?? 0) === 0);
  const ordered: string[] = [];
  const seen = new Set<string>();

  while (queue.length) {
    const u = queue.shift()!;
    if (seen.has(u)) continue;
    seen.add(u);
    ordered.push(u);
    for (const v of adj.get(u) ?? []) {
      const next = (indegree.get(v) ?? 0) - 1;
      indegree.set(v, next);
      if (next === 0) queue.push(v);
    }
  }

  const unreachableNodeIds = [...nodeIds].filter((id) => !seen.has(id));
  const warnings: string[] = [];
  if (ordered.length < nodeIds.size) {
    warnings.push("Graph has a cycle or unreachable nodes; execution order may not cover every step.");
  }
  if (edgeCount === 0 && nodeIds.size > 1) {
    warnings.push("No edges — add connections so steps run in order after the trigger.");
  }

  return { orderedNodeIds: ordered, unreachableNodeIds, warnings, edgeCount };
}
