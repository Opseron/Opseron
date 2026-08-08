import { Router } from "express";
import { z } from "zod";
import { eq, and, desc } from "drizzle-orm";
import axios from "axios";
import { db } from "../db.js";
import { isBlockedTarget } from "@Opseron/shared/utils/ssrfGuard.js";
import {
  integrationPipelineDefinitionsTable,
  integrationPipelineRunsTable,
  integrationPipelineErrorsTable,
  type PipelineNode,
  type PipelineEdge,
} from "../schema/index.js";

export const pipelinesRouter = Router();

// ─── Zod schemas ──────────────────────────────────────────────────────────────

const pipelineNodeSchema = z.object({
  id: z.string(),
  type: z.enum([
    "source_rest_api", "source_csv_upload", "source_platform_entity",
    "transform_field_mapping", "transform_filter", "transform_aggregate",
    "transform_formula", "transform_deduplication",
    "destination_platform_entity", "destination_rest_api", "destination_csv_export",
  ]),
  position: z.object({ x: z.number(), y: z.number() }),
  data: z.record(z.unknown()),
});

const pipelineEdgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  sourceHandle: z.string().optional(),
  targetHandle: z.string().optional(),
});

const createPipelineSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().optional(),
  nodes: z.array(pipelineNodeSchema).default([]),
  edges: z.array(pipelineEdgeSchema).default([]),
  status: z.enum(["draft", "active", "archived"]).default("draft"),
});

const updatePipelineSchema = createPipelineSchema.partial();

// ─── CRUD routes ──────────────────────────────────────────────────────────────

pipelinesRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
  const rows = await db
    .select()
    .from(integrationPipelineDefinitionsTable)
    .where(eq(integrationPipelineDefinitionsTable.tenantId, tenantId))
    .orderBy(desc(integrationPipelineDefinitionsTable.updatedAt));
  return res.json(rows);
});

pipelinesRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
  const [row] = await db
    .select()
    .from(integrationPipelineDefinitionsTable)
    .where(and(
      eq(integrationPipelineDefinitionsTable.id, req.params.id!),
      eq(integrationPipelineDefinitionsTable.tenantId, tenantId),
    ));
  if (!row) return res.status(404).json({ error: "NOT_FOUND" });
  return res.json(row);
});

pipelinesRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
  const parsed = createPipelineSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const [row] = await db
    .insert(integrationPipelineDefinitionsTable)
    .values({ ...parsed.data, tenantId })
    .returning();
  return res.status(201).json(row);
});

pipelinesRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
  const parsed = updatePipelineSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const [row] = await db
    .update(integrationPipelineDefinitionsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(
      eq(integrationPipelineDefinitionsTable.id, req.params.id!),
      eq(integrationPipelineDefinitionsTable.tenantId, tenantId),
    ))
    .returning();
  if (!row) return res.status(404).json({ error: "NOT_FOUND" });
  return res.json(row);
});

pipelinesRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });
  const deleted = await db
    .delete(integrationPipelineDefinitionsTable)
    .where(and(
      eq(integrationPipelineDefinitionsTable.id, req.params.id!),
      eq(integrationPipelineDefinitionsTable.tenantId, tenantId),
    ))
    .returning({ id: integrationPipelineDefinitionsTable.id });
  if (!deleted.length) return res.status(404).json({ error: "NOT_FOUND" });
  return res.status(204).end();
});

// ─── Run endpoint ─────────────────────────────────────────────────────────────

