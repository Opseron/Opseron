import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import { developerEtlPipelinesTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const etlPipelinesRouter = Router();

const createSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  sourceConnectorId: z.string().uuid().optional(),
  targetConnectorId: z.string().uuid().optional(),
  config: z.record(z.unknown()).optional(),
  schedule: z.string().optional(),
  status: z.string().optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  sourceConnectorId: z.string().uuid().optional(),
  targetConnectorId: z.string().uuid().optional(),
  config: z.record(z.unknown()).optional(),
  schedule: z.string().optional(),
  status: z.string().optional(),
});

// GET /etl-pipelines
etlPipelinesRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");

  const rows = await db
    .select()
    .from(developerEtlPipelinesTable)
    .where(eq(developerEtlPipelinesTable.tenantId, tenantId));

  return res.json(rows);
});

// GET /etl-pipelines/:id
etlPipelinesRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");

  const [row] = await db
    .select()
    .from(developerEtlPipelinesTable)
    .where(
      and(
        eq(developerEtlPipelinesTable.id, req.params.id as string),
        eq(developerEtlPipelinesTable.tenantId, tenantId),
      ),
    );

  if (!row) return errorResponse(res, 404, "NOT_FOUND", "ETL pipeline not found");
  return res.json(row);
});

// POST /etl-pipelines
etlPipelinesRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");
  if (!userId) return errorResponse(res, 400, "MISSING_USER", "Missing x-user-id header");

  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Invalid request body", { errors: parsed.error.flatten() });

  const [row] = await db
    .insert(developerEtlPipelinesTable)
    .values({ ...parsed.data, tenantId, createdById: userId })
    .returning();

  emitAuditEvent(tenantId, userId, "CREATE", "etl-pipeline", row.id, "developer-service");

  return res.status(201).json(row);
});

// PATCH /etl-pipelines/:id
etlPipelinesRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");

  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Invalid request body", { errors: parsed.error.flatten() });

  const [updated] = await db
    .update(developerEtlPipelinesTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(developerEtlPipelinesTable.id, req.params.id as string),
        eq(developerEtlPipelinesTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "ETL pipeline not found");

  emitAuditEvent(tenantId, userId ?? null, "UPDATE", "etl-pipeline", updated.id, "developer-service");

  return res.json(updated);
});

// DELETE /etl-pipelines/:id
etlPipelinesRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");

  const [deleted] = await db
    .delete(developerEtlPipelinesTable)
    .where(
      and(
        eq(developerEtlPipelinesTable.id, req.params.id as string),
        eq(developerEtlPipelinesTable.tenantId, tenantId),
      ),
    )
    .returning({ id: developerEtlPipelinesTable.id });

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "ETL pipeline not found");

  emitAuditEvent(tenantId, userId ?? null, "DELETE", "etl-pipeline", deleted.id, "developer-service");

  return res.json({ success: true });
});
