import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, sql, or, isNull } from "drizzle-orm";
import { db } from "../db.js";
import {
  procurementPurchaseRequestsTable,
  procurementPurchaseOrdersTable,
} from "../schema/index.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { publishPurchaseRequestSubmitted } from "../kafka/producer.js";

export const purchaseRequestsRouter = Router();

const createPrSchema = z.object({
  requesterId: z.string().uuid(),
  estimatedCost: z.string().optional(),
  currency: z.string().default("USD"),
  justification: z.string().optional(),
  items: z.array(z.object({
    description: z.string().min(1),
    quantity: z.number().int().positive(),
    estimatedUnitCost: z.number().positive().optional(),
  })).optional(),
});

// GET /purchase-requests
purchaseRequestsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const { cursor, limit = "50" } = req.query as Record<string, string | undefined>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));

    const conditions = [eq(procurementPurchaseRequestsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(procurementPurchaseRequestsTable.branchId, branchIdStr), isNull(procurementPurchaseRequestsTable.branchId)));
    if (cursor) conditions.push(sql`${procurementPurchaseRequestsTable.id} > ${cursor}` as ReturnType<typeof eq>);

    const rows = await db
      .select()
      .from(procurementPurchaseRequestsTable)
      .where(and(...conditions))
      .orderBy(procurementPurchaseRequestsTable.id)
      .limit(limitNum);

    const nextCursor = rows.length === limitNum ? (rows.at(-1)?.id ?? null) : null;
    return res.json({ items: rows, nextCursor });
  } catch (err) {
    console.error("[procurement-service] GET /purchase-requests error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// POST /purchase-requests
purchaseRequestsRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createPrSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { items: _items, ...data } = parsed.data;

  const [pr] = await db
    .insert(procurementPurchaseRequestsTable)
    .values({ ...data, tenantId, status: "draft", branchId: (req.headers["x-branch-id"] as string | undefined) ?? null })
    .returning();

  return res.status(201).json(pr);
});

// GET /purchase-requests/:id
purchaseRequestsRouter.get("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
  const conditions = [eq(procurementPurchaseRequestsTable.id, req.params["id"] as string), eq(procurementPurchaseRequestsTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchIdStr) conditions.push(or(eq(procurementPurchaseRequestsTable.branchId, branchIdStr), isNull(procurementPurchaseRequestsTable.branchId)));

  const [pr] = await db
    .select()
    .from(procurementPurchaseRequestsTable)
    .where(
      and(...conditions),
    );

  if (!pr) return errorResponse(res, 404, "NOT_FOUND", "Purchase request not found");
  return res.json(pr);
});

// PATCH /purchase-requests/:id
const updatePrSchema = z.object({
  estimatedCost: z.string().optional(),
  currency: z.string().optional(),
  justification: z.string().optional(),
  status: z.string().optional(),
});

purchaseRequestsRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = updatePrSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [pr] = await db
    .select()
    .from(procurementPurchaseRequestsTable)
    .where(
      and(
        eq(procurementPurchaseRequestsTable.id, req.params["id"] as string),
        eq(procurementPurchaseRequestsTable.tenantId, tenantId),
      ),
    );

  if (!pr) return errorResponse(res, 404, "NOT_FOUND", "Purchase request not found");

  const updateData: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.estimatedCost !== undefined) updateData["estimatedCost"] = parsed.data.estimatedCost;
  if (parsed.data.currency !== undefined) updateData["currency"] = parsed.data.currency;
  if (parsed.data.justification !== undefined) updateData["justification"] = parsed.data.justification;
  if (parsed.data.status !== undefined) updateData["status"] = parsed.data.status;

  const [updated] = await db
    .update(procurementPurchaseRequestsTable)
    .set(updateData)
    .where(
      and(
        eq(procurementPurchaseRequestsTable.id, req.params["id"] as string),
        eq(procurementPurchaseRequestsTable.tenantId, tenantId),
      ),
    )
    .returning();

  void emitAuditEvent(tenantId, userId ?? null, "UPDATE", "purchase_request", updated!.id, "procurement-service", "success", {});
  return res.json(updated);
});

// DELETE /purchase-requests/:id
purchaseRequestsRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [pr] = await db
    .select()
    .from(procurementPurchaseRequestsTable)
    .where(
      and(
        eq(procurementPurchaseRequestsTable.id, req.params["id"] as string),
        eq(procurementPurchaseRequestsTable.tenantId, tenantId),
      ),
    );

  if (!pr) return errorResponse(res, 404, "NOT_FOUND", "Purchase request not found");
  if (pr.status !== "draft") {
    return errorResponse(res, 422, "ERROR_422", "Only draft purchase requests can be deleted");
  }

  await db
    .delete(procurementPurchaseRequestsTable)
    .where(
      and(
        eq(procurementPurchaseRequestsTable.id, req.params["id"] as string),
        eq(procurementPurchaseRequestsTable.tenantId, tenantId),
      ),
    );

  void emitAuditEvent(tenantId, userId ?? null, "DELETE", "purchase_request", pr.id, "procurement-service", "success", {});
  return res.status(204).end();
});