pipelinesRouter.post("/:id/run", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id" });

  const [pipeline] = await db
    .select()
    .from(integrationPipelineDefinitionsTable)
    .where(and(
      eq(integrationPipelineDefinitionsTable.id, req.params.id!),
      eq(integrationPipelineDefinitionsTable.tenantId, tenantId),
    ));
  if (!pipeline) return res.status(404).json({ error: "NOT_FOUND" });

  const [run] = await db
    .insert(integrationPipelineRunsTable)
    .values({ tenantId, pipelineId: pipeline.id, status: "running" })
    .returning();

  let runStatus: "completed" | "failed" = "completed";
  let recordsProcessed = 0;
  let errorCount: number;
  let runOutput: Record<string, unknown> = {};

  try {
    const graph = pipeline.graph as { nodes: PipelineNode[]; edges: PipelineEdge[] };
    const result = await executePipeline(
      graph.nodes,
      graph.edges,
      tenantId,
    );
    recordsProcessed = result.recordsProcessed;
    errorCount = result.errorCount;
    runOutput = result.output;
    if (errorCount > 0 && recordsProcessed === 0) runStatus = "failed";

    // Persist per-node errors
    for (const err of result.errors) {
      await db.insert(integrationPipelineErrorsTable).values({
        tenantId,
        pipelineRunId: run!.id,
        recordIdentifier: err.nodeId,
        errorMessage: err.message,
        errorDetail: { stack: err.stack },
      });
    }
  } catch (err) {
    runStatus = "failed";
    errorCount = 1;
    const msg = err instanceof Error ? err.message : String(err);
    await db.insert(integrationPipelineErrorsTable).values({
      tenantId,
      pipelineRunId: run!.id,
      recordIdentifier: "pipeline",
      errorMessage: msg,
      errorDetail: { stack: err instanceof Error ? err.stack : undefined },
    });
  }

  const [finishedRun] = await db
    .update(integrationPipelineRunsTable)
    .set({ status: runStatus, completedAt: new Date(), rowsProcessed: recordsProcessed, rowsFailed: errorCount })
    .where(eq(integrationPipelineRunsTable.id, run!.id))
    .returning();

  await db
    .update(integrationPipelineDefinitionsTable)
    .set({ updatedAt: new Date() })
    .where(eq(integrationPipelineDefinitionsTable.id, pipeline.id));

  return res.json({
    runId: finishedRun!.id,
    status: finishedRun!.status,
    recordsProcessed: finishedRun!.rowsProcessed,
    errorCount: finishedRun!.rowsFailed,
    output: runOutput,
  });
});

// ─── Execution engine ─────────────────────────────────────────────────────────

type DataRecord = Record<string, unknown>;

interface ExecutionResult {
  recordsProcessed: number;
  errorCount: number;
  output: Record<string, unknown>;
  errors: Array<{ nodeId: string; message: string; stack?: string }>;
}

async function executePipeline(
  nodes: PipelineNode[],
  edges: PipelineEdge[],
  tenantId: string,
): Promise<ExecutionResult> {
  const sorted = topologicalSort(nodes, edges);
  const nodeOutputs = new Map<string, DataRecord[]>();
  const errors: ExecutionResult["errors"] = [];
  let recordsProcessed = 0;
  const output: Record<string, unknown> = {};

  for (const node of sorted) {
    // Gather inputs from incoming edges
    const incomingEdges = edges.filter(e => e.target === node.id);
    const inputRecords: DataRecord[] = [];
    for (const edge of incomingEdges) {
      const upstream = nodeOutputs.get(edge.source) ?? [];
      inputRecords.push(...upstream);
    }

    try {
      const result = await executeNode(node, inputRecords, tenantId);
      nodeOutputs.set(node.id, result);
      recordsProcessed += result.length;

      // Capture destination output
      if (node.type.startsWith("destination_")) {
        output[node.id] = result;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push({ nodeId: node.id, message: msg, stack: err instanceof Error ? err.stack : undefined });
      nodeOutputs.set(node.id, []);
    }
  }

  return { recordsProcessed, errorCount: errors.length, output, errors };
}

/** Kahn's algorithm topological sort */
function topologicalSort(nodes: PipelineNode[], edges: PipelineEdge[]): PipelineNode[] {
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const e of edges) {
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
    adj.get(e.source)?.push(e.target);
  }

  const queue = nodes.filter(n => (inDegree.get(n.id) ?? 0) === 0);
  const result: PipelineNode[] = [];

  while (queue.length > 0) {
    const node = queue.shift()!;
    result.push(node);
    for (const neighbor of adj.get(node.id) ?? []) {
      const deg = (inDegree.get(neighbor) ?? 1) - 1;
      inDegree.set(neighbor, deg);
      if (deg === 0) {
        const neighborNode = nodes.find(n => n.id === neighbor);
        if (neighborNode) queue.push(neighborNode);
      }
    }
  }

  // Append any remaining nodes (handles disconnected nodes)
  const inResult = new Set(result.map(n => n.id));
  for (const n of nodes) {
    if (!inResult.has(n.id)) result.push(n);
  }

  return result;
}

