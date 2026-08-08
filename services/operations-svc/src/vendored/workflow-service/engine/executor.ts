import crypto from "crypto";
import pino from "pino";
import { db } from "../db.js";
import { workflowExecutionsTable, workflowExecutionStepsTable } from "../schema/index.js";
import { eq, and } from "drizzle-orm";
import { getAction, getPendingApproval, resolvePendingApproval, type ActionContext } from "./actions.js";
import type { WorkflowDefinition, WorkflowStep, WorkflowInstance, WorkflowStepExecution } from "./types.js";

const logger = pino({ base: { service: "workflow-executor" } });

const CURRENT_STEP_KEY = "_currentStepIndex";

function toSortedLevels(steps: WorkflowStep[]): WorkflowStep[][] {
  const byId = new Map(steps.map((s) => [s.id, s]));
  const indegree = new Map<string, number>();
  const children = new Map<string, string[]>();

  for (const s of steps) {
    indegree.set(s.id, 0);
    children.set(s.id, []);
  }

  for (const s of steps) {
    for (const dep of s.dependsOn) {
      if (byId.has(dep)) {
        children.get(dep)!.push(s.id);
        indegree.set(s.id, (indegree.get(s.id) ?? 0) + 1);
      }
    }
  }

  const levels: WorkflowStep[][] = [];
  let queue = [...steps].filter((s) => (indegree.get(s.id) ?? 0) === 0);

  while (queue.length > 0) {
    levels.push(queue);
    const next: WorkflowStep[] = [];
    for (const s of queue) {
      for (const childId of children.get(s.id) ?? []) {
        const child = byId.get(childId)!;
        const newDeg = (indegree.get(childId) ?? 1) - 1;
        indegree.set(childId, newDeg);
        if (newDeg === 0) next.push(child);
      }
    }
    queue = next;
  }

  return levels;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function executeWorkflow(
  definition: WorkflowDefinition,
  context: Record<string, unknown>,
  triggeredBy: string,
  triggerEventId?: string,
): Promise<WorkflowInstance> {
  const startedAt = new Date();
  const instanceId = crypto.randomUUID();

  const stepExecutions: Map<string, WorkflowStepExecution> = new Map();
  for (const step of definition.steps) {
    stepExecutions.set(step.id, { stepId: step.id, status: "pending", retryCount: 0 });
  }

  const instance: WorkflowInstance = {
    id: instanceId,
    workflowId: definition.id,
    workflowVersion: definition.version,
    tenantId: definition.tenantId,
    triggeredBy,
    triggerEventId,
    status: "running",
    steps: [...stepExecutions.values()],
    context: { ...context },
    startedAt: startedAt.toISOString(),
  };

  const sharedCtx: Record<string, unknown> = { ...context };

  await db.insert(workflowExecutionsTable).values({
    id: instanceId,
    tenantId: definition.tenantId,
    workflowId: definition.id,
    versionNumber: definition.version,
    status: "running",
    triggerPayload: context,
  });

  const levels = toSortedLevels(definition.steps);
  const completedOrder: { step: WorkflowStep; output: Record<string, unknown> }[] = [];
  const stepRecordIds = new Map<string, string>();
  let finalStatus: WorkflowInstance["status"] = "completed";
  let finalError: { stepId: string; action: string; message: string } | undefined;

  let completedStepCount = 0;

  // Check for existing step index in the execution record (for resume)
  const existingExecution = await db.query.workflowExecutionsTable.findFirst({
    where: eq(workflowExecutionsTable.id, instanceId),
    columns: { triggerPayload: true },
  });
  if (existingExecution?.triggerPayload && typeof existingExecution.triggerPayload === "object") {
    const savedIndex = (existingExecution.triggerPayload as Record<string, unknown>)[CURRENT_STEP_KEY];
    if (typeof savedIndex === "number" && savedIndex > 0) {
      logger.info({ instanceId, savedIndex }, "Resuming from saved step index");
      completedStepCount = savedIndex;
    }
  }

  try {
    for (const level of levels) {
      // Check for pause before executing level
      const pauseCheck = await db.query.workflowExecutionsTable.findFirst({
        where: and(eq(workflowExecutionsTable.id, instanceId), eq(workflowExecutionsTable.tenantId, definition.tenantId)),
        columns: { status: true, triggerPayload: true },
      });
      if (pauseCheck?.status === "paused") {
        logger.info({ instanceId, completedStepCount }, "Execution paused");
        break;
      }

      const results = await Promise.allSettled(
        level.map(async (step) => {
          const exec = stepExecutions.get(step.id)!;
          exec.status = "running";
          exec.startedAt = new Date().toISOString();

          const [stepRecord] = await db.insert(workflowExecutionStepsTable).values({
            tenantId: definition.tenantId,
            executionId: instanceId,
            actionType: step.action,
            actionName: step.label,
            status: "running",
            inputPayload: { ...step.config, context: sharedCtx },
            attemptCount: 1,
          }).returning();
          stepRecordIds.set(step.id, stepRecord!.id);

          if (step.conditions) {
            const conditionResult = evaluateExpression(step.conditions.expression, sharedCtx);
            if (!conditionResult) {
              exec.status = "skipped";
              exec.completedAt = new Date().toISOString();
              logger.info({ stepId: step.id, instanceId }, "Step skipped by condition");
              return;
            }
          }

          const actionReg = getAction(step.action);
          if (!actionReg) {
            exec.status = "failed";
            exec.completedAt = new Date().toISOString();
            exec.error = `Unknown action: ${step.action}`;
            return;
          }

          const actionCtx: ActionContext = {
            instanceId,
            workflowId: definition.id,
            tenantId: definition.tenantId,
            stepId: step.id,
            context: sharedCtx,
          };

          const maxRetries = step.retryConfig?.maxRetries ?? 0;
          const backoffMs = step.retryConfig?.backoffMs ?? 1000;
          let lastError: string | undefined;

          for (let attempt = 0; attempt <= maxRetries; attempt++) {
            if (attempt > 0) {
              const delay = backoffMs * Math.pow(2, attempt - 1);
              logger.info({ stepId: step.id, attempt, delay }, "Retrying step");
              await sleep(delay);
            }

            const result = await actionReg.execute(step.config, actionCtx);
            if (result.success) {
              exec.status = "completed";
              exec.output = result.output;
              exec.retryCount = attempt;
              sharedCtx[`steps.${step.id}.output`] = result.output;
              completedOrder.push({ step, output: result.output ?? {} });
              return;
            }
            lastError = result.error;
          }

          exec.status = "failed";
          exec.error = lastError ?? "Unknown error";
          exec.retryCount = maxRetries;
        }),
      );

      for (const result of results) {
        if (result.status === "rejected") {
          logger.error({ instanceId, error: result.reason }, "Unexpected step rejection");
        }
      }

      let completedInLevel = 0;
      for (const step of level) {
        const exec = stepExecutions.get(step.id)!;
        if (exec.status === "completed") completedInLevel++;
        if (exec.status === "failed") {
          finalStatus = step.onFailure === "skip" ? "running" : step.onFailure === "rollback" ? "rolled_back" : "failed";
          finalError = { stepId: step.id, action: step.action, message: exec.error ?? "Step failed" };

          if (step.onFailure === "rollback") {
            await rollbackCompleted(definition, completedOrder, sharedCtx);
            finalStatus = "rolled_back";
            break;
          }

          if (step.onFailure !== "skip") break;
        }
      }
      completedStepCount += completedInLevel;

      // Save current step index to execution record for pause/resume support
      if (completedInLevel > 0) {
        const currentPayload = pauseCheck?.triggerPayload as Record<string, unknown> ?? {};
        await db
          .update(workflowExecutionsTable)
          .set({ triggerPayload: { ...currentPayload, [CURRENT_STEP_KEY]: completedStepCount } })
          .where(eq(workflowExecutionsTable.id, instanceId));
      }

      if (finalStatus === "failed" || finalStatus === "rolled_back") break;
    }
  } catch (err) {
    finalStatus = "failed";
    finalError = { stepId: "engine", action: "executeWorkflow", message: String(err) };
    logger.error({ err, instanceId }, "Workflow execution engine error");
  }

  if (finalStatus === "running") finalStatus = "completed";

  for (const s of definition.steps) {
    const exec = stepExecutions.get(s.id)!;
    if (exec.status === "pending") exec.status = "skipped";
    if (!exec.completedAt && (exec.status === "completed" || exec.status === "failed" || exec.status === "skipped")) {
      exec.completedAt = new Date().toISOString();
    }
  }

  instance.status = finalStatus;
  instance.steps = [...stepExecutions.values()];
  instance.completedAt = new Date().toISOString();
  instance.error = finalError;

  const completedAt = new Date();
  const durationMs = completedAt.getTime() - startedAt.getTime();

  const updatePayload: Record<string, unknown> = { status: finalStatus, completedAt, durationMs };
  // Store step index in execution record for resume support
  if (finalStatus !== "completed") {
    const existingPayload = existingExecution?.triggerPayload as Record<string, unknown> ?? {};
    updatePayload["triggerPayload"] = { ...existingPayload, [CURRENT_STEP_KEY]: completedStepCount };
  }
  await db
    .update(workflowExecutionsTable)
    .set(updatePayload as typeof workflowExecutionsTable.$inferInsert)
    .where(eq(workflowExecutionsTable.id, instanceId));

  for (const step of definition.steps) {
    const exec = stepExecutions.get(step.id)!;
    const recordId = stepRecordIds.get(step.id);
    if (!recordId) continue;
    await db
      .update(workflowExecutionStepsTable)
      .set({
        status: exec.status,
        outputPayload: exec.output ?? null,
        errorMessage: exec.error ?? null,
        attemptCount: exec.retryCount + 1,
        executedAt: exec.completedAt ? new Date(exec.completedAt) : new Date(),
      })
      .where(eq(workflowExecutionStepsTable.id, recordId));
  }

  return instance;
}

async function rollbackCompleted(
  definition: WorkflowDefinition,
  completedOrder: { step: WorkflowStep; output: Record<string, unknown> }[],
  ctx: Record<string, unknown>,
): Promise<void> {
  for (let i = completedOrder.length - 1; i >= 0; i--) {
    const { step, output } = completedOrder[i]!;
    const actionReg = getAction(step.action);
    if (actionReg?.rollback) {
      try {
        const actionCtx: ActionContext = {
          instanceId: "",
          workflowId: definition.id,
          tenantId: definition.tenantId,
          stepId: step.id,
          context: ctx,
        };
        await actionReg.rollback(step.config, actionCtx, output);
        logger.info({ stepId: step.id }, "Rollback completed for step");
      } catch (err) {
        logger.error({ stepId: step.id, err }, "Rollback failed for step");
      }
    }
  }
}

function evaluateExpression(expression: string, context: Record<string, unknown>): boolean {
  const trimmed = expression.trim();
  const match = trimmed.match(/^\$\{([^}]+)\}\s*(===|!==|>|<|>=|<=)\s*(.+)$/);
  if (!match) {
    const fieldOnly = trimmed.replace(/^\$\{?/, "").replace(/\}?$/, "").trim();
    return Boolean(context[fieldOnly]);
  }

  const fieldPath = match[1]!.trim();
  const operator = match[2]!;
  const rawValue = match[3]!.trim();
  const actual = resolvePath(context, fieldPath);
  const expected = rawValue.startsWith("'") || rawValue.startsWith('"') ? rawValue.slice(1, -1) : /^\d+$/.test(rawValue) ? Number(rawValue) : rawValue === "true" ? true : rawValue === "false" ? false : rawValue;

  switch (operator) {
    case "===": return actual === expected;
    case "!==": return actual !== expected;
    case ">": return typeof actual === "number" && typeof expected === "number" && actual > expected;
    case "<": return typeof actual === "number" && typeof expected === "number" && actual < expected;
    case ">=": return typeof actual === "number" && typeof expected === "number" && actual >= expected;
    case "<=": return typeof actual === "number" && typeof expected === "number" && actual <= expected;
    default: return false;
  }
}

