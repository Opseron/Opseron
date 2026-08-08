import { Router } from "express";
import { z } from "zod";
import { eq, and, sql, desc } from "drizzle-orm";
import { db } from "../db.js";
import {
  financeFixedAssetsTable,
  financeJournalEntriesTable,
  financeJournalLinesTable,
  financeAccountsTable,
  financeDepreciationRunsTable,
  financeAssetMaintenanceTable,
  financeAssetTransfersTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitAuditEvent, computeAuditChanges } from "@Opseron/shared/createService.js";
import { computeDepreciation } from "./assetLifecycle.js";

export const fixedAssetsRouter = Router();

function getTenantId(req: import("express").Request): string | null {
  const header = req.headers["x-tenant-id"];
  if (!header || Array.isArray(header)) return null;
  return header;
}

function getUserId(req: import("express").Request): string {
  const header = req.headers["x-user-id"];
  if (!header || Array.isArray(header)) return "system";
  return header;
}

const createAssetSchema = z.object({
  name: z.string().min(1),
  assetCode: z.string().min(1).optional(),
  category: z.string().optional(),
  purchaseDate: z.string().datetime(),
  purchaseCost: z.string().regex(/^\d+(\.\d+)?$/),
  salvageValue: z.string().regex(/^\d+(\.\d+)?$/).default("0"),
  usefulLifeMonths: z.number().int().positive(),
  depreciationMethod: z.enum(["straight_line", "declining_balance"]).default("straight_line"),
  netBookValue: z.string().regex(/^\d+(\.\d+)?$/),
  accountId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  location: z.string().optional(),
  assignedToId: z.string().uuid().optional(),
});

const depreciationRunSchema = z.object({
  periodYear: z.number().int().min(2000).max(2100),
  periodMonth: z.number().int().min(1).max(12),
});

const disposeSchema = z.object({
  reason: z.string().optional(),
  disposalDate: z.string(),
  proceeds: z.string().regex(/^\d+(\.\d+)?$/).optional(),
  glAccountId: z.string().uuid().optional(),
});

const maintenanceSchema = z.object({
  type: z.string().min(1),
  maintenanceDate: z.string().datetime(),
  description: z.string().optional(),
  cost: z.string().regex(/^\d+(\.\d+)?$/).default("0"),
  performedById: z.string().uuid().optional(),
});

// NOTE: GET /:id is intentionally moved to AFTER all literal routes below
// to prevent Express from capturing "depreciation-history", "run-depreciation" etc. as :id params.

// PATCH /fixed-assets/:id — update metadata on active assets
fixedAssetsRouter.patch("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const userId = getUserId(req);

  const [asset] = await db
    .select()
    .from(financeFixedAssetsTable)
    .where(and(eq(financeFixedAssetsTable.id, req.params.id as string), eq(financeFixedAssetsTable.tenantId, tenantId)))
    .limit(1);

  if (!asset) { errorResponse(res, 404, "NOT_FOUND", "Asset not found"); return; }
  if (asset.status === "disposed") { errorResponse(res, 409, "CONFLICT", "Cannot edit a disposed asset"); return; }

  const patchSchema = z.object({
    name: z.string().min(1).optional(),
    assetCode: z.string().min(1).optional(),
    category: z.string().optional(),
    usefulLifeMonths: z.number().int().positive().optional(),
    depreciationMethod: z.enum(["straight_line", "declining_balance"]).optional(),
    salvageValue: z.string().regex(/^\d+(\.\d+)?$/).optional(),
    accountId: z.string().uuid().optional(),
    branchId: z.string().uuid().optional(),
    location: z.string().optional(),
    assignedToId: z.string().uuid().optional(),
  });

  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) { errorResponse(res, 422, "ERROR_422", "Validation failed"); return; }

  const [updated] = await db
    .update(financeFixedAssetsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(financeFixedAssetsTable.id, req.params.id as string), eq(financeFixedAssetsTable.tenantId, tenantId)))
    .returning();

  if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Asset not found"); return; }

  // Every branch relocation via PATCH is captured as an asset transfer
  if (parsed.data.branchId !== undefined && parsed.data.branchId !== asset.branchId) {
    await db.insert(financeAssetTransfersTable).values({
      tenantId,
      assetId: asset.id,
      fromBranchId: asset.branchId,
      toBranchId: parsed.data.branchId,
      fromLocation: asset.location,
      toLocation: parsed.data.location ?? asset.location,
      transferredById: userId,
      notes: "PATCH relocation",
    });
  }

  void emitAuditEvent(tenantId, userId, "UPDATE", "fixed_asset", asset.id, "finance-service", "success",
    { name: asset.name },
    computeAuditChanges(asset as unknown as Record<string, unknown>, updated as unknown as Record<string, unknown>));

  res.json(updated);
});

