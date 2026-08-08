import { Router, type Response } from "express";
import { z } from "zod";
import { eq, and, count, or, sql, type SQL } from "drizzle-orm";
import { db } from "../db.js";
import {
  configCustomObjectSchemasTable,
  configCustomObjectInstancesTable,
} from "../schema/index.js";
import { objectRelationships } from "@workspace/db/schema";
import { DynamicObjectService } from "@Opseron/shared/dynamic-objects/DynamicObjectService.js";
import {
  evaluateFormula,
  evaluateRollupFormula,
  validateFormulaReferences,
} from "../engine/formulaEvaluator.js";

export const customObjectsRouter = Router();

// Formula engine wired into the service so formula-typed fields on custom-object
// instances are computed server-side on create/update (see DynamicObjectService
// computeFormulaFields).
const doService = new DynamicObjectService({
  db,
  schemasTable: configCustomObjectSchemasTable,
  instancesTable: configCustomObjectInstancesTable,
  relationshipsTable: objectRelationships,
  evaluateFormula,
  evaluateRollupFormula,
});

// ---- Schema field definition shape ----
const fieldDefSchema = z.object({
  fieldName: z.string().min(1).regex(/^[a-z_][a-z0-9_]*$/),
  label: z.string().min(1),
  dataType: z.enum(["text", "number", "date", "boolean", "select", "multi_select", "url", "email", "relation", "formula"]),
  isRequired: z.boolean().optional().default(false),
  selectOptions: z.array(z.string()).optional().default([]),
  defaultValue: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional().default(null),
  formula: z.string().optional(),
  relationTarget: z.string().optional(),
  isDeleted: z.boolean().optional().default(false),
});

const createSchemaBody = z.object({
  objectName: z.string().min(1).regex(/^[a-z_][a-z0-9_]*$/),
  pluralLabel: z.string().min(1),
  description: z.string().optional(),
  parentObjectName: z.string().optional(),
  fields: z.array(fieldDefSchema).min(1),
  relationships: z.array(z.record(z.unknown())).optional().default([]),
});

// ---- Helpers ----

type FieldDef = z.infer<typeof fieldDefSchema>;

/**
 * Validates formula expressions against the field universe the formula can
 * reference (own fields + inherited parent fields). Dotted references
 * ({rel.field}) must name a declared relation field; plain references must
 * name a declared field. Returns an error message or null.
 */
function validateFormulaFields(fields: FieldDef[], inheritedFields: FieldDef[]): string | null {
  const fieldNames = new Set<string>();
  const relationNames = new Set<string>();
  for (const f of [...inheritedFields, ...fields]) {
    fieldNames.add(f.fieldName);
    if (f.dataType === "relation") relationNames.add(f.fieldName);
  }
  for (const f of fields) {
    if (f.dataType !== "formula") continue;
    const expression =
      typeof f.formula === "string" && f.formula.trim() !== ""
        ? f.formula
        : typeof f.defaultValue === "string" && f.defaultValue.trim() !== ""
          ? f.defaultValue
          : null;
    if (expression === null) continue;
    const err = validateFormulaReferences(expression, fieldNames, relationNames);
    if (err) return `Formula field '${f.fieldName}': ${err}`;
  }
  return null;
}

/**
 * Maps DynamicObjectService errors to HTTP responses. The service validates
 * instance data (required fields + per-type checks) and applies defaults
 * itself — the route only needs to translate thrown errors.
 */
function sendServiceError(res: Response, err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  if (message.startsWith("SCHEMA_NOT_FOUND")) {
    res.status(404).json({ error: "Custom object schema not found" });
    return;
  }
  if (message.startsWith("RECORD_NOT_FOUND")) {
    res.status(404).json({ error: "Record not found" });
    return;
  }
  if (message.startsWith("VALIDATION_FAILED:")) {
    res.status(422).json({ error: "SCHEMA_VALIDATION_FAILED", message: message.slice("VALIDATION_FAILED:".length) });
    return;
  }
  res.status(500).json({ error: "Internal server error" });
}

// ---- Schema management ----

// GET /custom-objects
customObjectsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const schemas = await db
    .select()
    .from(configCustomObjectSchemasTable)
    .where(eq(configCustomObjectSchemasTable.tenantId, tenantId));

  return res.json(schemas);
});

