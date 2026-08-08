import { fetchEntityContext } from "../routes/context.js";
import { callAI, loadSkillPrompt, parseAIResponse } from "./aiCaller.js";

export interface LeadQualificationInput {
  leadId: string;
  tenantId: string;
  userId: string;
}

export interface LeadQualificationOutput {
  leadId: string;
  totalScore: number;
  grade: "A" | "B" | "C" | "D";
  isQualified: boolean;
  scoreBreakdown: Array<{
    category: string;
    score: number;
    maxScore: number;
    factors: Array<{ factor: string; points: number; reason: string }>;
  }>;
  recommendation: string;
  suggestedAction: "qualify" | "nurture" | "disqualify" | "escalate_to_sales";
  reasoning: string;
}

export class LeadQualificationAgent {
  async qualify(input: LeadQualificationInput): Promise<LeadQualificationOutput> {
    let context: Record<string, unknown>;
    try {
      context = await fetchEntityContext("lead", input.leadId, input.tenantId, input.userId);
    } catch (fetchErr) {
      throw new Error(`Cannot access lead data: ${fetchErr instanceof Error ? fetchErr.message : "service unreachable"}`, { cause: fetchErr });
    }

    const lead = context.record as Record<string, unknown> | undefined;
    if (!lead) {
      throw new Error(`Lead ${input.leadId} not found`);
    }

    const skillPrompt = loadSkillPrompt("lead_scoring");
    const systemPrompt = `${skillPrompt}\n\nYou are an AI sales qualification assistant. Return ONLY valid JSON.`;

    const prompt = `Analyze this lead and return a JSON score:

Lead data:
${JSON.stringify(lead, null, 2)}

Recent activities:
${JSON.stringify((context as Record<string, unknown>)?.recentActivities ?? [], null, 2)}

Return ONLY valid JSON matching the lead_scoring schema.`;

    let content: string;
    try {
      content = await callAI(prompt, systemPrompt);
    } catch (aiErr) {
      const msg = aiErr instanceof Error ? aiErr.message : "AI provider error";
      if (msg.includes("API key")) {
        throw new Error(`AI provider not configured: ${msg}. Add OPENAI_API_KEY (or ANTHROPIC_API_KEY, GOOGLE_AI_API_KEY) to your .env file.`, { cause: aiErr });
      }
      if (aiErr instanceof DOMException && (aiErr.name === "AbortError" || aiErr.name === "TimeoutError")) {
        throw new Error("AI provider timed out. The qualification analysis took longer than 90 seconds — please try again.", { cause: aiErr });
      }
      throw new Error(`AI qualification failed: ${msg}`, { cause: aiErr });
    }

    // If the first pass fails to parse (prose-wrapped JSON, truncated reply),
    // retry once with a strict repair instruction before surfacing a 500.
    let result: Record<string, unknown>;
    try {
      result = parseAIResponse(content) as Record<string, unknown>;
    } catch {
      try {
        const retryPrompt = `${prompt}\n\nIMPORTANT: Your previous response could not be parsed. Reply with ONLY the raw JSON object — no markdown, no code fences, no surrounding text.`;
        const retryContent = await callAI(retryPrompt, `${systemPrompt}\n\nReply with ONLY the raw JSON object. No markdown, no code fences, no extra text.`);
        result = parseAIResponse(retryContent) as Record<string, unknown>;
      } catch {
        throw new Error("AI returned an invalid response format. Please try again.");
      }
    }

    return {
      leadId: input.leadId,
      totalScore: (result.totalScore as number) ?? 0,
      grade: (result.grade as "A" | "B" | "C" | "D") ?? "D",
      isQualified: (result.isQualified as boolean) ?? false,
      scoreBreakdown: (result.scoreBreakdown as LeadQualificationOutput["scoreBreakdown"]) ?? [],
      recommendation: (result.recommendation as string) ?? "",
      suggestedAction: (result.suggestedAction as LeadQualificationOutput["suggestedAction"]) ?? "nurture",
      reasoning: (result.reasoning as string) ?? "",
    };
  }
}

export const leadQualificationAgent = new LeadQualificationAgent();
