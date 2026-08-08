import { callAI, loadSkillPrompt, parseAIResponse } from "../crmAgents/aiCaller.js";
import { safeFetchFinance, fetchInvoices } from "./context.js";

export interface ReconciliationInput {
  bankStatementLineId: string;
  tenantId: string;
  userId: string;
}

export interface ReconciliationOutput {
  statementLineId: string;
  matchFound: boolean;
  matchType: "invoice" | "payment" | "refund" | "interest" | "fee" | "adjustment" | "none";
  matchedRecord: {
    recordId: string;
    recordType: "customer_invoice" | "vendor_invoice" | "payment" | "refund";
    reference: string;
    amount: number;
    date: string;
    confidence: number;
  } | null;
  amountDifference: number;
  amountDifferencePercent: number;
  anomalies: Array<{
    type: "amount_mismatch" | "date_mismatch" | "duplicate" | "stale" | "unexpected";
    severity: "info" | "warning" | "critical";
    description: string;
  }>;
  reconciliationStatus: "auto_reconciled" | "pending_review" | "flagged" | "unmatched";
  reasoning: string;
  suggestedAction: "auto_clear" | "confirm_match" | "investigate" | "split_transaction" | "write_off";
}

export class PaymentReconciliationAgent {
  async reconcile(input: ReconciliationInput): Promise<ReconciliationOutput> {
    const headers = { "x-tenant-id": input.tenantId, "x-user-id": input.userId, "Content-Type": "application/json" };

    const statementLine = await safeFetchFinance(`/bank-statement-lines/${input.bankStatementLineId}`, headers);
    if (!statementLine) throw new Error(`Bank statement line ${input.bankStatementLineId} not found`);

    const lineData = statementLine as Record<string, unknown>;
    const bankAccountId = lineData["bankAccountId"] as string;

    const [outstandingInvoices, outstandingPayments] = await Promise.all([
      fetchInvoices(`/customer-invoices?status=open&limit=50`, input.tenantId, input.userId),
      fetchInvoices(`/payments?status=pending&bankAccountId=${bankAccountId ?? ""}&limit=50`, input.tenantId, input.userId),
    ]);

    const skillPrompt = loadSkillPrompt("payment_reconciliation");
    const systemPrompt = `${skillPrompt}\n\nYou are an AI bank reconciliation assistant. Return ONLY valid JSON.`;

    const prompt = `Analyze this bank statement line and find matching records:

Bank Statement Line:
${JSON.stringify(lineData, null, 2)}

Outstanding Invoices:
${JSON.stringify(outstandingInvoices, null, 2)}

Outstanding Payments:
${JSON.stringify(outstandingPayments, null, 2)}

Return ONLY valid JSON matching the payment_reconciliation schema.`;

    const content = await callAI(prompt, systemPrompt);
    const result = parseAIResponse(content) as Record<string, unknown>;

    const matchedRecordRaw = result["matchedRecord"] as Record<string, unknown> | null;

    return {
      statementLineId: input.bankStatementLineId,
      matchFound: (result["matchFound"] as boolean) ?? false,
      matchType: (result["matchType"] as ReconciliationOutput["matchType"]) ?? "none",
      matchedRecord: matchedRecordRaw ? {
        recordId: (matchedRecordRaw["recordId"] as string) ?? "",
        recordType: (matchedRecordRaw["recordType"] as "customer_invoice" | "vendor_invoice" | "payment" | "refund") ?? "payment",
        reference: (matchedRecordRaw["reference"] as string) ?? "",
        amount: (matchedRecordRaw["amount"] as number) ?? 0,
        date: (matchedRecordRaw["date"] as string) ?? "",
        confidence: (matchedRecordRaw["confidence"] as number) ?? 0,
      } : null,
      amountDifference: (result["amountDifference"] as number) ?? 0,
      amountDifferencePercent: (result["amountDifferencePercent"] as number) ?? 0,
      anomalies: (result["anomalies"] as ReconciliationOutput["anomalies"]) ?? [],
      reconciliationStatus: (result["reconciliationStatus"] as ReconciliationOutput["reconciliationStatus"]) ?? "unmatched",
      reasoning: (result["reasoning"] as string) ?? "",
      suggestedAction: (result["suggestedAction"] as ReconciliationOutput["suggestedAction"]) ?? "investigate",
    };
  }
}

export const paymentReconciliationAgent = new PaymentReconciliationAgent();
