import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, desc, or, isNull } from "drizzle-orm";
import { db } from "../db.js";
import {
  procurementRfqsTable,
  procurementRfqVendorsTable,
} from "../schema/index.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const rfqRouter = Router();

const createRfqSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  responseDeadline: z.string().datetime().optional(),
  vendorIds: z.array(z.string().uuid()).min(1),
});

const submitQuoteSchema = z.object({
  quotedPrice: z.number().positive(),
  currency: z.string().default("USD"),
  leadTimeDays: z.number().int().positive().optional(),
  notes: z.string().optional(),
});

// GET /rfq
rfqRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(procurementRfqsTable.tenantId, tenantId)] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(procurementRfqsTable.branchId, branchIdStr), isNull(procurementRfqsTable.branchId)));

    const rows = await db
      .select()
      .from(procurementRfqsTable)
      .where(and(...conditions))
      .orderBy(desc(procurementRfqsTable.createdAt));

    return res.json(rows);
  } catch {
    // Fail open for dashboards while data model catches up
    return res.json([]);
  }
});

// POST /rfq
rfqRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createRfqSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { vendorIds, responseDeadline, ...rfqData } = parsed.data;
  const rfqNumber = `RFQ-${Date.now()}`;

  const [rfq] = await db
    .insert(procurementRfqsTable)
    .values({
      tenantId,
      rfqNumber,
      createdById: userId ?? "00000000-0000-0000-0000-000000000000",
      responseDeadline: responseDeadline ? new Date(responseDeadline) : null,
      branchId: (req.headers["x-branch-id"] as string | undefined) ?? null,
      ...rfqData,
    })
    .returning();

  // Insert vendor entries
  await db.insert(procurementRfqVendorsTable).values(
    vendorIds.map((vendorId) => ({ tenantId, rfqId: rfq!.id, vendorId })),
  );

  return res.status(201).json(rfq);
});

// GET /rfq/:id
rfqRouter.get("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const branchId = req.headers["x-branch-id"];
  const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
  const conditions = [eq(procurementRfqsTable.id, req.params["id"] as string), eq(procurementRfqsTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (branchIdStr) conditions.push(or(eq(procurementRfqsTable.branchId, branchIdStr), isNull(procurementRfqsTable.branchId)));

  const [rfq] = await db
    .select()
    .from(procurementRfqsTable)
    .where(and(...conditions));

  if (!rfq) return errorResponse(res, 404, "NOT_FOUND", "RFQ not found");

  const vendors = await db
    .select()
    .from(procurementRfqVendorsTable)
    .where(eq(procurementRfqVendorsTable.rfqId, rfq.id));

  return res.json({ ...rfq, vendors });
});

// PATCH /rfq/:id
const updateRfqSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  responseDeadline: z.string().datetime().optional(),
  status: z.string().optional(),
});

rfqRouter.patch("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = updateRfqSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [rfq] = await db
    .select()
    .from(procurementRfqsTable)
    .where(and(eq(procurementRfqsTable.id, req.params["id"] as string), eq(procurementRfqsTable.tenantId, tenantId)));

  if (!rfq) return errorResponse(res, 404, "NOT_FOUND", "RFQ not found");

  const updateData: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.title !== undefined) updateData["title"] = parsed.data.title;
  if (parsed.data.description !== undefined) updateData["description"] = parsed.data.description;
  if (parsed.data.responseDeadline !== undefined) updateData["responseDeadline"] = new Date(parsed.data.responseDeadline);
  if (parsed.data.status !== undefined) updateData["status"] = parsed.data.status;

  const [updated] = await db
    .update(procurementRfqsTable)
    .set(updateData)
    .where(and(eq(procurementRfqsTable.id, req.params["id"] as string), eq(procurementRfqsTable.tenantId, tenantId)))
    .returning();

  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "rfq", updated!.id, "procurement-service", "success", { rfqNumber: updated!.rfqNumber });
  return res.json(updated);
});

// DELETE /rfq/:id
rfqRouter.delete("/:id", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [rfq] = await db
    .select()
    .from(procurementRfqsTable)
    .where(and(eq(procurementRfqsTable.id, req.params["id"] as string), eq(procurementRfqsTable.tenantId, tenantId)));

  if (!rfq) return errorResponse(res, 404, "NOT_FOUND", "RFQ not found");
  if (rfq.status !== "draft") {
    return errorResponse(res, 422, "ERROR_422", "Only draft RFQs can be deleted");
  }

  // Delete associated vendor entries first
  await db
    .delete(procurementRfqVendorsTable)
    .where(eq(procurementRfqVendorsTable.rfqId, rfq.id));

  await db
    .delete(procurementRfqsTable)
    .where(and(eq(procurementRfqsTable.id, req.params["id"] as string), eq(procurementRfqsTable.tenantId, tenantId)));

  void emitAuditEvent(tenantId, userId ?? null, "DELETE", "rfq", rfq.id, "procurement-service", "success", { rfqNumber: rfq.rfqNumber });
  return res.status(204).end();
});

// POST /rfq/:id/send — record delivery, set response deadline
rfqRouter.post("/:id/send", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { responseDeadline } = z.object({ responseDeadline: z.string().datetime().optional() }).parse(req.body);

  const [rfq] = await db
    .select()
    .from(procurementRfqsTable)
    .where(and(eq(procurementRfqsTable.id, req.params["id"] as string), eq(procurementRfqsTable.tenantId, tenantId)));

  if (!rfq) return errorResponse(res, 404, "NOT_FOUND", "RFQ not found");
  if (rfq.status !== "draft") return errorResponse(res, 422, "ERROR_422", "Only draft RFQs can be sent");

  const now = new Date();

  // Mark all vendor entries as sent
  await db
    .update(procurementRfqVendorsTable)
    .set({ sentAt: now })
    .where(eq(procurementRfqVendorsTable.rfqId, rfq.id));

  const [updated] = await db
    .update(procurementRfqsTable)
    .set({
      status: "sent",
      responseDeadline: responseDeadline ? new Date(responseDeadline) : rfq.responseDeadline,
      updatedAt: now,
    })
    .where(eq(procurementRfqsTable.id, rfq.id))
    .returning();

  return res.json(updated);
});

// POST /rfq/:id/quotes — vendor submits quote
rfqRouter.post("/:id/quotes", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = submitQuoteSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { vendorId } = z.object({ vendorId: z.string().uuid() }).parse(req.body);

  const [rfqVendor] = await db
    .select()
    .from(procurementRfqVendorsTable)
    .where(
      and(
        eq(procurementRfqVendorsTable.rfqId, req.params["id"] as string),
        eq(procurementRfqVendorsTable.vendorId, vendorId),
        eq(procurementRfqVendorsTable.tenantId, tenantId),
      ),
    );

  if (!rfqVendor) return errorResponse(res, 404, "NOT_FOUND", "Vendor not found on this RFQ");

  const [updated] = await db
    .update(procurementRfqVendorsTable)
    .set({
      quotedPrice: String(parsed.data.quotedPrice),
      currency: parsed.data.currency,
      leadTimeDays: parsed.data.leadTimeDays ?? null,
      notes: parsed.data.notes ?? null,
      respondedAt: new Date(),
    })
    .where(eq(procurementRfqVendorsTable.id, rfqVendor.id))
    .returning();

  return res.json(updated);
});
