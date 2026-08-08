import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import { developerConnectorsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const connectorsRouter = Router();

const createSchema = z.object({
  name: z.string().min(1),
  connectorType: z.string().min(1),
  config: z.record(z.unknown()).optional(),
  isActive: z.boolean().optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  connectorType: z.string().min(1).optional(),
  config: z.record(z.unknown()).optional(),
  isActive: z.boolean().optional(),
});

// GET /connectors
connectorsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");

  const rows = await db
    .select()
    .from(developerConnectorsTable)
    .where(eq(developerConnectorsTable.tenantId, tenantId));

  return res.json(rows);
});

// GET /connectors/:id
connectorsRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");

  const [row] = await db
    .select()
    .from(developerConnectorsTable)
    .where(
      and(
        eq(developerConnectorsTable.id, req.params.id as string),
        eq(developerConnectorsTable.tenantId, tenantId),
      ),
    );

  if (!row) return errorResponse(res, 404, "NOT_FOUND", "Connector not found");
  return res.json(row);
});

// POST /connectors
connectorsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");
  if (!userId) return errorResponse(res, 400, "MISSING_USER", "Missing x-user-id header");

  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Invalid request body", { errors: parsed.error.flatten() });

  const [row] = await db
    .insert(developerConnectorsTable)
    .values({ ...parsed.data, tenantId, createdById: userId })
    .returning();

  emitAuditEvent(tenantId, userId, "CREATE", "connector", row.id, "developer-service");

  return res.status(201).json(row);
});

// PATCH /connectors/:id
connectorsRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");

  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Invalid request body", { errors: parsed.error.flatten() });

  const [updated] = await db
    .update(developerConnectorsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(developerConnectorsTable.id, req.params.id as string),
        eq(developerConnectorsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "Connector not found");

  emitAuditEvent(tenantId, userId ?? null, "UPDATE", "connector", updated.id, "developer-service");

  return res.json(updated);
});

// DELETE /connectors/:id
connectorsRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "MISSING_TENANT", "Missing x-tenant-id header");

  const [deleted] = await db
    .delete(developerConnectorsTable)
    .where(
      and(
        eq(developerConnectorsTable.id, req.params.id as string),
        eq(developerConnectorsTable.tenantId, tenantId),
      ),
    )
    .returning({ id: developerConnectorsTable.id });

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "Connector not found");

  emitAuditEvent(tenantId, userId ?? null, "DELETE", "connector", deleted.id, "developer-service");

  return res.json({ success: true });
});
