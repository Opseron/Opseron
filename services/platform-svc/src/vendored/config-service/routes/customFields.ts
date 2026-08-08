import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import { configCustomFieldsTable, configFieldPermissionsTable } from "../schema/index.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";
import { evaluateFormula } from "../engine/formulaEvaluator.js";

export const customFieldsRouter = Router();

const DATA_TYPES = ["text", "number", "date", "boolean", "select", "multi_select", "url", "email", "relation", "formula"] as const;

const createCustomFieldSchema = z.object({
  entityType: z.string().min(1),
  fieldName: z.string().min(1).regex(/^[a-z_][a-z0-9_]*$/, "fieldName must be snake_case"),
  label: z.string().min(1),
  dataType: z.enum(DATA_TYPES),
  isRequired: z.boolean().optional().default(false),
  selectOptions: z.array(z.string()).optional().default([]),
  formula: z.string().optional(),
  relationEntityType: z.string().optional(),
  sortOrder: z.number().int().optional().default(0),
});

// GET /custom-fields?entityType=...
customFieldsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const conditions = [eq(configCustomFieldsTable.tenantId, tenantId)];
  if (req.query["entityType"]) {
    conditions.push(eq(configCustomFieldsTable.entityType, req.query["entityType"] as string));
  }

  const fields = await db
    .select()
    .from(configCustomFieldsTable)
    .where(and(...conditions));

  return res.json(fields);
});

// POST /custom-fields
customFieldsRouter.post("/", requirePermission("config", "admin"), async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = createCustomFieldSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { entityType, fieldName } = parsed.data;

  // Uniqueness check: fieldName must be unique within entityType for this tenant
  const [existing] = await db
    .select({ id: configCustomFieldsTable.id })
    .from(configCustomFieldsTable)
    .where(
      and(
        eq(configCustomFieldsTable.tenantId, tenantId),
        eq(configCustomFieldsTable.entityType, entityType),
        eq(configCustomFieldsTable.fieldName, fieldName),
      ),
    );

  if (existing) {
    return res.status(409).json({ error: "FIELD_NAME_CONFLICT", message: `Field name '${fieldName}' already exists for entity type '${entityType}'` });
  }

  const [field] = await db
    .insert(configCustomFieldsTable)
    .values({
      tenantId,
      entityType,
      fieldName,
      label: parsed.data.label,
      dataType: parsed.data.dataType,
      isRequired: parsed.data.isRequired,
      selectOptions: parsed.data.selectOptions,
      formula: parsed.data.formula,
      relationEntityType: parsed.data.relationEntityType,
      sortOrder: parsed.data.sortOrder,
    })
    .returning();

  return res.status(201).json(field);
});

// POST /custom-fields/evaluate — compute a formula against a record
const evaluateFormulaSchema = z.object({
  formula: z.string().min(1),
  record: z.record(z.unknown()),
});

customFieldsRouter.post("/evaluate", requirePermission("config", "admin"), (req, res) => {
  const parsed = evaluateFormulaSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request body", details: parsed.error.flatten() });
  }

  const { formula, record } = parsed.data;
  try {
    const result = evaluateFormula(formula, record);
    return res.json({ result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return res.status(500).json({ error: "Formula evaluation failed", details: message });
  }
});

// GET /custom-fields/:id
customFieldsRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [field] = await db
    .select()
    .from(configCustomFieldsTable)
    .where(
      and(
        eq(configCustomFieldsTable.id, req.params.id!),
        eq(configCustomFieldsTable.tenantId, tenantId),
      ),
    );

  if (!field) return res.status(404).json({ error: "Custom field not found" });
  return res.json(field);
});

// PATCH /custom-fields/:id
customFieldsRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const patchSchema = z.object({
    label: z.string().min(1).optional(),
    isRequired: z.boolean().optional(),
    selectOptions: z.array(z.string()).optional(),
    sortOrder: z.number().int().optional(),
    isActive: z.boolean().optional(),
  });

  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const [updated] = await db
    .update(configCustomFieldsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(configCustomFieldsTable.id, req.params.id!),
        eq(configCustomFieldsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return res.status(404).json({ error: "Custom field not found" });
  return res.json(updated);
});

// ── Field Permissions ─────────────────────────────────────────────────────────

const permissionSchema = z.object({
  role: z.string().min(1),
  canRead: z.boolean().optional().default(true),
  canWrite: z.boolean().optional().default(true),
});

// GET /custom-fields/:id/permissions
customFieldsRouter.get("/:id/permissions", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  // Verify field exists and belongs to tenant
  const [field] = await db
    .select({ id: configCustomFieldsTable.id })
    .from(configCustomFieldsTable)
    .where(
      and(
        eq(configCustomFieldsTable.id, req.params.id!),
        eq(configCustomFieldsTable.tenantId, tenantId),
      ),
    );
  if (!field) return res.status(404).json({ error: "Custom field not found" });

  const permissions = await db
    .select()
    .from(configFieldPermissionsTable)
    .where(
      and(
        eq(configFieldPermissionsTable.tenantId, tenantId),
        eq(configFieldPermissionsTable.customFieldId, req.params.id!),
      ),
    );

  return res.json(permissions);
});

