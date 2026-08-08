import { Router } from "express";
import { z } from "zod";
import { eq, and, desc } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeFixedAssetsTable,
  financeAssetTransfersTable,
  financeDepreciationRunsTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const assetLifecycleRouter = Router();

function getTenantId(req: import("express").Request): string | null {
  const h = req.headers["x-tenant-id"];
  return !h || Array.isArray(h) ? null : h;
}
function getUserId(req: import("express").Request): string {
  const h = req.headers["x-user-id"];
  return !h || Array.isArray(h) ? "system" : h;
}

export interface DepreciationInput {
  purchaseCost: number;
  salvageValue: number;
  usefulLifeMonths: number;
  depreciationMethod: "straight_line" | "declining_balance";
  purchaseDate: Date;
  asOfDate: Date;
}

export interface DepreciationResult {
  accumulatedDepreciation: number;
  netBookValue: number;
  monthlyAmount: number;
}

/**
 * Pure depreciation computation.
 * straight_line: monthly = (cost − salvage) / usefulLifeMonths; accumulated =
 * min(monthly × elapsedMonths, cost − salvage).
 * declining_balance: rate = 2 / usefulLifeMonths; accumulated =
 * (cost − salvage) × (1 − (1 − rate)^n), n = elapsedMonths.
 */
export function computeDepreciation(input: DepreciationInput): DepreciationResult {
  const {
    purchaseCost,
    salvageValue,
    usefulLifeMonths,
    depreciationMethod,
    purchaseDate,
    asOfDate,
  } = input;

  const depreciable = Math.max(0, purchaseCost - salvageValue);
  if (usefulLifeMonths <= 0) {
    return { accumulatedDepreciation: 0, netBookValue: purchaseCost, monthlyAmount: 0 };
  }

  let elapsed =
    (asOfDate.getFullYear() - purchaseDate.getFullYear()) * 12 +
    (asOfDate.getMonth() - purchaseDate.getMonth());
  if (elapsed < 0) elapsed = 0;
  const n = Math.min(elapsed, usefulLifeMonths);

  let accumulated: number;
  let monthlyAmount: number;
  if (depreciationMethod === "straight_line") {
    monthlyAmount = depreciable / usefulLifeMonths;
    accumulated = Math.min(monthlyAmount * n, depreciable);
  } else {
    const rate = 2 / usefulLifeMonths;
    monthlyAmount = depreciable * rate;
    accumulated = depreciable * (1 - Math.pow(1 - rate, n));
    accumulated = Math.min(Math.max(accumulated, 0), depreciable);
  }

  return {
    accumulatedDepreciation: accumulated,
    netBookValue: purchaseCost - accumulated,
    monthlyAmount,
  };
}

// NOTE: the disposal lifecycle is owned by fixedAssets.ts (POST /fixed-assets/:id/dispose).
// This router intentionally does NOT register a duplicate dispose handler — the
// canonical implementation in fixedAssets.ts is mounted first and owns the route.

const transferBodySchema = z
  .object({
    toBranchId: z.string().uuid().optional(),
    toLocation: z.string().max(255).optional(),
    notes: z.string().optional(),
  })
  .refine((data) => data.toBranchId || data.toLocation, {
    message: "At least one of toBranchId or toLocation is required",
  });

// POST /fixed-assets/:id/transfer
assetLifecycleRouter.post("/:id/transfer", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const userId = getUserId(req);

  const [asset] = await db
    .select()
    .from(financeFixedAssetsTable)
    .where(and(eq(financeFixedAssetsTable.id, req.params.id as string), eq(financeFixedAssetsTable.tenantId, tenantId)))
    .limit(1);
  if (!asset) { errorResponse(res, 404, "NOT_FOUND", "Asset not found"); return; }
  if (asset.status === "disposed") { errorResponse(res, 409, "CONFLICT", "Cannot transfer a disposed asset"); return; }

  const parsed = transferBodySchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }
  const { toBranchId, toLocation, notes } = parsed.data;

  const result = await db.transaction(async (tx) => {
    const [transfer] = await tx
      .insert(financeAssetTransfersTable)
      .values({
        tenantId,
        assetId: asset.id,
        fromBranchId: asset.branchId,
        toBranchId: toBranchId ?? null,
        fromLocation: asset.location,
        toLocation: toLocation ?? null,
        transferredById: userId,
        notes: notes ?? null,
      })
      .returning();

    const [updatedAsset] = await tx
      .update(financeFixedAssetsTable)
      .set({
        branchId: toBranchId ?? asset.branchId,
        location: toLocation ?? asset.location,
        updatedAt: new Date(),
      })
      .where(and(eq(financeFixedAssetsTable.id, asset.id), eq(financeFixedAssetsTable.tenantId, tenantId)))
      .returning();

    return { asset: updatedAsset, transfer };
  });

  void emitAuditEvent(tenantId, userId, "TRANSFER", "fixed_asset", asset.id, "finance-service", "success", {
    name: asset.name,
    fromBranchId: asset.branchId,
    toBranchId,
    fromLocation: asset.location,
    toLocation,
  });

  res.json(result);
});

