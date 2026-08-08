import { callAI, loadSkillPrompt, parseAIResponse } from "../crmAgents/aiCaller.js";
import { safeFetchFinance } from "./context.js";

export interface InvoiceProcessingInput {
  invoiceId: string;
  tenantId: string;
  userId: string;
}

export interface InvoiceProcessingOutput {
  invoiceId: string;
  matchStatus: "matched" | "partial" | "mismatched" | "no_po";
  totalVariance: number;
  lineItems: Array<{
    lineNumber: number;
    description: string;
    invoiceQty: number;
    invoiceUnitPrice: number;
    invoiceTotal: number;
    poQty: number;
    poUnitPrice: number;
    grQty: number;
    variance: number;
    varianceType: "qty_mismatch" | "price_mismatch" | "missing_gr" | "over_invoice" | "match";
    severity: "info" | "warning" | "critical";
  }>;
  fraudIndicators: Array<{
    indicator: string;
    severity: "low" | "medium" | "high";
    description: string;
  }>;
  recommendation: "approve" | "approve_with_note" | "hold" | "reject" | "request_clarification";
  confidence: number;
  reasoning: string;
  nextActions: string[];
}

export class InvoiceProcessingAgent {
  async process(input: InvoiceProcessingInput): Promise<InvoiceProcessingOutput> {
    const headers = { "x-tenant-id": input.tenantId, "x-user-id": input.userId, "Content-Type": "application/json" };

    const invoice = await safeFetchFinance(`/vendor-invoices/${input.invoiceId}`, headers);
    if (!invoice) throw new Error(`Invoice ${input.invoiceId} not found`);

    const invoiceData = invoice as Record<string, unknown>;
    const poId = invoiceData["purchaseOrderId"] as string | undefined;

    let purchaseOrder: Record<string, unknown> | null = null;
    let goodsReceipt: Record<string, unknown> | null = null;

    if (poId) {
      const [poResult, grResult] = await Promise.all([
        safeFetchFinance(`/purchase-orders/${poId}`, headers),
        safeFetchFinance(`/goods-receipts?purchaseOrderId=${poId}&limit=1`, headers),
      ]);
      purchaseOrder = (poResult as Record<string, unknown> | null) ?? null;
      const grData = grResult as Record<string, unknown> | null;
      goodsReceipt = grData && Array.isArray(grData["items"]) ? (grData["items"][0] as Record<string, unknown>) : grData;
    }

    const skillPrompt = loadSkillPrompt("invoice_processing");
    const systemPrompt = `${skillPrompt}\n\nYou are an AI accounts payable assistant. Return ONLY valid JSON.`;

    const prompt = `Perform 3-way match analysis on this vendor invoice:

Vendor Invoice:
${JSON.stringify(invoiceData, null, 2)}

Purchase Order:
${JSON.stringify(purchaseOrder, null, 2)}

Goods Receipt:
${JSON.stringify(goodsReceipt, null, 2)}

Return ONLY valid JSON matching the invoice_processing schema.`;

    const content = await callAI(prompt, systemPrompt);
    const result = parseAIResponse(content) as Record<string, unknown>;

    return {
      invoiceId: input.invoiceId,
      matchStatus: (result["matchStatus"] as InvoiceProcessingOutput["matchStatus"]) ?? "no_po",
      totalVariance: (result["totalVariance"] as number) ?? 0,
      lineItems: (result["lineItems"] as InvoiceProcessingOutput["lineItems"]) ?? [],
      fraudIndicators: (result["fraudIndicators"] as InvoiceProcessingOutput["fraudIndicators"]) ?? [],
      recommendation: (result["recommendation"] as InvoiceProcessingOutput["recommendation"]) ?? "hold",
      confidence: (result["confidence"] as number) ?? 0,
      reasoning: (result["reasoning"] as string) ?? "",
      nextActions: (result["nextActions"] as string[]) ?? [],
    };
  }
}

export const invoiceProcessingAgent = new InvoiceProcessingAgent();