// POST /custom-objects
customObjectsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = createSchemaBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { objectName, pluralLabel, description, parentObjectName, fields, relationships } = parsed.data;
  const userId = req.headers["x-user-id"] as string | undefined;

  // Unique object name within tenant
  const [existing] = await db
    .select({ id: configCustomObjectSchemasTable.id })
    .from(configCustomObjectSchemasTable)
    .where(
      and(
        eq(configCustomObjectSchemasTable.tenantId, tenantId),
        eq(configCustomObjectSchemasTable.objectName, objectName),
      ),
    );
  if (existing) {
    return res.status(409).json({ error: "OBJECT_NAME_CONFLICT", message: `Object '${objectName}' already exists` });
  }

  // Unique field names within object
  const names = fields.map((f) => f.fieldName);
  if (new Set(names).size !== names.length) {
    return res.status(409).json({ error: "FIELD_NAME_CONFLICT", message: "Field names must be unique within the object" });
  }

  // parentObjectName must reference an existing active schema for this tenant
  // (and cannot reference the object being created itself — that would form a
  // parent cycle, which the inheritance resolver guards against only at read).
  let parentFields: FieldDef[] = [];
  if (parentObjectName) {
    if (parentObjectName === objectName) {
      return res.status(400).json({ error: "VALIDATION_ERROR", message: "parentObjectName cannot reference the object itself" });
    }
    const [parent] = await db
      .select({ id: configCustomObjectSchemasTable.id, fieldsSchema: configCustomObjectSchemasTable.fieldsSchema })
      .from(configCustomObjectSchemasTable)
      .where(
        and(
          eq(configCustomObjectSchemasTable.tenantId, tenantId),
          eq(configCustomObjectSchemasTable.objectName, parentObjectName),
          eq(configCustomObjectSchemasTable.isActive, true),
        ),
      );
    if (!parent) {
      return res.status(400).json({ error: "VALIDATION_ERROR", message: `Parent object '${parentObjectName}' does not exist for this tenant` });
    }
    parentFields = ((parent.fieldsSchema as Record<string, unknown>)?.["fields"] ?? []) as FieldDef[];
  }

  // Formula expressions must only reference declared fields (own or inherited).
  const formulaErr = validateFormulaFields(fields, parentFields);
  if (formulaErr) {
    return res.status(422).json({ error: "FORMULA_REFERENCE_ERROR", message: formulaErr });
  }

  const [schema] = await db
    .insert(configCustomObjectSchemasTable)
    .values({
      tenantId,
      objectName,
      pluralLabel,
      description: description ?? null,
      parentObjectName: parentObjectName ?? null,
      version: 1,
      fieldsSchema: { fields },
      relationships,
      createdById: userId ?? null,
    })
    .returning();

  return res.status(201).json(schema);
});

// GET /custom-objects/:objectName
customObjectsRouter.get("/:objectName", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const schema = await doService.getSchema(tenantId, req.params.objectName!);
  if (!schema) return res.status(404).json({ error: "Custom object schema not found" });
  return res.json(schema);
});