// GET /fixed-assets
fixedAssetsRouter.get("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { status } = req.query;
  const validStatuses = ["active", "disposed", "fully_depreciated"] as const;

  let conditions = [eq(financeFixedAssetsTable.tenantId, tenantId)];

  if (status) {
    if (!validStatuses.includes(status as (typeof validStatuses)[number])) {
      errorResponse(res, 400, "VALIDATION_ERROR", "Invalid status filter");
      return;
    }
    conditions.push(eq(financeFixedAssetsTable.status, status as (typeof validStatuses)[number]));
  }

  const assets = await db
    .select()
    .from(financeFixedAssetsTable)
    .where(and(...conditions));

  res.json(assets);
});

// POST /fixed-assets
fixedAssetsRouter.post("/", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }
  const userId = getUserId(req);

  const parsed = createAssetSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const {
    name,
    assetCode,
    category,
    purchaseDate,
    purchaseCost,
    salvageValue,
    usefulLifeMonths,
    depreciationMethod,
    netBookValue,
    accountId,
    branchId,
    location,
    assignedToId,
  } = parsed.data;

  const [asset] = await db
    .insert(financeFixedAssetsTable)
    .values({
      tenantId,
      name,
      assetCode: assetCode ?? `FA-${Date.now()}`,
      category,
      purchaseDate: new Date(purchaseDate),
      purchaseCost,
      salvageValue,
      usefulLifeMonths,
      depreciationMethod,
      netBookValue,
      accountId,
      branchId,
      location,
      assignedToId,
      status: "active",
      accumulatedDepreciation: "0.0000",
    })
    .returning();

  void emitAuditEvent(tenantId, userId, "CREATE", "fixed_asset", asset.id, "finance-service", "success", {
    name: asset.name,
    assetCode: asset.assetCode,
    purchaseCost: asset.purchaseCost,
    netBookValue: asset.netBookValue,
    status: asset.status,
    branchId: asset.branchId,
  });

  res.status(201).json(asset);
});

// GET /fixed-assets/:id/schedule
fixedAssetsRouter.get("/:id/schedule", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  const [asset] = await db
    .select()
    .from(financeFixedAssetsTable)
    .where(and(eq(financeFixedAssetsTable.id, id), eq(financeFixedAssetsTable.tenantId, tenantId)))
    .limit(1);

  if (!asset) {
    errorResponse(res, 404, "NOT_FOUND", "Asset not found");
    return;
  }

  const purchaseCost = parseFloat(asset.purchaseCost);
  const salvageValue = parseFloat(asset.salvageValue);
  const usefulLifeMonths = asset.usefulLifeMonths;
  const accumulatedDepreciation = parseFloat(asset.accumulatedDepreciation);
  const depreciableAmount = purchaseCost - salvageValue;

  const schedule: { period: string; bookValue: number; depreciationAmount: number }[] = [];

  let currentAccumulated = accumulatedDepreciation;
  const now = new Date();
  let year = now.getFullYear();
  let month = now.getMonth() + 1; // 1-based

  const maxPeriods = usefulLifeMonths + 12; // safety cap
  let iterations = 0;

  while (currentAccumulated < depreciableAmount && iterations < maxPeriods) {
    const currentBookValue = purchaseCost - currentAccumulated;
    let depreciation: number;

    if (asset.depreciationMethod === "straight_line") {
      depreciation = depreciableAmount / usefulLifeMonths;
    } else {
      // declining_balance: 2 / usefulLifeMonths * currentBookValue
      depreciation = currentBookValue * (2 / usefulLifeMonths);
    }

    // Cap so we don't go below residual value
    const remaining = depreciableAmount - currentAccumulated;
    depreciation = Math.min(depreciation, remaining);

    if (depreciation <= 0) break;

    currentAccumulated += depreciation;
    const bookValue = purchaseCost - currentAccumulated;

    const periodStr = `${year}-${String(month).padStart(2, "0")}`;
    schedule.push({
      period: periodStr,
      bookValue: Math.round(bookValue * 10000) / 10000,
      depreciationAmount: Math.round(depreciation * 10000) / 10000,
    });

    month++;
    if (month > 12) {
      month = 1;
      year++;
    }
    iterations++;
  }

  res.json(schedule);
});

