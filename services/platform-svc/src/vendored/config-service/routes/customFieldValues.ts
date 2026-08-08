import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import { configCustomFieldsTable, configCustomFieldValuesTable } from "../schema/index.js";

export const customFieldValuesRouter = Router();

const upsertValueSchema = z.object({
  customFieldId: z.string().uuid(),
  entityType: z.string().min(1),
  entityId: z.string().uuid(),
  value: z.unknown(),
});

/** Validate a raw value against the field's declared data type. */
function isValidUrl(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

function validateValue(dataType: string, value: unknown): boolean {
  if (value === null || value === undefined) return true; // required check is separate
  switch (dataType) {
    case "text":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && !Number.isNaN(value);
    case "date":
      return typeof value === "string" && !Number.isNaN(Date.parse(value));
    case "boolean":
      return typeof value === "boolean";
    case "select":
      return typeof value === "string";
    case "multi_select":
      return Array.isArray(value) && value.every((v) => typeof v === "string");
    case "url":
      return typeof value === "string" && isValidUrl(value);
    case "email":
      return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    case "relation":
      // Relation fields store entity ids — accept a single UUID or an array of them
      return (
        (typeof value === "string" && value.length > 0) ||
        (Array.isArray(value) &&
          value.length > 0 &&
          value.every((v) => typeof v === "string" && v.length > 0))
      );
    case "formula":
      return false; // computed server-side — never writable from the client
    default:
      return false;
  }
}

// POST /custom-field-values
customFieldValuesRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = upsertValueSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { customFieldId, entityType, entityId, value } = parsed.data;

  // Load the field definition to validate type and required constraint
  const [field] = await db
    .select()
    .from(configCustomFieldsTable)
    .where(
      and(
        eq(configCustomFieldsTable.id, customFieldId),
        eq(configCustomFieldsTable.tenantId, tenantId),
      ),
    );

  if (!field) return res.status(404).json({ error: "Custom field not found" });

  // Entity-type enforcement: the value's entityType must match the field's
  if (field.entityType !== entityType) {
    return res.status(422).json({
      error: "ENTITY_TYPE_MISMATCH",
      message: `Custom field '${field.fieldName}' belongs to entity type '${field.entityType}', not '${entityType}'`,
    });
  }

  // Formula fields are computed — never writable from the client
  if (field.dataType === "formula") {
    return res.status(422).json({
      error: "FORMULA_READONLY",
      message: `Field '${field.fieldName}' is a computed formula field and cannot be written directly`,
    });
  }

  // Required check
  if (field.isRequired && (value === null || value === undefined || value === "")) {
    return res.status(422).json({ error: "TYPE_MISMATCH", message: `Field '${field.fieldName}' is required` });
  }

  // Type validation
  if (value !== null && value !== undefined && !validateValue(field.dataType, value)) {
    return res.status(422).json({
      error: "TYPE_MISMATCH",
      message: `Value does not match declared type '${field.dataType}' for field '${field.fieldName}'`,
    });
  }

  // Select options validation
  if (field.dataType === "select" && value !== null && value !== undefined) {
    const opts = (field.selectOptions as string[]) ?? [];
    if (opts.length > 0 && !opts.includes(value as string)) {
      return res.status(422).json({ error: "TYPE_MISMATCH", message: `Value '${value}' is not a valid option for field '${field.fieldName}'` });
    }
  }
  if (field.dataType === "multi_select" && Array.isArray(value)) {
    const opts = (field.selectOptions as string[]) ?? [];
    if (opts.length > 0) {
      const invalid = (value as string[]).filter((v) => !opts.includes(v));
      if (invalid.length > 0) {
        return res.status(422).json({ error: "TYPE_MISMATCH", message: `Invalid options: ${invalid.join(", ")}` });
      }
    }
  }

  // Upsert: update if exists, insert otherwise
  const [existing] = await db
    .select({ id: configCustomFieldValuesTable.id })
    .from(configCustomFieldValuesTable)
    .where(
      and(
        eq(configCustomFieldValuesTable.tenantId, tenantId),
        eq(configCustomFieldValuesTable.customFieldId, customFieldId),
        eq(configCustomFieldValuesTable.entityId, entityId),
      ),
    );

  let record;
  if (existing) {
    [record] = await db
      .update(configCustomFieldValuesTable)
      .set({ value, updatedAt: new Date() })
      .where(eq(configCustomFieldValuesTable.id, existing.id))
      .returning();
  } else {
    [record] = await db
      .insert(configCustomFieldValuesTable)
      .values({ tenantId, customFieldId, entityType, entityId, value })
      .returning();
  }

  return res.status(existing ? 200 : 201).json(record);
});

