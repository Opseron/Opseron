/**
 * Tests for triggerRegistry.ts — Opseron Gap Remediation Chunk 1
 *
 * Covers:
 *   - Property 8: new trigger types are routed by the dispatch registry
 *   - Unit tests: all four new TriggerType members accepted without compile error
 */

import { describe, it, expect, vi } from "vitest";
import * as fc from "fast-check";
import { triggerRegistry } from "../triggerRegistry.js";
import type {
  WorkflowRegistration,
  GoodsReceiptCreatedPayload,
  PurchaseRequestSubmittedPayload,
  PurchaseOrderApprovedPayload,
  OpportunityClosedWonPayload,
} from "../triggerRegistry.js";

function makeRegistration(
  workflowId: string,
  tenantId: string,
  triggerType: WorkflowRegistration["triggerConfig"]["type"],
): WorkflowRegistration {
  return {
    workflowId,
    tenantId,
    triggerConfig: { type: triggerType },
    conditions: [],
    actions: [],
    versionNumber: 1,
  };
}

// ── Property 8: new trigger types are routed correctly ────────────────────────

describe("Property 8: new trigger types are routed by the dispatch registry", () => {
  it.each(
    fc.sample(
      fc.constantFrom(
        "goods_receipt_created" as const,
        "purchase_request_submitted" as const,
        "purchase_order_approved" as const,
        "opportunity_closed_won" as const,
      ),
      100,
    ),
  )("dispatches %s to registered handler exactly once", async (triggerType) => {
    const tenantId = `tenant-${triggerType}`;
    const workflowId = `wf-${triggerType}-${Math.random()}`;
    const handler = vi.fn().mockResolvedValue(undefined);

    const reg = makeRegistration(workflowId, tenantId, triggerType);
    triggerRegistry.register(reg, handler);

    const results = await triggerRegistry.dispatchEvent(
      tenantId,
      triggerType,
      undefined,
      { tenantId, eventId: "evt-1" },
    );

    expect(handler).toHaveBeenCalledTimes(1);
    expect(results.some((r) => r.workflowId === workflowId && r.outcome === "triggered")).toBe(true);

    // Clean up
    triggerRegistry.deregister(tenantId, workflowId);
  });
});

// ── Compile-time type checks for new payload interfaces ───────────────────────

describe("new payload interfaces compile without error", () => {
  it("GoodsReceiptCreatedPayload satisfies shape", () => {
    const p: GoodsReceiptCreatedPayload = {
      goodsReceiptId: "gr-1",
      purchaseOrderId: "po-1",
      supplierId: "sup-1",
      warehouseId: "wh-1",
      receivedAt: new Date().toISOString(),
      lineItems: [{ productId: "sku-1", quantity: 10, unitCost: 5.5 }],
    };
    expect(p.goodsReceiptId).toBe("gr-1");
  });

  it("PurchaseRequestSubmittedPayload satisfies shape", () => {
    const p: PurchaseRequestSubmittedPayload = {
      purchaseRequestId: "pr-1",
      requestedBy: "u-1",
      departmentId: "dept-1",
      submittedAt: new Date().toISOString(),
      lineItems: [{ productId: "sku-1", quantity: 2, estimatedUnitCost: 100 }],
    };
    expect(p.purchaseRequestId).toBe("pr-1");
  });

  it("PurchaseOrderApprovedPayload satisfies shape", () => {
    const p: PurchaseOrderApprovedPayload = {
      purchaseOrderId: "po-1",
      approvedBy: "mgr-1",
      supplierId: "sup-1",
      approvedAt: new Date().toISOString(),
      totalAmount: 5000,
      currency: "MAD",
    };
    expect(p.totalAmount).toBe(5000);
  });

  it("OpportunityClosedWonPayload satisfies shape", () => {
    const p: OpportunityClosedWonPayload = {
      opportunityId: "opp-1",
      opportunityName: "Big Deal",
      accountId: "acc-1",
      ownerId: "u-1",
      closedAt: new Date().toISOString(),
      amount: 250000,
      currency: "MAD",
    };
    expect(p.amount).toBe(250000);
  });
});