// PATCH /custom-objects/:objectName — update schema (soft-delete fields)
customObjectsRouter.patch("/:objectName", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const patchBody = z.object({
    pluralLabel: z.string().min(1).optional(),
    description: z.string().optional(),
    parentObjectName: z.string().optional(),
    fields: z.array(fieldDefSchema).optional(),
    relationships: z.array(z.record(z.unknown())).optional(),
    expectedVersion: z.number().int().positive().optional(),
  });

  const parsed = patchBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const [existing] = await db
    .select()
    .from(configCustomObjectSchemasTable)
    .where(
      and(
        eq(configCustomObjectSchemasTable.tenantId, tenantId),
        eq(configCustomObjectSchemasTable.objectName, req.params.objectName!),
      ),
    );
  if (!existing) return res.status(404).json({ error: "Custom object schema not found" });

  if (parsed.data.parentObjectName !== undefined && parsed.data.parentObjectName !== null) {
    if (parsed.data.parentObjectName === existing.objectName) {
      return res.status(400).json({ error: "VALIDATION_ERROR", message: "parentObjectName cannot reference the object itself" });
    }
    const [parent] = await db
      .select({ id: configCustomObjectSchemasTable.id })
      .from(configCustomObjectSchemasTable)
      .where(
        and(
          eq(configCustomObjectSchemasTable.tenantId, tenantId),
          eq(configCustomObjectSchemasTable.objectName, parsed.data.parentObjectName),
          eq(configCustomObjectSchemasTable.isActive, true),
        ),
      );
    if (!parent) {
      return res.status(400).json({ error: "VALIDATION_ERROR", message: `Parent object '${parsed.data.parentObjectName}' does not exist for this tenant` });
    }
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.pluralLabel !== undefined) updates["pluralLabel"] = parsed.data.pluralLabel;
  if (parsed.data.description !== undefined) updates["description"] = parsed.data.description;
  if (parsed.data.parentObjectName !== undefined) updates["parentObjectName"] = parsed.data.parentObjectName;
  if (parsed.data.relationships) updates["relationships"] = parsed.data.relationships;
  if (parsed.data.fields) {
    // Merge: preserve existing fields, apply soft-delete for removed ones
    const existingFields = ((existing.fieldsSchema as Record<string, unknown>)["fields"] ?? []) as z.infer<typeof fieldDefSchema>[];
    const incomingMap = new Map(parsed.data.fields.map((f) => [f.fieldName, f]));
    const merged = existingFields.map((f) =>
      incomingMap.has(f.fieldName) ? { ...f, ...incomingMap.get(f.fieldName) } : f,
    );
    // Add new fields not in existing
    for (const f of parsed.data.fields) {
      if (!existingFields.find((e) => e.fieldName === f.fieldName)) merged.push(f);
    }
    // Unique name check on active fields
    const activeNames = merged.filter((f) => !f.isDeleted).map((f) => f.fieldName);
    if (new Set(activeNames).size !== activeNames.length) {
      return res.status(409).json({ error: "FIELD_NAME_CONFLICT", message: "Field names must be unique within the object" });
    }
    // A dataType change on a field that already has stored values would silently
    // corrupt records — reject unless the object has no active records.
    const dataTypeChanged = parsed.data.fields.some((incoming) => {
      const current = existingFields.find((e) => e.fieldName === incoming.fieldName);
      return !!current && !current.isDeleted && current.dataType !== incoming.dataType;
    });
    if (dataTypeChanged) {
      const [{ count: recordCount }] = await db
        .select({ count: count() })
        .from(configCustomObjectInstancesTable)
        .where(
          and(
            eq(configCustomObjectInstancesTable.schemaId, existing.id),
            eq(configCustomObjectInstancesTable.tenantId, tenantId),
            sql`(${configCustomObjectInstancesTable.data}->>'_deleted') IS NULL OR ${configCustomObjectInstancesTable.data}->>'_deleted' = 'false'`,
          ),
        );
      if (recordCount > 0) {
        return res.status(409).json({
          error: "DATA_TYPE_CHANGE_REQUIRES_MIGRATION",
          message: `Field data types cannot be changed while records exist (${recordCount} active record(s))`,
          count: recordCount,
        });
      }
    }
    // Formula expressions must only reference declared fields (own + inherited).
    const effective = await doService.getSchema(tenantId, existing.objectName);
    const effectiveFields = ((effective?.fieldsSchema as Record<string, unknown> | undefined)?.["fields"] ?? []) as FieldDef[];
    const formulaErr = validateFormulaFields(merged, effectiveFields);
    if (formulaErr) {
      return res.status(422).json({ error: "FORMULA_REFERENCE_ERROR", message: formulaErr });
    }
    updates["fieldsSchema"] = { fields: merged };
  }
  // Bump schema version on any structural change (fields or relationships)
  if (parsed.data.fields || parsed.data.relationships) {
    updates["version"] = ((existing.version as number) ?? 1) + 1;
  }

  // Optimistic concurrency: if expectedVersion is supplied, the row must still
  // be at that version — otherwise the update matches 0 rows → 409 conflict.
  const updateConditions: SQL[] = [eq(configCustomObjectSchemasTable.id, existing.id)];
  if (parsed.data.expectedVersion !== undefined) {
    updateConditions.push(eq(configCustomObjectSchemasTable.version, parsed.data.expectedVersion));
  }

  const [updated] = await db
    .update(configCustomObjectSchemasTable)
    .set(updates)
    .where(and(...updateConditions))
    .returning();

  if (!updated) {
    if (parsed.data.expectedVersion !== undefined) {
      return res.status(409).json({
        error: "VERSION_CONFLICT",
        message: `Schema was modified by another request — expected version ${parsed.data.expectedVersion}, current version ${existing.version}`,
      });
    }
    return res.status(404).json({ error: "Custom object schema not found" });
  }

  return res.json(updated);
});

