import { callAI, loadSkillPrompt, parseAIResponse } from "../crmAgents/aiCaller.js";
import { safeFetchFinance } from "./context.js";

export interface ExpenseAuditInput {
  reportId: string;
  tenantId: string;
  userId: string;
}

export interface ExpenseAuditOutput {
  reportId: string;
  reportNumber: string;
  submittedBy: string;
  totalAmount: number;
  flagsCount: number;
  riskLevel: "low" | "medium" | "high" | "critical";
  overallRecommendation: "approve" | "approve_with_conditions" | "hold" | "reject";
  lineItemDecisions: Array<{
    lineId: string;
    date: string;
    category: string;
    merchant: string;
    amount: number;
    decision: "approve" | "flag" | "reject";
    flagType: "missing_receipt" | "over_limit" | "prohibited" | "unusual" | "duplicate" | "split_transaction";
    flagReason: string;
    flagSeverity: "info" | "warning" | "critical";
    suggestedAmount: number;
    savingsIfAdjusted: number;
  }>;
  policyViolations: Array<{
    type: "over_daily_limit" | "prohibited_category" | "missing_receipt" | "no_business_purpose" | "duplicate";
    severity: "minor" | "major" | "critical";
    description: string;
    affectedLines: string[];
    totalAtRisk: number;
  }>;
  fraudIndicators: Array<{
    indicator: string;
    severity: "low" | "medium" | "high";
    description: string;
  }>;
  anomalies: Array<{
    type: "unusual_merchant" | "high_amount" | "weekend_expense" | "offsite_expense";
    description: string;
    details: string;
  }>;
  summary: {
    totalSubmitted: number;
    totalApproved: number;
    totalFlagged: number;
    totalRejected: number;
    potentialSavings: number;
  };
  reasoning: string;
}

export class ExpenseAuditAgent {
  async audit(input: ExpenseAuditInput): Promise<ExpenseAuditOutput> {
    const headers = { "x-tenant-id": input.tenantId, "x-user-id": input.userId, "Content-Type": "application/json" };

    const report = await safeFetchFinance(`/expense-reports/${input.reportId}`, headers);
    if (!report) throw new Error(`Expense report ${input.reportId} not found`);

    const reportData = report as Record<string, unknown>;
    const employeeId = reportData["submittedById"] as string;

    const [lineItems, employee, employeeHistory] = await Promise.all([
      safeFetchFinance(`/expense-reports/${input.reportId}/line-items`, headers),
      employeeId ? safeFetchFinance(`/employees/${employeeId}`, headers) : null,
      safeFetchFinance(`/expense-reports?submittedById=${employeeId ?? ""}&limit=6`, headers),
    ]);

    const skillPrompt = loadSkillPrompt("expense_audit");
    const systemPrompt = `${skillPrompt}\n\nYou are an AI expense audit assistant. Return ONLY valid JSON.`;

    const prompt = `Audit this expense report for policy compliance:

Expense Report:
${JSON.stringify(reportData, null, 2)}

Line Items:
${JSON.stringify(lineItems, null, 2)}

Employee Info:
${JSON.stringify(employee, null, 2)}

Historical Reports:
${JSON.stringify(employeeHistory, null, 2)}

Return ONLY valid JSON matching the expense_audit schema.`;

    const content = await callAI(prompt, systemPrompt);
    const result = parseAIResponse(content) as Record<string, unknown>;

    const summaryRaw = result["summary"] as Record<string, unknown> | null;

    return {
      reportId: input.reportId,
      reportNumber: (result["reportNumber"] as string) ?? "",
      submittedBy: (result["submittedBy"] as string) ?? "",
      totalAmount: (result["totalAmount"] as number) ?? 0,
      flagsCount: (result["flagsCount"] as number) ?? 0,
      riskLevel: (result["riskLevel"] as ExpenseAuditOutput["riskLevel"]) ?? "low",
      overallRecommendation: (result["overallRecommendation"] as ExpenseAuditOutput["overallRecommendation"]) ?? "approve",
      lineItemDecisions: (result["lineItemDecisions"] as ExpenseAuditOutput["lineItemDecisions"]) ?? [],
      policyViolations: (result["policyViolations"] as ExpenseAuditOutput["policyViolations"]) ?? [],
      fraudIndicators: (result["fraudIndicators"] as ExpenseAuditOutput["fraudIndicators"]) ?? [],
      anomalies: (result["anomalies"] as ExpenseAuditOutput["anomalies"]) ?? [],
      summary: summaryRaw ? {
        totalSubmitted: (summaryRaw["totalSubmitted"] as number) ?? 0,
        totalApproved: (summaryRaw["totalApproved"] as number) ?? 0,
        totalFlagged: (summaryRaw["totalFlagged"] as number) ?? 0,
        totalRejected: (summaryRaw["totalRejected"] as number) ?? 0,
        potentialSavings: (summaryRaw["potentialSavings"] as number) ?? 0,
      } : { totalSubmitted: 0, totalApproved: 0, totalFlagged: 0, totalRejected: 0, potentialSavings: 0 },
      reasoning: (result["reasoning"] as string) ?? "",
    };
  }
}

export const expenseAuditAgent = new ExpenseAuditAgent();
