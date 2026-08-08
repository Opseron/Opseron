import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { crmPlaybooksTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const playbooksRouter = Router();

const stepSchema = z.object({
  sequence: z.number().int().min(1),
  activityType: z.enum(["call", "email", "meeting", "task", "note"]),
  subject: z.string().min(1),
  description: z.string().optional(),
  dueDaysFromTrigger: z.number().int().min(0),
  assignToRole: z.string().optional(),
});

const createPlaybookSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  linkedStage: z.string().min(1),
  isActive: z.boolean().optional().default(true),
  steps: z.array(stepSchema).optional().default([]),
});

const patchPlaybookSchema = createPlaybookSchema.partial();

// GET /playbooks
playbooksRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { linkedStage } = req.query;

  const conditions = [
    eq(crmPlaybooksTable.tenantId, tenantId),
    ...(linkedStage ? [eq(crmPlaybooksTable.linkedStage, linkedStage as string)] : []),
  ];

  const playbooks = await db
    .select()
    .from(crmPlaybooksTable)
    .where(and(...conditions));

  return res.json(playbooks);
});

// GET /playbooks/:id
playbooksRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [playbook] = await db
    .select()
    .from(crmPlaybooksTable)
    .where(
      and(
        eq(crmPlaybooksTable.id, req.params.id as string),
        eq(crmPlaybooksTable.tenantId, tenantId),
      ),
    );

  if (!playbook) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(playbook);
});

// POST /playbooks
playbooksRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createPlaybookSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [playbook] = await db
    .insert(crmPlaybooksTable)
    .values({
      tenantId,
      name: parsed.data.name,
      description: parsed.data.description,
      linkedStage: parsed.data.linkedStage,
      isActive: parsed.data.isActive,
      steps: parsed.data.steps,
    })
    .returning();

  return res.status(201).json(playbook);
});

// PATCH /playbooks/:id
playbooksRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = patchPlaybookSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const setData: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.name !== undefined) setData["name"] = parsed.data.name;
  if (parsed.data.description !== undefined) setData["description"] = parsed.data.description;
  if (parsed.data.linkedStage !== undefined) setData["linkedStage"] = parsed.data.linkedStage;
  if (parsed.data.isActive !== undefined) setData["isActive"] = parsed.data.isActive;
  if (parsed.data.steps !== undefined) setData["steps"] = parsed.data.steps;

  const [updated] = await db
    .update(crmPlaybooksTable)
    .set(setData)
    .where(
      and(
        eq(crmPlaybooksTable.id, req.params.id as string),
        eq(crmPlaybooksTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(updated);
});

// DELETE /playbooks/:id
playbooksRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [deleted] = await db
    .delete(crmPlaybooksTable)
    .where(
      and(
        eq(crmPlaybooksTable.id, req.params.id as string),
        eq(crmPlaybooksTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json({ success: true });
});
