import { Router, Request, Response } from "express";
import { eq, and, desc } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { workflowsTable, workflowExecutionsTable, workflowExecutionStepsTable } from "../schema/index.js";
import { executeWorkflow } from "../engine/executor.js";
import type { WorkflowDefinition, WorkflowTrigger } from "../engine/types.js";

const router = Router();
const tid = (r: Request) => String(r.headers["x-tenant-id"] ?? "");
const uid = (r: Request) => (r.headers["x-user-id"] as string) ?? null;
const pid = (r: Request, key: string) => String(r.params[key] ?? "");

const createSchema = z.object({
  name: z.string().min(1),
  triggerType: z.string().min(1),
  triggerConfig: z.record(z.unknown()).optional(),
  dag: z.record(z.unknown()),
  status: z.enum(["active", "draft", "paused"]).optional().default("draft"),
  version: z.string().optional().default("1"),
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  triggerType: z.string().min(1).optional(),
  triggerConfig: z.record(z.unknown()).optional().nullable(),
  dag: z.record(z.unknown()).optional(),
  status: z.enum(["active", "draft", "paused"]).optional(),
  version: z.string().optional(),
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }
    const [row] = await db.insert(workflowsTable).values({
      tenantId,
      name: parsed.data.name,
      status: parsed.data.status,
      graph: { nodes: [], edges: [] },
      createdByUserId: uid(req) || undefined,
      activeVersionNumber: 1,
    }).returning();
    res.status(201).json(row);
  } catch (err) {
    res.status(500).json({ error: "INTERNAL_ERROR", detail: String(err) });
  }
});

router.get("/", async (req: Request, res: Response) => {
  try {
    const { status, limit = "50", offset = "0" } = req.query as Record<string, string>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const offsetNum = Math.max(0, parseInt(offset, 10) || 0);
    const conditions = [eq(workflowsTable.tenantId, tid(req))];
    if (status) conditions.push(eq(workflowsTable.status, status));
    const rows = await db
      .select()
      .from(workflowsTable)
      .where(and(...conditions))
      .orderBy(desc(workflowsTable.createdAt))
      .limit(limitNum)
      .offset(offsetNum);
    res.json({ items: rows, limit: limitNum, offset: offsetNum });
  } catch (err) {
    res.status(500).json({ error: "INTERNAL_ERROR", detail: String(err) });
  }
});

router.get("/:id", async (req: Request, res: Response) => {
  try {
    const row = await db.query.workflowsTable.findFirst({
      where: and(eq(workflowsTable.id, pid(req, "id")), eq(workflowsTable.tenantId, tid(req))),
    });
    if (!row) {
      res.status(404).json({ error: "NOT_FOUND" });
      return;
    }
    res.json(row);
  } catch (err) {
    res.status(500).json({ error: "INTERNAL_ERROR", detail: String(err) });
  }
});

router.put("/:id", async (req: Request, res: Response) => {
  try {
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }
    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.name !== undefined) updateData["name"] = parsed.data.name;
    if (parsed.data.status !== undefined) updateData["status"] = parsed.data.status;
    if (parsed.data.triggerType !== undefined) updateData["triggerType"] = parsed.data.triggerType;
    if (parsed.data.version !== undefined) updateData["version"] = parsed.data.version;
    const [updated] = await db
      .update(workflowsTable)
      .set(updateData)
      .where(and(eq(workflowsTable.id, pid(req, "id")), eq(workflowsTable.tenantId, tid(req))))
      .returning();
    if (!updated) {
      res.status(404).json({ error: "NOT_FOUND" });
      return;
    }
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: "INTERNAL_ERROR", detail: String(err) });
  }
});

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const deleted = await db
      .delete(workflowsTable)
      .where(and(eq(workflowsTable.id, pid(req, "id")), eq(workflowsTable.tenantId, tid(req))))
      .returning();
    if (!deleted.length) {
      res.status(404).json({ error: "NOT_FOUND" });
      return;
    }
    res.status(204).send();
  } catch (err) {
    res.status(500).json({ error: "INTERNAL_ERROR", detail: String(err) });
  }
});

router.post("/:id/trigger", async (req: Request, res: Response) => {
  try {
    const workflowId = pid(req, "id");
    const tenantId = tid(req);
    const wf = await db.query.workflowsTable.findFirst({
      where: and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tenantId)),
    });
    if (!wf) {
      res.status(404).json({ error: "NOT_FOUND" });
      return;
    }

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

    const instance = await executeWorkflow(definition, inputContext, triggeredBy);
    res.status(201).json(instance);
  } catch (err) {
    res.status(500).json({ error: "INTERNAL_ERROR", detail: String(err) });
  }
});

router.get("/:id/executions", async (req: Request, res: Response) => {
  try {
    const { status, limit = "50" } = req.query as Record<string, string>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const conditions = [
      eq(workflowExecutionsTable.workflowId, pid(req, "id")),
      eq(workflowExecutionsTable.tenantId, tid(req)),
    ];
    if (status) conditions.push(eq(workflowExecutionsTable.status, status));
    const rows = await db.query.workflowExecutionsTable.findMany({
      where: and(...conditions),
      orderBy: [desc(workflowExecutionsTable.triggeredAt)],
      limit: limitNum,
    });
    res.json({ items: rows });
  } catch (err) {
    res.status(500).json({ error: "INTERNAL_ERROR", detail: String(err) });
  }
});

router.get("/executions/:execId", async (req: Request, res: Response) => {
  try {
    const execution = await db.query.workflowExecutionsTable.findFirst({
      where: and(
        eq(workflowExecutionsTable.id, pid(req, "execId")),
        eq(workflowExecutionsTable.tenantId, tid(req)),
      ),
    });
    if (!execution) {
      res.status(404).json({ error: "NOT_FOUND" });
      return;
    }
    const steps = await db.query.workflowExecutionStepsTable.findMany({
      where: and(
        eq(workflowExecutionStepsTable.executionId, execution.id),
        eq(workflowExecutionStepsTable.tenantId, tid(req)),
      ),
      orderBy: [desc(workflowExecutionStepsTable.executedAt)],
    });
    res.json({ ...execution, steps });
  } catch (err) {
    res.status(500).json({ error: "INTERNAL_ERROR", detail: String(err) });
  }
});

export default router;
