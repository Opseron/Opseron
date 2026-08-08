import { Router, Request, Response } from "express";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "../db.js";
import {
  mrpWorkOrdersTable,
  mrpCapacityCalendarsTable,
  mrpCapacityExceptionsTable,
  mrpWorkCentersTable,
} from "../schema/index.js";
import { computeMaterialShortages } from "../stats.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const capacityRouter = Router();

const tid = (req: Request): string => req.headers["x-tenant-id"] as string;

// ── GET /capacity/utilization ─────────────────────────────────────────────────
// Returns per-work-center utilization rates based on scheduled vs available hours.
capacityRouter.get("/utilization", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [workCenters, workOrders, calendars, exceptions] = await Promise.all([
      db.select().from(mrpWorkCentersTable).where(
        and(eq(mrpWorkCentersTable.tenantId, tenantId), eq(mrpWorkCentersTable.isActive, true))
      ),
      db.select().from(mrpWorkOrdersTable).where(
        and(
          eq(mrpWorkOrdersTable.tenantId, tenantId),
          inArray(mrpWorkOrdersTable.status, ["planned", "released", "in_progress"]),
        )
      ),
      db.select().from(mrpCapacityCalendarsTable).where(eq(mrpCapacityCalendarsTable.tenantId, tenantId)),
      db.select().from(mrpCapacityExceptionsTable).where(eq(mrpCapacityExceptionsTable.tenantId, tenantId)),
    ]);

    const defaultCalendar = calendars.find(c => c.isDefault) ?? calendars[0];
    const exceptionDates = new Set(exceptions.map(e => e.exceptionDate));
    const dayNames = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

    function availableHoursPerDay(date: Date): number {
      if (!defaultCalendar) return 8;
      const dateStr = date.toISOString().split("T")[0] as string;
      if (exceptionDates.has(dateStr)) return 0;
      const dayName = dayNames[date.getDay()];
      if (!defaultCalendar.workDays.includes(dayName)) return 0;
      const [sh = 0, sm = 0] = defaultCalendar.standardStartTime.split(":").map(Number);
      const [eh = 0, em = 0] = defaultCalendar.standardEndTime.split(":").map(Number);
      return (eh * 60 + em - (sh * 60 + sm)) / 60;
    }

    // Aggregate scheduled hours per work center
    const scheduledByCenter = new Map<string, number>();
    for (const wo of workOrders) {
      if (!wo.workCenter || !wo.scheduledHours) continue;
      const prev = scheduledByCenter.get(wo.workCenter) ?? 0;
      scheduledByCenter.set(wo.workCenter, prev + Number(wo.scheduledHours));
    }

    // Calculate available hours for the next 30 days per work center
    const now = new Date();
    let totalAvailablePerCenter = 0;
    for (let i = 0; i < 30; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() + i);
      totalAvailablePerCenter += availableHoursPerDay(d);
    }

    const utilizationByCenter = workCenters.map(wc => {
      const scheduled = scheduledByCenter.get(wc.name) ?? 0;
      const available = totalAvailablePerCenter * Number(wc.capacityPerHour);
      const rate = available > 0 ? Math.min(100, Math.round((scheduled / available) * 100)) : 0;
      return {
        workCenterId: wc.id,
        workCenterName: wc.name,
        code: wc.code,
        scheduledHours: Math.round(scheduled * 100) / 100,
        availableHours: Math.round(available * 100) / 100,
        utilizationRate: rate,
      };
    });

    const overallScheduled = utilizationByCenter.reduce((s, c) => s + c.scheduledHours, 0);
    const overallAvailable = utilizationByCenter.reduce((s, c) => s + c.availableHours, 0);
    const overallRate = overallAvailable > 0
      ? Math.min(100, Math.round((overallScheduled / overallAvailable) * 100))
      : 0;

    return res.json({
      utilizationRate: overallRate,
      scheduledHours: Math.round(overallScheduled * 100) / 100,
      availableHours: Math.round(overallAvailable * 100) / 100,
      byWorkCenter: utilizationByCenter,
    });
  } catch (err) {
    console.error("[mrp] GET /capacity/utilization error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── GET /materials/shortages ──────────────────────────────────────────────────
// Returns materials with insufficient inventory to fulfill open work orders.
// Real computation: active BOMs exploded × open work orders vs available supply
// (Σ quantity_on_hand − reserved_quantity per SKU in mrp_inventory). Tenant + branch scoped.
capacityRouter.get("/shortages", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const branchId = req.headers["x-branch-id"] as string | undefined;

  try {
    const shortages = await computeMaterialShortages(tenantId, branchId);
    return res.json(shortages);
  } catch (err) {
    console.error("[mrp] GET /materials/shortages error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});
