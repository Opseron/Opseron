import { Router } from "express";
import { z } from "zod";
import { eq, and, lt, isNull } from "drizzle-orm";
import { db } from "../../db.js";
import { crmActivitiesTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const activitiesRouter = Router();

const tid = (req: { headers: Record<string, unknown> }): string => String(req.headers["x-tenant-id"] ?? "");
const uid = (req: { headers: Record<string, unknown> }): string => String(req.headers["x-user-id"] ?? "");

const createActivitySchema = z.object({
  entityType: z.enum(["account", "contact", "opportunity"]),
  entityId: z.string().uuid(),
  activityType: z.enum(["call", "email", "meeting", "task", "note"]),
  subject: z.string().min(1),
  description: z.string().optional(),
  dueDate: z.string().datetime().optional(),
  assignedToUserId: z.string().uuid(),
  outcome: z.string().optional(),
  status: z.enum(["planned", "done", "cancelled"]).optional().default("planned"),
});

const patchActivitySchema = createActivitySchema.partial();

// GET /activities/recent — must be BEFORE /:id to avoid "recent" being treated as a UUID
activitiesRouter.get("/recent", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "10"), 10), 50);
  const { desc } = await import("drizzle-orm");
  const activities = await db
    .select()
    .from(crmActivitiesTable)
    .where(eq(crmActivitiesTable.tenantId, tenantId))
    .orderBy(desc(crmActivitiesTable.createdAt))
    .limit(limit);
  return res.json(activities);
});

// GET /activities
activitiesRouter.get("/", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

    const { entityType, entityId, status, assignedToUserId } = req.query;
    const limit = req.query["limit"] ? Math.min(parseInt(String(req.query["limit"]), 10), 200) : 100;

    const { desc } = await import("drizzle-orm");

    const conditions = [
      eq(crmActivitiesTable.tenantId, tenantId),
      ...(entityType ? [eq(crmActivitiesTable.entityType, entityType as string)] : []),
      ...(entityId ? [eq(crmActivitiesTable.entityId, entityId as string)] : []),
      ...(status ? [eq(crmActivitiesTable.status, status as string)] : []),
      ...(assignedToUserId ? [eq(crmActivitiesTable.assignedToUserId, assignedToUserId as string)] : []),
    ];

    const activities = await db
      .select()
      .from(crmActivitiesTable)
      .where(and(...conditions))
      .orderBy(desc(crmActivitiesTable.createdAt))
      .limit(limit);

    return res.json(activities);
  } catch (e) {
    console.error("[crm-service] GET /activities error:", e);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /activities/overdue — activities past dueDate with no outcome (not completed/cancelled)
activitiesRouter.get("/overdue", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { assignee_id } = req.query;

  const conditions = [
    eq(crmActivitiesTable.tenantId, tenantId),
    lt(crmActivitiesTable.dueDate, new Date()),
    isNull(crmActivitiesTable.outcome),
  ];

  if (assignee_id) {
    conditions.push(eq(crmActivitiesTable.assignedToUserId, assignee_id as string));
  }

  const activities = await db
    .select()
    .from(crmActivitiesTable)
    .where(and(...conditions));

  return res.json(activities);
});

// GET /activities/:id
activitiesRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [activity] = await db
    .select()
    .from(crmActivitiesTable)
    .where(
      and(
        eq(crmActivitiesTable.id, req.params.id as string),
        eq(crmActivitiesTable.tenantId, tenantId),
      ),
    );

  if (!activity) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(activity);
});

// POST /activities
activitiesRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createActivitySchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { dueDate, status, ...rest } = parsed.data;
  const resolvedStatus = status ?? "planned";

  const [activity] = await db
    .insert(crmActivitiesTable)
    .values({
      ...rest,
      tenantId,
      status: resolvedStatus,
      dueDate: dueDate ? new Date(dueDate) : undefined,
      completedAt: resolvedStatus === "done" ? new Date() : undefined,
    })
    .returning();

  void emitAuditEvent(tid(req), uid(req), "CREATE", "crm_activity", activity.id, "sales-svc", "success", { entityType: activity.entityType, entityId: activity.entityId, activityType: activity.activityType, subject: activity.subject });
  return res.status(201).json(activity);
});

// PATCH /activities/:id
activitiesRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = patchActivitySchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { dueDate, status, ...rest } = parsed.data;

  // Fetch existing record to check completedAt
  const [existing] = await db
    .select()
    .from(crmActivitiesTable)
    .where(
      and(
        eq(crmActivitiesTable.id, req.params.id as string),
        eq(crmActivitiesTable.tenantId, tenantId),
      ),
    );

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const setValues: Record<string, unknown> = {
    ...rest,
    updatedAt: new Date(),
  };

  if (dueDate !== undefined) {
    setValues["dueDate"] = new Date(dueDate);
  }

  if (status !== undefined) {
    setValues["status"] = status;
    if (status === "done" && !existing.completedAt) {
      setValues["completedAt"] = new Date();
    }
  }

  const [updated] = await db
    .update(crmActivitiesTable)
    .set(setValues)
    .where(
      and(
        eq(crmActivitiesTable.id, req.params.id as string),
        eq(crmActivitiesTable.tenantId, tenantId),
      ),
    )
    .returning();

  void emitAuditEvent(tid(req), uid(req), "UPDATE", "crm_activity", updated.id, "sales-svc", "success", { entityType: updated.entityType, activityType: updated.activityType, subject: updated.subject, status: updated.status });
  return res.json(updated);
});

// PATCH /activities/:id/outcome — update outcome and outcome_notes
const outcomeSchema = z.object({
  outcome: z.enum(["reached", "voicemail", "no_answer", "completed", "cancelled"]),
  notes: z.string().optional(),
});

activitiesRouter.patch("/:id/outcome", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = outcomeSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [existing] = await db
    .select()
    .from(crmActivitiesTable)
    .where(
      and(
        eq(crmActivitiesTable.id, req.params.id as string),
        eq(crmActivitiesTable.tenantId, tenantId),
      ),
    );

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const [updated] = await db
    .update(crmActivitiesTable)
    .set({
      outcome: parsed.data.outcome,
      outcomeNotes: parsed.data.notes ?? null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(crmActivitiesTable.id, req.params.id as string),
        eq(crmActivitiesTable.tenantId, tenantId),
      ),
    )
    .returning();

  void emitAuditEvent(tid(req), uid(req), "UPDATE", "crm_activity", updated.id, "sales-svc", "success", { entityType: updated.entityType, activityType: updated.activityType, subject: updated.subject, outcome: updated.outcome });
  return res.json(updated);
});

// DELETE /activities/:id
activitiesRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [deleted] = await db
    .delete(crmActivitiesTable)
    .where(
      and(
        eq(crmActivitiesTable.id, req.params.id as string),
        eq(crmActivitiesTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  void emitAuditEvent(tid(req), uid(req), "DELETE", "crm_activity", deleted.id, "sales-svc", "success", { entityType: deleted.entityType, activityType: deleted.activityType, subject: deleted.subject });
  return res.status(204).send();
});
