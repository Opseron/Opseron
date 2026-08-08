import { Router } from "express";
import { z } from "zod";
import { eq, and, gte } from "drizzle-orm";
import { randomUUID } from "crypto";
import { db } from "../db.js";
import { procurementDemandForecastsTable, procurementInventoryTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { publishDemandForecastUpdated } from "../kafka/producer.js";

export const demandForecastsRouter = Router();

const computeSchema = z.object({
  leadTimeDays: z.number().int().positive().default(30),
});

async function emitReorderSuggestion(
  tenantId: string,
  skuId: string,
  forecastPeriod: string,
  projectedDemand: number,
  availableQuantity: number,
) {
  const notifUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";
  try {
    await fetch(`${notifUrl}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system" },
      body: JSON.stringify({
        type: "reorder_suggestion",
        entityType: "demand_forecast",
        entityId: skuId,
        payload: { skuId, forecastPeriod, projectedDemand, availableQuantity },
      }),
    });
  } catch {
    // non-fatal
  }
}

// GET /demand-forecasts — list all forecasts for tenant (Req 37.1)
demandForecastsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const rows = await db
    .select()
    .from(procurementDemandForecastsTable)
    .where(eq(procurementDemandForecastsTable.tenantId, tenantId));

  return res.json(rows);
});

// POST /demand-forecasts/compute — compute forecasts from historical data (Req 37.1–37.4)
demandForecastsRouter.post("/compute", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = computeSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { leadTimeDays } = parsed.data;

  const now = new Date();
  const twelveMonthsAgo = new Date(now);
  twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);

  // Get all SKUs tracked in inventory for this tenant
  const inventoryRows = await db
    .select()
    .from(procurementInventoryTable)
    .where(eq(procurementInventoryTable.tenantId, tenantId));

  const skuIds = [...new Set(inventoryRows.map((r) => r.skuId))];

  // Use existing forecast history (last 12 months) as the demand signal (Req 37.1)
  // In production this would also pull from commerce-service historical order quantities.
  const existingForecasts = await db
    .select()
    .from(procurementDemandForecastsTable)
    .where(
      and(
        eq(procurementDemandForecastsTable.tenantId, tenantId),
        gte(procurementDemandForecastsTable.computedAt, twelveMonthsAgo),
      ),
    );

  // Group by SKU — prefer manualOverride when set (Req 37.4)
  const skuForecastMap: Record<string, number[]> = {};
  for (const f of existingForecasts) {
    const qty = f.manualOverride ?? f.forecastedQuantity;
    if (!skuForecastMap[f.skuId]) skuForecastMap[f.skuId] = [];
    skuForecastMap[f.skuId]!.push(qty);
  }

  // Next calendar month as the forecast period
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const forecastPeriod = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, "0")}`;

  const results: Array<{
    skuId: string;
    forecastPeriod: string;
    forecastedQuantity: number;
    reorderRecommended: boolean;
  }> = [];

  for (const skuId of skuIds) {
    const history = skuForecastMap[skuId] ?? [];
    const avgDemand =
      history.length > 0
        ? Math.ceil(history.reduce((a, b) => a + b, 0) / history.length)
        : 0;

    // Scale by lead time window to get projected demand within lead time (Req 37.2)
    const projectedDemand = Math.ceil(avgDemand * (leadTimeDays / 30));

    const skuInventory = inventoryRows.filter((r) => r.skuId === skuId);
    const totalAvailable = skuInventory.reduce((sum, r) => sum + r.availableQuantity, 0);

    // Upsert forecast record for the period (Req 37.1)
    await db
      .insert(procurementDemandForecastsTable)
      .values({ tenantId, skuId, forecastPeriod, forecastedQuantity: avgDemand, computedAt: new Date() })
      .onConflictDoUpdate({
        target: [
          procurementDemandForecastsTable.tenantId,
          procurementDemandForecastsTable.skuId,
          procurementDemandForecastsTable.forecastPeriod,
        ],
        set: { forecastedQuantity: avgDemand, computedAt: new Date() },
      });

    // Emit reorder suggestion when projected demand exceeds available stock (Req 37.2, 37.3)
    const reorderRecommended = projectedDemand > totalAvailable;
    if (reorderRecommended) {
      emitReorderSuggestion(tenantId, skuId, forecastPeriod, projectedDemand, totalAvailable).catch(() => {});
    }

    // Publish demand_forecast.updated to `procurement` topic so mrp-service can use it (REQ-BE-12)
    publishDemandForecastUpdated({
      eventId: randomUUID(),
      eventType: "demand_forecast.updated",
      id: randomUUID(), // envelope id — forecast record id not available after upsert without returning
      tenantId,
      forecastId: randomUUID(),
      skuId,
      forecastPeriod,
      forecastedQuantity: avgDemand,
      manualOverride: null,
      effectiveQuantity: avgDemand,
      computedAt: new Date().toISOString(),
    }).catch(() => {});

    results.push({ skuId, forecastPeriod, forecastedQuantity: avgDemand, reorderRecommended });  }

  return res.status(200).json({ computed: results.length, forecasts: results });
});

// PATCH /demand-forecasts/:id/override — manual override of forecast quantity (Req 37.4)
demandForecastsRouter.patch("/:id/override", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const overrideSchema = z.object({ manualOverride: z.number().int().min(0) });
  const parsed = overrideSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [existing] = await db
    .select()
    .from(procurementDemandForecastsTable)
    .where(
      and(
        eq(procurementDemandForecastsTable.id, req.params.id as string),
        eq(procurementDemandForecastsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Demand forecast not found");

  const [updated] = await db
    .update(procurementDemandForecastsTable)
    .set({ manualOverride: parsed.data.manualOverride })
    .where(eq(procurementDemandForecastsTable.id, req.params.id as string))
    .returning();

  // Publish demand_forecast.updated so mrp-service picks up the manual override (REQ-BE-12)
  if (updated) {
    const effectiveQty = updated.manualOverride ?? updated.forecastedQuantity;
    publishDemandForecastUpdated({
      eventId: randomUUID(),
      eventType: "demand_forecast.updated",
      id: updated.id,
      tenantId,
      forecastId: updated.id,
      skuId: updated.skuId,
      forecastPeriod: updated.forecastPeriod,
      forecastedQuantity: updated.forecastedQuantity,
      manualOverride: updated.manualOverride ?? null,
      effectiveQuantity: effectiveQty,
      computedAt: updated.computedAt.toISOString(),
    }).catch(() => {});
  }

  return res.json(updated);
});
