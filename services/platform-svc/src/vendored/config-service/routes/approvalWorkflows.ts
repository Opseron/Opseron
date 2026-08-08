import { Router, type Request, type Response } from "express";
import { eq, and, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import {
  configApprovalWorkflowsTable,
  configApprovalInstancesTable,
  configApprovalStepActionsTable,
} from "../schema/index.js";

export const approvalWorkflowsRouter = Router();

const tid = (req: Request) => String(req.headers["x-tenant-id"] ?? "");
const uid = (req: Request) => String(req.headers["x-user-id"] ?? "");

/* ── Zod schemas ── */
const approvalStepSchema = z.object({
  stepName: z.string().optional(),
  approverId: z.string().uuid().optional(),
  approverRole: z.string().optional(),
  order: z.number().int().optional(),
  action: z.string().optional(),
  required: z.boolean().optional(),
}).passthrough();

const createWorkflowSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  entityType: z.string().min(1),
  triggerConditions: z.array(z.record(z.unknown())).optional(),
  steps: z.array(approvalStepSchema).optional(),
  isActive: z.boolean().optional(),
  escalationTimeoutHours: z.number().int().optional(),
});

const updateWorkflowSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  entityType: z.string().optional(),
  triggerConditions: z.array(z.record(z.unknown())).optional(),
  steps: z.array(approvalStepSchema).optional(),
  isActive: z.boolean().optional(),
  escalationTimeoutHours: z.number().int().optional(),
});

const createApprovalInstanceSchema = z.object({
  workflowId: z.string().uuid(),
  entityType: z.string().min(1),
  entityId: z.string().uuid(),
  metadata: z.record(z.unknown()).optional(),
});

// ── Stats (admin config dashboard) ─────────────────────────────────────────────

