import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, sql, asc } from "drizzle-orm";
import { db } from "../db.js";
import {
  procurementPurchaseOrdersTable,
  procurementPoLineItemsTable,
  procurementGoodsReceiptsTable,
  procurementGoodsReceiptLinesTable,
  procurementInventoryTable,
  procurementInventoryCostLayersTable,
  procurementLotsTable,
  procurementSerialNumbersTable,
  procurementWarehousesTable,
} from "../schema/index.js";
import {
  financeAccountsTable,
  financeJournalEntriesTable,
  financeJournalLinesTable,
  financeFiscalPeriodsTable,
  financeInventoryValuationHistoryTable,
} from "../../finance-service/schema/index.js";
import { suggestBin } from "./warehouses.js";
import {
  publishGoodsReceiptRecorded,
  publishGoodsReceiptCreated,
  publishInventoryUpdated,
  type GoodsReceiptCreatedPayload,
} from "../kafka/producer.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

type PoLineItem = typeof procurementPoLineItemsTable.$inferSelect;

/** Returns true when a closed fiscal period covers the current period for the tenant. */
async function isPeriodLocked(tenantId: string, date: Date): Promise<boolean> {
  const [locked] = await db
    .select({ id: financeFiscalPeriodsTable.id })
    .from(financeFiscalPeriodsTable)
    .where(
      and(
        eq(financeFiscalPeriodsTable.tenantId, tenantId),
        eq(financeFiscalPeriodsTable.fiscalYear, date.getFullYear()),
        eq(financeFiscalPeriodsTable.periodMonth, date.getMonth() + 1),
        eq(financeFiscalPeriodsTable.isClosed, true),
      ),
    )
    .limit(1);
  return !!locked;
}

interface GoodsReceiptGlAccounts {
  inventoryAccountId: string | null;
  grirAccountId: string | null;
}

/**
 * Resolve the GL accounts used for the goods-receipt accrual:
 *  - Inventory (asset) account: name ILIKE '%inventory%' OR code ILIKE '3%',
 *    else the configurable default FINANCE_INVENTORY_ACCOUNT_ID.
 *  - GR/IR (liability) account: name ILIKE '%gr%ir%' OR '%goods received%' OR
 *    '%accrual%', else the first active liability account.
 * Returns null ids when none can be found — the receipt then skips GL gracefully.
 */
async function resolveGoodsReceiptGlAccounts(tenantId: string): Promise<GoodsReceiptGlAccounts> {
  const assetAccounts = await db
    .select()
    .from(financeAccountsTable)
    .where(
      and(
        eq(financeAccountsTable.tenantId, tenantId),
        eq(financeAccountsTable.type, "asset"),
        eq(financeAccountsTable.isActive, true),
      ),
    );
  const defaultInventoryId = process.env["FINANCE_INVENTORY_ACCOUNT_ID"] ?? undefined;
  const inventoryAccount =
    assetAccounts.find((a) => {
      const name = a.name.toLowerCase();
      const code = (a.code ?? "").toString();
      return name.includes("inventory") || code.startsWith("3");
    }) ??
    assetAccounts.find((a) => a.id === defaultInventoryId) ??
    null;

  const liabilityAccounts = await db
    .select()
    .from(financeAccountsTable)
    .where(
      and(
        eq(financeAccountsTable.tenantId, tenantId),
        eq(financeAccountsTable.type, "liability"),
        eq(financeAccountsTable.isActive, true),
      ),
    );
  const grirAccount =
    liabilityAccounts.find((a) => {
      const name = a.name.toLowerCase();
      return (name.includes("gr") && name.includes("ir")) || name.includes("goods received") || name.includes("accrual");
    }) ??
    liabilityAccounts[0] ??
    null;

  return { inventoryAccountId: inventoryAccount?.id ?? null, grirAccountId: grirAccount?.id ?? null };
}

interface ReversedLineValue {
  line: typeof procurementGoodsReceiptLinesTable.$inferSelect;
  returnQuantity: number;
  unitCost: number;
  reversedValue: number;
  glPosted: boolean;
  journalEntryId: string | null;
}

/**
 * Reverse inventory on-hand + FIFO cost layers for a goods-receipt line.
 * Returns the reversed line value for the GL reversal. Runs inside a caller
 * transaction (`tx`) so inventory, cost layers and GL stay consistent
 * (P3.6.2 #4 — ReverseInventory + ReverseLayers).
 */
