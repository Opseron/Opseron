import { Router, Request, Response } from "express";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { workflowsTable, workflowRunsTable, workflowRunLogsTable } from "../schema/index.js";

const router = Router();

const TRIGGER_EVENT_TYPES = [
  "invoice_overdue",
  "purchase_order_received",
  "low_stock",
  "sla_breached",
  "contract_renewal_due",
  "lead_score_qualified",
  "payroll_paid",
] as const;

type TriggerEventType = (typeof TRIGGER_EVENT_TYPES)[number];

const triggerBodySchema = z.object({
  tenantId: z.string().uuid(),
  eventType: z.enum(TRIGGER_EVENT_TYPES),
  payload: z.record(z.unknown()).optional().default({}),
});

function isActionNode(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  const n = node as Record<string, unknown>;
  const data = n["data"] as Record<string, unknown> | undefined;
  if (!data) return false;
  // A node is an action node if it has an actionType or nodeType field in data
  return (
    typeof data["actionType"] === "string" ||
    typeof data["actionNodeType"] === "string" ||
    (typeof data["label"] === "string" && n["type"] !== "input")
  );
}

function getActionNodeType(node: unknown): string {
  if (!node || typeof node !== "object") return "unknown";
  const n = node as Record<string, unknown>;
  const data = n["data"] as Record<string, unknown> | undefined;
  if (!data) return "unknown";
  return (
    (data["actionNodeType"] as string) ||
    (data["actionType"] as string) ||
    (data["label"] as string) ||
    "unknown"
  );
}

function matchesTrigger(node: unknown, eventType: TriggerEventType): boolean {
  if (!node || typeof node !== "object") return false;
  const n = node as Record<string, unknown>;
  const data = n["data"] as Record<string, unknown> | undefined;
  if (!data) return false;
  return data["eventType"] === eventType || data["triggerType"] === eventType;
}

async function simulateAction(_actionNodeType: string): Promise<{ outcome: "success" | "failure"; errorMessage?: string }> {
  // Simulate execution — in production this would call downstream services
  return { outcome: "success", errorMessage: undefined };
}

router.post("/trigger", async (req: Request, res: Response) => {
  try {
    const body = triggerBodySchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: "Validation Error", details: body.error.flatten() });
      return;
    }

    const { tenantId, eventType, payload } = body.data;

    // Find all active workflow definitions for the tenant
    const workflows = await db.query.workflowsTable.findMany({
      where: and(eq(workflowsTable.tenantId, tenantId), eq(workflowsTable.status, "active")),
    });

    // Filter workflows whose graph contains a trigger node matching the eventType
    const matchingWorkflows = workflows.filter((wf) => {
      const nodes: unknown[] = Array.isArray(wf.graph?.nodes) ? (wf.graph.nodes as unknown[]) : [];
      return nodes.some((node) => matchesTrigger(node, eventType));
    });

    let totalActionsExecuted = 0;
    let totalActionsFailed = 0;
    const runIds: string[] = [];

    for (const wf of matchingWorkflows) {
      // Create a workflow run with status "running"
      const [run] = await db
        .insert(workflowRunsTable)
        .values({
          tenantId,
          workflowId: wf.id,
          status: "running",
          inputJson: { eventType, payload },
        })
        .returning();

      const nodes: unknown[] = Array.isArray(wf.graph?.nodes) ? (wf.graph.nodes as unknown[]) : [];
      const actionNodes = nodes.filter((n) => isActionNode(n));

      let actionsExecuted = 0;
      let actionsFailed = 0;

      for (const actionNode of actionNodes) {
        const actionNodeType = getActionNodeType(actionNode);
        let outcome: "success" | "failure" = "success";
        let errorMessage: string | undefined;

        try {
          const result = await simulateAction(actionNodeType);
          outcome = result.outcome;
          errorMessage = result.errorMessage;
        } catch (err) {
          outcome = "failure";
          errorMessage = err instanceof Error ? err.message : String(err);
        }

        // Record the action in workflow_run_logs
        await db.insert(workflowRunLogsTable).values({
          tenantId,
          runId: run.id,
          triggerEventType: eventType,
          triggerPayload: payload as Record<string, unknown>,
          actionNodeType,
          actionOutcome: outcome,
          errorMessage: errorMessage ?? null,
        });

        actionsExecuted++;
        if (outcome === "failure") actionsFailed++;
        // Continue executing remaining actions even on failure
      }

      // Update run status to completed (partial success is still completed)
      await db
        .update(workflowRunsTable)
        .set({
          status: "completed",
          outputJson: { actionsExecuted, actionsFailed },
          finishedAt: new Date(),
        })
        .where(eq(workflowRunsTable.id, run.id));

      totalActionsExecuted += actionsExecuted;
      totalActionsFailed += actionsFailed;
      runIds.push(run.id);
    }

    res.json({
      runIds,
      workflowsTriggered: matchingWorkflows.length,
      actionsExecuted: totalActionsExecuted,
      actionsFailed: totalActionsFailed,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
