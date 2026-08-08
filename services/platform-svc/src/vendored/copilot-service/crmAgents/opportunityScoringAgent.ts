import { fetchEntityContext } from "../routes/context.js";
import { callAI, loadSkillPrompt, parseAIResponse } from "./aiCaller.js";

const LEAD_SERVICE_URL = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";

export interface OpportunityScoringInput {
  opportunityId: string;
  tenantId: string;
  userId: string;
}

export interface RiskFactor {
  signal: string;
  severity: "critical" | "high" | "medium" | "low";
}

export interface OpportunityScoringOutput {
  opportunityId: string;
  aiWinProbability: number;
  dealHealth: "healthy" | "at_risk" | "stalled" | "lost";
  grade: "A" | "B" | "C" | "D";
  isQualified: boolean;
  riskScore: number;
  riskLevel: "critical" | "high" | "medium" | "low" | "none";
  riskFactors: RiskFactor[];
  recommendedStage: string;
  reasoning: string;
  confidence: "high" | "medium" | "low";
  actions: Array<{
    label: string;
    actionType: "schedule_call" | "send_email" | "schedule_meeting" | "create_task";
    payload: Record<string, unknown>;
  }>;
}

export class OpportunityScoringAgent {
  async score(input: OpportunityScoringInput): Promise<OpportunityScoringOutput> {
    const context = await fetchEntityContext("opportunity", input.opportunityId, input.tenantId, input.userId);
    const opp = context ? (context.record as Record<string, unknown>) : null;

    if (!opp) {
      throw new Error(`Opportunity ${input.opportunityId} not found`);
    }

    const activities = (context as Record<string, unknown>)?.recentActivities ?? [];
    const similarDeals = await this.fetchSimilarDeals(input.tenantId, opp);

    const dealRiskPrompt = this.buildPrompt("deal_risk", opp, activities, similarDeals);
    const nextActionPrompt = this.buildPrompt("next_best_action", opp, activities, similarDeals);

    const [dealRiskResult, nextActionResult] = await Promise.all([
      this.callSkillAI("deal_risk", dealRiskPrompt),
      this.callSkillAI("next_best_action", nextActionPrompt),
    ]);

    return this.mergeResults(input.opportunityId, dealRiskResult, nextActionResult);
  }

  private async fetchSimilarDeals(tenantId: string, opp: Record<string, unknown>): Promise<unknown[]> {
    const industry = opp.industry ?? "";
    const url = `${LEAD_SERVICE_URL}/api/leads/opportunities?stage=closed_won&limit=5${industry ? `&industry=${encodeURIComponent(String(industry))}` : ""}`;
    try {
      const res = await fetch(url, {
        headers: { "x-tenant-id": tenantId },
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { opportunities?: unknown[] } | unknown[];
      return Array.isArray(data) ? data : (data as { opportunities?: unknown[] }).opportunities ?? [];
    } catch {
      return [];
    }
  }

  private buildPrompt(skillType: string, opp: Record<string, unknown>, activities: unknown, similarDeals: unknown[]): string {
    const context = JSON.stringify({ opportunity: opp, activities, similarDeals }, null, 2);
    return `Analyze this opportunity and return ONLY valid JSON:

Context data:
${context}`;
  }

  private async callSkillAI(skillType: string, prompt: string): Promise<Record<string, unknown>> {
    const skillPrompt = loadSkillPrompt(skillType);
    const systemPrompt = `${skillPrompt}\n\nYou are an AI sales assistant. Return ONLY valid JSON.`;
    const content = await callAI(prompt, systemPrompt);
    return parseAIResponse(content) as Record<string, unknown>;
  }

  private mergeResults(
    opportunityId: string,
    dealRisk: Record<string, unknown>,
    nextAction: Record<string, unknown>
  ): OpportunityScoringOutput {
    const riskScore = Math.round(((dealRisk.riskScore as number) ?? 0) * 100);
    const riskLevel = (dealRisk.riskLevel as OpportunityScoringOutput["riskLevel"]) ?? "none";
    const dealHealth = riskLevel === "critical" ? "stalled"
      : riskLevel === "high" ? "at_risk"
      : riskLevel === "none" ? "healthy"
      : "at_risk";

    const aiWinProbability = Math.max(0, Math.min(100, 100 - riskScore));
    const grade = aiWinProbability >= 75 ? "A" : aiWinProbability >= 50 ? "B" : aiWinProbability >= 25 ? "C" : "D";

    const riskFactors = ((dealRisk.riskFactors as string[] | undefined) ?? []).map((signal: string) => ({
      signal,
      severity: riskLevel as RiskFactor["severity"],
    }));

    const actions = ((nextAction.actions as Array<{ label?: string; actionType?: string; payload?: Record<string, unknown> }>) ?? []).map((a) => ({
      label: a.label ?? "",
      actionType: (a.actionType as OpportunityScoringOutput["actions"][0]["actionType"]) ?? "create_task",
      payload: a.payload ?? {},
    }));

    return {
      opportunityId,
      aiWinProbability,
      dealHealth,
      grade,
      isQualified: aiWinProbability >= 30,
      riskScore,
      riskLevel,
      riskFactors,
      recommendedStage: (dealRisk.recommendedStage as string) ?? "",
      reasoning: (dealRisk.reasoning as string) ?? "",
      confidence: (dealRisk.confidence as OpportunityScoringOutput["confidence"]) ?? "medium",
      actions,
    };
  }
}

export const opportunityScoringAgent = new OpportunityScoringAgent();