async function executeNode(node: PipelineNode, input: DataRecord[], tenantId: string): Promise<DataRecord[]> {
  const d = node.data as Record<string, unknown>;

  switch (node.type) {
    // ── Sources ──────────────────────────────────────────────────────────────
    case "source_rest_api": {
      const url = d["url"] as string;
      if (!url) return [];
      if (await isBlockedTarget(url)) throw new Error(`SSRF blocked: source URL "${url}" is not a public target`);
      const method = ((d["method"] as string) ?? "GET").toUpperCase();
      const headers = (d["headers"] as Record<string, string>) ?? {};
      const body = d["body"];
      const resp = await axios({ method, url, headers, data: body });
      const data = resp.data;
      if (Array.isArray(data)) return data as DataRecord[];
      if (data && typeof data === "object") return [data as DataRecord];
      return [];
    }

    case "source_csv_upload": {
      const csvContent = d["csvContent"] as string;
      if (!csvContent) return [];
      return parseCsv(csvContent);
    }

    case "source_platform_entity": {
      const entityType = d["entityType"] as string;
      if (!entityType) return [];
      const serviceMap: Record<string, string> = {
        leads: "http://localhost:3007",
        contacts: "http://localhost:3008",
        accounts: "http://localhost:3008",
        products: "http://localhost:3009",
        employees: "http://localhost:3010",
      };
      const baseUrl = serviceMap[entityType] ?? serviceMap["leads"]!;
      const filters = d["filters"] as Record<string, string> | undefined;
      const params = filters ? new URLSearchParams(filters).toString() : "";
      const resp = await axios.get(`${baseUrl}/${entityType}${params ? `?${params}` : ""}`, {
        headers: { "x-tenant-id": tenantId },
      });
      const data = resp.data;
      if (Array.isArray(data)) return data as DataRecord[];
      if (data?.data && Array.isArray(data.data)) return data.data as DataRecord[];
      return [];
    }

    // ── Transforms ───────────────────────────────────────────────────────────
    case "transform_field_mapping": {
      const mappings = (d["mappings"] as Array<{ from: string; to: string }>) ?? [];
      return input.map(record => {
        const out: DataRecord = {};
        for (const { from, to } of mappings) {
          if (from in record) out[to] = record[from];
        }
        return out;
      });
    }

    case "transform_filter": {
      const rawConditions = d["conditions"];
      const conditions = (Array.isArray(rawConditions) ? rawConditions : []) as Array<{ field: string; operator: string; value: unknown }>;
      return input.filter(record => conditions.every(c => evaluateCondition(record, c)));
    }

    case "transform_aggregate": {
      const groupBy = d["groupBy"] as string;
      const aggregates = (d["aggregates"] as Array<{ field: string; function: string; as: string }>) ?? [];
      if (!groupBy) return input;

      const groups = new Map<unknown, DataRecord[]>();
      for (const record of input) {
        const key = record[groupBy];
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(record);
      }

      const result: DataRecord[] = [];
      for (const [key, records] of groups) {
        const row: DataRecord = { [groupBy]: key };
        for (const agg of aggregates) {
          const values = records.map(r => r[agg.field]).filter(v => v != null);
          const nums = values.map(Number).filter(n => !isNaN(n));
          switch (agg.function) {
            case "count": row[agg.as] = records.length; break;
            case "sum": row[agg.as] = nums.reduce((a, b) => a + b, 0); break;
            case "avg": row[agg.as] = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0; break;
            case "min": row[agg.as] = nums.length ? Math.min(...nums) : null; break;
            case "max": row[agg.as] = nums.length ? Math.max(...nums) : null; break;
            default: row[agg.as] = records.length;
          }
        }
        result.push(row);
      }
      return result;
    }

    case "transform_formula": {
      const outputField = d["outputField"] as string;
      const expression = d["expression"] as string;
      if (!outputField || !expression) return input;
      return input.map(record => {
        const value = evaluateFormula(expression, record);
        return { ...record, [outputField]: value };
      });
    }

    case "transform_deduplication": {
      const keyFields = (d["keyFields"] as string[]) ?? [];
      if (!keyFields.length) return input;
      const seen = new Set<string>();
      return input.filter(record => {
        const key = keyFields.map(f => String(record[f] ?? "")).join("|");
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    // ── Destinations ─────────────────────────────────────────────────────────
    case "destination_platform_entity": {
      const entityType = d["entityType"] as string;
      if (!entityType || !input.length) return input;
      const serviceMap: Record<string, string> = {
        leads: "http://localhost:3007",
        contacts: "http://localhost:3008",
        accounts: "http://localhost:3008",
        products: "http://localhost:3009",
        employees: "http://localhost:3010",
      };
      const baseUrl = serviceMap[entityType] ?? serviceMap["leads"]!;
      for (const record of input) {
        await axios.post(`${baseUrl}/${entityType}`, record, {
          headers: { "x-tenant-id": tenantId },
        });
      }
      return input;
    }

    case "destination_rest_api": {
      const url = d["url"] as string;
      if (!url || !input.length) return input;
      if (await isBlockedTarget(url)) throw new Error(`SSRF blocked: destination URL "${url}" is not a public target`);
      const method = ((d["method"] as string) ?? "POST").toUpperCase();
      const headers = (d["headers"] as Record<string, string>) ?? {};
      for (const record of input) {
        await axios({ method, url, headers, data: record });
      }
      return input;
    }

    case "destination_csv_export": {
      if (!input.length) return [];
      const csv = serializeToCsv(input);
      const filename = (d["filename"] as string) ?? "export.csv";
      return [{ filename, csv, recordCount: input.length }];
    }

    default:
      return input;
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function evaluateCondition(
  record: DataRecord,
  condition: { field: string; operator: string; value: unknown },
): boolean {
  const val = record[condition.field];
  const cmp = condition.value;
  switch (condition.operator) {
    case "eq": return val === cmp;
    case "neq": return val !== cmp;
    case "gt": return Number(val) > Number(cmp);
    case "lt": return Number(val) < Number(cmp);
    case "contains": return String(val).includes(String(cmp));
    case "in": return Array.isArray(cmp) && cmp.includes(val);
    default: return true;
  }
}

function evaluateFormula(expression: string, record: DataRecord): unknown {
  // Safe: replace field references {fieldName} with their values, then eval simple math
  let expr = expression;
  for (const [key, value] of Object.entries(record)) {
    expr = expr.replaceAll(`{${key}}`, String(value ?? 0));
  }
  // Only allow safe characters: digits, operators, spaces, dots, parens
  if (!/^[\d\s+\-*/().%]+$/.test(expr)) return expr;
  try {
     
    return Function(`"use strict"; return (${expr})`)();
  } catch {
    return expr;
  }
}

function parseCsv(content: string): DataRecord[] {
  const lines = content.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").filter(l => l.trim());
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]!);
  const records: DataRecord[] = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]!);
    const record: DataRecord = {};
    headers.forEach((h, idx) => { record[h] = values[idx] ?? ""; });
    records.push(record);
  }
  return records;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function serializeToCsv(records: DataRecord[]): string {
  if (!records.length) return "";
  const headers = Object.keys(records[0]!);
  const escape = (v: unknown) => {
    const s = String(v ?? "");
    return s.includes(",") || s.includes('"') || s.includes("\n") ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [headers.join(","), ...records.map(r => headers.map(h => escape(r[h])).join(","))];
  return rows.join("\n");
}
