import { callAI, loadSkillPrompt, parseAIResponse } from "../crmAgents/aiCaller.js";
import { safeFetchFinance } from "./context.js";

export interface BudgetAlertInput {
  budgetId: string;
  tenantId: string;
  userId: string;
}

export interface BudgetAlertOutput {
  budgetId: string;
  periodStatus: "on_track" | "at_risk" | "over_budget" | "severely_over_budget";
  overallVariance: number;
  overallVariancePercent: number;
  projectedOverage: number;
  daysRemaining: number;
  spendingRate: "accelerated" | "normal" | "decelerated";
  lineAlerts: Array<{
    accountCode: string;
    accountName: string;
    plannedAmount: number;
    actualAmount: number;
    variance: number;
    variancePercent: number;
    severity: "ok" | "warning" | "critical";
    threshold: string;
    trend: "increasing" | "stable" | "decreasing";
    topCategories: Array<{ category: string; amount: number; transactionCount: number }>;
  }>;
  anomalies: Array<{
    type: "spike" | "unusual_category" | "recurring" | "seasonal";
    severity: "info" | "warning" | "critical";
    description: string;
    accountCode: string;
    amount: number;
  }>;
  recommendations: Array<{
    priority: "high" | "medium" | "low";
    action: string;
    targetAccount: string;
    savingsPotential: number;
    reason: string;
  }>;
  reasoning: string;
}

export class BudgetAlertAgent {
  async analyze(input: BudgetAlertInput): Promise<BudgetAlertOutput> {
    const headers = { "x-tenant-id": input.tenantId, "x-user-id": input.userId, "Content-Type": "application/json" };

    const budget = await safeFetchFinance(`/budgets/${input.budgetId}`, headers);
    if (!budget) throw new Error(`Budget ${input.budgetId} not found`);

    const budgetData = budget as Record<string, unknown>;

    const [budgetLines, actualSpending, periodInfo] = await Promise.all([
      safeFetchFinance(`/budgets/${input.budgetId}/lines`, headers),
      safeFetchFinance(`/budgets/${input.budgetId}/actuals`, headers),
      safeFetchFinance(`/budgets/${input.budgetId}/period-info`, headers),
    ]);

    const skillPrompt = loadSkillPrompt("budget_alerting");
    const systemPrompt = `${skillPrompt}\n\nYou are an AI financial control assistant. Return ONLY valid JSON.`;

    const prompt = `Analyze budget vs actuals and generate alerts:

Budget:
${JSON.stringify(budgetData, null, 2)}

Budget Lines:
${JSON.stringify(budgetLines, null, 2)}

Actual Spending:
${JSON.stringify(actualSpending, null, 2)}

Period Info:
${JSON.stringify(periodInfo, null, 2)}

Return ONLY valid JSON matching the budget_alerting schema.`;

    const content = await callAI(prompt, systemPrompt);
    const result = parseAIResponse(content) as Record<string, unknown>;

    return {
      budgetId: input.budgetId,
      periodStatus: (result["periodStatus"] as BudgetAlertOutput["periodStatus"]) ?? "on_track",
      overallVariance: (result["overallVariance"] as number) ?? 0,
      overallVariancePercent: (result["overallVariancePercent"] as number) ?? 0,
      projectedOverage: (result["projectedOverage"] as number) ?? 0,
      daysRemaining: (result["daysRemaining"] as number) ?? 0,
      spendingRate: (result["spendingRate"] as BudgetAlertOutput["spendingRate"]) ?? "normal",
      lineAlerts: (result["lineAlerts"] as BudgetAlertOutput["lineAlerts"]) ?? [],
      anomalies: (result["anomalies"] as BudgetAlertOutput["anomalies"]) ?? [],
      recommendations: (result["recommendations"] as BudgetAlertOutput["recommendations"]) ?? [],
      reasoning: (result["reasoning"] as string) ?? "",
    };
  }
}

export const budgetAlertAgent = new BudgetAlertAgent();
