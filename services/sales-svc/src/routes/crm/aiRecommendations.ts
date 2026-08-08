import { Router } from "express";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { db } from "../../db.js";
import { crmActivitiesTable, crmAiRecommendationsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const LEAD_SERVICE_URL = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";

export const aiRecommendationsRouter = Router();

const SKILL_TYPES = ["next_best_action", "objection_handling", "deal_risk", "competitive_intel"] as const;
type SkillType = typeof SKILL_TYPES[number];

const recommendSchema = z.object({
  skillType: z.enum(SKILL_TYPES).optional().default("next_best_action"),
});

// Build the prompt for a given skill type using opportunity context
function buildPrompt(
  skillType: SkillType,
  opportunity: Record<string, unknown>,
  activities: unknown[],
  similarDeals: unknown[],
): string {
  const context = JSON.stringify({ opportunity, activities, similarDeals }, null, 2);

  const skillDescriptions: Record<SkillType, string> = {
    next_best_action:
      "You are a sales coach AI using the next_best_action skill. Analyze the opportunity and recommend the single most impactful next action to advance the deal. Return ONLY valid JSON matching the schema below.",
    objection_handling:
      "You are a sales coach AI using the objection_handling skill. Identify likely objections and provide tailored response scripts. Return ONLY valid JSON matching the schema below.",
    deal_risk:
      "You are a sales risk analyst AI using the deal_risk skill. Evaluate deal health and surface risk signals with a riskScore from 0.0 to 1.0. Return ONLY valid JSON matching the schema below.",
    competitive_intel:
      "You are a competitive intelligence AI using the competitive_intel skill. Identify competitive threats and provide positioning guidance. Return ONLY valid JSON matching the schema below.",
  };

  return `${skillDescriptions[skillType]}

JSON schema:
{
  "recommendation": "string — one sentence summary",
  "reasoning": "string — 2-3 sentences of analysis",
  "confidence": "high | medium | low",
  "actions": [{ "label": "string", "actionType": "schedule_call|send_email|schedule_meeting|create_task", "payload": {} }]
}

Context data:
${context}

Respond with ONLY the JSON object, no markdown, no explanation.`;
}

// POST /opportunities/:id/ai-recommend
aiRecommendationsRouter.post("/:id/ai-recommend", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const opportunityId = req.params["id"]!;

  const parsed = recommendSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { skillType } = parsed.data;

  // Fetch opportunity from Lead_Service
  let opportunity: Record<string, unknown>;
  try {
    const oppRes = await fetch(`${LEAD_SERVICE_URL}/api/leads/opportunities/${opportunityId}`, {
      headers: { "x-tenant-id": tenantId },
    });
    if (!oppRes.ok) return errorResponse(res, 404, "NOT_FOUND", "Opportunity not found");
    opportunity = (await oppRes.json()) as Record<string, unknown>;
  } catch {
    return res.status(502).json({ error: "Failed to fetch opportunity from Lead_Service" });
  }

  // Fetch recent activities for this opportunity
  const activities = await db
    .select()
    .from(crmActivitiesTable)
    .where(
      and(
        eq(crmActivitiesTable.tenantId, tenantId),
        eq(crmActivitiesTable.entityType, "opportunity"),
        eq(crmActivitiesTable.entityId, opportunityId),
      ),
    )
    .orderBy(desc(crmActivitiesTable.createdAt))
    .limit(20);

  // Fetch similar closed-won deals from Lead_Service (fire-and-forget fallback)
  let similarDeals: unknown[] = [];
  try {
    const simRes = await fetch(
      `${LEAD_SERVICE_URL}/api/leads/opportunities?stage=closed_won&limit=5`,
      { headers: { "x-tenant-id": tenantId } },
    );
    if (simRes.ok) {
      const data = (await simRes.json()) as { opportunities?: unknown[] } | unknown[];
      similarDeals = Array.isArray(data) ? data : (data as { opportunities?: unknown[] }).opportunities ?? [];
    }
  } catch {
    // non-blocking — proceed without similar deals
  }

  const prompt = buildPrompt(skillType, opportunity, activities, similarDeals);

  // Call AI provider directly using Gemini/OpenRouter (real AI)
  let aiResult: { recommendation: string; reasoning?: string; confidence?: string; actions?: unknown[] };
  const geminiApiKey = process.env["GEMINI_API_KEY"] || process.env["GOOGLE_AI_API_KEY"];
  const openrouterApiKey = process.env["OPENROUTER_API_KEY"];
  const useOpenrouter = openrouterApiKey && !geminiApiKey;
  const useGemini = geminiApiKey;

  if (useGemini) {
    // Direct Gemini API call
    try {
      const geminiModel = process.env["GOOGLE_AI_MODEL"] || "gemini-2.0-flash";
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${geminiApiKey}`;
      
      const aiRes = await fetch(geminiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.3,
            topP: 0.8,
            maxOutputTokens: 1024,
          },
        }),
      });

      if (!aiRes.ok) {
        throw new Error(`Gemini API returned ${aiRes.status}`);
      }

      const data = await aiRes.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      
      if (!text) {
        throw new Error("No response from Gemini");
      }

      // Strip markdown code fences if present
      const cleaned = text.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim();
      aiResult = JSON.parse(cleaned) as typeof aiResult;
    } catch (_err) {
      // Fallback to generic recommendation
      aiResult = {
        recommendation: `Review the opportunity "${opportunity["name"] ?? opportunityId}" and plan your next outreach.`,
        reasoning: "AI provider is currently unavailable. This is a fallback recommendation.",
        confidence: "low",
        actions: [{ label: "Schedule a follow-up call", actionType: "schedule_call", payload: {} }],
      };
    }
  } else if (useOpenrouter) {
    // Direct OpenRouter API call
    try {
      const openrouterModel = process.env["OPENROUTER_MODEL"] || "openrouter/free";
      const openrouterUrl = `${process.env["OPENROUTER_BASE_URL"] || "https://openrouter.ai/api/v1"}/chat/completions`;
      
      const aiRes = await fetch(openrouterUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${openrouterApiKey}`,
          "HTTP-Referer": "https://opseron.com",
          "X-Title": "Opseron CRM",
        },
        body: JSON.stringify({
          model: openrouterModel,
          messages: [
            { role: "system", content: "You are a sales AI assistant. Return ONLY valid JSON." },
            { role: "user", content: prompt }
          ],
          temperature: 0.3,
          max_tokens: 1024,
        }),
      });

      if (!aiRes.ok) {
        throw new Error(`OpenRouter API returned ${aiRes.status}`);
      }

      const data = await aiRes.json() as { choices?: Array<{ message?: { content?: string } }> };
      const text = data.choices?.[0]?.message?.content;
      
      if (!text) {
        throw new Error("No response from OpenRouter");
      }

      // Strip markdown code fences if present
      const cleaned = text.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim();
      aiResult = JSON.parse(cleaned) as typeof aiResult;
    } catch (_err) {
      // Fallback to generic recommendation
      aiResult = {
        recommendation: `Review the opportunity "${opportunity["name"] ?? opportunityId}" and plan your next outreach.`,
        reasoning: "AI provider is currently unavailable. This is a fallback recommendation.",
        confidence: "low",
        actions: [{ label: "Schedule a follow-up call", actionType: "schedule_call", payload: {} }],
      };
    }
  } else {
    // No AI API configured - use fallback
    aiResult = {
      recommendation: `Review the opportunity "${opportunity["name"] ?? opportunityId}" and plan your next outreach.`,
      reasoning: "No AI API key configured. This is a fallback recommendation.",
      confidence: "low",
      actions: [{ label: "Schedule a follow-up call", actionType: "schedule_call", payload: {} }],
    };
  }

  // Persist recommendation (expires in 24 hours)
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const [saved] = await db
    .insert(crmAiRecommendationsTable)
    .values({
      tenantId,
      opportunityId,
      skillType,
      recommendation: aiResult.recommendation ?? "",
      reasoning: aiResult.reasoning,
      confidence: (aiResult.confidence as string) ?? "medium",
      actions: (aiResult.actions ?? []) as { label: string; actionType: string; payload?: Record<string, unknown> }[],
      expiresAt,
    })
    .returning();

  return res.status(201).json(saved);
});

// GET /opportunities/:id/ai-recommendations — list current recommendations
aiRecommendationsRouter.get("/:id/ai-recommendations", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const opportunityId = req.params["id"]!;
  const now = new Date();

  const recommendations = await db
    .select()
    .from(crmAiRecommendationsTable)
    .where(
      and(
        eq(crmAiRecommendationsTable.tenantId, tenantId),
        eq(crmAiRecommendationsTable.opportunityId, opportunityId),
      ),
    )
    .orderBy(desc(crmAiRecommendationsTable.generatedAt))
    .limit(20);

  // Filter out expired ones
  const active = recommendations.filter(
    (r) => !r.expiresAt || new Date(r.expiresAt) > now,
  );

  return res.json(active);
});

// PATCH /opportunities/:id/ai-recommendations/:recId/read — mark as read
aiRecommendationsRouter.patch("/:id/ai-recommendations/:recId/read", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const recId = req.params["recId"]!;

  const [updated] = await db
    .update(crmAiRecommendationsTable)
    .set({ isRead: true })
    .where(
      and(
        eq(crmAiRecommendationsTable.id, recId),
        eq(crmAiRecommendationsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return errorResponse(res, 404, "NOT_FOUND", "Recommendation not found");
  return res.json(updated);
});
