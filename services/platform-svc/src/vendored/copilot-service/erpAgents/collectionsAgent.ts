import { callAI, loadSkillPrompt, parseAIResponse } from "../crmAgents/aiCaller.js";
import { safeFetchFinance } from "./context.js";

export interface CollectionsInput {
  customerId: string;
  invoiceId?: string;
  tenantId: string;
  userId: string;
}

export interface CollectionsOutput {
  customerId: string;
  customerName: string;
  totalOutstanding: number;
  totalOverdue: number;
  riskLevel: "low" | "medium" | "high" | "critical";
  daysAvgToPay: number;
  paymentLikelihood: number;
  recommendedAction: "email_reminder" | "call" | "escalation" | "legal" | "write_off";
  dunningLevel: number;
  invoices: Array<{
    invoiceId: string;
    invoiceNumber: string;
    outstanding: number;
    dueDate: string;
    daysOverdue: number;
    ageCategory: "1_30" | "31_60" | "61_90" | "over_90";
    collectionPriority: "low" | "medium" | "high" | "urgent";
  }>;
  communicationPlan: Array<{
    action: "email" | "call" | "letter" | "visit";
    priority: "high" | "medium" | "low";
    subject: string;
    suggestedMessage: string;
    escalateAfter: string;
  }>;
  holdOrders: boolean;
  holdReason: string;
  paymentTermsSuggestion: string;
  creditLimitRecommendation: "increase" | "maintain" | "reduce" | "suspend";
  reasoning: string;
  nextFollowUpDate: string;
}

export class CollectionsAgent {
  async run(input: CollectionsInput): Promise<CollectionsOutput> {
    const headers = { "x-tenant-id": input.tenantId, "x-user-id": input.userId, "Content-Type": "application/json" };

    const [arAging, allOverdue, recentPayments] = await Promise.all([
      safeFetchFinance(`/stats/ar-aging?customerId=${input.customerId}`, headers),
      safeFetchFinance(`/customer-invoices?customerId=${input.customerId}&status=overdue`, headers),
      safeFetchFinance(`/payments?customerId=${input.customerId}&direction=inbound&limit=10`, headers),
    ]);

    const arData = arAging as Record<string, unknown> | null;
    const overdueInvoices = (allOverdue as unknown[]) ?? [];
    const payments = (recentPayments as unknown[]) ?? [];

    const skillPrompt = loadSkillPrompt("collections");
    const systemPrompt = `${skillPrompt}\n\nYou are an AI collections assistant. Return ONLY valid JSON.`;

    const prompt = `Analyze customer AR and recommend collection actions:

AR Aging Summary:
${JSON.stringify(arData, null, 2)}

Overdue Invoices:
${JSON.stringify(overdueInvoices, null, 2)}

Recent Payments:
${JSON.stringify(payments, null, 2)}

Return ONLY valid JSON matching the collections schema.`;

    const content = await callAI(prompt, systemPrompt);
    const result = parseAIResponse(content) as Record<string, unknown>;

    return {
      customerId: input.customerId,
      customerName: (result["customerName"] as string) ?? "",
      totalOutstanding: (result["totalOutstanding"] as number) ?? 0,
      totalOverdue: (result["totalOverdue"] as number) ?? 0,
      riskLevel: (result["riskLevel"] as CollectionsOutput["riskLevel"]) ?? "medium",
      daysAvgToPay: (result["daysAvgToPay"] as number) ?? 0,
      paymentLikelihood: (result["paymentLikelihood"] as number) ?? 0.5,
      recommendedAction: (result["recommendedAction"] as CollectionsOutput["recommendedAction"]) ?? "email_reminder",
      dunningLevel: (result["dunningLevel"] as number) ?? 0,
      invoices: (result["invoices"] as CollectionsOutput["invoices"]) ?? [],
      communicationPlan: (result["communicationPlan"] as CollectionsOutput["communicationPlan"]) ?? [],
      holdOrders: (result["holdOrders"] as boolean) ?? false,
      holdReason: (result["holdReason"] as string) ?? "",
      paymentTermsSuggestion: (result["paymentTermsSuggestion"] as string) ?? "",
      creditLimitRecommendation: (result["creditLimitRecommendation"] as CollectionsOutput["creditLimitRecommendation"]) ?? "maintain",
      reasoning: (result["reasoning"] as string) ?? "",
      nextFollowUpDate: (result["nextFollowUpDate"] as string) ?? "",
    };
  }
}

export const collectionsAgent = new CollectionsAgent();
