import { and, asc, eq, gt } from "drizzle-orm";
import { db } from "../db.js";
import { procurementInventoryCostLayersTable } from "../schema/index.js";

type DbClient = typeof db;
/** Transaction client type matching the one created by `db.transaction(...)`. */
export type TxClient = Parameters<Parameters<DbClient["transaction"]>[0]>[0];

export interface ConsumeResult {
  totalCost: number;
  currency: string;
  layersConsumed: Array<{
    layerId: string;
    quantityConsumed: number;
    unitCost: number;
  }>;
}

/**
 * Consume inventory using FIFO (First-In, First-Out) costing.
 * Deducts from the oldest cost layers first.
 * Returns the total COGS for the consumed quantity.
 */
export async function consumeFIFO(
  tenantId: string,
  skuId: string,
  location: string,
  qty: number,
  tx?: TxClient
): Promise<ConsumeResult> {
  const client = tx ?? db;
  const layers = await client
    .select()
    .from(procurementInventoryCostLayersTable)
    .where(
      and(
        eq(procurementInventoryCostLayersTable.tenantId, tenantId),
        eq(procurementInventoryCostLayersTable.skuId, skuId),
        eq(procurementInventoryCostLayersTable.warehouseLocation, location),
        gt(procurementInventoryCostLayersTable.remainingQuantity, "0")
      )
    )
    .orderBy(asc(procurementInventoryCostLayersTable.receivedAt));

  let remaining = qty;
  let totalCost = 0;
  const layersConsumed: ConsumeResult["layersConsumed"] = [];
  const currency = layers[0]?.currency ?? "USD";

  for (const layer of layers) {
    if (remaining <= 0) break;

    const available = parseFloat(layer.remainingQuantity);
    const consume = Math.min(remaining, available);
    const unitCost = parseFloat(layer.unitCost);

    totalCost += consume * unitCost;
    layersConsumed.push({ layerId: layer.id, quantityConsumed: consume, unitCost });

    const newRemaining = available - consume;
    await client
      .update(procurementInventoryCostLayersTable)
      .set({ remainingQuantity: newRemaining.toFixed(4) })
      .where(eq(procurementInventoryCostLayersTable.id, layer.id));

    remaining -= consume;
  }

  if (remaining > 0.0001) {
    throw new Error(
      `Insufficient inventory cost layers for SKU ${skuId} at ${location}. ` +
      `Requested: ${qty}, shortfall: ${remaining.toFixed(4)}`
    );
  }

  return { totalCost: parseFloat(totalCost.toFixed(4)), currency, layersConsumed };
}

/**
 * Compute the current AVCO (Average Cost) for a SKU at a location.
 * Returns the weighted average unit cost across all remaining cost layers.
 */
export async function computeAVCO(
  tenantId: string,
  skuId: string,
  location: string,
  tx?: TxClient
): Promise<{ averageCost: number; totalQuantity: number; totalValue: number; currency: string }> {
  const client = tx ?? db;
  const layers = await client
    .select()
    .from(procurementInventoryCostLayersTable)
    .where(
      and(
        eq(procurementInventoryCostLayersTable.tenantId, tenantId),
        eq(procurementInventoryCostLayersTable.skuId, skuId),
        eq(procurementInventoryCostLayersTable.warehouseLocation, location),
        gt(procurementInventoryCostLayersTable.remainingQuantity, "0")
      )
    );

  if (layers.length === 0) {
    return { averageCost: 0, totalQuantity: 0, totalValue: 0, currency: "USD" };
  }

  let totalQuantity = 0;
  let totalValue = 0;
  const currency = layers[0]!.currency;

  for (const layer of layers) {
    const qty = parseFloat(layer.remainingQuantity);
    const cost = parseFloat(layer.unitCost);
    totalQuantity += qty;
    totalValue += qty * cost;
  }

  const averageCost = totalQuantity > 0 ? totalValue / totalQuantity : 0;

  return {
    averageCost: parseFloat(averageCost.toFixed(4)),
    totalQuantity: parseFloat(totalQuantity.toFixed(4)),
    totalValue: parseFloat(totalValue.toFixed(4)),
    currency,
  };
}

/**
 * Consume inventory using AVCO (Average Cost) method.
 * Uses the current weighted average cost for all consumed units.
 */
export async function consumeAVCO(
  tenantId: string,
  skuId: string,
  location: string,
  qty: number,
  tx?: TxClient
): Promise<ConsumeResult> {
  const client = tx ?? db;
  const { averageCost, totalQuantity, currency } = await computeAVCO(tenantId, skuId, location, tx);

  if (totalQuantity < qty - 0.0001) {
    throw new Error(
      `Insufficient inventory for SKU ${skuId} at ${location}. ` +
      `Available: ${totalQuantity}, requested: ${qty}`
    );
  }

  // For AVCO, consume proportionally from all layers
  const layers = await client
    .select()
    .from(procurementInventoryCostLayersTable)
    .where(
      and(
        eq(procurementInventoryCostLayersTable.tenantId, tenantId),
        eq(procurementInventoryCostLayersTable.skuId, skuId),
        eq(procurementInventoryCostLayersTable.warehouseLocation, location),
        gt(procurementInventoryCostLayersTable.remainingQuantity, "0")
      )
    )
    .orderBy(asc(procurementInventoryCostLayersTable.receivedAt));

  let remaining = qty;
  const layersConsumed: ConsumeResult["layersConsumed"] = [];

  for (const layer of layers) {
    if (remaining <= 0) break;
    const available = parseFloat(layer.remainingQuantity);
    const consume = Math.min(remaining, available);

    layersConsumed.push({ layerId: layer.id, quantityConsumed: consume, unitCost: averageCost });

    const newRemaining = available - consume;
    await client
      .update(procurementInventoryCostLayersTable)
      .set({ remainingQuantity: newRemaining.toFixed(4) })
      .where(eq(procurementInventoryCostLayersTable.id, layer.id));

    remaining -= consume;
  }

  const totalCost = qty * averageCost;
  return { totalCost: parseFloat(totalCost.toFixed(4)), currency, layersConsumed };
}
