import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import {
  complianceChecklistsTable,
  complianceChecklistItemsTable,
  complianceAuditLogTable,
} from "../schema/index.js";

export const checklistsRouter = Router();

const createChecklistSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
});

const createChecklistItemSchema = z.object({
  title: z.string().min(1),
  dueDate: z.string().datetime().optional(),
  assignedOwnerId: z.string().uuid().optional(),
});

const patchChecklistItemSchema = z.object({
  title: z.string().min(1).optional(),
  dueDate: z.string().datetime().optional().nullable(),
  assignedOwnerId: z.string().uuid().optional().nullable(),
  isCompleted: z.boolean().optional(),
});

// GET /checklists
checklistsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const records = await db
    .select()
    .from(complianceChecklistsTable)
    .where(eq(complianceChecklistsTable.tenantId, tenantId));

  return res.json(records);
});

// POST /checklists
checklistsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = createChecklistSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const [record] = await db
    .insert(complianceChecklistsTable)
    .values({ tenantId, ...parsed.data })
    .returning();

  return res.status(201).json(record);
});

// GET /checklists/:id (with items)
checklistsRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [checklist] = await db
    .select()
    .from(complianceChecklistsTable)
    .where(
      and(
        eq(complianceChecklistsTable.id, req.params.id!),
        eq(complianceChecklistsTable.tenantId, tenantId),
      ),
    );

  if (!checklist) return res.status(404).json({ error: "Checklist not found" });

  const items = await db
    .select()
    .from(complianceChecklistItemsTable)
    .where(
      and(
        eq(complianceChecklistItemsTable.checklistId, req.params.id!),
        eq(complianceChecklistItemsTable.tenantId, tenantId),
      ),
    );

  return res.json({ ...checklist, items });
});

// POST /checklists/:id/items
checklistsRouter.post("/:id/items", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  // Verify checklist exists and belongs to tenant
  const [checklist] = await db
    .select()
    .from(complianceChecklistsTable)
    .where(
      and(
        eq(complianceChecklistsTable.id, req.params.id!),
        eq(complianceChecklistsTable.tenantId, tenantId),
      ),
    );

  if (!checklist) return res.status(404).json({ error: "Checklist not found" });

  const parsed = createChecklistItemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const [item] = await db
    .insert(complianceChecklistItemsTable)
    .values({
      tenantId,
      checklistId: req.params.id!,
      title: parsed.data.title,
      dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : undefined,
      assignedOwnerId: parsed.data.assignedOwnerId,
    })
    .returning();

  return res.status(201).json(item);
});

// PATCH /checklists/:id/items/:itemId
checklistsRouter.patch("/:id/items/:itemId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = patchChecklistItemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const updates: Record<string, unknown> = { updatedAt: new Date() };

  if (parsed.data.title !== undefined) updates["title"] = parsed.data.title;
  if (parsed.data.dueDate !== undefined) {
    updates["dueDate"] = parsed.data.dueDate ? new Date(parsed.data.dueDate) : null;
  }
  if (parsed.data.assignedOwnerId !== undefined) {
    updates["assignedOwnerId"] = parsed.data.assignedOwnerId;
  }
  if (parsed.data.isCompleted !== undefined) {
    updates["isCompleted"] = parsed.data.isCompleted;
    if (parsed.data.isCompleted) {
      updates["completedAt"] = new Date();
    }
  }

  const [updated] = await db
    .update(complianceChecklistItemsTable)
    .set(updates)
    .where(
      and(
        eq(complianceChecklistItemsTable.id, req.params.itemId!),
        eq(complianceChecklistItemsTable.checklistId, req.params.id!),
        eq(complianceChecklistItemsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return res.status(404).json({ error: "Checklist item not found" });
  return res.json(updated);
});

// DELETE /checklists/:id
checklistsRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [existing] = await db
    .select()
    .from(complianceChecklistsTable)
    .where(
      and(
        eq(complianceChecklistsTable.id, req.params.id!),
        eq(complianceChecklistsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return res.status(404).json({ error: "Checklist not found" });

  const actorId = (req.headers["x-user-id"] as string) || "unknown";

  await db.delete(complianceChecklistItemsTable).where(
    and(
      eq(complianceChecklistItemsTable.checklistId, req.params.id!),
      eq(complianceChecklistItemsTable.tenantId, tenantId),
    ),
  );

  await db.delete(complianceChecklistsTable).where(
    and(
      eq(complianceChecklistsTable.id, req.params.id!),
      eq(complianceChecklistsTable.tenantId, tenantId),
    ),
  );

  await db.insert(complianceAuditLogTable).values({
    tenantId,
    actionType: "checklist_deleted",
    actorId,
    targetResourceId: existing.id,
    targetResourceType: "checklist",
    outcome: "success",
  });

  return res.status(204).send();
});