// DELETE /custom-objects/:objectName — delete a custom object type
// (backward compatible: a UUID param is matched against the schema id as well)
customObjectsRouter.delete("/:objectName", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const confirmBody = z.object({ confirm: z.literal(true) });
  const parsed = confirmBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "CONFIRMATION_REQUIRED", message: "Request body must include { confirm: true }" });
  }

  const param = req.params.objectName!;
  // objectName slugs are /^[a-z_][a-z0-9_]*$/ — a uuid-shaped param can only be a legacy id
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(param);
  const schemaConditions: (SQL | undefined)[] = [eq(configCustomObjectSchemasTable.tenantId, tenantId)];
  if (isUuid) {
    schemaConditions.push(
      or(
        eq(configCustomObjectSchemasTable.objectName, param),
        eq(configCustomObjectSchemasTable.id, param),
      ),
    );
  } else {
    schemaConditions.push(eq(configCustomObjectSchemasTable.objectName, param));
  }

  const [schema] = await db
    .select()
    .from(configCustomObjectSchemasTable)
    .where(and(...schemaConditions));
  if (!schema) return res.status(404).json({ error: "Custom object schema not found" });

  // Children inherit this schema's fields — deleting the parent would silently
  // strip inherited fields from every child. Reject while children exist.
  const children = await db
    .select({ objectName: configCustomObjectSchemasTable.objectName })
    .from(configCustomObjectSchemasTable)
    .where(
      and(
        eq(configCustomObjectSchemasTable.tenantId, tenantId),
        eq(configCustomObjectSchemasTable.parentObjectName, schema.objectName),
      ),
    );
  if (children.length > 0) {
    return res.status(409).json({
      error: "PARENT_OBJECT_HAS_CHILDREN",
      message: `Cannot delete '${schema.objectName}': it is the parent of [${children.map((c) => c.objectName).join(", ")}]`,
      children: children.map((c) => c.objectName),
    });
  }

  // Soft-deleted instances (_deleted: true in the data JSON, see
  // DynamicObjectService.deleteInstance) must not block schema deletion.
  const [{ count: recordCount }] = await db
    .select({ count: count() })
    .from(configCustomObjectInstancesTable)
    .where(
      and(
        eq(configCustomObjectInstancesTable.schemaId, schema.id),
        eq(configCustomObjectInstancesTable.tenantId, tenantId),
        sql`(${configCustomObjectInstancesTable.data}->>'_deleted') IS NULL OR ${configCustomObjectInstancesTable.data}->>'_deleted' = 'false'`,
      ),
    );

  if (recordCount > 0) {
    return res.status(409).json({ error: "RECORDS_EXIST", count: recordCount });
  }

  await db
    .delete(configCustomObjectSchemasTable)
    .where(eq(configCustomObjectSchemasTable.id, schema.id));

  return res.status(204).send();
});

// ---- Dynamic CRUD: records per object ----

// GET /custom-objects/:objectName/records
customObjectsRouter.get("/:objectName/records", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [schema] = await db
    .select({ id: configCustomObjectSchemasTable.id })
    .from(configCustomObjectSchemasTable)
    .where(
      and(
        eq(configCustomObjectSchemasTable.tenantId, tenantId),
        eq(configCustomObjectSchemasTable.objectName, req.params.objectName!),
      ),
    );
  if (!schema) return res.status(404).json({ error: "Custom object schema not found" });

  const records = await db
    .select()
    .from(configCustomObjectInstancesTable)
    .where(
      and(
        eq(configCustomObjectInstancesTable.tenantId, tenantId),
        eq(configCustomObjectInstancesTable.schemaId, schema.id),
        sql`(${configCustomObjectInstancesTable.data}->>'_deleted') IS NULL OR ${configCustomObjectInstancesTable.data}->>'_deleted' = 'false'`,
      ),
    );

  return res.json(records);
});

// POST /custom-objects/:objectName/records
customObjectsRouter.post("/:objectName/records", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });
  const userId = req.headers["x-user-id"] as string | undefined;

  // Validation, defaults and formula computation live in DynamicObjectService
  // (validateInstanceData / applyDefaults / computeFormulaFields) — the route
  // delegates so behavior stays in one place.
  try {
    const record = await doService.createInstance(
      tenantId,
      req.params.objectName!,
      req.body as Record<string, unknown>,
      userId ?? null,
    );
    return res.status(201).json(record);
  } catch (err) {
    return sendServiceError(res, err);
  }
});

// GET /custom-objects/:objectName/records/:id
customObjectsRouter.get("/:objectName/records/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [record] = await db
    .select()
    .from(configCustomObjectInstancesTable)
    .where(
      and(
        eq(configCustomObjectInstancesTable.id, req.params.id!),
        eq(configCustomObjectInstancesTable.tenantId, tenantId),
        eq(configCustomObjectInstancesTable.objectName, req.params.objectName!),
        sql`(${configCustomObjectInstancesTable.data}->>'_deleted') IS NULL OR ${configCustomObjectInstancesTable.data}->>'_deleted' = 'false'`,
      ),
    );

  if (!record) return res.status(404).json({ error: "Record not found" });
  return res.json(record);
});

// PATCH /custom-objects/:objectName/records/:id
customObjectsRouter.patch("/:objectName/records/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  // Delegates to DynamicObjectService.updateInstance — validation, defaults,
  // soft-delete awareness and formula recomputation live in one place.
  try {
    const updated = await doService.updateInstance(
      tenantId,
      req.params.objectName!,
      req.params.id!,
      req.body as Record<string, unknown>,
    );
    return res.json(updated);
  } catch (err) {
    return sendServiceError(res, err);
  }
});

// DELETE /custom-objects/:objectName/records/:id — soft-delete record
customObjectsRouter.delete("/:objectName/records/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const deleted = await doService.deleteInstance(
    tenantId,
    req.params.objectName!,
    req.params.id!,
  );

  if (!deleted) return res.status(404).json({ error: "Record not found" });
  return res.status(204).send();
});