approvalWorkflowsRouter.get("/stats", async (req: Request, res: Response) => {
  try {
    const tenant = tid(req);
    const [totalRow] = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(configApprovalWorkflowsTable)
      .where(eq(configApprovalWorkflowsTable.tenantId, tenant));
    const [activeRow] = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(configApprovalWorkflowsTable)
      .where(
        and(
          eq(configApprovalWorkflowsTable.tenantId, tenant),
          eq(configApprovalWorkflowsTable.isActive, true),
        ),
      );
    const total = Number(totalRow?.c ?? 0);
    const active = Number(activeRow?.c ?? 0);
    res.json({ total, count: total, active, inactive: Math.max(0, total - active) });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── Workflow definitions ──────────────────────────────────────────────────────

approvalWorkflowsRouter.get("/", async (req: Request, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(configApprovalWorkflowsTable)
      .where(eq(configApprovalWorkflowsTable.tenantId, tid(req)));
    res.json(rows);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

approvalWorkflowsRouter.post("/", async (req: Request, res: Response) => {
  try {
    const parsed = createWorkflowSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
      return;
    }
    const {
      name,
      description,
      entityType,
      triggerConditions,
      steps,
      isActive,
      escalationTimeoutHours,
    } = parsed.data;
    const [row] = await db
      .insert(configApprovalWorkflowsTable)
      .values({
        tenantId: tid(req),
        name,
        description,
        entityType,
        triggerConditions: triggerConditions ?? [],
        steps: steps ?? [],
        isActive: isActive ?? true,
        escalationTimeoutHours: escalationTimeoutHours ?? 24,
      })
      .returning();
    res.status(201).json(row);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

approvalWorkflowsRouter.patch("/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params as { id: string };
    const parsed = updateWorkflowSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
      return;
    }
    const { name, description, entityType, triggerConditions, steps, isActive, escalationTimeoutHours } = parsed.data;
    const [row] = await db
      .update(configApprovalWorkflowsTable)
      .set({
        ...(name !== undefined && { name }),
        ...(description !== undefined && { description }),
        ...(entityType !== undefined && { entityType }),
        ...(triggerConditions !== undefined && { triggerConditions }),
        ...(steps !== undefined && { steps }),
        ...(isActive !== undefined && { isActive }),
        ...(escalationTimeoutHours !== undefined && { escalationTimeoutHours }),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(configApprovalWorkflowsTable.id, id),
          eq(configApprovalWorkflowsTable.tenantId, tid(req)),
        ),
      )
      .returning();
    if (!row) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    res.json(row);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

approvalWorkflowsRouter.delete("/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params as { id: string };
    await db
      .delete(configApprovalWorkflowsTable)
      .where(
        and(
          eq(configApprovalWorkflowsTable.id, id),
          eq(configApprovalWorkflowsTable.tenantId, tid(req)),
        ),
      );
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── Approval instances ────────────────────────────────────────────────────────

/** Start a new approval instance for an entity record */
approvalWorkflowsRouter.post("/instances", async (req: Request, res: Response) => {
  try {
    const parsed = createApprovalInstanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
      return;
    }
    const { workflowId, entityType, entityId, metadata } = parsed.data;

    // Fetch workflow to get escalation timeout
    const [workflow] = await db
      .select()
      .from(configApprovalWorkflowsTable)
      .where(
        and(
          eq(configApprovalWorkflowsTable.id, workflowId),
          eq(configApprovalWorkflowsTable.tenantId, tid(req)),
        ),
      );
    if (!workflow) {
      res.status(404).json({ error: "Workflow not found" });
      return;
    }

    const deadline = new Date(Date.now() + workflow.escalationTimeoutHours * 3_600_000);

    const [instance] = await db
      .insert(configApprovalInstancesTable)
      .values({
        tenantId: tid(req),
        workflowId,
        entityType,
        entityId: entityId as `${string}-${string}-${string}-${string}-${string}`,
        requestedByUserId: uid(req) as `${string}-${string}-${string}-${string}-${string}`,
        currentStepOrder: 1,
        status: "pending",
        currentStepDeadline: deadline,
        metadata: metadata ?? {},
      })
      .returning();
    res.status(201).json(instance);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/** List approval instances — optionally filter by entityType/entityId */
approvalWorkflowsRouter.get("/instances", async (req: Request, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(configApprovalInstancesTable)
      .where(eq(configApprovalInstancesTable.tenantId, tid(req)));
    res.json(rows);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/** Get a single instance with its step actions */
approvalWorkflowsRouter.get("/instances/:id", async (req: Request, res: Response) => {
  try {
    const { id } = req.params as { id: string };
    const [instance] = await db
      .select()
      .from(configApprovalInstancesTable)
      .where(
        and(
          eq(configApprovalInstancesTable.id, id),
          eq(configApprovalInstancesTable.tenantId, tid(req)),
        ),
      );
    if (!instance) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const actions = await db
      .select()
      .from(configApprovalStepActionsTable)
      .where(eq(configApprovalStepActionsTable.instanceId, id));
    res.json({ ...instance, actions });
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

/** Pending approvals for the current user */
approvalWorkflowsRouter.get("/instances/pending/mine", async (req: Request, res: Response) => {
  try {
    // Return all pending instances for this tenant — the frontend filters by role/user
    const rows = await db
      .select()
      .from(configApprovalInstancesTable)
      .where(
        and(
          eq(configApprovalInstancesTable.tenantId, tid(req)),
          eq(configApprovalInstancesTable.status, "pending"),
        ),
      );
    res.json(rows);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// Alias: /pending → same as /instances/pending/mine (used by frontend via /api/config/approval-instances/pending)
approvalWorkflowsRouter.get("/pending", async (req: Request, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(configApprovalInstancesTable)
      .where(
        and(
          eq(configApprovalInstancesTable.tenantId, tid(req)),
          eq(configApprovalInstancesTable.status, "pending"),
        ),
      );
    res.json(rows);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── Approve / Reject actions ──────────────────────────────────────────────────

async function handleAction(
  req: Request,
  res: Response,
  action: "approved" | "rejected" | "escalated",
): Promise<void> {
  try {
    const { id } = req.params as { id: string };
    const { comment } = req.body as { comment?: string };

    const [instance] = await db
      .select()
      .from(configApprovalInstancesTable)
      .where(
        and(
          eq(configApprovalInstancesTable.id, id),
          eq(configApprovalInstancesTable.tenantId, tid(req)),
        ),
      );
    if (!instance) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (instance.status !== "pending") {
      res.status(409).json({ error: "Instance is not pending", status: instance.status });
      return;
    }

    // Fetch workflow steps to determine next step
    const [workflow] = await db
      .select()
      .from(configApprovalWorkflowsTable)
      .where(eq(configApprovalWorkflowsTable.id, instance.workflowId));

    const steps = (workflow?.steps ?? []) as Array<{ order: number; approverRole: string; required?: boolean }>;
    const totalSteps = steps.length;
    const currentStep = instance.currentStepOrder;

    // Record the action
    await db.insert(configApprovalStepActionsTable).values({
      tenantId: tid(req),
      instanceId: id,
      stepOrder: currentStep,
      actorUserId: uid(req) as `${string}-${string}-${string}-${string}-${string}`,
      action,
      comment,
    });

    let newStatus: string;
    let newStepOrder = currentStep;
    let completedAt: Date | null = null;
    let nextDeadline: Date | null = null;

    if (action === "rejected") {
      newStatus = "rejected";
      completedAt = new Date();
    } else if (action === "approved") {
      if (currentStep >= totalSteps) {
        // All steps approved
        newStatus = "approved";
        completedAt = new Date();
      } else {
        // Advance to next step
        newStepOrder = currentStep + 1;
        newStatus = "pending";
        const timeoutHours = workflow?.escalationTimeoutHours ?? 24;
        nextDeadline = new Date(Date.now() + timeoutHours * 3_600_000);
      }
    } else {
      // escalated
      newStatus = "escalated";
      completedAt = new Date();
    }

    const [updated] = await db
      .update(configApprovalInstancesTable)
      .set({
        status: newStatus,
        currentStepOrder: newStepOrder,
        ...(completedAt && { completedAt }),
        ...(nextDeadline && { currentStepDeadline: nextDeadline }),
        updatedAt: new Date(),
      })
      .where(eq(configApprovalInstancesTable.id, id))
      .returning();

    res.json(updated);
  } catch {
    res.status(500).json({ error: "Internal server error" });
  }
}

approvalWorkflowsRouter.post("/instances/:id/approve", (req, res) => handleAction(req, res, "approved"));
approvalWorkflowsRouter.post("/instances/:id/reject", (req, res) => handleAction(req, res, "rejected"));
approvalWorkflowsRouter.post("/instances/:id/escalate", (req, res) => handleAction(req, res, "escalated"));