// GET /custom-field-values?entityType=...&entityId=...
customFieldValuesRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const conditions = [eq(configCustomFieldValuesTable.tenantId, tenantId)];
  if (req.query["entityType"]) {
    conditions.push(eq(configCustomFieldValuesTable.entityType, req.query["entityType"] as string));
  }
  if (req.query["entityId"]) {
    conditions.push(eq(configCustomFieldValuesTable.entityId, req.query["entityId"] as string));
  }

  const values = await db
    .select()
    .from(configCustomFieldValuesTable)
    .where(and(...conditions));

  return res.json(values);
});

// GET /custom-field-values/:entityType/:entityId
customFieldValuesRouter.get("/:entityType/:entityId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const { entityType, entityId } = req.params as { entityType: string; entityId: string };

  const values = await db
    .select()
    .from(configCustomFieldValuesTable)
    .where(
      and(
        eq(configCustomFieldValuesTable.tenantId, tenantId),
        eq(configCustomFieldValuesTable.entityType, entityType),
        eq(configCustomFieldValuesTable.entityId, entityId),
      ),
    );

  return res.json(values);
});

// PUT /custom-field-values/:entityType/:entityId
// Body: Record<fieldKey, value> where fieldKey is the field's fieldName
customFieldValuesRouter.put("/:entityType/:entityId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const { entityType, entityId } = req.params as { entityType: string; entityId: string };

  const body = req.body as Record<string, unknown>;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return res.status(400).json({ error: "Request body must be an object of fieldKey → value pairs" });
  }

  const fieldKeys = Object.keys(body);
  if (fieldKeys.length > 100) {
    return res.status(400).json({ error: "Too many fields: maximum 100 fields per request" });
  }

  if (fieldKeys.length === 0) {
    return res.json([]);
  }

  // Load all field definitions for this entityType + tenant
  const fields = await db
    .select()
    .from(configCustomFieldsTable)
    .where(
      and(
        eq(configCustomFieldsTable.tenantId, tenantId),
        eq(configCustomFieldsTable.entityType, entityType),
      ),
    );

  const fieldsByName = new Map(fields.map((f) => [f.fieldName, f]));

  // Validate all values before persisting anything
  for (const fieldKey of fieldKeys) {
    const field = fieldsByName.get(fieldKey);
    if (!field) {
      return res.status(422).json({
        error: "TYPE_MISMATCH",
        field: fieldKey,
        expected: "known field",
        received: "unknown field",
      });
    }

    const value = body[fieldKey];

    // Formula fields are computed — never writable from the client
    if (field.dataType === "formula") {
      return res.status(422).json({
        error: "FORMULA_READONLY",
        field: fieldKey,
        message: `Field '${fieldKey}' is a computed formula field and cannot be written directly`,
      });
    }

    // Skip null/undefined (treated as clearing the value)
    if (value === null || value === undefined) continue;

    if (!validateValue(field.dataType, value)) {
      return res.status(422).json({
        error: "TYPE_MISMATCH",
        field: fieldKey,
        expected: field.dataType,
        received: typeof value,
      });
    }

    // Select options validation
    if (field.dataType === "select") {
      const opts = (field.selectOptions as string[]) ?? [];
      if (opts.length > 0 && !opts.includes(value as string)) {
        return res.status(422).json({
          error: "TYPE_MISMATCH",
          field: fieldKey,
          expected: `one of: ${opts.join(", ")}`,
          received: String(value),
        });
      }
    }

    if (field.dataType === "multi_select" && Array.isArray(value)) {
      const opts = (field.selectOptions as string[]) ?? [];
      if (opts.length > 0) {
        const invalid = (value as string[]).filter((v) => !opts.includes(v));
        if (invalid.length > 0) {
          return res.status(422).json({
            error: "TYPE_MISMATCH",
            field: fieldKey,
            expected: `array of: ${opts.join(", ")}`,
            received: `invalid options: ${invalid.join(", ")}`,
          });
        }
      }
    }
  }

  // All values valid — upsert each one
  const results = [];
  for (const fieldKey of fieldKeys) {
    const field = fieldsByName.get(fieldKey)!;
    const value = body[fieldKey];

    const [existing] = await db
      .select({ id: configCustomFieldValuesTable.id })
      .from(configCustomFieldValuesTable)
      .where(
        and(
          eq(configCustomFieldValuesTable.tenantId, tenantId),
          eq(configCustomFieldValuesTable.customFieldId, field.id),
          eq(configCustomFieldValuesTable.entityId, entityId),
        ),
      );

    let record;
    if (existing) {
      [record] = await db
        .update(configCustomFieldValuesTable)
        .set({ value, updatedAt: new Date() })
        .where(eq(configCustomFieldValuesTable.id, existing.id))
        .returning();
    } else {
      [record] = await db
        .insert(configCustomFieldValuesTable)
        .values({ tenantId, customFieldId: field.id, entityType, entityId, value })
        .returning();
    }

    results.push(record);
  }

  return res.json(results);
});