// POST /custom-fields/:id/permissions
customFieldsRouter.post("/:id/permissions", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = permissionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  // Verify field exists and belongs to tenant
  const [field] = await db
    .select({ id: configCustomFieldsTable.id })
    .from(configCustomFieldsTable)
    .where(
      and(
        eq(configCustomFieldsTable.id, req.params.id!),
        eq(configCustomFieldsTable.tenantId, tenantId),
      ),
    );
  if (!field) return res.status(404).json({ error: "Custom field not found" });

  // Upsert: update if role already exists for this field
  const [existing] = await db
    .select({ id: configFieldPermissionsTable.id })
    .from(configFieldPermissionsTable)
    .where(
      and(
        eq(configFieldPermissionsTable.tenantId, tenantId),
        eq(configFieldPermissionsTable.customFieldId, req.params.id!),
        eq(configFieldPermissionsTable.role, parsed.data.role),
      ),
    );

  if (existing) {
    const [updated] = await db
      .update(configFieldPermissionsTable)
      .set({ canRead: parsed.data.canRead, canWrite: parsed.data.canWrite })
      .where(eq(configFieldPermissionsTable.id, existing.id))
      .returning();
    return res.json(updated);
  }

  const [permission] = await db
    .insert(configFieldPermissionsTable)
    .values({
      tenantId,
      customFieldId: req.params.id!,
      role: parsed.data.role,
      canRead: parsed.data.canRead,
      canWrite: parsed.data.canWrite,
    })
    .returning();

  return res.status(201).json(permission);
});

// ── Delete with dependency check ──────────────────────────────────────────────

// DELETE /custom-fields/:id
customFieldsRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const fieldId = req.params.id!;

  // Verify field exists and belongs to tenant
  const [field] = await db
    .select()
    .from(configCustomFieldsTable)
    .where(
      and(
        eq(configCustomFieldsTable.id, fieldId),
        eq(configCustomFieldsTable.tenantId, tenantId),
      ),
    );
  if (!field) return res.status(404).json({ error: "Custom field not found" });

  // ── Dependency check ──────────────────────────────────────────────────────

  const dependencies: {
    type: "formula" | "workflow" | "report";
    id: string;
    name: string;
    description: string;
  }[] = [];

  // 1. Check formula fields within config-service that reference this field
  const formulaFields = await db
    .select({ id: configCustomFieldsTable.id, label: configCustomFieldsTable.label, formula: configCustomFieldsTable.formula })
    .from(configCustomFieldsTable)
    .where(
      and(
        eq(configCustomFieldsTable.tenantId, tenantId),
        eq(configCustomFieldsTable.dataType, "formula"),
        eq(configCustomFieldsTable.isActive, true),
      ),
    );

  for (const ff of formulaFields) {
    if (ff.formula && ff.formula.includes(`{${field.fieldName}}`)) {
      dependencies.push({
        type: "formula",
        id: ff.id,
        name: ff.label,
        description: `Formula field references {${field.fieldName}}`,
      });
    }
  }

  // 2. Check workflow-service for rules referencing this field (best-effort)
  //    P3.6.8 GAP-A: internal callers MUST attach internalAuthHeaders() — the
  //    receiver guards /internal/* with requireInternalToken (fail-closed).
  const workflowServiceUrl = process.env["WORKFLOW_SERVICE_URL"] ?? "http://operations-svc:3007";
  try {
    const wfRes = await fetch(
      `${workflowServiceUrl}/internal/rules/dependencies?tenantId=${tenantId}&fieldName=${encodeURIComponent(field.fieldName)}&entityType=${encodeURIComponent(field.entityType)}`,
      { headers: { "x-tenant-id": tenantId, ...internalAuthHeaders() } },
    );
    if (wfRes.ok) {
      const wfData = (await wfRes.json()) as { rules?: Array<{ id: string; name: string }> };
      for (const rule of wfData.rules ?? []) {
        dependencies.push({
          type: "workflow",
          id: rule.id,
          name: rule.name,
          description: `Workflow rule references field "${field.fieldName}"`,
        });
      }
    }
  } catch {
    // workflow-service unavailable — skip, don't block deletion
  }

  // 3. Check reports-service for reports referencing this field (best-effort)
  const reportsServiceUrl = process.env["REPORTS_SERVICE_URL"] ?? "http://platform-svc:3009";
  try {
    const rpRes = await fetch(
      `${reportsServiceUrl}/internal/reports/dependencies?tenantId=${tenantId}&fieldName=${encodeURIComponent(field.fieldName)}&entityType=${encodeURIComponent(field.entityType)}`,
      { headers: { "x-tenant-id": tenantId, ...internalAuthHeaders() } },
    );
    if (rpRes.ok) {
      const rpData = (await rpRes.json()) as { reports?: Array<{ id: string; name: string }> };
      for (const report of rpData.reports ?? []) {
        dependencies.push({
          type: "report",
          id: report.id,
          name: report.name,
          description: `Report references field "${field.fieldName}"`,
        });
      }
    }
  } catch {
    // reports-service unavailable — skip, don't block deletion
  }

  // If any dependencies found, return 409
  if (dependencies.length > 0) {
    return res.status(409).json({
      error: "FIELD_HAS_DEPENDENCIES",
      message: `Cannot delete field "${field.label}" — it is referenced by ${dependencies.length} dependent item(s). Remove the dependencies first.`,
      dependencies,
    });
  }

  // Safe to delete — soft-delete by setting isActive = false
  await db
    .update(configCustomFieldsTable)
    .set({ isActive: false, updatedAt: new Date() })
    .where(eq(configCustomFieldsTable.id, fieldId));

  return res.status(204).send();
});
