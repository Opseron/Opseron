import { Router } from "express";
import { z } from "zod";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "../db.js";
import {
  configFormsTable,
  configFieldGroupsTable,
  configFieldGroupMembersTable,
  configCustomFieldsTable,
} from "../schema/index.js";

export const formsRouter = Router();

const fieldRefSchema = z.object({
  fieldId: z.string().uuid().optional(),          // custom field id
  fieldName: z.string().optional(),               // standard platform field name
  label: z.string().optional(),
  isRequired: z.boolean().optional().default(false),
  sortOrder: z.number().int().optional().default(0),
});

const fieldGroupSchema = z.object({
  groupName: z.string().min(1),
  sortOrder: z.number().int().optional().default(0),
  fields: z.array(fieldRefSchema).min(1),
});

const createFormSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  entityType: z.string().optional(),
  fieldGroups: z.array(fieldGroupSchema).optional().default([]),
});

// GET /forms
formsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const conditions = [eq(configFormsTable.tenantId, tenantId)];
  if (req.query["entityType"]) {
    conditions.push(eq(configFormsTable.entityType, req.query["entityType"] as string));
  }

  const forms = await db
    .select()
    .from(configFormsTable)
    .where(and(...conditions));

  return res.json(forms);
});

// POST /forms
formsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = createFormSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const [form] = await db
    .insert(configFormsTable)
    .values({
      tenantId,
      name: parsed.data.name,
      description: parsed.data.description,
      entityType: parsed.data.entityType,
      fieldGroups: parsed.data.fieldGroups,
    })
    .returning();

  return res.status(201).json(form);
});

// GET /forms/:id — return form with field groups and members
formsRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [form] = await db
    .select()
    .from(configFormsTable)
    .where(
      and(
        eq(configFormsTable.id, req.params.id!),
        eq(configFormsTable.tenantId, tenantId),
      ),
    );

  if (!form) return res.status(404).json({ error: "Form not found" });

  // Fetch field groups for this form
  const groups = await db
    .select()
    .from(configFieldGroupsTable)
    .where(
      and(
        eq(configFieldGroupsTable.formId, form.id),
        eq(configFieldGroupsTable.tenantId, tenantId),
      ),
    );

  // Fetch members for all groups
  const groupIds = groups.map((g) => g.id);
  const members =
    groupIds.length > 0
      ? await db
          .select()
          .from(configFieldGroupMembersTable)
          .where(
            and(
              eq(configFieldGroupMembersTable.tenantId, tenantId),
              inArray(configFieldGroupMembersTable.fieldGroupId, groupIds),
            ),
          )
      : [];

  const groupsWithMembers = groups.map((g) => ({
    ...g,
    members: members
      .filter((m) => m.fieldGroupId === g.id)
      .sort((a, b) => a.sortOrder - b.sortOrder),
  }));

  return res.json({ ...form, fieldGroups: groupsWithMembers });
});

// PUT /forms/:id — update form; validate all referenced custom field IDs exist
formsRouter.put("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const putSchema = z.object({
    name: z.string().min(1).optional(),
    description: z.string().optional(),
    entityType: z.string().optional(),
    fieldGroups: z.array(fieldGroupSchema).optional(),
    isActive: z.boolean().optional(),
  });

  const parsed = putSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  // Validate all referenced custom field IDs exist
  if (parsed.data.fieldGroups) {
    const referencedFieldIds = parsed.data.fieldGroups
      .flatMap((g) => g.fields)
      .map((f) => f.fieldId)
      .filter((id): id is string => !!id);

    if (referencedFieldIds.length > 0) {
      const existingFields = await db
        .select({ id: configCustomFieldsTable.id })
        .from(configCustomFieldsTable)
        .where(
          and(
            eq(configCustomFieldsTable.tenantId, tenantId),
            inArray(configCustomFieldsTable.id, referencedFieldIds),
          ),
        );

      const existingIds = new Set(existingFields.map((f) => f.id));
      for (const fieldId of referencedFieldIds) {
        if (!existingIds.has(fieldId)) {
          return res.status(422).json({ error: "FIELD_NOT_FOUND", fieldId });
        }
      }
    }
  }

  const [updated] = await db
    .update(configFormsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(configFormsTable.id, req.params.id!),
        eq(configFormsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return res.status(404).json({ error: "Form not found" });
  return res.json(updated);
});

// POST /forms/:id/publish — set form status to "published"
formsRouter.post("/:id/publish", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [updated] = await db
    .update(configFormsTable)
    .set({ status: "published", updatedAt: new Date() })
    .where(
      and(
        eq(configFormsTable.id, req.params.id!),
        eq(configFormsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return res.status(404).json({ error: "Form not found" });
  return res.json(updated);
});

// PATCH /forms/:id
formsRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const patchSchema = z.object({
    name: z.string().min(1).optional(),
    description: z.string().optional(),
    entityType: z.string().optional(),
    fieldGroups: z.array(fieldGroupSchema).optional(),
    isActive: z.boolean().optional(),
  });

  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const [updated] = await db
    .update(configFormsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(configFormsTable.id, req.params.id!),
        eq(configFormsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return res.status(404).json({ error: "Form not found" });
  return res.json(updated);
});

// DELETE /forms/:id
formsRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [deleted] = await db
    .delete(configFormsTable)
    .where(
      and(
        eq(configFormsTable.id, req.params.id!),
        eq(configFormsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!deleted) return res.status(404).json({ error: "Form not found" });
  return res.status(204).send();
});
