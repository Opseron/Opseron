/**
 * POST /internal/custom-fields/seed
 * DELETE /internal/custom-fields/seed?packId=
 *
 * Internal endpoint used by launcher-service during business pack application.
 * Seeds custom fields (and optional field groups) for a tenant from a business pack definition.
 * Idempotent: skips fields that already exist for the same tenantId + entityType + fieldName.
 *
 * Requirement 1.6 / R1
 */
import { Router, Request, Response } from "express";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { pool } from "../db.js";
import {
  configCustomFieldsTable,
  configFormsTable,
  configFieldGroupsTable,
  configFieldGroupMembersTable,
} from "../schema/index.js";

const router = Router();

const tid = (req: Request): string => String(req.headers["x-tenant-id"] ?? "");

/** Schema for a single field definition from a business pack */
const fieldSchema = z.object({
  entityType: z.string().min(1),
  fieldName: z.string().min(1).regex(/^[a-z_][a-z0-9_]*$/, "fieldName must be snake_case"),
  label: z.string().min(1),
  dataType: z.enum(["text", "number", "date", "boolean", "select", "multi_select"]),
  isRequired: z.boolean().optional().default(false),
  defaultValue: z.unknown().optional(),
  fieldGroupName: z.string().optional(),
  options: z.array(z.string()).optional().default([]),
  sortOrder: z.number().int().optional().default(0),
});

const seedBodySchema = z.object({
  tenantId: z.string().min(1),
  packId: z.string().min(1).optional(),
  fields: z.array(fieldSchema),
});

/**
 * POST /internal/custom-fields/seed
 *
 * Accepts { tenantId, packId?, fields[] } and inserts custom fields for the tenant.
 * Idempotent: fields with the same tenantId + entityType + fieldName are skipped.
 * Creates field groups when fieldGroupName is specified (also idempotent).
 * All inserts are wrapped in a single database transaction.
 *
 * Returns { created, skipped, fieldIds }
 */
