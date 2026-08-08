import { Router, Request, Response } from "express";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import {
  procurementLotsTable,
  procurementSerialNumbersTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const traceabilityRouter = Router();

// GET /lots/:lotNumber/trace
traceabilityRouter.get("/lots/:lotNumber/trace", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { lotNumber } = req.params as { lotNumber: string };

  const lot = await db.query.procurementLotsTable.findFirst({
    where: and(
      eq(procurementLotsTable.tenantId, tenantId),
      eq(procurementLotsTable.lotNumber, lotNumber),
    ),
  });

  if (!lot) return errorResponse(res, 404, "NOT_FOUND", "LOT_NOT_FOUND");

  const events = [];

  // Receipt event
  events.push({
    type: "received",
    date: lot.receivedAt,
    description: `Lot ${lotNumber} received`,
    quantity: lot.quantity,
    goodsReceiptId: lot.goodsReceiptId,
  });

  const timeline = events.sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );

  return res.json({ lot, timeline });
});

// GET /serial-numbers/:serialNumber/trace
traceabilityRouter.get("/serial-numbers/:serialNumber/trace", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { serialNumber } = req.params as { serialNumber: string };

  const serial = await db.query.procurementSerialNumbersTable.findFirst({
    where: and(
      eq(procurementSerialNumbersTable.tenantId, tenantId),
      eq(procurementSerialNumbersTable.serialNumber, serialNumber),
    ),
  });

  if (!serial) return errorResponse(res, 404, "NOT_FOUND", "SERIAL_NOT_FOUND");

  const events = [];

  events.push({
    type: "received",
    date: serial.receivedAt,
    description: `Serial ${serialNumber} received into stock`,
    status: "in_stock",
    goodsReceiptId: serial.goodsReceiptId,
  });

  if (serial.soldOrderId) {
    events.push({
      type: "sold",
      date: serial.createdAt,
      description: `Serial ${serialNumber} sold`,
      status: "sold",
      orderId: serial.soldOrderId,
    });
  }

  const timeline = events.sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );

  return res.json({ serialNumber: serial, timeline });
});
