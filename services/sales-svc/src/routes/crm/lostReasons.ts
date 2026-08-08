import { Router, Request, Response } from "express";
import { pool } from "../../db.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const lostReasonsRouter = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

lostReasonsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const activeOnly = req.query.active !== "false";
  const result = await pool.query(`SELECT * FROM crm_lost_reasons WHERE tenant_id=$1 AND ($2::boolean=FALSE OR is_active=TRUE) ORDER BY category NULLS LAST, label ASC`, [tenantId, activeOnly]);
  res.json(result.rows);
});

lostReasonsRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { code, label, category, isActive = true } = req.body as Record<string, unknown>;
  if (!code || !label) return errorResponse(res, 400, "VALIDATION_ERROR", "code and label are required");
  const result = await pool.query(
    `INSERT INTO crm_lost_reasons (tenant_id, code, label, category, is_active) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (tenant_id, code) DO UPDATE SET label=EXCLUDED.label, category=EXCLUDED.category, is_active=EXCLUDED.is_active RETURNING *`,
    [tenantId, code, label, category ?? null, isActive],
  );
  res.status(201).json(result.rows[0]);
});

lostReasonsRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { label, category, isActive } = req.body as Record<string, unknown>;
  const result = await pool.query(`UPDATE crm_lost_reasons SET label=COALESCE($3,label), category=COALESCE($4,category), is_active=COALESCE($5,is_active) WHERE tenant_id=$1 AND id=$2 RETURNING *`, [tenantId, req.params.id, label ?? null, category ?? null, isActive ?? null]);
  if (!result.rows[0]) return errorResponse(res, 404, "NOT_FOUND", "Lost reason not found");
  res.json(result.rows[0]);
});

lostReasonsRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const result = await pool.query(`DELETE FROM crm_lost_reasons WHERE tenant_id=$1 AND id=$2 RETURNING *`, [tenantId, req.params.id]);
  if (!result.rows[0]) return errorResponse(res, 404, "NOT_FOUND", "Lost reason not found");
  res.json(result.rows[0]);
});