async function reverseGrLineInventory(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  tenantId: string,
  grLine: typeof procurementGoodsReceiptLinesTable.$inferSelect,
  returnQuantity: number,
): Promise<{ unitCost: number; reversedValue: number }> {
  if (!grLine.skuId) return { unitCost: 0, reversedValue: 0 };

  // 1. Decrement on-hand inventory
  const [existing] = await tx
    .select()
    .from(procurementInventoryTable)
    .where(
      and(
        eq(procurementInventoryTable.tenantId, tenantId),
        eq(procurementInventoryTable.skuId, grLine.skuId),
        eq(procurementInventoryTable.warehouseLocation, grLine.warehouseLocation),
      ),
    );

  if (existing) {
    const newOnHand = Math.max(0, existing.onHandQuantity - returnQuantity);
    const newAvailable = newOnHand - existing.reservedQuantity;
    await tx
      .update(procurementInventoryTable)
      .set({ onHandQuantity: newOnHand, availableQuantity: newAvailable, updatedAt: new Date() })
      .where(eq(procurementInventoryTable.id, existing.id));
  }

  // 2. Reverse FIFO cost layers, oldest first
  const layers = await tx
    .select()
    .from(procurementInventoryCostLayersTable)
    .where(
      and(
        eq(procurementInventoryCostLayersTable.tenantId, tenantId),
        eq(procurementInventoryCostLayersTable.skuId, grLine.skuId),
        eq(procurementInventoryCostLayersTable.warehouseLocation, grLine.warehouseLocation),
        sql`${procurementInventoryCostLayersTable.remainingQuantity} > 0`,
      ),
    )
    .orderBy(
      asc(procurementInventoryCostLayersTable.receivedAt),
      asc(procurementInventoryCostLayersTable.id),
    );

  let remaining = returnQuantity;
  let reversedValue = 0;
  let lastUnitCost = 0;
  for (const layer of layers) {
    if (remaining <= 0) break;
    const available = parseFloat(layer.remainingQuantity);
    const consume = Math.min(available, remaining);
    const newRemaining = available - consume;
    await tx
      .update(procurementInventoryCostLayersTable)
      .set({ remainingQuantity: newRemaining.toFixed(4) })
      .where(eq(procurementInventoryCostLayersTable.id, layer.id));
    lastUnitCost = parseFloat(layer.unitCost);
    reversedValue += consume * lastUnitCost;
    remaining -= consume;
  }

  return { unitCost: lastUnitCost, reversedValue };
}

/**
 * Post the GL reversal for a purchase return: reverse of the goods-receipt
 * accrual (DR GR/IR, CR Inventory). Returns { glPosted, journalEntryId }.
 */
async function postGrReversalGl(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  tenantId: string,
  po: typeof procurementPurchaseOrdersTable.$inferSelect,
  amount: number,
  referenceId: string,
  userId: string | null,
  grirAccountId: string | null,
  inventoryAccountId: string | null,
  now: Date,
): Promise<{ glPosted: boolean; journalEntryId: string | null }> {
  if (amount <= 0 || !grirAccountId || !inventoryAccountId) {
    return { glPosted: false, journalEntryId: null };
  }
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;
  const amt = amount.toFixed(4);
  const [entry] = await tx
    .insert(financeJournalEntriesTable)
    .values({
      tenantId,
      entryNumber: `JE-GRRT-${Date.now()}`,
      status: "posted",
      description: `Purchase return reversal for PO ${po.poNumber}`,
      referenceType: "purchase_return",
      referenceId,
      periodYear,
      periodMonth,
      postedById: userId ?? "system",
      postedAt: now,
    })
    .returning();

  await tx.insert(financeJournalLinesTable).values([
    { journalEntryId: entry.id, tenantId, accountId: grirAccountId, debit: amt, credit: "0", description: "GR/IR reversal (purchase return)" },
    { journalEntryId: entry.id, tenantId, accountId: inventoryAccountId, debit: "0", credit: amt, description: "Inventory out (purchase return)" },
  ]);

  await tx
    .update(financeAccountsTable)
    .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${parseFloat(amt)}` })
    .where(and(eq(financeAccountsTable.id, grirAccountId), eq(financeAccountsTable.tenantId, tenantId)));
  await tx
    .update(financeAccountsTable)
    .set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${parseFloat(amt)}` })
    .where(and(eq(financeAccountsTable.id, inventoryAccountId), eq(financeAccountsTable.tenantId, tenantId)));

  return { glPosted: true, journalEntryId: entry.id };
}

export const goodsReceiptsRouter = Router({ mergeParams: true });

const receiptLineSchema = z.object({
  poLineItemId: z.string().uuid(),
  receivedQuantity: z.number().int().positive(),
  warehouseLocation: z.string().min(1),
  // Lot tracking
  lotNumber: z.string().optional(),
  expiryDate: z.string().optional(),
  // Serial tracking
  serialNumbers: z.array(z.string()).optional(),
});

const createReceiptSchema = z.object({
  notes: z.string().optional(),
  lines: z.array(receiptLineSchema).min(1),
  forceOverReceipt: z.boolean().default(false),
});

