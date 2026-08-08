import { Router } from "express";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db, pool } from "../../db.js";
import {
  configCustomObjectSchemasTable,
  configCustomObjectInstancesTable,
  objectRelationships,
} from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { publishAuditEvent } from "@Opseron/shared/audit/auditProducer.js";
import {
  createAuditEvent,
  AuditCategory,
  AuditOutcome,
  AuditSeverity,
} from "@Opseron/shared/audit/auditTypes.js";
import { DynamicObjectService } from "@Opseron/shared/dynamic-objects/DynamicObjectService.js";
import { RecycleBinService } from "@Opseron/shared/lifecycle/RecycleBinService.js";
import { evaluateFormula, evaluateRollupFormula } from "../../vendored/config-service/engine/formulaEvaluator.js";
import { generateRegistrationManifest } from "./registration.js";

export const dynamicObjectsRouter = Router();

const doService = new DynamicObjectService({
  db,
  schemasTable: configCustomObjectSchemasTable,
  instancesTable: configCustomObjectInstancesTable,
  relationshipsTable: objectRelationships,
  evaluateFormula,
  evaluateRollupFormula,
});

const recycleBin = new RecycleBinService(pool);

function getTenantId(req: {
  headers: Record<string, string | string[] | undefined>;
}): string | null {
  return (req.headers["x-tenant-id"] as string) ?? null;
}

function getUserId(req: {
  headers: Record<string, string | string[] | undefined>;
}): string {
  return (req.headers["x-user-id"] as string) || "system";
}

const createInstanceBody = z.record(z.unknown());
const updateInstanceBody = z.record(z.unknown());

// GET /api/dynamic-objects — list all object types
dynamicObjectsRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");
    return;
  }

  try {
    const schemas = await doService.getSchemas(tenantId);
    res.json(schemas);
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to list object types", {
      err: String(err),
    });
  }
});

// GET /api/dynamic-objects/registration/manifest — frontend bridge manifest
dynamicObjectsRouter.get("/registration/manifest", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");
    return;
  }

  try {
    const manifest = await generateRegistrationManifest(tenantId, doService);
    res.json(manifest);
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to generate manifest", {
      err: String(err),
    });
  }
});

// GET /api/dynamic-objects/:objectName — get object schema
dynamicObjectsRouter.get("/:objectName", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");
    return;
  }

  try {
    const schema = await doService.getSchema(tenantId, req.params.objectName!);
    if (!schema) {
      errorResponse(res, 404, "NOT_FOUND", "Object type not found");
      return;
    }
    res.json(schema);
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to get object schema", {
      err: String(err),
    });
  }
});

// GET /api/dynamic-objects/:objectName/records — list records
dynamicObjectsRouter.get("/:objectName/records", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");
    return;
  }

  const cursor = req.query.cursor as string | undefined;
  const rawLimit = Number(req.query.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 200) : 50;

  const filters: Record<string, unknown> = {};
  const schema = await doService.getSchema(tenantId, req.params.objectName!);
  if (!schema) {
    errorResponse(res, 404, "NOT_FOUND", "Object type not found");
    return;
  }

  const fields = ((schema.fieldsSchema as Record<string, unknown>)["fields"] ?? []) as Array<{ fieldName: string }>;
  for (const field of fields) {
    const val = req.query[field.fieldName];
    if (val !== undefined) {
      filters[field.fieldName] = val;
    }
  }

  try {
    const result = await doService.getInstances(
      tenantId,
      req.params.objectName!,
      Object.keys(filters).length > 0 ? filters : undefined,
      { cursor, limit },
    );
    res.json(result);
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to list records", {
      err: String(err),
    });
  }
});

// POST /api/dynamic-objects/:objectName/records — create record
dynamicObjectsRouter.post("/:objectName/records", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");
    return;
  }

  const userId = getUserId(req);
  const parsed = createInstanceBody.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Invalid request body", {
      issues: parsed.error.flatten(),
    });
    return;
  }

  try {
    const record = await doService.createInstance(
      tenantId,
      req.params.objectName!,
      parsed.data,
      userId,
    );

    publishAuditEvent(
      createAuditEvent({
        tenantId,
        userId,
        sessionId: (req.headers["x-session-id"] as string) ?? "",
        action: "dynamic-objects.instance.create",
        category: AuditCategory.PLATFORM,
        resourceType: `custom_object.${req.params.objectName}`,
        resourceId: record.id as string,
        outcome: AuditOutcome.SUCCESS,
        severity: AuditSeverity.INFO,
        metadata: { objectName: req.params.objectName },
      }),
    );

    res.status(201).json(record);
  } catch (err) {
    const msg = String(err);
    if (msg.startsWith("SCHEMA_NOT_FOUND")) {
      errorResponse(res, 404, "SCHEMA_NOT_FOUND", "Object type not found");
    } else if (msg.startsWith("VALIDATION_FAILED:")) {
      errorResponse(
        res,
        422,
        "VALIDATION_FAILED",
        msg.replace("VALIDATION_FAILED:", ""),
      );
    } else {
      errorResponse(res, 500, "INTERNAL_ERROR", "Failed to create record", {
        err: msg,
      });
    }
  }
});

// GET /api/dynamic-objects/:objectName/records/:id — get record
dynamicObjectsRouter.get("/:objectName/records/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");
    return;
  }

  try {
    const record = await doService.getInstance(
      tenantId,
      req.params.objectName!,
      req.params.id!,
    );
    if (!record) {
      errorResponse(res, 404, "NOT_FOUND", "Record not found");
      return;
    }
    res.json(record);
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to get record", {
      err: String(err),
    });
  }
});

