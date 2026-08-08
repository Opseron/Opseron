import { Router, Request, Response } from "express";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import { serviceFavoritesTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const favoritesRouter = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;

favoritesRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { entityType } = req.query as Record<string, string>;
  const conditions = [eq(serviceFavoritesTable.tenantId, tenantId), eq(serviceFavoritesTable.userId, uid(req))];
  if (entityType) conditions.push(eq(serviceFavoritesTable.entityType, entityType));
  const rows = await db.select().from(serviceFavoritesTable).where(and(...conditions))
    .orderBy(serviceFavoritesTable.createdAt);
  res.json(rows);
});

favoritesRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { entityType, entityId } = req.body as Record<string, unknown>;
  if (!entityType || !entityId) return errorResponse(res, 400, "VALIDATION_ERROR", "entityType and entityId are required");
  try {
    const [row] = await db.insert(serviceFavoritesTable).values([{
      tenantId, userId: uid(req), entityType: entityType as string, entityId: entityId as string,
    }]).returning();
    res.status(201).json(row);
  } catch {
    const existing = await db.select().from(serviceFavoritesTable).where(
      and(eq(serviceFavoritesTable.tenantId, tenantId), eq(serviceFavoritesTable.userId, uid(req)),
        eq(serviceFavoritesTable.entityType, entityType as string), eq(serviceFavoritesTable.entityId, entityId as string)),
    ).limit(1);
    res.status(200).json(existing[0]);
  }
});

favoritesRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const id = req.params.id as string;
  const [row] = await db.delete(serviceFavoritesTable)
    .where(and(eq(serviceFavoritesTable.tenantId, tenantId), eq(serviceFavoritesTable.userId, uid(req)), eq(serviceFavoritesTable.id, id)))
    .returning({ id: serviceFavoritesTable.id });
  if (!row) return errorResponse(res, 404, "NOT_FOUND", "Favorite not found");
  res.status(204).send();
});
