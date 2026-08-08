import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import {
  configFormsTable,
  configFieldGroupsTable,
  configFieldGroupMembersTable,
} from "../schema/index.js";

// Mounted at /forms/:formId/field-groups via mergeParams
export const fieldGroupsRouter = Router({ mergeParams: true });

// GET /forms/:formId/field-groups
fieldGroupsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const { formId } = req.params as { formId: string };

  // Verify form exists and belongs to tenant
  const [form] = await db
    .select({ id: configFormsTable.id })
    .from(configFormsTable)
    .where(and(eq(configFormsTable.id, formId), eq(configFormsTable.tenantId, tenantId)));

  if (!form) return res.status(404).json({ error: "Form not found" });

  const groups = await db
    .select()
    .from(configFieldGroupsTable)
    .where(
      and(
        eq(configFieldGroupsTable.formId, formId),
        eq(configFieldGroupsTable.tenantId, tenantId),
      ),
    );

  return res.json(groups);
});

// POST /forms/:formId/field-groups
fieldGroupsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const { formId } = req.params as { formId: string };

  const createSchema = z.object({
    name: z.string().min(1),
    sortOrder: z.number().int().optional().default(0),
    members: z
      .array(
        z.object({
          customFieldId: z.string().uuid(),
          sortOrder: z.number().int().optional().default(0),
        }),
      )
      .optional()
      .default([]),
  });

  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  // Verify form exists
  const [form] = await db
    .select({ id: configFormsTable.id })
    .from(configFormsTable)
    .where(and(eq(configFormsTable.id, formId), eq(configFormsTable.tenantId, tenantId)));

  if (!form) return res.status(404).json({ error: "Form not found" });

  const [group] = await db
    .insert(configFieldGroupsTable)
    .values({
      tenantId,
      formId,
      name: parsed.data.name,
      sortOrder: parsed.data.sortOrder,
    })
    .returning();

  // Insert members if provided
  let members: typeof configFieldGroupMembersTable.$inferSelect[] = [];
  if (parsed.data.members.length > 0) {
    members = await db
      .insert(configFieldGroupMembersTable)
      .values(
        parsed.data.members.map((m) => ({
          tenantId,
          fieldGroupId: group!.id,
          customFieldId: m.customFieldId,
          sortOrder: m.sortOrder,
        })),
      )
      .returning();
  }

  return res.status(201).json({ ...group, members });
});

// PUT /forms/:formId/field-groups/:groupId
fieldGroupsRouter.put("/:groupId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const { formId, groupId } = req.params as { formId: string; groupId: string };

  const updateSchema = z.object({
    name: z.string().min(1).optional(),
    sortOrder: z.number().int().optional(),
    members: z
      .array(
        z.object({
          customFieldId: z.string().uuid(),
          sortOrder: z.number().int().optional().default(0),
        }),
      )
      .optional(),
  });

  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  // Verify group belongs to this form and tenant
  const [existing] = await db
    .select()
    .from(configFieldGroupsTable)
    .where(
      and(
        eq(configFieldGroupsTable.id, groupId),
        eq(configFieldGroupsTable.formId, formId),
        eq(configFieldGroupsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return res.status(404).json({ error: "Field group not found" });

  const updateData: Partial<typeof configFieldGroupsTable.$inferInsert> = {};
  if (parsed.data.name !== undefined) updateData.name = parsed.data.name;
  if (parsed.data.sortOrder !== undefined) updateData.sortOrder = parsed.data.sortOrder;

  const [updated] =
    Object.keys(updateData).length > 0
      ? await db
          .update(configFieldGroupsTable)
          .set(updateData)
          .where(eq(configFieldGroupsTable.id, groupId))
          .returning()
      : [existing];

  // Replace members if provided
  let members;
  if (parsed.data.members !== undefined) {
    await db
      .delete(configFieldGroupMembersTable)
      .where(eq(configFieldGroupMembersTable.fieldGroupId, groupId));

    members =
      parsed.data.members.length > 0
        ? await db
            .insert(configFieldGroupMembersTable)
            .values(
              parsed.data.members.map((m) => ({
                tenantId,
                fieldGroupId: groupId,
                customFieldId: m.customFieldId,
                sortOrder: m.sortOrder,
              })),
            )
            .returning()
        : [];
  } else {
    members = await db
      .select()
      .from(configFieldGroupMembersTable)
      .where(eq(configFieldGroupMembersTable.fieldGroupId, groupId));
  }

  return res.json({ ...updated, members });
});

// DELETE /forms/:formId/field-groups/:groupId
fieldGroupsRouter.delete("/:groupId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const { formId, groupId } = req.params as { formId: string; groupId: string };

  // Verify group belongs to this form and tenant
  const [existing] = await db
    .select({ id: configFieldGroupsTable.id })
    .from(configFieldGroupsTable)
    .where(
      and(
        eq(configFieldGroupsTable.id, groupId),
        eq(configFieldGroupsTable.formId, formId),
        eq(configFieldGroupsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return res.status(404).json({ error: "Field group not found" });

  // Delete members first (FK constraint)
  await db
    .delete(configFieldGroupMembersTable)
    .where(eq(configFieldGroupMembersTable.fieldGroupId, groupId));

  await db
    .delete(configFieldGroupsTable)
    .where(eq(configFieldGroupsTable.id, groupId));

  return res.status(204).send();
});