// PATCH /api/dynamic-objects/:objectName/records/:id — update record
dynamicObjectsRouter.patch("/:objectName/records/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");
    return;
  }

  const userId = getUserId(req);
  const parsed = updateInstanceBody.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Invalid request body", {
      issues: parsed.error.flatten(),
    });
    return;
  }

  try {
    const updated = await doService.updateInstance(
      tenantId,
      req.params.objectName!,
      req.params.id!,
      parsed.data,
    );

    publishAuditEvent(
      createAuditEvent({
        tenantId,
        userId,
        sessionId: (req.headers["x-session-id"] as string) ?? "",
        action: "dynamic-objects.instance.update",
        category: AuditCategory.PLATFORM,
        resourceType: `custom_object.${req.params.objectName}`,
        resourceId: req.params.id!,
        outcome: AuditOutcome.SUCCESS,
        severity: AuditSeverity.INFO,
        metadata: { objectName: req.params.objectName },
      }),
    );

    res.json(updated);
  } catch (err) {
    const msg = String(err);
    if (msg.startsWith("SCHEMA_NOT_FOUND")) {
      errorResponse(res, 404, "SCHEMA_NOT_FOUND", "Object type not found");
    } else if (msg.startsWith("RECORD_NOT_FOUND")) {
      errorResponse(res, 404, "RECORD_NOT_FOUND", "Record not found");
    } else if (msg.startsWith("VALIDATION_FAILED:")) {
      errorResponse(
        res,
        422,
        "VALIDATION_FAILED",
        msg.replace("VALIDATION_FAILED:", ""),
      );
    } else {
      errorResponse(res, 500, "INTERNAL_ERROR", "Failed to update record", {
        err: msg,
      });
    }
  }
});

// DELETE /api/dynamic-objects/:objectName/records/:id — soft-delete record
dynamicObjectsRouter.delete("/:objectName/records/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");
    return;
  }

  const userId = getUserId(req);

  try {
    // Snapshot into recycle bin before hard delete so records can be restored.
    const [instance] = await db
      .select()
      .from(configCustomObjectInstancesTable)
      .where(
        and(
          eq(configCustomObjectInstancesTable.tenantId, tenantId),
          eq(configCustomObjectInstancesTable.id, req.params.id!),
        ),
      )
      .limit(1);

    if (instance) {
      await recycleBin.softDelete({
        entityType: `custom_object.${req.params.objectName}`,
        entityId: instance.id,
        originalTable: "config_custom_object_instances",
        originalData: instance as unknown as Record<string, unknown>,
        tenantId,
        userId,
      });
    }

    const deleted = await doService.deleteInstance(
      tenantId,
      req.params.objectName!,
      req.params.id!,
    );
    if (!deleted) {
      errorResponse(res, 404, "NOT_FOUND", "Record not found");
      return;
    }

    publishAuditEvent(
      createAuditEvent({
        tenantId,
        userId,
        sessionId: (req.headers["x-session-id"] as string) ?? "",
        action: "dynamic-objects.instance.delete",
        category: AuditCategory.PLATFORM,
        resourceType: `custom_object.${req.params.objectName}`,
        resourceId: req.params.id!,
        outcome: AuditOutcome.SUCCESS,
        severity: AuditSeverity.INFO,
        metadata: { objectName: req.params.objectName },
      }),
    );

    res.status(204).send();
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to delete record", {
      err: String(err),
    });
  }
});

// GET /api/dynamic-objects/:objectName/search?q= — full-text search
dynamicObjectsRouter.get("/:objectName/search", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");
    return;
  }

  const query = (req.query.q as string) ?? "";
  if (!query.trim()) {
    errorResponse(res, 400, "MISSING_QUERY", "Query parameter 'q' is required");
    return;
  }

  try {
    const results = await doService.searchInstances(
      tenantId,
      req.params.objectName!,
      query,
    );
    res.json(results);
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Search failed", {
      err: String(err),
    });
  }
});

// POST /api/dynamic-objects/:objectName/formula — evaluate formula against a record
dynamicObjectsRouter.post("/:objectName/formula", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");
    return;
  }

  const formulaBody = z.object({
    formula: z.string().min(1),
    record: z.record(z.unknown()),
  });

  const parsed = formulaBody.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Invalid request body", {
      issues: parsed.error.flatten(),
    });
    return;
  }

  try {
    const result = doService.evaluateFormula(parsed.data.formula, parsed.data.record);
    res.json({ result });
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Formula evaluation failed", {
      err: String(err),
    });
  }
});

// POST /api/dynamic-objects/:objectName/rollup — evaluate rollup across related records
dynamicObjectsRouter.post("/:objectName/rollup", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");
    return;
  }

  const rollupBody = z.object({
    formula: z.string().min(1),
    mainRecord: z.record(z.unknown()),
    relatedRecords: z.array(z.record(z.unknown())),
  });

  const parsed = rollupBody.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Invalid request body", {
      issues: parsed.error.flatten(),
    });
    return;
  }

  try {
    const result = doService.evaluateRollup(
      parsed.data.formula,
      parsed.data.mainRecord,
      parsed.data.relatedRecords,
    );
    res.json({ result });
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Rollup evaluation failed", {
      err: String(err),
    });
  }
});
