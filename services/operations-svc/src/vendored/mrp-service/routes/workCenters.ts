import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, gt, asc } from "drizzle-orm";
import { db } from "../db.js";
import {
  mrpWorkCentersTable,
  mrpRoutingsTable,
  mrpRoutingOperationsTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const workCentersRouter = Router();
export const routingsRouter = Router();

// ─── Schemas ──────────────────────────────────────────────────────────────────

const workCenterSchema = z.object({
  name: z.string().min(1),
  code: z.string().min(1),
  capacityPerHour: z.number().positive().default(1),
  costPerHour: z.number().positive().optional(),
  currency: z.string().length(3).default("USD"),
  calendarId: z.string().uuid().optional(),
  isActive: z.boolean().default(true),
});

const routingSchema = z.object({
  name: z.string().min(1),
  productSkuId: z.string().uuid(),
  isActive: z.boolean().default(true),
});

const routingOperationSchema = z.object({
  sequence: z.number().int().positive(),
  operationName: z.string().min(1),
  workCenterId: z.string().uuid(),
  setupTimeMinutes: z.number().int().nonnegative().default(0),
  cycleTimeMinutes: z.number().int().nonnegative().default(0),
});

// ─── Work Centers CRUD ────────────────────────────────────────────────────────

workCentersRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { cursor, limit = "50" } = req.query as Record<string, string | undefined>;
  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
  const conditions = [eq(mrpWorkCentersTable.tenantId, tenantId)];
  if (cursor) conditions.push(gt(mrpWorkCentersTable.id, cursor));

  const rows = await db
    .select()
    .from(mrpWorkCentersTable)
    .where(and(...conditions))
    .orderBy(asc(mrpWorkCentersTable.id))
    .limit(limitNum);

  const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
  return res.json({ items: rows, nextCursor });
});

workCentersRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = workCenterSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { name, code, capacityPerHour, costPerHour, currency, calendarId, isActive } = parsed.data;

  const [row] = await db
    .insert(mrpWorkCentersTable)
    .values({
      tenantId,
      name,
      code,
      capacityPerHour: String(capacityPerHour),
      costPerHour: costPerHour != null ? String(costPerHour) : null,
      currency,
      calendarId: calendarId ?? null,
      isActive,
    })
    .returning();

  return res.status(201).json(row);
});

workCentersRouter.get("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [row] = await db
    .select()
    .from(mrpWorkCentersTable)
    .where(
      and(
        eq(mrpWorkCentersTable.id, req.params["id"] as string),
        eq(mrpWorkCentersTable.tenantId, tenantId),
      ),
    );

  if (!row) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(row);
});

workCentersRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = workCenterSchema.partial().safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  const d = parsed.data;
  if (d.name !== undefined) updates["name"] = d.name;
  if (d.code !== undefined) updates["code"] = d.code;
  if (d.capacityPerHour !== undefined) updates["capacityPerHour"] = String(d.capacityPerHour);
  if (d.costPerHour !== undefined) updates["costPerHour"] = String(d.costPerHour);
  if (d.currency !== undefined) updates["currency"] = d.currency;
  if (d.calendarId !== undefined) updates["calendarId"] = d.calendarId;
  if (d.isActive !== undefined) updates["isActive"] = d.isActive;

  const [updated] = await db
    .update(mrpWorkCentersTable)
    .set(updates)
    .where(
      and(
        eq(mrpWorkCentersTable.id, req.params["id"] as string),
        eq(mrpWorkCentersTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(updated);
});

workCentersRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [deleted] = await db
    .delete(mrpWorkCentersTable)
    .where(
      and(
        eq(mrpWorkCentersTable.id, req.params["id"] as string),
        eq(mrpWorkCentersTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json({ deleted: true, id: deleted.id });
});

// ─── Routings CRUD ────────────────────────────────────────────────────────────

routingsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { cursor, limit = "50" } = req.query as Record<string, string | undefined>;
  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
  const conditions = [eq(mrpRoutingsTable.tenantId, tenantId)];
  if (cursor) conditions.push(gt(mrpRoutingsTable.id, cursor));

  const rows = await db
    .select()
    .from(mrpRoutingsTable)
    .where(and(...conditions))
    .orderBy(asc(mrpRoutingsTable.id))
    .limit(limitNum);

  const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
  return res.json({ items: rows, nextCursor });
});

routingsRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = routingSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [row] = await db
    .insert(mrpRoutingsTable)
    .values({ tenantId, ...parsed.data })
    .returning();

  return res.status(201).json(row);
});

routingsRouter.get("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [routing] = await db
    .select()
    .from(mrpRoutingsTable)
    .where(
      and(
        eq(mrpRoutingsTable.id, req.params["id"] as string),
        eq(mrpRoutingsTable.tenantId, tenantId),
      ),
    );

  if (!routing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const operations = await db
    .select()
    .from(mrpRoutingOperationsTable)
    .where(eq(mrpRoutingOperationsTable.routingId, routing.id));

  return res.json({ ...routing, operations });
});

routingsRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = routingSchema.partial().safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [updated] = await db
    .update(mrpRoutingsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(mrpRoutingsTable.id, req.params["id"] as string),
        eq(mrpRoutingsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(updated);
});

routingsRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [deleted] = await db
    .delete(mrpRoutingsTable)
    .where(
      and(
        eq(mrpRoutingsTable.id, req.params["id"] as string),
        eq(mrpRoutingsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json({ deleted: true, id: deleted.id });
});

// ─── Routing Operations ───────────────────────────────────────────────────────

routingsRouter.post("/:id/operations", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [routing] = await db
    .select()
    .from(mrpRoutingsTable)
    .where(
      and(
        eq(mrpRoutingsTable.id, req.params["id"] as string),
        eq(mrpRoutingsTable.tenantId, tenantId),
      ),
    );

  if (!routing) return errorResponse(res, 404, "NOT_FOUND", "ROUTING_NOT_FOUND");

  const parsed = routingOperationSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [op] = await db
    .insert(mrpRoutingOperationsTable)
    .values({ routingId: routing.id, tenantId, ...parsed.data })
    .returning();

  return res.status(201).json(op);
});

routingsRouter.patch("/:id/operations/:opId", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = routingOperationSchema.partial().safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [updated] = await db
    .update(mrpRoutingOperationsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(mrpRoutingOperationsTable.id, req.params["opId"] as string),
        eq(mrpRoutingOperationsTable.routingId, req.params["id"] as string),
        eq(mrpRoutingOperationsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json(updated);
});

routingsRouter.delete("/:id/operations/:opId", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [deleted] = await db
    .delete(mrpRoutingOperationsTable)
    .where(
      and(
        eq(mrpRoutingOperationsTable.id, req.params["opId"] as string),
        eq(mrpRoutingOperationsTable.routingId, req.params["id"] as string),
        eq(mrpRoutingOperationsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  return res.json({ deleted: true, id: deleted.id });
});
