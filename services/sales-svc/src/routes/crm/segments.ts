import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { crmSegmentsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const segmentsRouter = Router();

const createSegmentSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional().nullable(),
  color: z.string().optional().nullable(),
});

const patchSegmentSchema = createSegmentSchema.partial();

segmentsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const segments = await db
    .select()
    .from(crmSegmentsTable)
    .where(eq(crmSegmentsTable.tenantId, tenantId))
    .orderBy(crmSegmentsTable.name);

  return res.json(segments);
});

segmentsRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const id = String(req.params.id);
  const [segment] = await db
    .select()
    .from(crmSegmentsTable)
    .where(and(eq(crmSegmentsTable.id, id), eq(crmSegmentsTable.tenantId, tenantId)))
    .limit(1);

  if (!segment) return errorResponse(res, 404, "NOT_FOUND", "Segment not found");
  return res.json(segment);
});

segmentsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createSegmentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [segment] = await db
    .insert(crmSegmentsTable)
    .values({ ...parsed.data, tenantId })
    .returning();

  return res.status(201).json(segment);
});

segmentsRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = patchSegmentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const id = String(req.params.id);
  const [updated] = await db
    .update(crmSegmentsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(crmSegmentsTable.id, id), eq(crmSegmentsTable.tenantId, tenantId)))
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "Segment not found");
  return res.json(updated);
});

segmentsRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const id = String(req.params.id);
  const [deleted] = await db
    .delete(crmSegmentsTable)
    .where(and(eq(crmSegmentsTable.id, id), eq(crmSegmentsTable.tenantId, tenantId)))
    .returning({ id: crmSegmentsTable.id });

  if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "Segment not found");
  return res.json({ success: true, id });
});
