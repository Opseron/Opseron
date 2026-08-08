import { Router } from "express";
import { z } from "zod";
import { eq, and, count, desc } from "drizzle-orm";
import { db } from "../../db.js";
import {
  marketingAutomationSequencesTable,
  marketingAutomationRunsTable,
} from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const automationRouter = Router();

// GET /automation — list sequences (dashboard / marketing UI)
automationRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "200"), 10), 500);
    const sequences = await db
      .select()
      .from(marketingAutomationSequencesTable)
      .where(eq(marketingAutomationSequencesTable.tenantId, tenantId))
      .orderBy(desc(marketingAutomationSequencesTable.updatedAt))
      .limit(limit);
    return res.json(sequences);
  } catch (err) {
    console.error("[marketing-service] GET /automation list error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /automation/:id/analytics
// Returns enrolled, active, completed, exited, conversionRate, stepFunnel
automationRouter.get("/:id/analytics", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [sequence] = await db
      .select()
      .from(marketingAutomationSequencesTable)
      .where(
        and(
          eq(marketingAutomationSequencesTable.id, req.params.id as string),
          eq(marketingAutomationSequencesTable.tenantId, tenantId),
        ),
      );

    if (!sequence) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    // Aggregate run statuses
    const statusCounts = await db
      .select({
        status: marketingAutomationRunsTable.status,
        total: count(),
      })
      .from(marketingAutomationRunsTable)
      .where(
        and(
          eq(marketingAutomationRunsTable.sequenceId, req.params.id as string),
          eq(marketingAutomationRunsTable.tenantId, tenantId),
        ),
      )
      .groupBy(marketingAutomationRunsTable.status);

    const counts: Record<string, number> = {};
    for (const row of statusCounts) {
      counts[row.status] = Number(row.total);
    }

    const enrolled = Object.values(counts).reduce((a, b) => a + b, 0);
    const active = counts["running"] ?? 0;
    const completed = counts["completed"] ?? 0;
    const exited = (counts["failed"] ?? 0) + (counts["cancelled"] ?? 0);
    const conversionRate =
      enrolled > 0 ? parseFloat(((completed / enrolled) * 100).toFixed(2)) : 0;

    // Build step funnel from runs — count how many reached each step index
    const stepRows = await db
      .select({
        currentStep: marketingAutomationRunsTable.currentStep,
        total: count(),
      })
      .from(marketingAutomationRunsTable)
      .where(
        and(
          eq(marketingAutomationRunsTable.sequenceId, req.params.id as string),
          eq(marketingAutomationRunsTable.tenantId, tenantId),
        ),
      )
      .groupBy(marketingAutomationRunsTable.currentStep);

    const steps = (sequence.steps ?? []) as unknown[];
    const stepFunnel = steps.map((step, idx) => {
      const row = stepRows.find((r) => r.currentStep === idx);
      const stepObj = step as Record<string, unknown>;
      return {
        step: (stepObj["name"] as string | undefined) ?? `Step ${idx + 1}`,
        count: row ? Number(row.total) : 0,
      };
    });

    return res.json({
      enrolled,
      active,
      completed,
      exited,
      conversionRate,
      stepFunnel,
    });
  } catch (err) {
    console.error("[marketing-service] GET /automation/:id/analytics error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /automation/:id/pause
// Sets isActive=false without removing enrolled contacts/runs
automationRouter.post("/:id/pause", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [sequence] = await db
      .select()
      .from(marketingAutomationSequencesTable)
      .where(
        and(
          eq(marketingAutomationSequencesTable.id, req.params.id as string),
          eq(marketingAutomationSequencesTable.tenantId, tenantId),
        ),
      );

    if (!sequence) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    if (!sequence.isActive) {
      return errorResponse(res, 400, "ALREADY_PAUSED", "Automation is already paused");
    }

    const [updated] = await db
      .update(marketingAutomationSequencesTable)
      .set({ isActive: false, updatedAt: new Date() })
      .where(
        and(
          eq(marketingAutomationSequencesTable.id, req.params.id as string),
          eq(marketingAutomationSequencesTable.tenantId, tenantId),
        ),
      )
      .returning();

    return res.json(updated);
  } catch (err) {
    console.error("[marketing-service] POST /automation/:id/pause error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /automation/:id/resume
// Sets isActive=true
automationRouter.post("/:id/resume", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [sequence] = await db
      .select()
      .from(marketingAutomationSequencesTable)
      .where(
        and(
          eq(marketingAutomationSequencesTable.id, req.params.id as string),
          eq(marketingAutomationSequencesTable.tenantId, tenantId),
        ),
      );

    if (!sequence) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    if (sequence.isActive) {
      return errorResponse(res, 400, "ALREADY_ACTIVE", "Automation is already active");
    }

    const [updated] = await db
      .update(marketingAutomationSequencesTable)
      .set({ isActive: true, updatedAt: new Date() })
      .where(
        and(
          eq(marketingAutomationSequencesTable.id, req.params.id as string),
          eq(marketingAutomationSequencesTable.tenantId, tenantId),
        ),
      )
      .returning();

    return res.json(updated);
  } catch (err) {
    console.error("[marketing-service] POST /automation/:id/resume error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

const enrollSchema = z.object({
  entityType: z.enum(["contact", "lead"]),
  entityId: z.string().uuid(),
});

// POST /automation/:id/enroll
// Manually enroll a contact or lead into the automation
automationRouter.post("/:id/enroll", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = enrollSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  try {
    const [sequence] = await db
      .select()
      .from(marketingAutomationSequencesTable)
      .where(
        and(
          eq(marketingAutomationSequencesTable.id, req.params.id as string),
          eq(marketingAutomationSequencesTable.tenantId, tenantId),
        ),
      );

    if (!sequence) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const [run] = await db
      .insert(marketingAutomationRunsTable)
      .values({
        tenantId,
        sequenceId: req.params.id as string,
        contactId: parsed.data.entityId,
        currentStep: 0,
        status: "running",
        startedAt: new Date(),
      })
      .returning();

    return res.status(201).json(run);
  } catch (err) {
    console.error("[marketing-service] POST /automation/:id/enroll error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});