// POST /purchase-requests/:id/approve
purchaseRequestsRouter.post("/:id/approve", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [pr] = await db
    .select()
    .from(procurementPurchaseRequestsTable)
    .where(
      and(
        eq(procurementPurchaseRequestsTable.id, req.params["id"] as string),
        eq(procurementPurchaseRequestsTable.tenantId, tenantId),
      ),
    );

  if (!pr) return errorResponse(res, 404, "NOT_FOUND", "Purchase request not found");
  if (pr.status !== "draft" && pr.status !== "pending_approval") {
    return errorResponse(res, 422, "ERROR_422", "Purchase request cannot be approved in its current status");
  }

  const [updated] = await db
    .update(procurementPurchaseRequestsTable)
    .set({ status: "approved", approvedById: userId ?? null, updatedAt: new Date() })
    .where(
      and(
        eq(procurementPurchaseRequestsTable.id, req.params["id"] as string),
        eq(procurementPurchaseRequestsTable.tenantId, tenantId),
      ),
    )
    .returning();

  return res.json(updated);
});

// POST /purchase-requests/:id/submit
purchaseRequestsRouter.post("/:id/submit", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [pr] = await db
    .select()
    .from(procurementPurchaseRequestsTable)
    .where(
      and(
        eq(procurementPurchaseRequestsTable.id, req.params["id"] as string),
        eq(procurementPurchaseRequestsTable.tenantId, tenantId),
      ),
    );

  if (!pr) return errorResponse(res, 404, "NOT_FOUND", "Purchase request not found");
  if (pr.status !== "draft") {
    return errorResponse(res, 422, "ERROR_422", "Only draft requests can be submitted");
  }

  const [updated] = await db
    .update(procurementPurchaseRequestsTable)
    .set({ status: "pending_approval", updatedAt: new Date() })
    .where(
      and(
        eq(procurementPurchaseRequestsTable.id, req.params["id"] as string),
        eq(procurementPurchaseRequestsTable.tenantId, tenantId),
      ),
    )
    .returning();

  // Publish purchase_request.submitted event (Requirements 2.1, 2.2)
  const userId = req.headers["x-user-id"] as string | undefined;
  publishPurchaseRequestSubmitted({
    eventId: crypto.randomUUID(),
    eventType: "purchase_request.submitted",
    id: pr.id,
    tenantId,
    purchaseRequestId: pr.id,
    requestedBy: pr.requesterId ?? userId ?? "system",
    departmentId: tenantId,
    submittedAt: new Date().toISOString(),
    lineItems: [],
  }).catch(() => {});

  return res.json(updated);
});

// POST /purchase-requests/:id/convert — convert approved PR to PO
purchaseRequestsRouter.post("/:id/convert", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const convertSchema = z.object({
    vendorId: z.string().uuid(),
    deliveryAddress: z.string().optional(),
    paymentTerms: z.string().optional(),
    currency: z.string().default("USD"),
  });

  const parsed = convertSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [pr] = await db
    .select()
    .from(procurementPurchaseRequestsTable)
    .where(
      and(
        eq(procurementPurchaseRequestsTable.id, req.params["id"] as string),
        eq(procurementPurchaseRequestsTable.tenantId, tenantId),
      ),
    );

  if (!pr) return errorResponse(res, 404, "NOT_FOUND", "Purchase request not found");
  if (pr.status !== "approved") {
    return errorResponse(res, 422, "ERROR_422", "Only approved purchase requests can be converted to a PO");
  }

  const poNumber = `PO-${Date.now()}`;

  const [po] = await db
    .insert(procurementPurchaseOrdersTable)
    .values({
      tenantId,
      purchaseRequestId: pr.id,
      vendorId: parsed.data.vendorId,
      poNumber,
      deliveryAddress: parsed.data.deliveryAddress,
      paymentTerms: parsed.data.paymentTerms,
      currency: parsed.data.currency,
      status: "draft",
      branchId: pr.branchId,
    })
    .returning();

  await db
    .update(procurementPurchaseRequestsTable)
    .set({ status: "converted", convertedPoId: po!.id, updatedAt: new Date() })
    .where(eq(procurementPurchaseRequestsTable.id, pr.id));

  return res.status(201).json(po);
});
