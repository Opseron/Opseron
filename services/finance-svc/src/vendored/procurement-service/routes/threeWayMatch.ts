import { Router, Request, Response } from "express";
import { eq, and } from "drizzle-orm";
import { db, pool } from "../db.js";
import {
  procurementGoodsReceiptsTable,
  procurementGoodsReceiptLinesTable,
  procurementPurchaseOrdersTable,
} from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const threeWayMatchRouter = Router();

const tid = (req: Request): string => req.headers["x-tenant-id"] as string;

threeWayMatchRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { status, poId, limit = "100" } = req.query as Record<string, string>;
  const result = await pool.query(
    `SELECT * FROM procurement_three_way_matches WHERE tenant_id=$1 AND ($2::text IS NULL OR status=$2) AND ($3::uuid IS NULL OR po_id=$3) ORDER BY created_at DESC LIMIT $4`,
    [tenantId, status ?? null, poId ?? null, Math.min(parseInt(limit, 10) || 100, 200)],
  );
  res.json(result.rows);
});

// ── GET /goods-receipts/unmatched ─────────────────────────────────────────────
// Returns goods receipts that have been received but not yet matched to a
// vendor invoice (i.e., the PO is partially or fully received but no AP invoice
// has been created against it). Used for the 3-way match dashboard widget.
threeWayMatchRouter.get("/unmatched", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    // Fetch all goods receipts for this tenant
    const receipts = await db
      .select({
        id: procurementGoodsReceiptsTable.id,
        purchaseOrderId: procurementGoodsReceiptsTable.purchaseOrderId,
        receivedAt: procurementGoodsReceiptsTable.receivedAt,
        notes: procurementGoodsReceiptsTable.notes,
      })
      .from(procurementGoodsReceiptsTable)
      .where(eq(procurementGoodsReceiptsTable.tenantId, tenantId));

    if (receipts.length === 0) return res.json([]);

    // For each receipt, check if the associated PO has been fully invoiced.
    // A receipt is "unmatched" when the PO status is partially_received or received
    // but no vendor invoice references this PO (cross-service check via finance service).
    const financeUrl = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";

    const unmatched: Array<{
      receiptId: string;
      purchaseOrderId: string;
      poNumber: string;
      vendorId: string;
      receivedAt: string;
      totalLines: number;
      unmatchedLines: number;
    }> = [];

    // Batch-fetch PO details
    const _poIds = [...new Set(receipts.map(r => r.purchaseOrderId))];
    const pos = await db
      .select()
      .from(procurementPurchaseOrdersTable)
      .where(
        and(
          eq(procurementPurchaseOrdersTable.tenantId, tenantId),
        )
      );
    const poMap = new Map(pos.map(p => [p.id, p]));

    for (const receipt of receipts) {
      const po = poMap.get(receipt.purchaseOrderId);
      if (!po) continue;
      if (po.status !== "partially_received" && po.status !== "received") continue;

      // Check if a vendor invoice exists for this PO in the finance service
      let isInvoiced = false;
      try {
        const invRes = await fetch(
          `${financeUrl}/vendor-invoices?purchaseOrderId=${po.id}`,
          { headers: { "x-tenant-id": tenantId } }
        );
        if (invRes.ok) {
          const invoices = await invRes.json() as unknown[];
          isInvoiced = Array.isArray(invoices) && invoices.length > 0;
        }
      } catch { /* non-blocking — treat as unmatched if finance service unavailable */ }

      if (!isInvoiced) {
        // Count receipt lines
        const lines = await db
          .select()
          .from(procurementGoodsReceiptLinesTable)
          .where(
            and(
              eq(procurementGoodsReceiptLinesTable.goodsReceiptId, receipt.id),
              eq(procurementGoodsReceiptLinesTable.tenantId, tenantId),
            )
          );

        unmatched.push({
          receiptId: receipt.id,
          purchaseOrderId: po.id,
          poNumber: po.poNumber,
          vendorId: po.vendorId,
          receivedAt: receipt.receivedAt.toISOString(),
          totalLines: lines.length,
          unmatchedLines: lines.length,
        });
      }
    }

    // Sort by receivedAt ascending (oldest unmatched first)
    unmatched.sort((a, b) => new Date(a.receivedAt).getTime() - new Date(b.receivedAt).getTime());

    return res.json(unmatched);
  } catch (err) {
    console.error("[procurement] GET /goods-receipts/unmatched error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});
