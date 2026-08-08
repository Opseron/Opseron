import { Router, Request, Response } from "express";
import { pool } from "../../db.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { z } from "zod";

export const tasksRouter = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;

/* ── Zod schemas (values mirror crm_tasks DDL defaults + handler usage) ── */
const createTaskSchema = z.object({
  title: z.string().min(1),
  entityType: z.string().optional(),
  entityId: z.string().uuid().optional(),
  description: z.string().optional(),
  assigneeId: z.string().uuid().optional(),
  dueAt: z.coerce.date().optional(),
  priority: z.enum(["low", "normal", "high"]).optional().default("normal"),
});

const updateTaskSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  assigneeId: z.string().uuid().optional(),
  dueAt: z.coerce.date().optional(),
  priority: z.enum(["low", "normal", "high"]).optional(),
  status: z.enum(["open", "in_progress", "done", "completed"]).optional(),
});

tasksRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { status, assigneeId, entityType, entityId } = req.query as Record<string, string>;
  const result = await pool.query(
    `SELECT * FROM crm_tasks WHERE tenant_id=$1 AND ($2::text IS NULL OR status=$2) AND ($3::uuid IS NULL OR assignee_id=$3) AND ($4::text IS NULL OR entity_type=$4) AND ($5::uuid IS NULL OR entity_id=$5) ORDER BY due_at NULLS LAST, created_at DESC LIMIT 200`,
    [tenantId, status ?? null, assigneeId ?? null, entityType ?? null, entityId ?? null],
  );
  res.json(result.rows);
});

tasksRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createTaskSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten());
  const { entityType, entityId, title, description, assigneeId, dueAt, priority } = parsed.data;
  const result = await pool.query(
    `INSERT INTO crm_tasks (tenant_id, entity_type, entity_id, title, description, assignee_id, due_at, priority, created_by_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [tenantId, entityType ?? null, entityId ?? null, title, description ?? null, assigneeId ?? null, dueAt ?? null, priority, uid(req)],
  );
  res.status(201).json(result.rows[0]);
});

tasksRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = updateTaskSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten());
  const { title, description, assigneeId, dueAt, priority, status } = parsed.data;
  const completedAt = status === "done" || status === "completed" ? new Date() : null;
  const result = await pool.query(
    `UPDATE crm_tasks SET title=COALESCE($3,title), description=COALESCE($4,description), assignee_id=COALESCE($5,assignee_id), due_at=COALESCE($6,due_at), priority=COALESCE($7,priority), status=COALESCE($8,status), completed_at=COALESCE($9,completed_at), updated_at=NOW() WHERE tenant_id=$1 AND id=$2 RETURNING *`,
    [tenantId, req.params.id, title ?? null, description ?? null, assigneeId ?? null, dueAt ?? null, priority ?? null, status ?? null, completedAt],
  );
  if (!result.rows[0]) return errorResponse(res, 404, "NOT_FOUND", "Task not found");
  res.json(result.rows[0]);
});

tasksRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = tid(req); if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const result = await pool.query(`DELETE FROM crm_tasks WHERE tenant_id=$1 AND id=$2 RETURNING id`, [tenantId, req.params.id]);
  if (!result.rows[0]) return errorResponse(res, 404, "NOT_FOUND", "Task not found");
  res.status(204).send();
});