// POST /fixed-assets/run-depreciation (new idempotent endpoint per T1-2)
fixedAssetsRouter.post("/run-depreciation", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = depreciationRunSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { periodYear, periodMonth } = parsed.data;
  const postedById = getUserId(req);
  const postedAt = new Date();

  // Fetch all active assets for tenant
  const assets = await db
    .select()
    .from(financeFixedAssetsTable)
    .where(
      and(
        eq(financeFixedAssetsTable.tenantId, tenantId),
        eq(financeFixedAssetsTable.status, "active")
      )
    );

  if (assets.length === 0) {
    res.json({ periodYear, periodMonth, assetsProcessed: 0, totalDepreciation: 0, journalEntriesCreated: 0 });
    return;
  }

  // Look up expense account (Depreciation Expense debit) and asset account (Accumulated Depreciation credit)
  const expenseAccounts = await db
    .select()
    .from(financeAccountsTable)
    .where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.type, "expense")))
    .limit(1);

  const assetAccounts = await db
    .select()
    .from(financeAccountsTable)
    .where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.type, "asset")))
    .limit(1);

  const expenseAccountId = expenseAccounts[0]?.id ?? null;
  const assetAccountId = assetAccounts[0]?.id ?? null;

  const monthStr = String(periodMonth).padStart(2, "0");

  const result = await db.transaction(async (tx) => {
    let assetsProcessed = 0;
    let totalDepreciation = 0;
    let journalEntriesCreated = 0;

    for (const asset of assets) {
      // 8.7 Idempotency check: skip if this period was already run for this asset
      const existing = await tx
        .select()
        .from(financeDepreciationRunsTable)
        .where(
          and(
            eq(financeDepreciationRunsTable.tenantId, tenantId),
            eq(financeDepreciationRunsTable.assetId, asset.id),
            eq(financeDepreciationRunsTable.periodYear, periodYear),
            eq(financeDepreciationRunsTable.periodMonth, periodMonth)
          )
        )
        .limit(1);

      if (existing.length > 0) continue;

      const purchaseCost = parseFloat(asset.purchaseCost);
      const salvageValue = parseFloat(asset.salvageValue);
      const accumulatedDepreciation = parseFloat(asset.accumulatedDepreciation);
      const depreciableAmount = purchaseCost - salvageValue;
      const currentBookValue = purchaseCost - accumulatedDepreciation;

      // 8.2 Straight-line: (purchaseCost - salvageValue) / usefulLifeMonths
      // 8.3 Declining-balance: currentBookValue × (2 / usefulLifeMonths)
      let depreciation: number;
      if (asset.depreciationMethod === "straight_line") {
        depreciation = depreciableAmount / asset.usefulLifeMonths;
      } else {
        depreciation = currentBookValue * (2 / asset.usefulLifeMonths);
      }

      // Cap so accumulated doesn't exceed depreciable amount
      const remaining = depreciableAmount - accumulatedDepreciation;
      depreciation = Math.min(depreciation, remaining);

      if (depreciation <= 0) continue;

      const newAccumulated = accumulatedDepreciation + depreciation;
      // 8.6 Set fully_depreciated when accumulated reaches cost minus residual
      const newStatus =
        newAccumulated >= depreciableAmount - 0.0001 ? "fully_depreciated" : "active";

      totalDepreciation += depreciation;
      assetsProcessed++;

      const entryNumber = `DEP-${asset.id.slice(0, 8)}-${periodYear}-${monthStr}`;

      // 8.4 Post journal entry inside transaction (debit Depreciation Expense, credit Accumulated Depreciation)
      const [entry] = await tx
        .insert(financeJournalEntriesTable)
        .values({
          tenantId,
          entryNumber,
          status: "posted",
          description: `Depreciation for ${asset.name} - ${periodYear}/${monthStr}`,
          referenceType: "depreciation",
          referenceId: asset.id,
          periodYear,
          periodMonth,
          postedById,
          postedAt,
        })
        .returning();

      if (expenseAccountId && assetAccountId) {
        const depStr = depreciation.toFixed(4);
        await tx.insert(financeJournalLinesTable).values([
          {
            journalEntryId: entry.id,
            tenantId,
            accountId: expenseAccountId,
            debit: depStr,
            credit: "0.0000",
            description: `Depreciation expense - ${asset.name}`,
          },
          {
            journalEntryId: entry.id,
            tenantId,
            accountId: assetAccountId,
            debit: "0.0000",
            credit: depStr,
            description: `Accumulated depreciation - ${asset.name}`,
          },
        ]);
        journalEntriesCreated++;
      }

      // 8.5 Update accumulatedDepreciation on asset record
      await tx
        .update(financeFixedAssetsTable)
        .set({
          accumulatedDepreciation: newAccumulated.toFixed(4),
          status: newStatus as "active" | "fully_depreciated",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(financeFixedAssetsTable.id, asset.id),
            eq(financeFixedAssetsTable.tenantId, tenantId)
          )
        );

      if (newStatus !== asset.status) {
        void emitAuditEvent(tenantId, postedById, "fixed_asset.status_changed", "fixed_asset", asset.id, "finance-service", "success", { name: asset.name, fromStatus: asset.status, toStatus: newStatus });
      }

      // Record this run for idempotency
      await tx.insert(financeDepreciationRunsTable).values({
        tenantId,
        assetId: asset.id,
        periodYear,
        periodMonth,
        depreciationAmount: depreciation.toFixed(4),
        journalEntryId: entry.id,
      });
    }

    return { assetsProcessed, totalDepreciation, journalEntriesCreated };
  });

  res.json({
    periodYear,
    periodMonth,
    assetsProcessed: result.assetsProcessed,
    totalDepreciation: Math.round(result.totalDepreciation * 10000) / 10000,
    journalEntriesCreated: result.journalEntriesCreated,
  });
});