// POST /purchase-orders/:id/goods-receipts
goodsReceiptsRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createReceiptSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const poId = req.params["id"] as string;

  // Verify PO exists and belongs to tenant
  const [po] = await db
    .select()
    .from(procurementPurchaseOrdersTable)
    .where(
      and(
        eq(procurementPurchaseOrdersTable.id, poId),
        eq(procurementPurchaseOrdersTable.tenantId, tenantId),
      ),
    );

  if (!po) return errorResponse(res, 404, "NOT_FOUND", "Purchase order not found");
  if (po.status === "cancelled" || po.status === "received") {
    return errorResponse(res, 422, "ERROR_422", "Cannot receive goods against a cancelled or fully received PO");
  }

  // Load all PO line items
  const poLines = await db
    .select()
    .from(procurementPoLineItemsTable)
    .where(eq(procurementPoLineItemsTable.purchaseOrderId, poId));

  const poLineMap = new Map<string, PoLineItem>(poLines.map((l) => [l.id, l]));

  // Over-receipt check (Req 12.5)
  if (!parsed.data.forceOverReceipt) {
    for (const line of parsed.data.lines) {
      const poLine = poLineMap.get(line.poLineItemId);
      if (!poLine) {
        return errorResponse(res, 422, "VALIDATION_ERROR", `PO line item ${line.poLineItemId} not found`);
      }
      const newTotal = (poLine.receivedQuantity ?? 0) + line.receivedQuantity;
      if (newTotal > poLine.quantity) {
        return errorResponse(res, 422, "OVER_RECEIPT", `Received quantity (${newTotal}) exceeds ordered quantity (${poLine.quantity}) for line item ${poLine.id}. Set forceOverReceipt=true to confirm.`, { lineItemId: poLine.id, orderedQuantity: poLine.quantity, alreadyReceived: poLine.receivedQuantity, attemptedReceive: line.receivedQuantity });
      }
    }
  }

  // Lot/serial tracking validation — fetch SKU tracking types from catalog service
  const catalogUrl = process.env["CATALOG_SERVICE_URL"] ?? "http://localhost:3003";
  const skuTrackingMap = new Map<string, string>(); // skuId -> trackingType
  const skuQualityInspectionMap = new Map<string, boolean>(); // skuId -> requiresQualityInspection

  for (const line of parsed.data.lines) {
    const poLine = poLineMap.get(line.poLineItemId);
    if (!poLine?.skuId) continue;
    if (skuTrackingMap.has(poLine.skuId)) continue;

    try {
      const skuRes = await fetch(`${catalogUrl}/api/catalog/skus/${poLine.skuId}`, {
        headers: { "x-tenant-id": tenantId },
      });
      if (skuRes.ok) {
        const sku = await skuRes.json() as { trackingType?: string; requiresQualityInspection?: boolean };
        skuTrackingMap.set(poLine.skuId, sku.trackingType ?? "none");
        skuQualityInspectionMap.set(poLine.skuId, sku.requiresQualityInspection ?? false);
      }
    } catch {
      // If catalog service is unavailable, default to "none" tracking and no QI
      skuTrackingMap.set(poLine.skuId, "none");
      skuQualityInspectionMap.set(poLine.skuId, false);
    }
  }

  // Validate lot/serial requirements per line
  for (const line of parsed.data.lines) {
    const poLine = poLineMap.get(line.poLineItemId);
    if (!poLine?.skuId) continue;

    const trackingType = skuTrackingMap.get(poLine.skuId) ?? "none";

    if (trackingType === "lot") {
      if (!line.lotNumber) {
        return errorResponse(res, 422, "LOT_NUMBER_REQUIRED", "Lot number is required for lot-tracked SKUs", { poLineItemId: line.poLineItemId, skuId: poLine.skuId });
      }
    }

    if (trackingType === "serial") {
      const serials = line.serialNumbers ?? [];
      if (serials.length !== line.receivedQuantity) {
        return errorResponse(res, 422, "SERIAL_NUMBERS_REQUIRED", "Serial numbers are required for serial-tracked SKUs and count must match quantity", { poLineItemId: line.poLineItemId, skuId: poLine.skuId, expectedCount: line.receivedQuantity, providedCount: serials.length });
      }
    }
  }

  const now = new Date();
  const periodYear = now.getFullYear();
  const periodMonth = now.getMonth() + 1;

  // Respect fiscal-period lock (same pattern as the finance journal routes)
  if (await isPeriodLocked(tenantId, now)) {
    return errorResponse(res, 422, "PERIOD_LOCKED", "The current fiscal period is closed");
  }

  // Resolve GL accounts for the goods-receipt accrual (graceful when not configured)
  const glAccounts = await resolveGoodsReceiptGlAccounts(tenantId);
  const glStatus: Record<string, unknown> = {
    glPosted: false,
    inventoryAccountId: glAccounts.inventoryAccountId,
    grirAccountId: glAccounts.grirAccountId,
  };

  // All receipt DB mutations run in ONE transaction, including the GL accrual
  const { receipt, receiptLines, newPoStatus, totalReceivedValue } = await db.transaction(async (tx) => {
    // Create goods receipt header
    const [receipt] = await tx
      .insert(procurementGoodsReceiptsTable)
      .values({
        tenantId,
        purchaseOrderId: poId,
        receivedById: userId ?? "system",
        notes: parsed.data.notes,
      })
      .returning();

    // Create receipt lines, update PO line received quantities, update inventory
    const receiptLines = [];
    for (const line of parsed.data.lines) {
      const poLine = poLineMap.get(line.poLineItemId)!;

      // Insert receipt line
      const [receiptLine] = await tx
        .insert(procurementGoodsReceiptLinesTable)
        .values({
          tenantId,
          goodsReceiptId: receipt!.id,
          poLineItemId: line.poLineItemId,
          skuId: poLine.skuId,
          receivedQuantity: line.receivedQuantity,
          warehouseLocation: line.warehouseLocation,
        })
        .returning();
      receiptLines.push(receiptLine);

      // Update PO line received quantity
      await tx
        .update(procurementPoLineItemsTable)
        .set({ receivedQuantity: (poLine.receivedQuantity ?? 0) + line.receivedQuantity })
        .where(eq(procurementPoLineItemsTable.id, line.poLineItemId));

      // Update inventory on-hand quantity (Req 13.2)
      if (poLine.skuId) {
        const [existing] = await tx
          .select()
          .from(procurementInventoryTable)
          .where(
            and(
              eq(procurementInventoryTable.tenantId, tenantId),
              eq(procurementInventoryTable.skuId, poLine.skuId),
              eq(procurementInventoryTable.warehouseLocation, line.warehouseLocation),
            ),
          );

        if (existing) {
          const newOnHand = existing.onHandQuantity + line.receivedQuantity;
          const newAvailable = newOnHand - existing.reservedQuantity;
          await tx
            .update(procurementInventoryTable)
            .set({ onHandQuantity: newOnHand, availableQuantity: newAvailable, updatedAt: now })
            .where(eq(procurementInventoryTable.id, existing.id));
        } else {
          await tx.insert(procurementInventoryTable).values({
            tenantId,
            skuId: poLine.skuId,
            warehouseLocation: line.warehouseLocation,
            onHandQuantity: line.receivedQuantity,
            reservedQuantity: 0,
            availableQuantity: line.receivedQuantity,
          });
        }

        // Insert lot record for lot-tracked SKUs
        const trackingType = skuTrackingMap.get(poLine.skuId) ?? "none";
        if (trackingType === "lot" && line.lotNumber) {
          await tx.insert(procurementLotsTable).values({
            tenantId,
            skuId: poLine.skuId,
            lotNumber: line.lotNumber,
            quantity: line.receivedQuantity.toString(),
            remainingQuantity: line.receivedQuantity.toString(),
            expiryDate: line.expiryDate ? new Date(line.expiryDate) : undefined,
            goodsReceiptId: receipt!.id,
          });
        }

        // Insert serial number records for serial-tracked SKUs
        if (trackingType === "serial" && line.serialNumbers?.length) {
          for (const serialNumber of line.serialNumbers) {
            await tx.insert(procurementSerialNumbersTable).values({
              tenantId,
              skuId: poLine.skuId,
              serialNumber,
              status: "in_stock",
              goodsReceiptId: receipt!.id,
            });
          }
        }
      }
    }

    // Create cost layers for each receipt line (Req 19.3)
    for (const line of receiptLines) {
      if (!line.skuId) continue;
      const poLine = poLineMap.get(line.poLineItemId);
      if (!poLine) continue;

      await tx.insert(procurementInventoryCostLayersTable).values({
        tenantId,
        skuId: line.skuId,
        warehouseLocation: line.warehouseLocation,
        quantity: line.receivedQuantity.toString(),
        unitCost: poLine.unitCost,
        currency: "USD",
        remainingQuantity: line.receivedQuantity.toString(),
        costingMethod: "fifo",
        goodsReceiptLineId: line.id,
      });
    }

    // Total received value for the GL accrual
    const totalReceivedValue = receiptLines.reduce((sum, rl) => {
      const poLine = poLineMap.get(rl.poLineItemId);
      return sum + rl.receivedQuantity * (poLine ? Number(poLine.unitCost) : 0);
    }, 0);

    // Post GL accrual: DR Inventory / CR GR-IR (only when both accounts exist)
    if (totalReceivedValue > 0 && glAccounts.inventoryAccountId && glAccounts.grirAccountId) {
      const amount = totalReceivedValue.toFixed(4);
      const entryNumber = `JE-GR-${Date.now()}`;
      const [entry] = await tx
        .insert(financeJournalEntriesTable)
        .values({
          tenantId,
          entryNumber,
          status: "posted",
          description: `Goods receipt accrual for PO ${po.poNumber}`,
          referenceType: "goods_receipt",
          referenceId: receipt!.id,
          periodYear,
          periodMonth,
          postedById: userId ?? "system",
          postedAt: now,
        })
        .returning();

      await tx.insert(financeJournalLinesTable).values([
        { journalEntryId: entry.id, tenantId, accountId: glAccounts.inventoryAccountId, debit: amount, credit: "0", description: "Inventory received (goods receipt accrual)" },
        { journalEntryId: entry.id, tenantId, accountId: glAccounts.grirAccountId, debit: "0", credit: amount, description: "Goods received not invoiced (GR/IR)" },
      ]);

      // Update running balances
      await tx
        .update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} + ${parseFloat(amount)}` })
        .where(and(eq(financeAccountsTable.id, glAccounts.inventoryAccountId), eq(financeAccountsTable.tenantId, tenantId)));
      await tx
        .update(financeAccountsTable)
        .set({ runningBalance: sql`${financeAccountsTable.runningBalance} - ${parseFloat(amount)}` })
        .where(and(eq(financeAccountsTable.id, glAccounts.grirAccountId), eq(financeAccountsTable.tenantId, tenantId)));

      glStatus["glPosted"] = true;
      glStatus["journalEntryId"] = entry.id;
      glStatus["amount"] = parseFloat(amount);
    } else if (totalReceivedValue > 0) {
      glStatus["glSkippedReason"] = !glAccounts.inventoryAccountId
        ? "no active inventory asset account configured"
        : "no active GR/IR liability account configured";
    }

    // Write valuation history snapshot rows per received line (method 'fifo')
    for (const rl of receiptLines) {
      if (!rl.skuId) continue;
      const poLine = poLineMap.get(rl.poLineItemId);
      const unitCost = poLine ? Number(poLine.unitCost) : 0;
      await tx.insert(financeInventoryValuationHistoryTable).values({
        tenantId,
        itemId: rl.skuId,
        warehouseId: null,
        valuationMethod: "fifo",
        periodYear,
        periodMonth,
        quantity: rl.receivedQuantity.toFixed(4),
        unitCost: unitCost.toFixed(4),
        totalValue: (rl.receivedQuantity * unitCost).toFixed(2),
        snapshotAt: now,
        createdById: userId || null,
      });
    }

    // Update PO status based on whether all lines are fully received
    const updatedLines = await tx
      .select()
      .from(procurementPoLineItemsTable)
      .where(eq(procurementPoLineItemsTable.purchaseOrderId, poId));

    const allReceived = updatedLines.every((l) => (l.receivedQuantity ?? 0) >= l.quantity);
    const anyReceived = updatedLines.some((l) => (l.receivedQuantity ?? 0) > 0);

    const newPoStatus = allReceived ? "received" : anyReceived ? "partially_received" : po.status;
    await tx
      .update(procurementPurchaseOrdersTable)
      .set({ status: newPoStatus as typeof po.status, updatedAt: now })
      .where(eq(procurementPurchaseOrdersTable.id, poId));

    return { receipt: receipt!, receiptLines, newPoStatus, totalReceivedValue };
  });

  // Suggest putaway bins for each receipt line (non-blocking, best-effort)
  const firstWarehouse = await db
    .select()
    .from(procurementWarehousesTable)
    .where(
      and(
        eq(procurementWarehousesTable.tenantId, tenantId),
        eq(procurementWarehousesTable.isActive, true),
      ),
    )
    .limit(1);

  const linesWithSuggestions = await Promise.all(
    receiptLines.map(async (rl) => {
      let suggestedBinId: string | null = null;
      if (firstWarehouse[0]) {
        try {
          suggestedBinId = await suggestBin(tenantId, firstWarehouse[0].id, rl.skuId ?? null);
        } catch {
          // non-blocking — ignore errors
        }
      }
      return { ...rl, suggestedBinId };
    }),
  );

  // Publish goods_receipt.recorded event to inventory Kafka topic (Req 2.4.1)
  publishGoodsReceiptRecorded({
    eventId: crypto.randomUUID(),
    eventType: "goods_receipt.recorded",
    id: receipt!.id,
    tenantId,
    goodsReceiptId: receipt!.id,
    purchaseOrderId: poId,
    receivedAt: receipt!.receivedAt.toISOString(),
    lineItems: receiptLines
      .filter((rl) => rl.skuId != null)
      .map((rl) => {
        const poLine = poLineMap.get(rl.poLineItemId)!;
        return {
          goodsReceiptLineId: rl.id,
          skuId: rl.skuId!,
          receivedQuantity: rl.receivedQuantity,
          warehouseLocation: rl.warehouseLocation,
          requiresQualityInspection: skuQualityInspectionMap.get(poLine.skuId ?? "") ?? false,
        };
      }),
  }).catch(() => {});

  // Publish goods_receipt.created event (Requirements 1.1, 1.2, 1.3)
  publishGoodsReceiptCreated({
    eventId: crypto.randomUUID(),
    eventType: "goods_receipt.created",
    id: receipt!.id,
    tenantId,
    goodsReceiptId: receipt!.id,
    purchaseOrderId: poId,
    supplierId: po.vendorId ?? "",
    warehouseId: parsed.data.lines[0]!.warehouseLocation,
    receivedAt: receipt!.receivedAt.toISOString(),
    lineItems: receiptLines
      .filter((rl) => rl.skuId != null)
      .map((rl) => {
        const poLine = poLineMap.get(rl.poLineItemId)!;
        return {
          productId: poLine.skuId!,
          quantity: rl.receivedQuantity,
          unitCost: Number(poLine.unitCost),
        };
      }),
  } satisfies GoodsReceiptCreatedPayload).catch(() => {});

  // Publish inventory.updated so consumers can sync mrp_inventory to the same
  // ledger (single event source for the split-truth problem, P3.6.2 #1)
  publishInventoryUpdated({
    eventId: crypto.randomUUID(),
    eventType: "inventory.updated",
    id: receipt!.id,
    tenantId,
    source: "goods_receipt",
    referenceId: receipt!.id,
    lineItems: receiptLines
      .filter((rl) => rl.skuId != null)
      .map((rl) => ({
        skuId: rl.skuId!,
        warehouseLocation: rl.warehouseLocation,
        quantity: rl.receivedQuantity,
      })),
  }).catch(() => {});

  void emitAuditEvent(tenantId, userId ?? null, "CREATE", "goods_receipt", receipt!.id, "procurement-service", "success", { purchaseOrderId: poId, lineCount: receiptLines.length, newPoStatus });

  // Audit the goods-receipt GL accrual (finance-service). outcome "failure" when
  // the accrual could not be posted (missing accounts) so the gap stays visible.
  void emitAuditEvent(
    tenantId,
    userId ?? null,
    "POST",
    "goods_receipt_gl",
    receipt!.id,
    "finance-service",
    glStatus["glPosted"] === true ? "success" : "failure",
    { purchaseOrderId: poId, goodsReceiptId: receipt!.id, totalReceivedValue, ...glStatus },
  );

  return res.status(201).json({ ...receipt, lines: linesWithSuggestions, gl: glStatus });
});

// GET /purchase-orders/:id/goods-receipts
goodsReceiptsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const poId = req.params["id"] as string;

  const receipts = await db
    .select()
    .from(procurementGoodsReceiptsTable)
    .where(
      and(
        eq(procurementGoodsReceiptsTable.purchaseOrderId, poId),
        eq(procurementGoodsReceiptsTable.tenantId, tenantId),
      ),
    );

  return res.json(receipts);
});

// PATCH /purchase-orders/:id/goods-receipts/:receiptId
const updateReceiptSchema = z.object({
  notes: z.string().optional(),
});

goodsReceiptsRouter.patch("/:receiptId", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = updateReceiptSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const poId = req.params["id"] as string;
  const receiptId = req.params["receiptId"] as string;

  const [receipt] = await db
    .select()
    .from(procurementGoodsReceiptsTable)
    .where(
      and(
        eq(procurementGoodsReceiptsTable.id, receiptId),
        eq(procurementGoodsReceiptsTable.purchaseOrderId, poId),
        eq(procurementGoodsReceiptsTable.tenantId, tenantId),
      ),
    );

  if (!receipt) return errorResponse(res, 404, "NOT_FOUND", "Goods receipt not found");

  const updateData: Record<string, unknown> = {};
  if (parsed.data.notes !== undefined) updateData["notes"] = parsed.data.notes;

  const [updated] = await db
    .update(procurementGoodsReceiptsTable)
    .set(updateData)
    .where(
      and(
        eq(procurementGoodsReceiptsTable.id, receiptId),
        eq(procurementGoodsReceiptsTable.purchaseOrderId, poId),
        eq(procurementGoodsReceiptsTable.tenantId, tenantId),
      ),
    )
    .returning();

  void emitAuditEvent(tenantId, userId ?? null, "UPDATE", "goods_receipt", updated!.id, "procurement-service", "success", { purchaseOrderId: poId });
  return res.json(updated);
});

// DELETE /purchase-orders/:id/goods-receipts/:receiptId
goodsReceiptsRouter.delete("/:receiptId", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const poId = req.params["id"] as string;
  const receiptId = req.params["receiptId"] as string;

  const [receipt] = await db
    .select()
    .from(procurementGoodsReceiptsTable)
    .where(
      and(
        eq(procurementGoodsReceiptsTable.id, receiptId),
        eq(procurementGoodsReceiptsTable.purchaseOrderId, poId),
        eq(procurementGoodsReceiptsTable.tenantId, tenantId),
      ),
    );

  if (!receipt) return errorResponse(res, 404, "NOT_FOUND", "Goods receipt not found");

  const [po] = await db
    .select()
    .from(procurementPurchaseOrdersTable)
    .where(and(eq(procurementPurchaseOrdersTable.id, poId), eq(procurementPurchaseOrdersTable.tenantId, tenantId)));
  if (!po) return errorResponse(res, 404, "NOT_FOUND", "Purchase order not found");

  const now = new Date();

  // Reverse inventory + FIFO cost layers + GL before deleting (P3.6.2 #4)
  const grLines = await db
    .select()
    .from(procurementGoodsReceiptLinesTable)
    .where(eq(procurementGoodsReceiptLinesTable.goodsReceiptId, receiptId));
  const poLines = await db
    .select()
    .from(procurementPoLineItemsTable)
    .where(eq(procurementPoLineItemsTable.purchaseOrderId, poId));
  const poLineMap = new Map<string, typeof procurementPoLineItemsTable.$inferSelect>(poLines.map((l) => [l.id, l]));

  const glAccounts = await resolveGoodsReceiptGlAccounts(tenantId);

  const reversalSummary = await db.transaction(async (tx) => {
    const reversedLines: ReversedLineValue[] = [];

    for (const grLine of grLines) {
      if (grLine.receivedQuantity <= 0) continue;
      const poLine = grLine.poLineItemId ? poLineMap.get(grLine.poLineItemId) : undefined;

      const { unitCost, reversedValue } = await reverseGrLineInventory(tx, tenantId, grLine, grLine.receivedQuantity);
      const effectiveUnitCost = unitCost || (poLine ? Number(poLine.unitCost) : 0);
      const value = reversedValue || grLine.receivedQuantity * effectiveUnitCost;

      if (poLine) {
        const newReceived = Math.max(0, (poLine.receivedQuantity ?? 0) - grLine.receivedQuantity);
        await tx
          .update(procurementPoLineItemsTable)
          .set({ receivedQuantity: newReceived })
          .where(eq(procurementPoLineItemsTable.id, poLine.id));
      }

      const gl = await postGrReversalGl(
        tx,
        tenantId,
        po,
        value,
        grLine.id,
        userId ?? null,
        glAccounts.grirAccountId,
        glAccounts.inventoryAccountId,
        now,
      );

      reversedLines.push({
        line: grLine,
        returnQuantity: grLine.receivedQuantity,
        unitCost: effectiveUnitCost,
        reversedValue: value,
        glPosted: gl.glPosted,
        journalEntryId: gl.journalEntryId,
      });
    }

    // Recompute PO status
    const updatedLines = await tx
      .select()
      .from(procurementPoLineItemsTable)
      .where(eq(procurementPoLineItemsTable.purchaseOrderId, poId));
    const allReceived = updatedLines.every((l) => (l.receivedQuantity ?? 0) >= l.quantity);
    const anyReceived = updatedLines.some((l) => (l.receivedQuantity ?? 0) > 0);
    const newPoStatus = allReceived ? "received" : anyReceived ? "partially_received" : "open";
    await tx
      .update(procurementPurchaseOrdersTable)
      .set({ status: newPoStatus as typeof po.status, updatedAt: now })
      .where(eq(procurementPurchaseOrdersTable.id, poId));

    return { reversedLines, newPoStatus };
  });

  // Publish inventory.updated (source "gr_reversal") so consumers sync mrp_inventory
  if (reversalSummary.reversedLines.some((rv) => rv.line.skuId != null)) {
    publishInventoryUpdated({
      eventId: crypto.randomUUID(),
      eventType: "inventory.updated",
      id: receiptId,
      tenantId,
      source: "gr_reversal",
      referenceId: receiptId,
      lineItems: reversalSummary.reversedLines
        .filter((rv) => rv.line.skuId != null)
        .map((rv) => ({
          skuId: rv.line.skuId!,
          warehouseLocation: rv.line.warehouseLocation,
          quantity: -rv.returnQuantity,
        })),
    }).catch(() => {});
  }

  // Delete receipt lines then header
  await db
    .delete(procurementGoodsReceiptLinesTable)
    .where(eq(procurementGoodsReceiptLinesTable.goodsReceiptId, receiptId));

  await db
    .delete(procurementGoodsReceiptsTable)
    .where(
      and(
        eq(procurementGoodsReceiptsTable.id, receiptId),
        eq(procurementGoodsReceiptsTable.purchaseOrderId, poId),
        eq(procurementGoodsReceiptsTable.tenantId, tenantId),
      ),
    );

  void emitAuditEvent(tenantId, userId ?? null, "DELETE", "goods_receipt", receipt.id, "procurement-service", "success", {
    purchaseOrderId: poId,
    reversedQuantity: reversalSummary.reversedLines.reduce((s, rv) => s + rv.returnQuantity, 0),
    newPoStatus: reversalSummary.newPoStatus,
    glPosted: reversalSummary.reversedLines.some((rv) => rv.glPosted),
  });
  return res.status(204).end();
});

const returnLineSchema = z.object({
  goodsReceiptLineId: z.string().uuid(),
  returnQuantity: z.number().int().positive(),
  reason: z.string().optional(),
});

const createReturnSchema = z.object({
  lines: z.array(returnLineSchema).min(1),
  notes: z.string().optional(),
});

// POST /purchase-orders/:id/goods-receipts/:receiptId/returns
// Purchase return scoped to a goods receipt: reverses on-hand inventory, FIFO
// cost layers and posts the GR GL reversal (P3.6.2 #4). Updates PO line
// received quantities and recomputes the PO status.
goodsReceiptsRouter.post("/:receiptId/returns", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createReturnSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const poId = req.params["id"] as string;
  const receiptId = req.params["receiptId"] as string;

  // Verify PO + receipt belong to the tenant
  const [po] = await db
    .select()
    .from(procurementPurchaseOrdersTable)
    .where(and(eq(procurementPurchaseOrdersTable.id, poId), eq(procurementPurchaseOrdersTable.tenantId, tenantId)));
  if (!po) return errorResponse(res, 404, "NOT_FOUND", "Purchase order not found");

  const [receipt] = await db
    .select()
    .from(procurementGoodsReceiptsTable)
    .where(
      and(
        eq(procurementGoodsReceiptsTable.id, receiptId),
        eq(procurementGoodsReceiptsTable.purchaseOrderId, poId),
        eq(procurementGoodsReceiptsTable.tenantId, tenantId),
      ),
    );
  if (!receipt) return errorResponse(res, 404, "NOT_FOUND", "Goods receipt not found");

  // Load GR lines + PO lines, validate return quantities
  const grLines = await db
    .select()
    .from(procurementGoodsReceiptLinesTable)
    .where(eq(procurementGoodsReceiptLinesTable.goodsReceiptId, receiptId));

  const grLineMap = new Map<string, typeof procurementGoodsReceiptLinesTable.$inferSelect>(grLines.map((l) => [l.id, l]));
  const poLines = await db
    .select()
    .from(procurementPoLineItemsTable)
    .where(eq(procurementPoLineItemsTable.purchaseOrderId, poId));
  const poLineMap = new Map<string, typeof procurementPoLineItemsTable.$inferSelect>(poLines.map((l) => [l.id, l]));

  for (const line of parsed.data.lines) {
    const grLine = grLineMap.get(line.goodsReceiptLineId);
    if (!grLine) {
      return errorResponse(res, 422, "VALIDATION_ERROR", `Goods receipt line ${line.goodsReceiptLineId} not found on receipt ${receiptId}`);
    }
    if (line.returnQuantity > grLine.receivedQuantity) {
      return errorResponse(res, 422, "OVER_RETURN", `Return quantity (${line.returnQuantity}) exceeds received quantity (${grLine.receivedQuantity}) for line ${grLine.id}`, { goodsReceiptLineId: grLine.id, receivedQuantity: grLine.receivedQuantity, attemptedReturn: line.returnQuantity });
    }
  }

  const now = new Date();
  if (await isPeriodLocked(tenantId, now)) {
    return errorResponse(res, 422, "PERIOD_LOCKED", "The current fiscal period is closed");
  }

  const glAccounts = await resolveGoodsReceiptGlAccounts(tenantId);

  // All return mutations run in ONE transaction
  const reversed = await db.transaction(async (tx) => {
    const reversedLines: ReversedLineValue[] = [];

    for (const line of parsed.data.lines) {
      const grLine = grLineMap.get(line.goodsReceiptLineId)!;
      const poLine = grLine.poLineItemId ? poLineMap.get(grLine.poLineItemId) : undefined;

      const { unitCost, reversedValue } = await reverseGrLineInventory(tx, tenantId, grLine, line.returnQuantity);
      const effectiveUnitCost = unitCost || (poLine ? Number(poLine.unitCost) : 0);
      const value = reversedValue || line.returnQuantity * effectiveUnitCost;

      // Reverse the PO line received quantity
      if (poLine) {
        const newReceived = Math.max(0, (poLine.receivedQuantity ?? 0) - line.returnQuantity);
        await tx
          .update(procurementPoLineItemsTable)
          .set({ receivedQuantity: newReceived })
          .where(eq(procurementPoLineItemsTable.id, poLine.id));
      }

      reversedLines.push({
        line: grLine,
        returnQuantity: line.returnQuantity,
        unitCost: effectiveUnitCost,
        reversedValue: value,
        glPosted: false,
        journalEntryId: null,
      });
    }

    // Post one reversal GL per GR line (best-effort when accounts exist)
    for (const rv of reversedLines) {
      const gl = await postGrReversalGl(
        tx,
        tenantId,
        po,
        rv.reversedValue,
        rv.line.id,
        userId ?? null,
        glAccounts.grirAccountId,
        glAccounts.inventoryAccountId,
        now,
      );
      rv.glPosted = gl.glPosted;
      rv.journalEntryId = gl.journalEntryId;
    }

    // Recompute PO status after returns
    const updatedLines = await tx
      .select()
      .from(procurementPoLineItemsTable)
      .where(eq(procurementPoLineItemsTable.purchaseOrderId, poId));

    const allReceived = updatedLines.every((l) => (l.receivedQuantity ?? 0) >= l.quantity);
    const anyReceived = updatedLines.some((l) => (l.receivedQuantity ?? 0) > 0);
    const newPoStatus = allReceived ? "received" : anyReceived ? "partially_received" : "open";
    await tx
      .update(procurementPurchaseOrdersTable)
      .set({ status: newPoStatus as typeof po.status, updatedAt: now })
      .where(eq(procurementPurchaseOrdersTable.id, poId));

    return { reversedLines, newPoStatus };
  });

  // Publish inventory.updated (source "goods_return") so consumers sync mrp_inventory
  publishInventoryUpdated({
    eventId: crypto.randomUUID(),
    eventType: "inventory.updated",
    id: receiptId,
    tenantId,
    source: "goods_return",
    referenceId: receiptId,
    lineItems: reversed.reversedLines
      .filter((rv) => rv.line.skuId != null)
      .map((rv) => ({
        skuId: rv.line.skuId!,
        warehouseLocation: rv.line.warehouseLocation,
        quantity: -rv.returnQuantity,
      })),
  }).catch(() => {});

  void emitAuditEvent(tenantId, userId ?? null, "CREATE", "purchase_return", receiptId, "procurement-service", "success", {
    purchaseOrderId: poId,
    goodsReceiptId: receiptId,
    returnQuantity: reversed.reversedLines.reduce((s, rv) => s + rv.returnQuantity, 0),
    newPoStatus: reversed.newPoStatus,
    glPosted: reversed.reversedLines.some((rv) => rv.glPosted),
  });

  return res.status(201).json({
    goodsReceiptId: receiptId,
    purchaseOrderId: poId,
    newPoStatus: reversed.newPoStatus,
    lines: reversed.reversedLines.map((rv) => ({
      goodsReceiptLineId: rv.line.id,
      skuId: rv.line.skuId,
      warehouseLocation: rv.line.warehouseLocation,
      returnQuantity: rv.returnQuantity,
      unitCost: rv.unitCost,
      reversedValue: rv.reversedValue,
      glPosted: rv.glPosted,
      journalEntryId: rv.journalEntryId,
    })),
  });
});
