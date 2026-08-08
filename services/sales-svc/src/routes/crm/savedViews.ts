import { Router, Request, Response } from "express";
import { pool } from "../../db.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const savedViewsRouter = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;

savedViewsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { entityType } = req.query as Record<string, string>;
  const result = await pool.query(
    `SELECT * FROM crm_saved_views WHERE tenant_id=$1 AND ($2::text IS NULL OR entity_type=$2) AND (is_shared=TRUE OR user_id=$3) ORDER BY is_default DESC, name ASC`,
    [tenantId, entityType ?? null, uid(req) || null],
  );
  res.json(result.rows);
});

savedViewsRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { entityType, name, filters = {}, sort = [], columns = [], isDefault = false, isShared = false } = req.body as Record<string, unknown>;
  if (!entityType || !name) return errorResponse(res, 400, "VALIDATION_ERROR", "entityType and name are required");
  const result = await pool.query(
    `INSERT INTO crm_saved_views (tenant_id, user_id, entity_type, name, filters, sort, columns, is_default, is_shared) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [tenantId, isShared ? null : uid(req), entityType, name, filters, sort, columns, isDefault, isShared],
  );
  res.status(201).json(result.rows[0]);
});

savedViewsRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { name, filters, sort, columns, isDefault, isShared } = req.body as Record<string, unknown>;

  // Ownership enforcement: a user may mutate only views they own, shared views
  // (is_shared=TRUE), or any view when privileged. Exists-but-not-owned → 403.
  const requesterId = uid(req) ?? null;
  const role = req.headers["x-user-role"] as string | undefined;
  const isPrivileged = ["admin", "super_admin", "tenant_owner", "branch-manager", "manager"].includes(role ?? "");

  const existing = await pool.query<{ id: string; user_id: string | null; is_shared: boolean }>(
    `SELECT id, user_id, is_shared FROM crm_saved_views WHERE tenant_id=$1 AND id=$2`,
    [tenantId, req.params.id],
  );
  const view = existing.rows[0];
  if (!view) return errorResponse(res, 404, "NOT_FOUND", "Saved view not found");
  if (!isPrivileged && view.user_id !== null && view.user_id !== requesterId && !view.is_shared) {
    return errorResponse(res, 403, "FORBIDDEN", "Not the owner of this saved view");
  }

  const result = await pool.query(
    `UPDATE crm_saved_views SET name=COALESCE($3,name), filters=COALESCE($4,filters), sort=COALESCE($5,sort), columns=COALESCE($6,columns), is_default=COALESCE($7,is_default), is_shared=COALESCE($8,is_shared), updated_at=NOW() WHERE tenant_id=$1 AND id=$2 RETURNING *`,
    [tenantId, req.params.id, name ?? null, filters ?? null, sort ?? null, columns ?? null, isDefault ?? null, isShared ?? null],
  );
  if (!result.rows[0]) return errorResponse(res, 404, "NOT_FOUND", "Saved view not found");
  res.json(result.rows[0]);
});

savedViewsRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const requesterId = uid(req) ?? null;
  const role = req.headers["x-user-role"] as string | undefined;
  const isPrivileged = ["admin", "super_admin", "tenant_owner", "branch-manager", "manager"].includes(role ?? "");

  const existing = await pool.query<{ id: string; user_id: string | null; is_shared: boolean }>(
    `SELECT id, user_id, is_shared FROM crm_saved_views WHERE tenant_id=$1 AND id=$2`,
    [tenantId, req.params.id],
  );
  const view = existing.rows[0];
  if (!view) return errorResponse(res, 404, "NOT_FOUND", "Saved view not found");
  if (!isPrivileged && view.user_id !== null && view.user_id !== requesterId && !view.is_shared) {
    return errorResponse(res, 403, "FORBIDDEN", "Not the owner of this saved view");
  }

  const result = await pool.query(`DELETE FROM crm_saved_views WHERE tenant_id=$1 AND id=$2 RETURNING id`, [tenantId, req.params.id]);
  if (!result.rows[0]) return errorResponse(res, 404, "NOT_FOUND", "Saved view not found");
  res.status(204).send();
});