router.post("/custom-fields/seed", async (req: Request, res: Response) => {
  const parsed = seedBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
    return;
  }

  const { tenantId, fields } = parsed.data;

  // Validate that x-tenant-id header matches body tenantId when header is present
  const headerTenantId = tid(req);
  if (headerTenantId && headerTenantId !== tenantId) {
    res.status(400).json({ error: "tenantId in body does not match x-tenant-id header" });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Fetch existing fields for this tenant to enable idempotency check
    const existingFields = await db
      .select({
        id: configCustomFieldsTable.id,
        entityType: configCustomFieldsTable.entityType,
        fieldName: configCustomFieldsTable.fieldName,
      })
      .from(configCustomFieldsTable)
      .where(eq(configCustomFieldsTable.tenantId, tenantId));

    const existingFieldKeys = new Set(
      existingFields.map((f) => `${f.entityType}::${f.fieldName}`),
    );

    // Cache for field groups: "entityType::groupName" -> groupId
    // We use a synthetic form per entityType to host field groups
    const fieldGroupCache = new Map<string, string>();

    let created = 0;
    let skipped = 0;
    const fieldIds: string[] = [];

    for (const field of fields) {
      const key = `${field.entityType}::${field.fieldName}`;

      if (existingFieldKeys.has(key)) {
        // Field already exists — collect its id for the response
        const existing = existingFields.find(
          (f) => f.entityType === field.entityType && f.fieldName === field.fieldName,
        );
        if (existing) fieldIds.push(existing.id);
        skipped++;
        continue;
      }

      // Insert the custom field
      const [inserted] = await db
        .insert(configCustomFieldsTable)
        .values({
          tenantId,
          entityType: field.entityType,
          fieldName: field.fieldName,
          label: field.label,
          dataType: field.dataType,
          isRequired: field.isRequired,
          selectOptions: field.options ?? [],
          sortOrder: field.sortOrder,
        })
        .returning();

      if (!inserted) {
        throw new Error(`Failed to insert field ${field.fieldName}`);
      }

      existingFieldKeys.add(key);
      fieldIds.push(inserted.id);
      created++;

      // Handle field group assignment
      if (field.fieldGroupName) {
        const groupCacheKey = `${field.entityType}::${field.fieldGroupName}`;

        let fieldGroupId = fieldGroupCache.get(groupCacheKey);

        if (!fieldGroupId) {
          // Look up or create a synthetic form for this entityType to host the group
          const formName = `__pack_seed_${field.entityType}`;
          let formId: string;

          const [existingForm] = await db
            .select({ id: configFormsTable.id })
            .from(configFormsTable)
            .where(
              and(
                eq(configFormsTable.tenantId, tenantId),
                eq(configFormsTable.name, formName),
              ),
            );

          if (existingForm) {
            formId = existingForm.id;
          } else {
            const [newForm] = await db
              .insert(configFormsTable)
              .values({
                tenantId,
                name: formName,
                entityType: field.entityType,
                isActive: true,
                status: "published",
              })
              .returning();
            formId = newForm!.id;
          }

          // Look up or create the field group within that form
          const [existingGroup] = await db
            .select({ id: configFieldGroupsTable.id })
            .from(configFieldGroupsTable)
            .where(
              and(
                eq(configFieldGroupsTable.tenantId, tenantId),
                eq(configFieldGroupsTable.formId, formId),
                eq(configFieldGroupsTable.name, field.fieldGroupName),
              ),
            );

          if (existingGroup) {
            fieldGroupId = existingGroup.id;
          } else {
            const [newGroup] = await db
              .insert(configFieldGroupsTable)
              .values({
                tenantId,
                formId,
                name: field.fieldGroupName,
                sortOrder: 0,
              })
              .returning();
            fieldGroupId = newGroup!.id;
          }

          fieldGroupCache.set(groupCacheKey, fieldGroupId);
        }

        // Add the field as a member of the group
        await db.insert(configFieldGroupMembersTable).values({
          tenantId,
          fieldGroupId,
          customFieldId: inserted.id,
          sortOrder: field.sortOrder,
        });
      }
    }

    await client.query("COMMIT");

    res.status(200).json({
      ok: true,
      tenantId,
      created,
      skipped,
      fieldIds,
    });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[internal/custom-fields/seed] Error seeding fields:", err);
    res.status(500).json({
      error: "Internal server error",
      message: err instanceof Error ? err.message : String(err),
    });
  } finally {
    client.release();
  }
});

/**
 * DELETE /internal/custom-fields/seed
 *
 * Compensating transaction: removes custom fields by their IDs.
 * Accepts { tenantId, fieldIds[] } in the request body.
 * Called by launcher-service during rollback.
 */
router.delete("/custom-fields/seed", async (req: Request, res: Response) => {
  const tenantId = tid(req);

  if (!tenantId) {
    res.status(400).json({ error: "x-tenant-id header is required" });
    return;
  }

  const bodySchema = z.object({
    fieldIds: z.array(z.string().uuid()).min(1),
  });

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
    return;
  }

  const { fieldIds } = parsed.data;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    let deleted = 0;
    for (const fieldId of fieldIds) {
      // Remove field group memberships first
      await db
        .delete(configFieldGroupMembersTable)
        .where(
          and(
            eq(configFieldGroupMembersTable.tenantId, tenantId),
            eq(configFieldGroupMembersTable.customFieldId, fieldId),
          ),
        );

      // Delete the custom field
      const result = await db
        .delete(configCustomFieldsTable)
        .where(
          and(
            eq(configCustomFieldsTable.id, fieldId),
            eq(configCustomFieldsTable.tenantId, tenantId),
          ),
        )
        .returning({ id: configCustomFieldsTable.id });

      if (result.length > 0) deleted++;
    }

    await client.query("COMMIT");

    res.status(200).json({ ok: true, tenantId, deleted });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[internal/custom-fields/seed] Error rolling back fields:", err);
    res.status(500).json({
      error: "Internal server error",
      message: err instanceof Error ? err.message : String(err),
    });
  } finally {
    client.release();
  }
});

export default router;