// GET /fixed-assets/depreciation-history
fixedAssetsRouter.get("/depreciation-history", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const runs = await db
    .select({
      id: financeDepreciationRunsTable.id,
      assetId: financeDepreciationRunsTable.assetId,
      assetName: financeFixedAssetsTable.name,
      periodYear: financeDepreciationRunsTable.periodYear,
      periodMonth: financeDepreciationRunsTable.periodMonth,
      depreciationAmount: financeDepreciationRunsTable.depreciationAmount,
      journalEntryId: financeDepreciationRunsTable.journalEntryId,
      createdAt: financeDepreciationRunsTable.createdAt,
    })
    .from(financeDepreciationRunsTable)
    .innerJoin(financeFixedAssetsTable, eq(financeDepreciationRunsTable.assetId, financeFixedAssetsTable.id))
    .where(eq(financeDepreciationRunsTable.tenantId, tenantId))
    .orderBy(sql`${financeDepreciationRunsTable.periodYear} DESC, ${financeDepreciationRunsTable.periodMonth} DESC, ${financeDepreciationRunsTable.createdAt} DESC`);

  res.json(runs);
});

// POST /fixed-assets/depreciation-run
fixedAssetsRouter.post("/depreciation-run", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const parsed = depreciationRunSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { periodYear, periodMonth } = parsed.data;
  const postedById = getUserId(req);
  const postedAt = new Date();

  // Fetch all active assets for tenant
  const assets = await db
    .select()
    .from(financeFixedAssetsTable)
    .where(
      and(
        eq(financeFixedAssetsTable.tenantId, tenantId),
        eq(financeFixedAssetsTable.status, "active")
      )
    );

  if (assets.length === 0) {
    res.json({ periodYear, periodMonth, assetsProcessed: 0, totalDepreciation: 0, journalEntries: [] });
    return;
  }

  // Look up expense account (for debit) and asset account (for credit)
  const expenseAccounts = await db
    .select()
    .from(financeAccountsTable)
    .where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.type, "expense")))
    .limit(1);

  const assetAccounts = await db
    .select()
    .from(financeAccountsTable)
    .where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.type, "asset")))
    .limit(1);

  const expenseAccountId = expenseAccounts[0]?.id ?? null;
  const assetAccountId = assetAccounts[0]?.id ?? null;

  const monthStr = String(periodMonth).padStart(2, "0");

  // Process all assets in a single transaction
  const result = await db.transaction(async (tx) => {
    const journalEntryIds: string[] = [];
    let totalDepreciation = 0;

    for (const asset of assets) {
      const purchaseCost = parseFloat(asset.purchaseCost);
      const salvageValue = parseFloat(asset.salvageValue);
      const accumulatedDepreciation = parseFloat(asset.accumulatedDepreciation);
      const depreciableAmount = purchaseCost - salvageValue;
      const currentBookValue = purchaseCost - accumulatedDepreciation;

      let depreciation: number;
      if (asset.depreciationMethod === "straight_line") {
        depreciation = depreciableAmount / asset.usefulLifeMonths;
      } else {
        depreciation = currentBookValue * (2 / asset.usefulLifeMonths);
      }

      // Cap so accumulated doesn't exceed depreciable amount
      const remaining = depreciableAmount - accumulatedDepreciation;
      depreciation = Math.min(depreciation, remaining);

      if (depreciation <= 0) continue;

      const newAccumulated = accumulatedDepreciation + depreciation;
      const newStatus =
        newAccumulated >= depreciableAmount - 0.0001 ? "fully_depreciated" : "active";

      totalDepreciation += depreciation;

      const entryNumber = `DEP-${asset.id}-${periodYear}-${monthStr}`;

      // Create journal entry
      const [entry] = await tx
        .insert(financeJournalEntriesTable)
        .values({
          tenantId,
          entryNumber,
          status: "posted",
          description: `Depreciation for ${asset.name} - ${periodYear}/${monthStr}`,
          referenceType: "depreciation_run",
          referenceId: asset.id,
          periodYear,
          periodMonth,
          postedById,
          postedAt,
        })
        .returning();

      // Create journal lines if accounts exist
      if (expenseAccountId && assetAccountId) {
        const depStr = depreciation.toFixed(4);
        await tx.insert(financeJournalLinesTable).values([
          {
            journalEntryId: entry.id,
            tenantId,
            accountId: expenseAccountId,
            debit: depStr,
            credit: "0.0000",
            description: `Depreciation expense - ${asset.name}`,
          },
          {
            journalEntryId: entry.id,
            tenantId,
            accountId: assetAccountId,
            debit: "0.0000",
            credit: depStr,
            description: `Accumulated depreciation - ${asset.name}`,
          },
        ]);
      }

      // Update asset accumulated depreciation and status
      await tx
        .update(financeFixedAssetsTable)
        .set({
          accumulatedDepreciation: newAccumulated.toFixed(4),
          status: newStatus as "active" | "fully_depreciated",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(financeFixedAssetsTable.id, asset.id),
            eq(financeFixedAssetsTable.tenantId, tenantId)
          )
        );

      if (newStatus !== asset.status) {
        void emitAuditEvent(tenantId, postedById, "fixed_asset.status_changed", "fixed_asset", asset.id, "finance-service", "success", { name: asset.name, fromStatus: asset.status, toStatus: newStatus });
      }

      journalEntryIds.push(entry.id);
    }

    return { journalEntryIds, totalDepreciation };
  });

  res.json({
    periodYear,
    periodMonth,
    assetsProcessed: result.journalEntryIds.length,
    totalDepreciation: Math.round(result.totalDepreciation * 10000) / 10000,
    journalEntries: result.journalEntryIds,
  });
});

