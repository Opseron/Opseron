import { Router, Request, Response } from "express";
import { pool } from "../../db.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const favoritesRouter = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;

favoritesRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { entityType } = req.query as Record<string, string>;
  const result = await pool.query(
    `SELECT * FROM crm_favorites WHERE tenant_id=$1 AND user_id=$2 AND ($3::text IS NULL OR entity_type=$3) ORDER BY created_at DESC`,
    [tenantId, uid(req), entityType ?? null],
  );
  res.json(result.rows);
});

favoritesRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { entityType, entityId } = req.body as Record<string, unknown>;
  if (!entityType || !entityId) return errorResponse(res, 400, "VALIDATION_ERROR", "entityType and entityId are required");
  const result = await pool.query(
    `INSERT INTO crm_favorites (tenant_id, user_id, entity_type, entity_id) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id, entity_type, entity_id) DO UPDATE SET created_at=crm_favorites.created_at RETURNING *`,
    [tenantId, uid(req), entityType, entityId],
  );
  res.status(201).json(result.rows[0]);
});

favoritesRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const result = await pool.query(`DELETE FROM crm_favorites WHERE tenant_id=$1 AND user_id=$2 AND id=$3 RETURNING id`, [tenantId, uid(req), req.params.id]);
  if (!result.rows[0]) return errorResponse(res, 404, "NOT_FOUND", "Favorite not found");
  res.status(204).send();
});