const recalcSchema = z.object({
  asOfDate: z.string().datetime().optional(),
});

// POST /fixed-assets/:id/recalculate-depreciation
assetLifecycleRouter.post("/:id/recalculate-depreciation", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const userId = getUserId(req);

  const [asset] = await db
    .select()
    .from(financeFixedAssetsTable)
    .where(and(eq(financeFixedAssetsTable.id, req.params.id as string), eq(financeFixedAssetsTable.tenantId, tenantId)))
    .limit(1);
  if (!asset) { errorResponse(res, 404, "NOT_FOUND", "Asset not found"); return; }

  const parsed = recalcSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }
  const asOfDate = parsed.data.asOfDate ? new Date(parsed.data.asOfDate) : new Date();

  const runs = await db
    .select()
    .from(financeDepreciationRunsTable)
    .where(
      and(
        eq(financeDepreciationRunsTable.tenantId, tenantId),
        eq(financeDepreciationRunsTable.assetId, asset.id)
      )
    )
    .orderBy(desc(financeDepreciationRunsTable.periodYear), desc(financeDepreciationRunsTable.periodMonth));

  const purchaseCost = parseFloat(asset.purchaseCost);
  const salvageValue = parseFloat(asset.salvageValue);

  const purchaseIndex = asset.purchaseDate.getFullYear() * 12 + (asset.purchaseDate.getMonth() + 1);
  let startIndex = purchaseIndex;
  if (runs.length > 0) {
    const lastRun = runs[0]!;
    const lastIndex = lastRun.periodYear * 12 + lastRun.periodMonth;
    startIndex = Math.max(startIndex, lastIndex + 1);
  }
  const endIndex = asOfDate.getFullYear() * 12 + (asOfDate.getMonth() + 1);

  let prevAccumulated = 0;
  let runsCreated = 0;

  await db.transaction(async (tx) => {
    for (let idx = startIndex; idx <= endIndex; idx++) {
      const year = Math.floor(idx / 12);
      const month = (idx % 12) || 12;
      const endOfMonth = new Date(year, month, 0, 23, 59, 59);

      const dep = computeDepreciation({
        purchaseCost,
        salvageValue,
        usefulLifeMonths: asset.usefulLifeMonths,
        depreciationMethod: asset.depreciationMethod,
        purchaseDate: asset.purchaseDate,
        asOfDate: endOfMonth,
      });

      const periodDep = dep.accumulatedDepreciation - prevAccumulated;
      prevAccumulated = dep.accumulatedDepreciation;
      if (periodDep <= 0) continue;

      await tx.insert(financeDepreciationRunsTable).values({
        tenantId,
        assetId: asset.id,
        periodYear: year,
        periodMonth: month,
        depreciationAmount: periodDep.toFixed(4),
        journalEntryId: null,
      });
      runsCreated++;
    }
  });

  const finalDep = computeDepreciation({
    purchaseCost,
    salvageValue,
    usefulLifeMonths: asset.usefulLifeMonths,
    depreciationMethod: asset.depreciationMethod,
    purchaseDate: asset.purchaseDate,
    asOfDate,
  });

  const depreciable = Math.max(0, purchaseCost - salvageValue);
  const newStatus =
    asset.status === "active" && finalDep.accumulatedDepreciation >= depreciable - 0.0001
      ? "fully_depreciated"
      : asset.status;

  const [updatedAsset] = await db
    .update(financeFixedAssetsTable)
    .set({
      accumulatedDepreciation: finalDep.accumulatedDepreciation.toFixed(4),
      netBookValue: finalDep.netBookValue.toFixed(4),
      status: newStatus,
      updatedAt: new Date(),
    })
    .where(and(eq(financeFixedAssetsTable.id, asset.id), eq(financeFixedAssetsTable.tenantId, tenantId)))
    .returning();

  void emitAuditEvent(tenantId, userId, "UPDATE", "fixed_asset", asset.id, "finance-service", "success", {
    name: asset.name,
    runsCreated,
    accumulatedDepreciation: finalDep.accumulatedDepreciation,
    netBookValue: finalDep.netBookValue,
  });

  res.json({ asset: updatedAsset, runsCreated });
});
