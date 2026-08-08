import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import { procurementShipmentsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

export const shipmentsRouter = Router();

const createShipmentSchema = z.object({
  salesOrderId: z.string().uuid().optional(),
  purchaseOrderId: z.string().uuid().optional(),
  carrierName: z.string().min(1).optional(),
  trackingNumber: z.string().min(1).optional(),
  origin: z.string().min(1).optional(),
  destination: z.string().min(1).optional(),
  estimatedDeliveryDate: z.string().datetime().optional(),
});

const updateStatusSchema = z.object({
  status: z.enum(["pending", "picked_up", "in_transit", "out_for_delivery", "delivered", "failed_delivery", "returned"]),
});

async function emitDeliveryFailure(tenantId: string, shipmentId: string, trackingNumber: string | null | undefined) {
  const notifUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";
  try {
    await fetch(`${notifUrl}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system" },
      body: JSON.stringify({
        type: "delivery_failure",
        entityType: "shipment",
        entityId: shipmentId,
        payload: { shipmentId, trackingNumber },
      }),
    });
  } catch {
    // non-fatal
  }
}

async function updateLinkedOrderStatus(shipment: typeof procurementShipmentsTable.$inferSelect, status: string) {
  if (status !== "delivered") return;

  // Notify commerce-service to update Sales_Order status if linked
  if (shipment.salesOrderId) {
    const commerceUrl = process.env["COMMERCE_SERVICE_URL"] ?? "http://localhost:3003";
    try {
      await fetch(`${commerceUrl}/internal/orders/${shipment.salesOrderId}/delivered`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-tenant-id": shipment.tenantId,
          "x-user-id": "system",
          ...internalAuthHeaders(),
        },
        body: JSON.stringify({ shipmentId: shipment.id }),
      });
    } catch {
      // non-fatal — log but continue
    }
  }

  // Update Purchase_Order status if linked
  if (shipment.purchaseOrderId) {
    const procurementUrl = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";
    try {
      await fetch(`${procurementUrl}/purchase-orders/${shipment.purchaseOrderId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-tenant-id": shipment.tenantId,
          "x-user-id": "system",
        },
        body: JSON.stringify({ status: "received" }),
      });
    } catch {
      // non-fatal
    }
  }
}

// GET /shipments — list all shipments for tenant (Req 38.1)
shipmentsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const rows = await db
    .select()
    .from(procurementShipmentsTable)
    .where(eq(procurementShipmentsTable.tenantId, tenantId));

  return res.json(rows);
});

// POST /shipments — create a new shipment (Req 38.1)
shipmentsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createShipmentSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { estimatedDeliveryDate, ...rest } = parsed.data;

  const [row] = await db
    .insert(procurementShipmentsTable)
    .values({
      ...rest,
      tenantId,
      estimatedDeliveryDate: estimatedDeliveryDate ? new Date(estimatedDeliveryDate) : undefined,
    })
    .returning();

  return res.status(201).json(row);
});

// GET /shipments/:id — get a single shipment (Req 38.1)
shipmentsRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const [row] = await db
    .select()
    .from(procurementShipmentsTable)
    .where(
      and(
        eq(procurementShipmentsTable.id, req.params.id as string),
        eq(procurementShipmentsTable.tenantId, tenantId),
      ),
    );

  if (!row) return errorResponse(res, 404, "NOT_FOUND", "Shipment not found");
  return res.json(row);
});

// PATCH /shipments/:id/status — update delivery tracking status (Req 38.2–38.4)
shipmentsRouter.patch("/:id/status", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = updateStatusSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [existing] = await db
    .select()
    .from(procurementShipmentsTable)
    .where(
      and(
        eq(procurementShipmentsTable.id, req.params.id as string),
        eq(procurementShipmentsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Shipment not found");

  const { status } = parsed.data;

  const [updated] = await db
    .update(procurementShipmentsTable)
    .set({ status, updatedAt: new Date() })
    .where(eq(procurementShipmentsTable.id, req.params.id as string))
    .returning();

  // On delivered: update linked order status (Req 38.3)
  if (status === "delivered") {
    updateLinkedOrderStatus(existing, status).catch(() => {});
  }

  // On failed_delivery: emit event to notification-service (Req 38.4)
  if (status === "failed_delivery") {
    emitDeliveryFailure(tenantId, existing.id, existing.trackingNumber).catch(() => {});
  }

  return res.json(updated);
});
