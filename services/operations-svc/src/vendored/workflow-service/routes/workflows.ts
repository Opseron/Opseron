import { Router, Request, Response } from "express";
import { eq, and, desc, max, gt, asc, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { pool } from "../db.js";
import {
  workflowsTable,
  workflowRunsTable,
  workflowRunLogsTable,
  workflowVersionsTable,
  workflowExecutionsTable,
  workflowExecutionStepsTable,
  insertWorkflowSchema,
  updateWorkflowSchema,
} from "../schema/index.js";
import { triggerRegistry } from "../engine/triggerRegistry.js";
import {
  validateTriggerConfig,
  validateActions,
  validateConditions,
  type ValidationError,
} from "../engine/workflowValidation.js";
import { previewGraphExecution } from "../engine/graphTraversal.js";
import { executeWorkflow, pauseInstance, resumeInstance, cancelInstance, handleApprovalDecision } from "../engine/executor.js";
import type { WorkflowDefinition, WorkflowTrigger } from "../engine/types.js";

const router = Router();
const tid = (req: Request) => String(req.headers["x-tenant-id"] ?? "");
const uid = (req: Request) => (req.headers["x-user-id"] as string) || null;

type WorkItemStatus = "open" | "in_progress" | "done";

interface WorkItemRow {
  id: string;
  type: "execution_failure" | "execution_running" | "run_failure";
  title: string;
  description: string;
  status: WorkItemStatus;
  priority: "low" | "medium" | "high" | "critical";
  workflowId: string;
  workflowName: string;
  executionId?: string;
  dueAt: string | null;
  createdAt: string;
}

interface TimelineRow {
  id: string;
  kind: "execution" | "step";
  workflowId: string;
  workflowName: string;
  executionId: string;
  action: string;
  status: string;
  message: string;
  timestamp: string;
}

function routeParam(req: Request, key: string): string {
  const v = req.params[key];
  if (Array.isArray(v)) return v[0] ?? "";
  return String(v ?? "");
}

const defaultGraph = () => ({
  nodes: [
    {
      id: "trigger-1",
      type: "input",
      position: { x: 80, y: 120 },
      data: { label: "Trigger", sublabel: "Record created" },
    },
    {
      id: "action-1",
      type: "default",
      position: { x: 380, y: 120 },
      data: { label: "Action", sublabel: "Notify owner" },
    },
  ],
  edges: [{ id: "e1", source: "trigger-1", target: "action-1" }],
  viewport: { x: 0, y: 0, zoom: 1 },
});

router.get("/", async (req: Request, res: Response) => {
  try {
    const { cursor, limit = "50", module } = req.query as Record<string, string | undefined>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
    const conditions = [eq(workflowsTable.tenantId, tid(req))];
    if (cursor) conditions.push(gt(workflowsTable.id, cursor));
    const rows = await db
      .select()
      .from(workflowsTable)
      .where(and(...conditions))
      .orderBy(asc(workflowsTable.id))
      .limit(limitNum);
    const filteredRows = module
      ? rows.filter((w) => {
          const nodes = (w.graph as { nodes?: Array<{ data?: { config?: { module?: string } } }> })?.nodes ?? [];
          return nodes.some((n) => n.data?.config?.module === module);
        })
      : rows;
    const nextCursor = filteredRows.length === limitNum ? (filteredRows.at(-1)?.id ?? null) : null;
    res.json({ items: filteredRows, nextCursor });
  } catch (_e) {
    const msg = _e instanceof Error ? _e.message : String(_e);
    res.status(500).json({ error: "Internal server error", detail: msg });
  }
});

router.get("/stats/summary", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const rows = await db.select().from(workflowsTable).where(eq(workflowsTable.tenantId, tenantId));
    const activeCount = rows.filter((w) => w.status === "active").length;
    const since24 = Date.now() - 24 * 60 * 60 * 1000;
    const runs = await db.select().from(workflowRunsTable).where(eq(workflowRunsTable.tenantId, tenantId));
    const runs24 = runs.filter((r) => new Date(String(r.startedAt)).getTime() >= since24);
    const executions24h = runs24.length;
    const failedCount = runs24.filter((r) => r.status === "failed" || r.status === "error").length;
    const successCount = runs24.filter((r) => r.status === "completed" || r.status === "success").length;
    const successRate = executions24h > 0 ? Number(((successCount / executions24h) * 100).toFixed(2)) : 0;
    const executionsByDay = Array.from({ length: 7 }, (_, idx) => {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - (6 - idx));
      const dayStart = d.getTime();
      const dayEnd = dayStart + 86400000;
      const count = runs.filter((r) => {
        const ts = new Date(String(r.startedAt)).getTime();
        return ts >= dayStart && ts < dayEnd;
      }).length;
      return { date: d.toISOString().slice(0, 10), count };
    });
    const topAutomations = rows
      .map((w) => {
        const wr = runs.filter((r) => r.workflowId === w.id);
        const total = wr.length;
        const ok = wr.filter((r) => r.status === "completed" || r.status === "success").length;
        return {
          id: w.id,
          name: w.name,
          executionCount: total,
          successRate: total ? Number(((ok / total) * 100).toFixed(2)) : 0,
          lastRunAt: wr.sort((a, b) => new Date(String(b.startedAt)).getTime() - new Date(String(a.startedAt)).getTime())[0]?.startedAt ?? null,
        };
      })
      .sort((a, b) => b.executionCount - a.executionCount)
      .slice(0, 5);
    res.json({ activeCount, executions24h, successRate, failedCount, executionsByDay, topAutomations });
  } catch (_e) {
    console.error("[workflow-service] stats/summary error:", _e);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/work-items", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const limitNum = Math.min(200, Math.max(1, Number.parseInt(String(req.query["limit"] ?? "50"), 10) || 50));
    const statusFilterRaw = String(req.query["status"] ?? "open").toLowerCase();
    const statusFilter: WorkItemStatus | "all" =
      statusFilterRaw === "all" || statusFilterRaw === "done" || statusFilterRaw === "in_progress"
        ? (statusFilterRaw as WorkItemStatus | "all")
        : "open";

    const workflows = await db.query.workflowsTable.findMany({
      where: eq(workflowsTable.tenantId, tenantId),
      columns: { id: true, name: true },
    });
    const workflowNameById = new Map(workflows.map((w) => [w.id, w.name]));

    const executions = await db.query.workflowExecutionsTable.findMany({
      where: eq(workflowExecutionsTable.tenantId, tenantId),
      orderBy: [desc(workflowExecutionsTable.triggeredAt)],
      limit: 300,
    });
    const runs = await db.query.workflowRunsTable.findMany({
      where: eq(workflowRunsTable.tenantId, tenantId),
      orderBy: [desc(workflowRunsTable.startedAt)],
      limit: 200,
    });

    const now = Date.now();
    const items: WorkItemRow[] = [];

    for (const ex of executions) {
      const wfName = workflowNameById.get(ex.workflowId) ?? "Workflow";
      if (ex.status === "failed") {
        items.push({
          id: `exec-failed-${ex.id}`,
          type: "execution_failure",
          title: `Resolve failed workflow: ${wfName}`,
          description: "Execution failed and requires intervention or retry.",
          status: "open",
          priority: "critical",
          workflowId: ex.workflowId,
          workflowName: wfName,
          executionId: ex.id,
          dueAt: new Date(now + 30 * 60 * 1000).toISOString(),
          createdAt: new Date(ex.triggeredAt).toISOString(),
        });
      } else if (ex.status === "running") {
        items.push({
          id: `exec-running-${ex.id}`,
          type: "execution_running",
          title: `Review running workflow: ${wfName}`,
          description: "Execution is still running; verify it is progressing normally.",
          status: "in_progress",
          priority: "medium",
          workflowId: ex.workflowId,
          workflowName: wfName,
          executionId: ex.id,
          dueAt: new Date(now + 2 * 60 * 60 * 1000).toISOString(),
          createdAt: new Date(ex.triggeredAt).toISOString(),
        });
      }
    }

    for (const run of runs) {
      if (run.status !== "failed" && run.status !== "error") continue;
      const wfName = workflowNameById.get(run.workflowId) ?? "Workflow";
      items.push({
        id: `run-failed-${run.id}`,
        type: "run_failure",
        title: `Investigate run error: ${wfName}`,
        description: run.errorMessage ?? "Run ended with an error and needs follow-up.",
        status: "open",
        priority: "high",
        workflowId: run.workflowId,
        workflowName: wfName,
        dueAt: new Date(now + 60 * 60 * 1000).toISOString(),
        createdAt: new Date(run.startedAt).toISOString(),
      });
    }

    const filtered = statusFilter === "all" ? items : items.filter((i) => i.status === statusFilter);
    const sorted = filtered.sort((a, b) => {
      const priorityRank: Record<WorkItemRow["priority"], number> = { critical: 4, high: 3, medium: 2, low: 1 };
      const p = priorityRank[b.priority] - priorityRank[a.priority];
      if (p !== 0) return p;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    res.json({
      items: sorted.slice(0, limitNum),
      total: sorted.length,
    });
  } catch (_e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/timeline", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const limitNum = Math.min(300, Math.max(1, Number.parseInt(String(req.query["limit"] ?? "100"), 10) || 100));
    const workflowIdFilter = String(req.query["workflowId"] ?? "").trim();
    const executionIdFilter = String(req.query["executionId"] ?? "").trim();

    const workflows = await db.query.workflowsTable.findMany({
      where: eq(workflowsTable.tenantId, tenantId),
      columns: { id: true, name: true },
    });
    const workflowNameById = new Map(workflows.map((w) => [w.id, w.name]));

    const executions = await db.query.workflowExecutionsTable.findMany({
      where: eq(workflowExecutionsTable.tenantId, tenantId),
      orderBy: [desc(workflowExecutionsTable.triggeredAt)],
      limit: 200,
    });

    const executionIds = executions.map((e) => e.id);
    const steps = executionIds.length
      ? await db.query.workflowExecutionStepsTable.findMany({
          where: and(
            eq(workflowExecutionStepsTable.tenantId, tenantId),
            inArray(workflowExecutionStepsTable.executionId, executionIds)
          ),
          orderBy: [desc(workflowExecutionStepsTable.executedAt)],
          limit: 500,
        })
      : [];

    const stepByExecution = new Map<string, typeof steps>();
    for (const step of steps) {
      const arr = stepByExecution.get(step.executionId) ?? [];
      arr.push(step);
      stepByExecution.set(step.executionId, arr);
    }

    const rows: TimelineRow[] = [];
    for (const ex of executions) {
      const wfName = workflowNameById.get(ex.workflowId) ?? "Workflow";
      rows.push({
        id: `execution-${ex.id}`,
        kind: "execution",
        workflowId: ex.workflowId,
        workflowName: wfName,
        executionId: ex.id,
        action: "workflow.execution",
        status: ex.status,
        message: `${wfName} execution ${ex.status}`,
        timestamp: new Date(ex.triggeredAt).toISOString(),
      });

      const relatedSteps = stepByExecution.get(ex.id) ?? [];
      for (const step of relatedSteps) {
        rows.push({
          id: `step-${step.id}`,
          kind: "step",
          workflowId: ex.workflowId,
          workflowName: wfName,
          executionId: ex.id,
          action: `${step.actionType}.${step.actionName}`,
          status: step.status,
          message: step.errorMessage ?? `${step.actionName} ${step.status}`,
          timestamp: new Date(step.executedAt).toISOString(),
        });
      }
    }

    const filtered = rows.filter((r) => {
      if (workflowIdFilter && r.workflowId !== workflowIdFilter) return false;
      if (executionIdFilter && r.executionId !== executionIdFilter) return false;
      return true;
    });

    filtered.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    res.json({ items: filtered.slice(0, limitNum), total: filtered.length });
  } catch (_e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const quota = await pool.query(
      `SELECT max_automations FROM auth_tenants WHERE id = $1`,
      [tenantId],
    );
    const maxAutomations = quota.rows[0]?.["max_automations"] == null ? null : Number(quota.rows[0]["max_automations"]);
    if (maxAutomations !== null) {
      const countResult = await pool.query(
        `SELECT COUNT(*)::int AS count FROM workflow_definitions WHERE tenant_id = $1 AND status = 'active'`,
        [tenantId],
      );
      const activeAutomationCount = Number(countResult.rows[0]?.["count"] || 0);
      if (activeAutomationCount >= maxAutomations && (req.body?.status === "active")) {
        res.status(422).json({ error: "tier.automation_limit_reached", activeAutomationCount, maxAutomations });
        return;
      }
    }

    const body = z
      .object({
        name: z.string().min(1),
        graph: z.object({ nodes: z.array(z.unknown()), edges: z.array(z.unknown()), viewport: z.unknown().optional() }).optional(),
        status: z.enum(["draft", "active", "paused"]).optional(),
        triggerConfig: z.record(z.unknown()).optional(),
        conditions: z.array(z.record(z.unknown())).optional(),
        actions: z.array(z.record(z.unknown())).optional(),
      })
      .parse(req.body);

    if (body.triggerConfig !== undefined) {
      const triggerErrors = validateTriggerConfig(body.triggerConfig);
      if (triggerErrors.length > 0) {
        res.status(422).json({ error: "TRIGGER_VALIDATION_ERROR", errors: triggerErrors });
        return;
      }
    }
    if (body.actions !== undefined) {
      const actionErrors = validateActions(body.actions);
      if (actionErrors.length > 0) {
        res.status(422).json({ error: "ACTION_VALIDATION_ERROR", errors: actionErrors });
        return;
      }
    }
    if (body.conditions !== undefined) {
      const conditionErrors = validateConditions(body.conditions);
      if (conditionErrors.length > 0) {
        res.status(422).json({ error: "CONDITION_VALIDATION_ERROR", errors: conditionErrors });
        return;
      }
    }

    const parsed = insertWorkflowSchema.safeParse({
      tenantId: tid(req),
      name: body.name,
      status: body.status ?? "draft",
      graph: body.graph ?? defaultGraph(),
      createdByUserId: uid(req) || undefined,
      ...(body.triggerConfig !== undefined && {
        triggerConfig: body.triggerConfig as (typeof workflowsTable.$inferInsert)["triggerConfig"],
      }),
      ...(body.conditions !== undefined && {
        conditions: body.conditions as (typeof workflowsTable.$inferInsert)["conditions"],
      }),
      ...(body.actions !== undefined && {
        actions: body.actions as (typeof workflowsTable.$inferInsert)["actions"],
      }),
    });
    if (!parsed.success) {
      res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
      return;
    }
    const [row] = await db.insert(workflowsTable).values(parsed.data as typeof workflowsTable.$inferInsert).returning();
    res.status(201).json(row);
  } catch (_e) {
    if (_e instanceof z.ZodError) {
      res.status(400).json({ error: "Validation Error", details: _e.flatten() });
      return;
    }
    console.error(_e);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/:id/runs", async (req: Request, res: Response) => {
  try {
    const runs = await db.query.workflowRunsTable.findMany({
      where: and(eq(workflowRunsTable.workflowId, routeParam(req, "id")), eq(workflowRunsTable.tenantId, tid(req))),
      orderBy: [desc(workflowRunsTable.startedAt)],
      limit: 50,
    });
    res.json(runs);
  } catch (_e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/:id/stats", async (req: Request, res: Response) => {
  try {
    const workflowId = routeParam(req, "id");
    const tenantId = tid(req);
    const wf = await db.query.workflowsTable.findFirst({ where: and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tenantId)) });
    if (!wf) {
      res.status(404).json({ error: "NOT_FOUND" });
      return;
    }
    const runs = await db.query.workflowRunsTable.findMany({ where: and(eq(workflowRunsTable.workflowId, workflowId), eq(workflowRunsTable.tenantId, tenantId)) });
    const totalRuns = runs.length;
    const successRuns = runs.filter((r) => r.status === "completed" || r.status === "success").length;
    const withDuration = runs.filter((r) => r.finishedAt && r.startedAt);
    const avgExecutionMs = withDuration.length
      ? Math.round(withDuration.reduce((acc, r) => acc + (new Date(String(r.finishedAt)).getTime() - new Date(String(r.startedAt)).getTime()), 0) / withDuration.length)
      : 0;
    const lastRunAt = runs.sort((a, b) => new Date(String(b.startedAt)).getTime() - new Date(String(a.startedAt)).getTime())[0]?.startedAt ?? null;
    res.json({
      totalRuns,
      successRate: totalRuns ? Number(((successRuns / totalRuns) * 100).toFixed(2)) : 0,
      avgExecutionMs,
      lastRunAt,
    });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/:id/runs/:runId/logs", async (req: Request, res: Response) => {
  try {
    const logs = await db.query.workflowRunLogsTable.findMany({
      where: and(eq(workflowRunLogsTable.runId, routeParam(req, "runId")), eq(workflowRunLogsTable.tenantId, tid(req))),
      orderBy: [desc(workflowRunLogsTable.executedAt)],
    });
    res.json(logs);
  } catch (_e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

/** Dry-run: records a run row */
router.post("/:id/run", async (req: Request, res: Response) => {
  try {
    const wf = await db.query.workflowsTable.findFirst({
      where: and(eq(workflowsTable.id, routeParam(req, "id")), eq(workflowsTable.tenantId, tid(req))),
    });
    if (!wf) {
      res.status(404).json({ error: "Workflow not found" });
      return;
    }
    const graph = wf.graph as { nodes?: unknown[]; edges?: unknown[] };
    const nodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
    const edges = Array.isArray(graph?.edges) ? graph.edges : [];
    const preview = previewGraphExecution(nodes, edges);

    const [run] = await db
      .insert(workflowRunsTable)
      .values({
        tenantId: tid(req),
        workflowId: wf.id,
        status: "completed",
        inputJson: req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : undefined,
        outputJson: {
          message:
            preview.warnings.length > 0
              ? `Test run OK — ${preview.warnings.join(" ")} External side effects are not executed in test mode.`
              : "Test run OK — graph order computed from your links. External side effects are not executed in test mode.",
          nodeCount: nodes.length,
          edgeCount: preview.edgeCount,
          executionOrder: preview.orderedNodeIds,
          unreachableNodeIds: preview.unreachableNodeIds.length ? preview.unreachableNodeIds : undefined,
          warnings: preview.warnings.length ? preview.warnings : undefined,
        },
        finishedAt: new Date(),
      })
      .returning();
    res.status(201).json(run);
  } catch (_e) {
    console.error(_e);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/:id/test", async (req: Request, res: Response) => {
  try {
    const wf = await db.query.workflowsTable.findFirst({
      where: and(eq(workflowsTable.id, routeParam(req, "id")), eq(workflowsTable.tenantId, tid(req))),
    });
    if (!wf) {
      res.status(404).json({ error: "Workflow not found" });
      return;
    }
    const mockPayload = (req.body?.mockPayload ?? {}) as Record<string, unknown>;
    const graph = wf.graph as { nodes?: Array<{ data?: { nodeType?: string; label?: string } }> };
    const sideEffecting = new Set([
      "action_send_email","action_send_notification","action_update_field","action_create_task","action_create_ticket",
      "action_http_request","action_slack_message","action_create_invoice","action_create_purchase_order","action_move_lead_stage",
      "action_send_sms","action_create_service_order",
    ]);
    const dryRunTrace = (graph.nodes ?? []).map((n) => {
      const type = n.data?.nodeType ?? "unknown";
      return {
        nodeType: type,
        label: n.data?.label ?? type,
        outcome: sideEffecting.has(type) ? "skipped (dry-run)" : "evaluated",
      };
    });
    const [run] = await db.insert(workflowRunsTable).values({
      tenantId: tid(req),
      workflowId: wf.id,
      status: "completed",
      isTest: true,
      inputJson: mockPayload,
      outputJson: { mode: "test", trace: dryRunTrace },
      finishedAt: new Date(),
    }).returning();
    res.status(201).json({ ...run, trace: dryRunTrace });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── Instance & Approval Routes ──────────────────────────────────────────────────

/**
 * GET /workflows/instances/:instanceId — Get instance detail with step executions.
 * Defined before /:id to avoid route parameter capture.
 */
router.get("/instances/:instanceId", async (req: Request, res: Response) => {
  try {
    const instanceId = routeParam(req, "instanceId");
    const tenantId = tid(req);
    const execution = await db.query.workflowExecutionsTable.findFirst({
      where: and(eq(workflowExecutionsTable.id, instanceId), eq(workflowExecutionsTable.tenantId, tenantId)),
    });
    if (!execution) { res.status(404).json({ error: "Instance not found" }); return; }
    const steps = await db.query.workflowExecutionStepsTable.findMany({
      where: and(eq(workflowExecutionStepsTable.executionId, instanceId), eq(workflowExecutionStepsTable.tenantId, tenantId)),
      orderBy: [asc(workflowExecutionStepsTable.executedAt)],
    });
    res.json({ ...execution, steps });
  } catch (_e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * POST /workflows/instances/:instanceId/pause — Pause a running instance.
 */
router.post("/instances/:instanceId/pause", async (req: Request, res: Response) => {
  try {
    const ok = await pauseInstance(routeParam(req, "instanceId"), tid(req));
    if (!ok) { res.status(404).json({ error: "Instance not found or not running" }); return; }
    res.json({ status: "paused" });
  } catch (_e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * POST /workflows/instances/:instanceId/resume — Resume a paused instance.
 */
router.post("/instances/:instanceId/resume", async (req: Request, res: Response) => {
  try {
    const ok = await resumeInstance(routeParam(req, "instanceId"), tid(req));
    if (!ok) { res.status(404).json({ error: "Instance not found or not paused" }); return; }
    res.json({ status: "running" });
  } catch (_e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * POST /workflows/instances/:instanceId/cancel — Cancel a running/paused instance.
 */
router.post("/instances/:instanceId/cancel", async (req: Request, res: Response) => {
  try {
    const ok = await cancelInstance(routeParam(req, "instanceId"), tid(req));
    if (!ok) { res.status(404).json({ error: "Instance not found" }); return; }
    res.json({ status: "cancelled" });
  } catch (_e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * POST /workflows/approvals/:pendingId/approve — Approve a pending approval.
 */
router.post("/approvals/:pendingId/approve", async (req: Request, res: Response) => {
  try {
    const userId = uid(req);
    if (!userId) { res.status(401).json({ error: "x-user-id header required" }); return; }
    const note = req.body?.note as string | undefined;
    const result = await handleApprovalDecision(routeParam(req, "pendingId"), "approved", userId, note);
    if (!result.success) { res.status(404).json({ error: "Pending approval not found or already decided" }); return; }
    res.json({ status: "approved", instanceId: result.instanceId });
  } catch (_e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * POST /workflows/approvals/:pendingId/reject — Reject a pending approval.
 */
router.post("/approvals/:pendingId/reject", async (req: Request, res: Response) => {
  try {
    const userId = uid(req);
    if (!userId) { res.status(401).json({ error: "x-user-id header required" }); return; }
    const note = req.body?.note as string | undefined;
    const result = await handleApprovalDecision(routeParam(req, "pendingId"), "rejected", userId, note);
    if (!result.success) { res.status(404).json({ error: "Pending approval not found or already decided" }); return; }
    res.json({ status: "rejected", instanceId: result.instanceId });
  } catch (_e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── Workflow CRUD ──────────────────────────────────────────────────────────────

/**
 * POST /workflows/:id/execute — Execute a workflow with input context.
 */
router.post("/:id/execute", async (req: Request, res: Response) => {
  try {
    const workflowId = routeParam(req, "id");
    const tenantId = tid(req);
    const wf = await db.query.workflowsTable.findFirst({
      where: and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tenantId)),
    });
    if (!wf) { res.status(404).json({ error: "Workflow not found" }); return; }

    const triggerConfig = (wf.triggerConfig ?? {}) as Record<string, unknown>;
    const actions = (wf.actions ?? []) as Array<{ type: string; name: string; config: Record<string, unknown>; dependsOn?: string[] }>;

    const definition: WorkflowDefinition = {
      id: wf.id,
      tenantId: wf.tenantId,
      name: wf.name,
      description: "",
      version: wf.activeVersionNumber ?? 1,
      trigger: { type: "manual", config: triggerConfig } as WorkflowTrigger,
      steps: actions.map((a, i) => ({
        id: `step-${i + 1}`,
        label: a.name ?? a.type,
        action: a.type,
        config: a.config ?? {},
        dependsOn: a.dependsOn ?? [],
      })),
      metadata: {
        createdBy: wf.createdByUserId ?? "system",
        createdAt: wf.createdAt?.toISOString() ?? new Date().toISOString(),
      },
    };

    const inputContext = (req.body?.context as Record<string, unknown>) ?? {};
    const triggeredBy = String(req.headers["x-user-id"] ?? "manual");
    const triggerEventId = req.body?.triggerEventId as string | undefined;

    const instance = await executeWorkflow(definition, inputContext, triggeredBy, triggerEventId);
    res.status(201).json(instance);
  } catch (_e) {
    res.status(500).json({ error: "Internal server error", detail: _e instanceof Error ? _e.message : String(_e) });
  }
});

/**
 * GET /workflows/:id/instances — List instances for a workflow.
 */
router.get("/:id/instances", async (req: Request, res: Response) => {
  try {
    const workflowId = routeParam(req, "id");
    const tenantId = tid(req);
    const { status, limit = "50" } = req.query as Record<string, string | undefined>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
    const conditions = [eq(workflowExecutionsTable.workflowId, workflowId), eq(workflowExecutionsTable.tenantId, tenantId)];
    if (status) conditions.push(eq(workflowExecutionsTable.status, status));
    const rows = await db.query.workflowExecutionsTable.findMany({
      where: and(...conditions),
      orderBy: [desc(workflowExecutionsTable.triggeredAt)],
      limit: limitNum,
    });
    res.json({ items: rows });
  } catch (_e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/:id", async (req: Request, res: Response) => {
  try {
    const row = await db.query.workflowsTable.findFirst({
      where: and(eq(workflowsTable.id, routeParam(req, "id")), eq(workflowsTable.tenantId, tid(req))),
    });
    if (!row) {
      res.status(404).json({ error: "Workflow not found" });
      return;
    }
    res.json(row);
  } catch (_e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const parsed = updateWorkflowSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
      return;
    }

    // Validate triggerConfig if provided (Requirement 36.5)
    if (req.body.triggerConfig !== undefined) {
      const triggerErrors = validateTriggerConfig(req.body.triggerConfig);
      if (triggerErrors.length > 0) {
        res.status(422).json({ error: "TRIGGER_VALIDATION_ERROR", errors: triggerErrors });
        return;
      }
    }

    // Validate actions if provided (Requirements 37.3, 37.4)
    if (req.body.actions !== undefined) {
      const actionErrors = validateActions(req.body.actions);
      if (actionErrors.length > 0) {
        res.status(422).json({ error: "ACTION_VALIDATION_ERROR", errors: actionErrors });
        return;
      }
    }

    // Validate conditions if provided (Requirement 38.5)
    if (req.body.conditions !== undefined) {
      const conditionErrors = validateConditions(req.body.conditions);
      if (conditionErrors.length > 0) {
        res.status(422).json({ error: "CONDITION_VALIDATION_ERROR", errors: conditionErrors });
        return;
      }
    }

    const workflowId = routeParam(req, "id");
    const tenantId = tid(req);

    // Fetch current workflow to snapshot
    const existing = await db.query.workflowsTable.findFirst({
      where: and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tenantId)),
    });
    if (!existing) {
      res.status(404).json({ error: "Workflow not found" });
      return;
    }

    // Determine next version number
    const [maxRow] = await db
      .select({ maxVer: max(workflowVersionsTable.versionNumber) })
      .from(workflowVersionsTable)
      .where(and(eq(workflowVersionsTable.workflowId, workflowId), eq(workflowVersionsTable.tenantId, tenantId)));
    const nextVersion = (maxRow?.maxVer ?? 0) + 1;

    // Snapshot versioning — wrapped in try/catch so a missing column (schema
    // drift) never blocks the main workflow save.
    let snapshotVersion = nextVersion;
    try {
      // Deactivate previous active version
      await db
        .update(workflowVersionsTable)
        .set({ isActive: false })
        .where(and(eq(workflowVersionsTable.workflowId, workflowId), eq(workflowVersionsTable.tenantId, tenantId)));

      // Store full definition snapshot — never overwrite existing versions
      const graphForVersion = (parsed.data.graph ?? existing.graph) as { nodes: unknown[]; edges: unknown[] } | null;
      const savedByIdValue = uid(req) || existing.createdByUserId || null;
      await db.insert(workflowVersionsTable).values({
        tenantId,
        workflowId,
        versionNumber: nextVersion,
        definitionSnapshot: { ...existing, ...parsed.data } as Record<string, unknown>,
        graph: graphForVersion,
        savedById: savedByIdValue,
        isActive: true,
      });
    } catch (versionErr) {
      // Version snapshot failed (e.g. schema drift — is_active column missing).
      // Log and continue — the main workflow record will still be saved.
      console.warn("[workflow-service] Version snapshot skipped:", (versionErr as Error).message);
      snapshotVersion = existing.activeVersionNumber ?? 1;
    }

    const { triggerConfig, conditions, actions, ...restData } = parsed.data;
    const [updated] = await db
      .update(workflowsTable)
      .set({
        ...restData,
        ...(triggerConfig !== undefined && { triggerConfig: triggerConfig as typeof workflowsTable.$inferInsert["triggerConfig"] }),
        ...(conditions !== undefined && { conditions: conditions as typeof workflowsTable.$inferInsert["conditions"] }),
        ...(actions !== undefined && { actions: actions as typeof workflowsTable.$inferInsert["actions"] }),
        activeVersionNumber: snapshotVersion,
        updatedAt: new Date(),
      })
      .where(and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tenantId)))
      .returning();

    res.json(updated);
  } catch (_e) {
    console.error(_e);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const deleted = await db
      .delete(workflowsTable)
      .where(and(eq(workflowsTable.id, routeParam(req, "id")), eq(workflowsTable.tenantId, tid(req))))
      .returning();
    if (!deleted.length) {
      res.status(404).json({ error: "Workflow not found" });
      return;
    }
    res.status(204).send();
  } catch (_e) {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── Version history ──────────────────────────────────────────────────────────

/** GET /workflows/:id/versions — list all saved versions */
router.get("/:id/versions", async (req: Request, res: Response) => {
  try {
    const versions = await db.query.workflowVersionsTable.findMany({
      where: and(
        eq(workflowVersionsTable.workflowId, routeParam(req, "id")),
        eq(workflowVersionsTable.tenantId, tid(req))
      ),
      orderBy: [desc(workflowVersionsTable.versionNumber)],
    });
    res.json(versions);
  } catch (_e) {
    console.error(_e);
    res.status(500).json({ error: "Internal server error" });
  }
});

/** GET /workflows/:id/versions/:versionNum — full definition snapshot */
router.get("/:id/versions/:versionNum", async (req: Request, res: Response) => {
  try {
    const versionNum = parseInt(routeParam(req, "versionNum"), 10);
    if (isNaN(versionNum)) {
      res.status(400).json({ error: "Invalid version number" });
      return;
    }
    const version = await db.query.workflowVersionsTable.findFirst({
      where: and(
        eq(workflowVersionsTable.workflowId, routeParam(req, "id")),
        eq(workflowVersionsTable.tenantId, tid(req)),
        eq(workflowVersionsTable.versionNumber, versionNum)
      ),
    });
    if (!version) {
      res.status(404).json({ error: "Version not found" });
      return;
    }
    res.json(version);
  } catch (_e) {
    console.error(_e);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/:id/versions/:versionId/restore", async (req: Request, res: Response) => {
  try {
    const workflowId = routeParam(req, "id");
    const versionId = routeParam(req, "versionId");
    const tenantId = tid(req);
    const target = await db.query.workflowVersionsTable.findFirst({
      where: and(eq(workflowVersionsTable.id, versionId), eq(workflowVersionsTable.workflowId, workflowId), eq(workflowVersionsTable.tenantId, tenantId)),
    });
    if (!target) {
      res.status(404).json({ error: "workflows.versions.notFound" });
      return;
    }
    const [updated] = await db.update(workflowsTable).set({
      graph: target.graph as { nodes: unknown[]; edges: unknown[]; viewport?: unknown },
      status: "draft",
      updatedAt: new Date(),
    }).where(and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tenantId))).returning();
    if (!updated) {
      res.status(404).json({ error: "Workflow not found" });
      return;
    }
    const [maxRow] = await db.select({ maxVer: max(workflowVersionsTable.versionNumber) }).from(workflowVersionsTable).where(and(eq(workflowVersionsTable.workflowId, workflowId), eq(workflowVersionsTable.tenantId, tenantId)));
    await db.insert(workflowVersionsTable).values({
      tenantId,
      workflowId,
      versionNumber: (maxRow?.maxVer ?? 0) + 1,
      definitionSnapshot: updated as unknown as Record<string, unknown>,
      graph: updated.graph,
      savedById: uid(req),
      isActive: true,
    });
    res.json({ success: true, workflowId, restoredVersionId: versionId });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/** POST /workflows/:id/rollback — set activeVersionNumber to target version */
router.post("/:id/rollback", async (req: Request, res: Response) => {
  try {
    const parsed = z.object({ targetVersion: z.number().int().positive() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
      return;
    }

    const workflowId = routeParam(req, "id");
    const tenantId = tid(req);
    const { targetVersion } = parsed.data;

    // Verify target version exists
    const targetSnapshot = await db.query.workflowVersionsTable.findFirst({
      where: and(
        eq(workflowVersionsTable.workflowId, workflowId),
        eq(workflowVersionsTable.tenantId, tenantId),
        eq(workflowVersionsTable.versionNumber, targetVersion)
      ),
    });
    if (!targetSnapshot) {
      res.status(404).json({ error: "Version not found", targetVersion });
      return;
    }

    // Deactivate current active version, activate target
    await db
      .update(workflowVersionsTable)
      .set({ isActive: false })
      .where(and(eq(workflowVersionsTable.workflowId, workflowId), eq(workflowVersionsTable.tenantId, tenantId)));

    await db
      .update(workflowVersionsTable)
      .set({ isActive: true })
      .where(and(
        eq(workflowVersionsTable.workflowId, workflowId),
        eq(workflowVersionsTable.tenantId, tenantId),
        eq(workflowVersionsTable.versionNumber, targetVersion)
      ));

    const [updated] = await db
      .update(workflowsTable)
      .set({ activeVersionNumber: targetVersion, updatedAt: new Date() })
      .where(and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tenantId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Workflow not found" });
      return;
    }

    res.json({ ...updated, rolledBackTo: targetVersion });
  } catch (_e) {
    console.error(_e);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── Execution (run) history ───────────────────────────────────────────────────

/** GET /workflows/:id/executions — paginated, filterable by status, descending order */
router.get("/:id/executions", async (req: Request, res: Response) => {
  try {
    const { status, page } = req.query as Record<string, string>;
    const pageNum = Math.max(1, parseInt(page ?? "1", 10));
    const pageSize = 50;
    const offset = (pageNum - 1) * pageSize;

    const workflowId = routeParam(req, "id");
    const tenantId = tid(req);

    const conditions = [
      eq(workflowExecutionsTable.workflowId, workflowId),
      eq(workflowExecutionsTable.tenantId, tenantId),
    ];
    if (status) {
      conditions.push(eq(workflowExecutionsTable.status, status));
    }

    const executions = await db.query.workflowExecutionsTable.findMany({
      where: and(...conditions),
      orderBy: [desc(workflowExecutionsTable.triggeredAt)],
      limit: pageSize,
      offset,
    });

    res.json({ data: executions, page: pageNum, pageSize });
  } catch (_e) {
    console.error(_e);
    res.status(500).json({ error: "Internal server error" });
  }
});

/** GET /workflows/:id/executions/:execId — execution detail with step log */
router.get("/:id/executions/:execId", async (req: Request, res: Response) => {
  try {
    const execId = routeParam(req, "execId");
    const tenantId = tid(req);

    const execution = await db.query.workflowExecutionsTable.findFirst({
      where: and(
        eq(workflowExecutionsTable.id, execId),
        eq(workflowExecutionsTable.tenantId, tenantId),
        eq(workflowExecutionsTable.workflowId, routeParam(req, "id"))
      ),
    });
    if (!execution) {
      res.status(404).json({ error: "Execution not found" });
      return;
    }

    const steps = await db.query.workflowExecutionStepsTable.findMany({
      where: and(
        eq(workflowExecutionStepsTable.executionId, execId),
        eq(workflowExecutionStepsTable.tenantId, tenantId)
      ),
      orderBy: [desc(workflowExecutionStepsTable.executedAt)],
    });

    res.json({ ...execution, steps });
  } catch (_e) {
    console.error(_e);
    res.status(500).json({ error: "Internal server error" });
  }
});

/** POST /workflows/:id/executions/:execId/retry — manual retry of a failed execution */
router.post("/:id/executions/:execId/retry", async (req: Request, res: Response) => {
  try {
    const execId = routeParam(req, "execId");
    const tenantId = tid(req);

    const execution = await db.query.workflowExecutionsTable.findFirst({
      where: and(
        eq(workflowExecutionsTable.id, execId),
        eq(workflowExecutionsTable.tenantId, tenantId),
        eq(workflowExecutionsTable.workflowId, routeParam(req, "id"))
      ),
    });
    if (!execution) {
      res.status(404).json({ error: "Execution not found" });
      return;
    }

    // Only failed executions are retryable
    if (execution.status !== "failed") {
      res.status(409).json({ error: "NOT_RETRYABLE", currentStatus: execution.status });
      return;
    }

    // Create a new execution record for the retry
    const [newExecution] = await db
      .insert(workflowExecutionsTable)
      .values({
        tenantId,
        workflowId: execution.workflowId,
        versionNumber: execution.versionNumber,
        status: "running",
        triggerPayload: execution.triggerPayload,
      })
      .returning();

    res.status(202).json({ retryExecutionId: newExecution!.id, originalExecutionId: execId });
  } catch (_e) {
    console.error(_e);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── Trigger / Condition / Action dedicated save endpoints ────────────────────

/**
 * PUT /workflows/:id/trigger-config
 * Save trigger configuration with validation (Requirement 36.5).
 */
router.put("/:id/trigger-config", async (req: Request, res: Response) => {
  try {
    const workflowId = routeParam(req, "id");
    const tenantId = tid(req);

    const errors: ValidationError[] = validateTriggerConfig(req.body);
    if (errors.length > 0) {
      res.status(422).json({ error: "TRIGGER_VALIDATION_ERROR", errors });
      return;
    }

    const existing = await db.query.workflowsTable.findFirst({
      where: and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tenantId)),
    });
    if (!existing) {
      res.status(404).json({ error: "Workflow not found" });
      return;
    }

    const [updated] = await db
      .update(workflowsTable)
      .set({ triggerConfig: req.body, updatedAt: new Date() })
      .where(and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tenantId)))
      .returning();

    res.json({ saved: true, triggerConfig: updated!.triggerConfig });
  } catch (_e) {
    console.error(_e);
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * PUT /workflows/:id/actions
 * Save action list with validation (Requirements 37.3, 37.4).
 */
router.put("/:id/actions", async (req: Request, res: Response) => {
  try {
    const workflowId = routeParam(req, "id");
    const tenantId = tid(req);

    if (!Array.isArray(req.body)) {
      res.status(400).json({ error: "Validation Error", message: "Request body must be an array of actions" });
      return;
    }

    const errors: ValidationError[] = validateActions(req.body);
    if (errors.length > 0) {
      res.status(422).json({ error: "ACTION_VALIDATION_ERROR", errors });
      return;
    }

    const existing = await db.query.workflowsTable.findFirst({
      where: and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tenantId)),
    });
    if (!existing) {
      res.status(404).json({ error: "Workflow not found" });
      return;
    }

    const [updated] = await db
      .update(workflowsTable)
      .set({ actions: req.body, updatedAt: new Date() })
      .where(and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tenantId)))
      .returning();

    res.json({ saved: true, actions: updated!.actions });
  } catch (_e) {
    console.error(_e);
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * PUT /workflows/:id/conditions
 * Save condition list with validation (Requirement 38.5).
 */
router.put("/:id/conditions", async (req: Request, res: Response) => {
  try {
    const workflowId = routeParam(req, "id");
    const tenantId = tid(req);

    if (!Array.isArray(req.body)) {
      res.status(400).json({ error: "Validation Error", message: "Request body must be an array of conditions" });
      return;
    }

    const errors: ValidationError[] = validateConditions(req.body);
    if (errors.length > 0) {
      res.status(422).json({ error: "CONDITION_VALIDATION_ERROR", errors });
      return;
    }

    const existing = await db.query.workflowsTable.findFirst({
      where: and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tenantId)),
    });
    if (!existing) {
      res.status(404).json({ error: "Workflow not found" });
      return;
    }

    const [updated] = await db
      .update(workflowsTable)
      .set({ conditions: req.body, updatedAt: new Date() })
      .where(and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tenantId)))
      .returning();

    res.json({ saved: true, conditions: updated!.conditions });
  } catch (_e) {
    console.error(_e);
    res.status(500).json({ error: "Internal server error" });
  }
});

/** Activate a workflow: set status=active and register trigger listener */
router.post("/:id/activate", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const quota = await pool.query(
      `SELECT max_automations FROM auth_tenants WHERE id = $1`,
      [tenantId],
    );
    const maxAutomations = quota.rows[0]?.["max_automations"] == null ? null : Number(quota.rows[0]["max_automations"]);
    if (maxAutomations !== null) {
      const countResult = await pool.query(
        `SELECT COUNT(*)::int AS count FROM workflow_definitions WHERE tenant_id = $1 AND status = 'active'`,
        [tenantId],
      );
      const activeAutomationCount = Number(countResult.rows[0]?.["count"] || 0);
      if (activeAutomationCount >= maxAutomations) {
        res.status(422).json({ error: "tier.automation_limit_reached", activeAutomationCount, maxAutomations });
        return;
      }
    }
    const [wf] = await db
      .update(workflowsTable)
      .set({ status: "active", updatedAt: new Date() })
      .where(and(eq(workflowsTable.id, routeParam(req, "id")), eq(workflowsTable.tenantId, tid(req))))
      .returning();
    if (!wf) {
      res.status(404).json({ error: "Workflow not found" });
      return;
    }
    // Ensure any stale in-memory registration is removed.
    // Active workflow registration with executable handlers is lazily synced by /internal/events.
    triggerRegistry.deregister(tid(req), wf.id);
    res.json(wf);
  } catch (_e) {
    console.error(_e);
    res.status(500).json({ error: "Internal server error" });
  }
});

/** Deactivate a workflow: set status=paused and deregister trigger listener within 5s */
router.post("/:id/deactivate", async (req: Request, res: Response) => {
  try {
    const workflowId = routeParam(req, "id");
    const [wf] = await db
      .update(workflowsTable)
      .set({ status: "paused", updatedAt: new Date() })
      .where(and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tid(req))))
      .returning();
    if (!wf) {
      res.status(404).json({ error: "Workflow not found" });
      return;
    }
    // Deregister is synchronous (in-process), well within the 5-second requirement
    triggerRegistry.deregister(tid(req), workflowId);
    res.json(wf);
  } catch (_e) {
    console.error(_e);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
