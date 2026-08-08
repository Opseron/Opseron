import { Router, Request, Response } from "express";
import { eq, and, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { workflowsTable, workflowExecutionsTable, workflowExecutionStepsTable } from "../schema/index.js";
import { triggerRegistry, type WorkflowRegistration } from "../engine/triggerRegistry.js";
import { evaluateConditions, type Condition } from "../engine/conditionEvaluator.js";
import { executeActions, type ActionDefinition } from "../engine/actionExecutors.js";
import { maybePublishWorkflowHealth } from "../kafka/workflowHealth.js";

const router = Router();

/** Legacy format: used by internal registry-based dispatch */
const legacyEventBodySchema = z.object({
  tenantId: z.string().uuid(),
  triggerType: z.enum([
    "record_created",
    "record_updated",
    "sla_breach",
    "status_changed",
    "webhook",
    "ticket_created",
    "form_submitted",
    "lead_score_threshold",
    "campaign_engaged",
    "deal_stage_changed",
    "quote_viewed",
  ]),
  resourceType: z.string().optional(),
  payload: z.record(z.unknown()).optional().default({}),
  /** For webhook triggers: the raw request body string used for HMAC validation */
  rawBody: z.string().optional(),
  /** For webhook triggers: the X-Hub-Signature-256 header value */
  signature: z.string().optional(),
});

/** New format: emitted by platform services via emitWorkflowEvent */
const newEventBodySchema = z.object({
  eventType: z.string(),
  tenantId: z.string().uuid(),
  payload: z.record(z.unknown()).optional().default({}),
});

const eventBodySchema = z.union([newEventBodySchema, legacyEventBodySchema]);

/** Trigger type patterns to match: the raw eventType plus its underscore-normalized form. */
function eventTypePatterns(eventType: string): string[] {
  const normalized = eventType.replace(/\./g, "_");
  return normalized === eventType ? [eventType] : [normalized, eventType];
}

/**
 * Ensure all active workflows for a tenant are registered in the trigger registry.
 * This is a lazy-sync: if a workflow is active but not yet registered (e.g. after
 * a service restart), we register it on first event dispatch.
 */
async function syncActiveWorkflows(tenantId: string): Promise<void> {
  const registered = new Set(triggerRegistry.listRegistered(tenantId));

  const activeWorkflows = await db.query.workflowsTable.findMany({
    where: and(eq(workflowsTable.tenantId, tenantId), eq(workflowsTable.status, "active")),
  });

  for (const wf of activeWorkflows) {
    if (registered.has(wf.id)) continue;
    if (!wf.triggerConfig) continue;

    const registration: WorkflowRegistration = {
      workflowId: wf.id,
      tenantId: wf.tenantId,
      triggerConfig: wf.triggerConfig as WorkflowRegistration["triggerConfig"],
      conditions: (wf.conditions as WorkflowRegistration["conditions"]) ?? [],
      actions: (wf.actions as WorkflowRegistration["actions"]) ?? [],
      versionNumber: wf.activeVersionNumber ?? 1,
    };

    triggerRegistry.register(registration, makeHandler(registration));
  }
}



function makeHandler(registration: WorkflowRegistration) {
  return async (payload: Record<string, unknown>): Promise<void> => {
    const { workflowId, tenantId, conditions, actions, versionNumber } = registration;
    const startedAt = Date.now();

    // Evaluate conditions using the dedicated condition evaluator
    const { passed: conditionsMet } = evaluateConditions(
      (conditions ?? []) as Condition[],
      payload
    );

    const [execution] = await db
      .insert(workflowExecutionsTable)
      .values({
        tenantId,
        workflowId,
        versionNumber,
        status: conditionsMet ? "running" : "conditions_not_met",
        triggerPayload: payload,
      })
      .returning();

    if (!conditionsMet) {
      await db
        .update(workflowExecutionsTable)
        .set({ status: "conditions_not_met", completedAt: new Date(), durationMs: Date.now() - startedAt })
        .where(eq(workflowExecutionsTable.id, execution!.id));
      return;
    }

    // Execute actions using the dedicated action executors
    const actionDefs = (actions ?? []) as ActionDefinition[];
    const results = await executeActions(actionDefs, { ...payload, tenantId });

    const overallStatus: "success" | "failed" = results.some((r) => r.status === "failed")
      ? "failed"
      : "success";

    // Persist step logs
    for (const result of results) {
      await db.insert(workflowExecutionStepsTable).values({
        tenantId,
        executionId: execution!.id,
        actionType: result.actionType,
        actionName: result.actionName,
        status: result.status,
        inputPayload: payload,
        outputPayload: result.outputPayload,
        errorMessage: result.errorMessage ?? null,
        attemptCount: result.attemptCount,
      });
    }

    await db
      .update(workflowExecutionsTable)
      .set({
        status: overallStatus,
        completedAt: new Date(),
        durationMs: Date.now() - startedAt,
      })
      .where(eq(workflowExecutionsTable.id, execution!.id));

    await maybePublishWorkflowHealth(tenantId, workflowId);
  };
}


/**
 * Handle new-format events (eventType field) emitted by platform services.
 * Queries the DB directly for active workflows matching the eventType, then
 * evaluates conditions and executes actions for each match.
 */
async function handleNewFormatEvent(
  tenantId: string,
  eventType: string,
  payload: Record<string, unknown>
): Promise<{ workflowId: string; outcome: "triggered" | "filtered" | "error"; error?: string }[]> {
  const matchingWorkflows = await db.query.workflowsTable.findMany({
    where: and(
      eq(workflowsTable.tenantId, tenantId),
      eq(workflowsTable.status, "active"),
      sql`${workflowsTable.triggerConfig}->>'type' IN (${sql.join(eventTypePatterns(eventType).map(t => sql`${t}`), sql`, `)})`,
    ),
  });

  const results: { workflowId: string; outcome: "triggered" | "filtered" | "error"; error?: string }[] = [];

  for (const wf of matchingWorkflows) {
    if (!wf.triggerConfig) continue;

    const registration: WorkflowRegistration = {
      workflowId: wf.id,
      tenantId: wf.tenantId,
      triggerConfig: wf.triggerConfig as WorkflowRegistration["triggerConfig"],
      conditions: (wf.conditions as WorkflowRegistration["conditions"]) ?? [],
      actions: (wf.actions as WorkflowRegistration["actions"]) ?? [],
      versionNumber: wf.activeVersionNumber ?? 1,
    };

    try {
      await makeHandler(registration)(payload);
      results.push({ workflowId: wf.id, outcome: "triggered" });
    } catch (err) {
      results.push({
        workflowId: wf.id,
        outcome: "error",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return results;
}

/**
 * POST /internal/events
 * Receive a platform event, look up matching active workflows, and execute them.
 * Accepts both legacy format (triggerType) and new format (eventType) from services.
 * For sla_breach events the evaluation must complete within 10 seconds.
 */
router.post("/events", async (req: Request, res: Response) => {
  const parsed = eventBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
    return;
  }

  const data = parsed.data;

  // New format: eventType field from platform services
  if ("eventType" in data) {
    const { eventType, tenantId, payload } = data;
    try {
      const results = await handleNewFormatEvent(tenantId, eventType, payload);
      const triggered = results.filter((r) => r.outcome === "triggered").length;
      const filtered = results.filter((r) => r.outcome === "filtered").length;
      const errors = results.filter((r) => r.outcome === "error");

      res.json({
        workflowsEvaluated: results.length,
        triggered,
        filtered,
        errors: errors.map((e) => ({ workflowId: e.workflowId, error: e.error })),
      });
    } catch (e) {
      console.error("[internal/events]", e);
      res.status(500).json({ error: "Internal server error", message: e instanceof Error ? e.message : String(e) });
    }
    return;
  }

  // Legacy format: triggerType field
  const { tenantId, triggerType, resourceType, payload, rawBody, signature } = data;

  // For webhook triggers, validate HMAC signature before processing
  if (triggerType === "webhook") {
    if (!rawBody || !signature) {
      res.status(401).json({ error: "Webhook trigger requires rawBody and signature fields" });
      return;
    }
    // We'll validate per-workflow below; here we just ensure fields are present
  }

  try {
    // Lazy-sync active workflows into the registry (handles restarts)
    await syncActiveWorkflows(tenantId);

    // For webhook triggers: validate signature against each registered webhook workflow's secret
    if (triggerType === "webhook" && rawBody && signature) {
      const activeWorkflows = await db.query.workflowsTable.findMany({
        where: and(eq(workflowsTable.tenantId, tenantId), eq(workflowsTable.status, "active")),
      });

      const webhookWorkflows = activeWorkflows.filter(
        (wf) => wf.triggerConfig && (wf.triggerConfig as { type: string }).type === "webhook"
      );

      const anyValid = webhookWorkflows.some((wf) => {
        const secret = (wf.triggerConfig as { webhookSecret?: string }).webhookSecret;
        if (!secret) return false;
        return triggerRegistry.validateWebhookSignature(secret, rawBody, signature);
      });

      if (!anyValid) {
        res.status(401).json({ error: "Invalid webhook signature" });
        return;
      }
    }

    // Apply 10-second timeout for sla_breach events
    const dispatchPromise = triggerRegistry.dispatchEvent(tenantId, triggerType, resourceType, payload);

    let results: Awaited<typeof dispatchPromise>;
    if (triggerType === "sla_breach") {
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("sla_breach evaluation timed out after 10s")), 10_000)
      );
      results = await Promise.race([dispatchPromise, timeout]);
    } else {
      results = await dispatchPromise;
    }

    const triggered = results.filter((r) => r.outcome === "triggered").length;
    const filtered = results.filter((r) => r.outcome === "filtered").length;
    const errors = results.filter((r) => r.outcome === "error");

    res.json({
      workflowsEvaluated: results.length,
      triggered,
      filtered,
      errors: errors.map((e) => ({ workflowId: e.workflowId, error: e.error })),
    });
  } catch (e) {
    console.error("[internal/events]", e);
    res.status(500).json({ error: "Internal server error", message: e instanceof Error ? e.message : String(e) });
  }
});

export default router;