// ─── Asset maintenance ────────────────────────────────────────────────────────

// POST /fixed-assets/:id/maintenance — record a maintenance event
fixedAssetsRouter.post("/:id/maintenance", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }
  const userId = getUserId(req);

  const { id } = req.params;

  const [asset] = await db
    .select()
    .from(financeFixedAssetsTable)
    .where(and(eq(financeFixedAssetsTable.id, id), eq(financeFixedAssetsTable.tenantId, tenantId)))
    .limit(1);

  if (!asset) {
    errorResponse(res, 404, "NOT_FOUND", "Asset not found");
    return;
  }

  const parsed = maintenanceSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { type, maintenanceDate, description, cost, performedById } = parsed.data;

  const [record] = await db
    .insert(financeAssetMaintenanceTable)
    .values({
      tenantId,
      assetId: id,
      type,
      maintenanceDate: new Date(maintenanceDate),
      description,
      cost,
      performedById: performedById ?? userId,
      createdById: userId,
    })
    .returning();

  void emitAuditEvent(tenantId, userId, "MAINTENANCE", "fixed_asset", id, "finance-service", "success", {
    name: asset.name,
    type,
    maintenanceDate,
    cost,
  });

  res.status(201).json(record);
});

// GET /fixed-assets/:id/maintenance — maintenance history
fixedAssetsRouter.get("/:id/maintenance", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }

  const { id } = req.params;

  const [asset] = await db
    .select()
    .from(financeFixedAssetsTable)
    .where(and(eq(financeFixedAssetsTable.id, id), eq(financeFixedAssetsTable.tenantId, tenantId)))
    .limit(1);

  if (!asset) {
    errorResponse(res, 404, "NOT_FOUND", "Asset not found");
    return;
  }

  const records = await db
    .select()
    .from(financeAssetMaintenanceTable)
    .where(
      and(
        eq(financeAssetMaintenanceTable.tenantId, tenantId),
        eq(financeAssetMaintenanceTable.assetId, id)
      )
    )
    .orderBy(desc(financeAssetMaintenanceTable.maintenanceDate));

  res.json(records);
});

