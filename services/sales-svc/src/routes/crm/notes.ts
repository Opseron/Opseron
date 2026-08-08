import { Router, Request, Response } from "express";
import { pool } from "../../db.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const notesRouter = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;

notesRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { entityType, entityId, limit = "100" } = req.query as Record<string, string>;
  const result = await pool.query(
    `SELECT * FROM crm_notes WHERE tenant_id=$1 AND ($2::text IS NULL OR entity_type=$2) AND ($3::uuid IS NULL OR entity_id=$3) ORDER BY is_pinned DESC, created_at DESC LIMIT $4`,
    [tenantId, entityType ?? null, entityId ?? null, Math.min(parseInt(limit, 10) || 100, 200)],
  );
  res.json(result.rows);
});

notesRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { entityType, entityId, body, isPinned = false, mentions = [] } = req.body as Record<string, unknown>;
  if (!entityType || !entityId || !body) return errorResponse(res, 400, "VALIDATION_ERROR", "entityType, entityId, and body are required");
  const result = await pool.query(
    `INSERT INTO crm_notes (tenant_id, entity_type, entity_id, author_id, body, is_pinned, mentions) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [tenantId, entityType, entityId, uid(req), body, isPinned, mentions],
  );
  await pool.query(`INSERT INTO crm_activity_log (tenant_id, actor_id, entity_type, entity_id, verb, context) VALUES ($1,$2,$3,$4,'note_added',$5)`, [tenantId, uid(req), entityType, entityId, { noteId: result.rows[0].id }]);
  res.status(201).json(result.rows[0]);
});

notesRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { body, isPinned, mentions } = req.body as Record<string, unknown>;
  const result = await pool.query(
    `UPDATE crm_notes SET body=COALESCE($3, body), is_pinned=COALESCE($4, is_pinned), mentions=COALESCE($5, mentions), updated_at=NOW() WHERE tenant_id=$1 AND id=$2 RETURNING *`,
    [tenantId, req.params.id, body ?? null, isPinned ?? null, mentions ?? null],
  );
  if (!result.rows[0]) return errorResponse(res, 404, "NOT_FOUND", "Note not found");
  res.json(result.rows[0]);
});

notesRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const result = await pool.query(`DELETE FROM crm_notes WHERE tenant_id=$1 AND id=$2 RETURNING id`, [tenantId, req.params.id]);
  if (!result.rows[0]) return errorResponse(res, 404, "NOT_FOUND", "Note not found");
  res.status(204).send();
});