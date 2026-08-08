import { Router, Request, Response } from "express";
import { eq, and, or, SQL } from "drizzle-orm";
import { db } from "../db.js";
import { serviceSavedViewsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const savedViewsRouter = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;

savedViewsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { entityType } = req.query as Record<string, string>;
  const conditions: SQL[] = [eq(serviceSavedViewsTable.tenantId, tenantId)];
  if (entityType) conditions.push(eq(serviceSavedViewsTable.entityType, entityType));
  const orClause = or(eq(serviceSavedViewsTable.isShared, true), eq(serviceSavedViewsTable.userId, uid(req) || ""));
  if (orClause) conditions.push(orClause);
  const rows = await db.select().from(serviceSavedViewsTable).where(and(...conditions))
    .orderBy(serviceSavedViewsTable.isDefault, serviceSavedViewsTable.name);
  res.json(rows);
});

savedViewsRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { entityType, name, filters: f, sort: s, columns: c, isDefault, isShared } = req.body as Record<string, unknown>;
  if (!entityType || !name) return errorResponse(res, 400, "VALIDATION_ERROR", "entityType and name are required");
  const [row] = await db.insert(serviceSavedViewsTable).values([{
    tenantId,
    userId: isShared ? null : uid(req) || null,
    entityType: entityType as string,
    name: name as string,
    filters: JSON.stringify(f ?? {}),
    sort: JSON.stringify(s ?? []),
    columns: JSON.stringify(c ?? []),
    isDefault: isDefault === true,
    isShared: isShared === true,
  }]).returning();
  res.status(201).json(row);
});

savedViewsRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const body = req.body as Record<string, unknown>;
  const id = req.params.id as string;
  const [row] = await db.update(serviceSavedViewsTable).set({
    ...(body["name"] !== undefined && { name: body["name"] as string }),
    ...(body["filters"] !== undefined && { filters: JSON.stringify(body["filters"]) as string }),
    ...(body["sort"] !== undefined && { sort: JSON.stringify(body["sort"]) as string }),
    ...(body["columns"] !== undefined && { columns: JSON.stringify(body["columns"]) as string }),
    ...(body["isDefault"] !== undefined && { isDefault: body["isDefault"] === true }),
    ...(body["isShared"] !== undefined && { isShared: body["isShared"] === true }),
    updatedAt: new Date(),
  })
    .where(and(eq(serviceSavedViewsTable.tenantId, tenantId), eq(serviceSavedViewsTable.id, id)))
    .returning();
  if (!row) return errorResponse(res, 404, "NOT_FOUND", "Saved view not found");
  res.json(row);
});

savedViewsRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const id = req.params.id as string;
  const [row] = await db.delete(serviceSavedViewsTable)
    .where(and(eq(serviceSavedViewsTable.tenantId, tenantId), eq(serviceSavedViewsTable.id, id)))
    .returning({ id: serviceSavedViewsTable.id });
  if (!row) return errorResponse(res, 404, "NOT_FOUND", "Saved view not found");
  res.status(204).send();
});