// POST /fixed-assets/:id/dispose — canonical dispose handler
fixedAssetsRouter.post("/:id/dispose", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) {
    errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
    return;
  }
  const userId = getUserId(req);

  const { id } = req.params;

  const [asset] = await db
    .select()
    .from(financeFixedAssetsTable)
    .where(and(eq(financeFixedAssetsTable.id, id), eq(financeFixedAssetsTable.tenantId, tenantId)))
    .limit(1);

  if (!asset) {
    errorResponse(res, 404, "NOT_FOUND", "Asset not found");
    return;
  }

  if (asset.status === "disposed") {
    errorResponse(res, 422, "ERROR_422", "Asset is already disposed");
    return;
  }

  const parsed = disposeSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 422, "ERROR_422", "Validation failed");
    return;
  }

  const { reason, disposalDate, proceeds, glAccountId } = parsed.data;
  const disposal = new Date(disposalDate);
  const now = new Date();

  // Depreciation as of the disposal date
  const dep = computeDepreciation({
    purchaseCost: parseFloat(asset.purchaseCost),
    salvageValue: parseFloat(asset.salvageValue),
    usefulLifeMonths: asset.usefulLifeMonths,
    depreciationMethod: asset.depreciationMethod,
    purchaseDate: asset.purchaseDate,
    asOfDate: disposal,
  });

  const purchaseCost = parseFloat(asset.purchaseCost);
  const accumulatedDepreciation = dep.accumulatedDepreciation;
  const bookValue = purchaseCost - accumulatedDepreciation;
  const proceedsAmount = proceeds !== undefined ? parseFloat(proceeds) : 0;
  const loss = Math.max(0, bookValue - proceedsAmount);
  const gain = Math.max(0, proceedsAmount - bookValue);

  // Look up accounts for the disposal journal entry
  const [assetAccount, expenseAccount, revenueAccount] = await Promise.all([
    db.select().from(financeAccountsTable).where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.type, "asset"))).limit(1),
    db.select().from(financeAccountsTable).where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.type, "expense"))).limit(1),
    db.select().from(financeAccountsTable).where(and(eq(financeAccountsTable.tenantId, tenantId), eq(financeAccountsTable.type, "revenue"))).limit(1),
  ]);
  const assetAccountId = assetAccount[0]?.id ?? null;
  const expenseAccountId = expenseAccount[0]?.id ?? null;
  const revenueAccountId = revenueAccount[0]?.id ?? null;
  const proceedsAccountId = glAccountId ?? null;

  const periodYear = disposal.getFullYear();
  const periodMonth = disposal.getMonth() + 1;

  let disposalJournalEntryId: string | null = null;

  const updatedAsset = await db.transaction(async (tx) => {
    if (assetAccountId) {
      const [entry] = await tx
        .insert(financeJournalEntriesTable)
        .values({
          tenantId,
          entryNumber: `DISP-${id}-${now.getTime()}`,
          status: "posted",
          description: `Disposal of asset: ${asset.name}${reason ? ` (${reason})` : ""}`,
          referenceType: "asset_disposal",
          referenceId: id,
          periodYear,
          periodMonth,
          postedById: userId,
          postedAt: now,
        })
        .returning();
      disposalJournalEntryId = entry.id;

      const accumStr = accumulatedDepreciation.toFixed(4);
      const costStr = purchaseCost.toFixed(4);
      const lossStr = loss.toFixed(4);
      const gainStr = gain.toFixed(4);
      const proceedsStr = proceedsAmount.toFixed(4);

      const lines: Array<typeof financeJournalLinesTable.$inferInsert> = [
        // DR accumulated depreciation (remove from books)
        {
          journalEntryId: entry.id,
          tenantId,
          accountId: assetAccountId,
          debit: accumStr,
          credit: "0.0000",
          description: `Remove accumulated depreciation - ${asset.name}`,
        },
        // CR asset cost (remove from books)
        {
          journalEntryId: entry.id,
          tenantId,
          accountId: assetAccountId,
          debit: "0.0000",
          credit: costStr,
          description: `Remove asset cost - ${asset.name}`,
        },
      ];

      // DR loss on disposal (book value exceeds proceeds)
      if (loss > 0 && expenseAccountId) {
        lines.push({
          journalEntryId: entry.id,
          tenantId,
          accountId: expenseAccountId,
          debit: lossStr,
          credit: "0.0000",
          description: `Loss on disposal - ${asset.name}`,
        });
      }

      // DR cash/bank for sale proceeds
      if (proceedsAmount > 0 && proceedsAccountId) {
        lines.push({
          journalEntryId: entry.id,
          tenantId,
          accountId: proceedsAccountId,
          debit: proceedsStr,
          credit: "0.0000",
          description: `Disposal proceeds - ${asset.name}`,
        });
      }

      // CR gain on disposal (proceeds exceed book value)
      if (gain > 0 && revenueAccountId) {
        lines.push({
          journalEntryId: entry.id,
          tenantId,
          accountId: revenueAccountId,
          debit: "0.0000",
          credit: gainStr,
          description: `Gain on disposal - ${asset.name}`,
        });
      }

      await tx.insert(financeJournalLinesTable).values(lines);

      // Update running balances
      await tx
        .update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${accumulatedDepreciation - purchaseCost}` })
        .where(and(eq(financeAccountsTable.id, assetAccountId), eq(financeAccountsTable.tenantId, tenantId)));

      if (loss > 0 && expenseAccountId) {
        await tx
          .update(financeAccountsTable)
          .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${loss}` })
          .where(and(eq(financeAccountsTable.id, expenseAccountId), eq(financeAccountsTable.tenantId, tenantId)));
      }

      if (proceedsAmount > 0 && proceedsAccountId) {
        await tx
          .update(financeAccountsTable)
          .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${proceedsAmount}` })
          .where(and(eq(financeAccountsTable.id, proceedsAccountId), eq(financeAccountsTable.tenantId, tenantId)));
      }

      if (gain > 0 && revenueAccountId) {
        await tx
          .update(financeAccountsTable)
          .set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${gain}` })
          .where(and(eq(financeAccountsTable.id, revenueAccountId), eq(financeAccountsTable.tenantId, tenantId)));
      }
    }

    const [updated] = await tx
      .update(financeFixedAssetsTable)
      .set({
        status: "disposed",
        disposalReason: reason ?? null,
        disposedAt: disposal,
        disposedById: userId,
        disposalJournalEntryId,
        accumulatedDepreciation: accumulatedDepreciation.toFixed(4),
        netBookValue: bookValue.toFixed(4),
        updatedAt: now,
      })
      .where(
        and(
          eq(financeFixedAssetsTable.id, id),
          eq(financeFixedAssetsTable.tenantId, tenantId)
        )
      )
      .returning();

    return updated;
  });

  void emitAuditEvent(tenantId, userId, "DISPOSED", "fixed_asset", asset.id, "finance-service", "success", {
    name: asset.name,
    reason: reason ?? null,
    disposalDate: disposal.toISOString(),
    proceeds: proceedsAmount,
    bookValue,
    accumulatedDepreciation,
    disposalJournalEntryId,
  });

  res.json(updatedAsset);
});

// GET /fixed-assets/:id — placed LAST so literal routes (depreciation-history, run-depreciation, etc.) take priority
fixedAssetsRouter.get("/:id", async (req, res) => {
  const tenantId = getTenantId(req);
  if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
  const [asset] = await db
    .select()
    .from(financeFixedAssetsTable)
    .where(and(eq(financeFixedAssetsTable.id, req.params.id as string), eq(financeFixedAssetsTable.tenantId, tenantId)))
    .limit(1);
  if (!asset) { errorResponse(res, 404, "NOT_FOUND", "Asset not found"); return; }
  res.json(asset);
});