function resolvePath(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (current == null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

export async function pauseInstance(instanceId: string, tenantId: string): Promise<boolean> {
  const [updated] = await db
    .update(workflowExecutionsTable)
    .set({ status: "paused" })
    .where(and(eq(workflowExecutionsTable.id, instanceId), eq(workflowExecutionsTable.tenantId, tenantId)))
    .returning();
  return !!updated;
}

export async function resumeInstance(instanceId: string, tenantId: string): Promise<boolean> {
  const [updated] = await db
    .update(workflowExecutionsTable)
    .set({ status: "running" })
    .where(and(eq(workflowExecutionsTable.id, instanceId), eq(workflowExecutionsTable.tenantId, tenantId), eq(workflowExecutionsTable.status, "paused")))
    .returning();
  return !!updated;
}

export async function cancelInstance(instanceId: string, tenantId: string): Promise<boolean> {
  const [updated] = await db
    .update(workflowExecutionsTable)
    .set({ status: "failed", completedAt: new Date() })
    .where(and(eq(workflowExecutionsTable.id, instanceId), eq(workflowExecutionsTable.tenantId, tenantId)))
    .returning();
  return !!updated;
}

export async function handleApprovalDecision(
  pendingId: string,
  decision: "approved" | "rejected",
  decidedBy: string,
  note?: string,
): Promise<{ success: boolean; instanceId: string }> {
  const resolved = resolvePendingApproval(pendingId, decision, decidedBy, note);
  if (!resolved) return { success: false, instanceId: "" };

  const approval = getPendingApproval(pendingId);
  if (!approval) return { success: false, instanceId: "" };

  if (decision === "approved") {
    await resumeInstance(approval.instanceId, approval.tenantId);
  } else {
    await cancelInstance(approval.instanceId, approval.tenantId);
  }

  return { success: true, instanceId: approval.instanceId };
}
