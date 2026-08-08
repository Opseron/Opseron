import { Router } from "express";
import type { Request } from "express";
import { z } from "zod";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { leadQualificationAgent } from "../crmAgents/leadQualificationAgent.js";
import { opportunityScoringAgent } from "../crmAgents/opportunityScoringAgent.js";
import { autonomousSellingAgent } from "../crmAgents/autonomousSellingAgent.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadSkillPrompt(skillType: string): string {
  try {
    return readFileSync(join(__dirname, `../skills/${skillType}.md`), "utf-8");
  } catch {
    return "";
  }
}

type Provider = "openai" | "anthropic" | "google" | "openrouter" | "ollama";

function detectProvider(): Provider {
  if (process.env["OLLAMA_API_ENABLED"] === "true") return "ollama";
  if (process.env["OPENROUTER_API_KEY"]) return "openrouter";
  if (process.env["ANTHROPIC_API_KEY"]) return "anthropic";
  if (process.env["OPENAI_API_KEY"]) return "openai";
  if (process.env["GOOGLE_AI_API_KEY"] || process.env["GEMINI_API_KEY"]) return "google";
  return "google";
}

function detectModel(provider: Provider): string {
  switch (provider) {
    case "anthropic":   return process.env["ANTHROPIC_MODEL"] ?? "claude-3-5-haiku-20241022";
    case "google":      return process.env["GOOGLE_AI_MODEL"] ?? process.env["GEMINI_MODEL"] ?? "gemini-2.0-flash";
    case "openrouter":  return process.env["OPENROUTER_MODEL"] ?? "mistralai/mistral-7b-instruct";
    case "ollama":      return process.env["OLLAMA_MODEL"] ?? "llama3";
    default:            return process.env["OPENAI_MODEL"] ?? "gpt-4o-mini";
  }
}

async function callAIForRecommendation(
  prompt: string,
  provider: Provider,
  model: string,
): Promise<string> {
  switch (provider) {
    case "openai": {
      const apiKey = process.env["OPENAI_API_KEY"];
      if (!apiKey) throw new Error("Missing OpenAI API key");
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model, messages: [{ role: "system", content: "You are a sales AI assistant. Return ONLY valid JSON." }, { role: "user", content: prompt }], temperature: 0.3, max_tokens: 1024 }),
      });
      if (!res.ok) throw new Error(`OpenAI API returned ${res.status}`);
      const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      return data.choices?.[0]?.message?.content ?? "";
    }
    case "anthropic": {
      const apiKey = process.env["ANTHROPIC_API_KEY"];
      if (!apiKey) throw new Error("Missing Anthropic API key");
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model, max_tokens: 1024, system: "You are a sales AI assistant. Return ONLY valid JSON.", messages: [{ role: "user", content: prompt }] }),
      });
      if (!res.ok) throw new Error(`Anthropic API returned ${res.status}`);
      const data = (await res.json()) as { content?: Array<{ text?: string }> };
      return data.content?.[0]?.text ?? "";
    }
    case "openrouter": {
      const apiKey = process.env["OPENROUTER_API_KEY"];
      if (!apiKey) throw new Error("Missing OpenRouter API key");
      const baseUrl = process.env["OPENROUTER_BASE_URL"] ?? "https://openrouter.ai/api/v1";
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}`, "HTTP-Referer": "Opseron", "X-Title": "Opseron Copilot" },
        body: JSON.stringify({ model, messages: [{ role: "system", content: "You are a sales AI assistant. Return ONLY valid JSON." }, { role: "user", content: prompt }], temperature: 0.3, max_tokens: 1024 }),
      });
      if (!res.ok) throw new Error(`OpenRouter API returned ${res.status}`);
      const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      return data.choices?.[0]?.message?.content ?? "";
    }
    case "ollama": {
      const baseUrl = process.env["OLLAMA_BASE_URL"] ?? "http://localhost:11434";
      const res = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages: [{ role: "system", content: "You are a sales AI assistant. Return ONLY valid JSON." }, { role: "user", content: prompt }], stream: false }),
      });
      if (!res.ok) throw new Error(`Ollama API returned ${res.status}`);
      const data = (await res.json()) as { message?: { content?: string } };
      return data.message?.content ?? "";
    }
    default: {
      // Google Gemini
      const apiKey = process.env["GOOGLE_AI_API_KEY"] ?? process.env["GEMINI_API_KEY"];
      if (!apiKey) throw new Error("Missing Google/Gemini API key");
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.3, maxOutputTokens: 1024 } }),
      });
      if (!res.ok) throw new Error(`Gemini API returned ${res.status}`);
      const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    }
  }
}

const crmAgentsRouter = Router();

// tenantId/userId are optional in the body: the gateway always provides them
// via x-tenant-id / x-user-id, and bodyIdentity() below falls back to those
// headers (older SPA builds send neither, or placeholder "default" values).
const QualifyLeadSchema = z.object({
  leadId: z.string().min(1),
  tenantId: z.string().min(1).optional(),
  userId: z.string().min(1).optional(),
});

const ScoreOpportunitySchema = z.object({
  opportunityId: z.string().min(1),
  tenantId: z.string().min(1).optional(),
  userId: z.string().min(1).optional(),
});

const AutonomousSellSchema = z.object({
  entityType: z.enum(["opportunity", "lead"]),
  entityId: z.string().min(1),
  tenantId: z.string().min(1).optional(),
  userId: z.string().min(1).optional(),
  ownerId: z.string().min(1),
  autoExecute: z.boolean().nullish(),
});

const ProcessPipelineSchema = z.object({
  tenantId: z.string().min(1).optional(),
  userId: z.string().min(1).optional(),
  ownerId: z.string().min(1),
});

const GenerateRecommendationSchema = z.object({
  skillType: z.string().min(1),
  opportunity: z.record(z.unknown()),
  activities: z.array(z.unknown()).nullish(),
  similarDeals: z.array(z.unknown()).nullish(),
  tenantId: z.string().min(1).optional(),
});

const hdr = (req: Request, name: string): string | undefined => {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
};

// tenantId/userId are derived from the trusted gateway headers
// (x-tenant-id / x-user-id) — always authoritative. Body values are accepted
// only as a fallback for direct/internal callers that carry no headers.
// Older SPA builds send placeholder "default" values, so body values are
// ignored whenever a header is present.
const bodyIdentity = (req: Request, body: Record<string, unknown>): { tenantId: string; userId: string } => ({
  tenantId: hdr(req, "x-tenant-id") ?? (typeof body.tenantId === "string" ? body.tenantId : ""),
  userId: hdr(req, "x-user-id") ?? (typeof body.userId === "string" ? body.userId : ""),
});

crmAgentsRouter.post("/qualify", async (req, res) => {
  try {
    const parsed = QualifyLeadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const { leadId } = parsed.data;
    const { tenantId, userId } = bodyIdentity(req, parsed.data);

    const result = await leadQualificationAgent.qualify({ leadId, tenantId, userId });
    res.json({ success: true, result });
  } catch (error) {
    console.error("[CRM] Lead qualification error:", error);
    res.status(500).json({
      error: "Lead qualification failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

crmAgentsRouter.post("/score", async (req, res) => {
  try {
    const parsed = ScoreOpportunitySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const { opportunityId } = parsed.data;
    const { tenantId, userId } = bodyIdentity(req, parsed.data);

    const result = await opportunityScoringAgent.score({ opportunityId, tenantId, userId });
    res.json({ success: true, result });
  } catch (error) {
    console.error("[CRM] Opportunity scoring error:", error);
    res.status(500).json({
      error: "Opportunity scoring failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

crmAgentsRouter.post("/autonomous-sell", async (req, res) => {
  try {
    const parsed = AutonomousSellSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const { entityType, entityId, ownerId, autoExecute } = parsed.data;
    const { tenantId, userId } = bodyIdentity(req, parsed.data);

    const result = await autonomousSellingAgent.run({
      type: entityType,
      entityId,
      tenantId,
      userId,
      ownerId,
      autoExecute: autoExecute ?? false,
    });

    res.json({ success: true, result });
  } catch (error) {
    console.error("[CRM] Autonomous selling error:", error);
    res.status(500).json({
      error: "Autonomous selling failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

crmAgentsRouter.post("/process-pipeline", async (req, res) => {
  try {
    const parsed = ProcessPipelineSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const { ownerId } = parsed.data;
    const { tenantId, userId } = bodyIdentity(req, parsed.data);

    const results = await autonomousSellingAgent.processPipeline(tenantId, userId, ownerId);
    res.json({ success: true, count: results.length, results });
  } catch (error) {
    console.error("[CRM] Pipeline processing error:", error);
    res.status(500).json({
      error: "Pipeline processing failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

// POST /crm/generate-recommendation — generate AI recommendation for an opportunity
crmAgentsRouter.post("/generate-recommendation", async (req, res) => {
  try {
    const parsed = GenerateRecommendationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const { skillType, opportunity, activities, similarDeals } = parsed.data;

    const skillPrompt = loadSkillPrompt(skillType);
    const context = JSON.stringify({ opportunity, activities: activities ?? [], similarDeals: similarDeals ?? [] }, null, 2);

    const prompt = `${skillPrompt}

Use the context below to generate a structured recommendation.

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

    const provider = detectProvider();
    const model = detectModel(provider);

    const raw = await callAIForRecommendation(prompt, provider, model);
    const cleaned = raw.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim();
    const result = JSON.parse(cleaned) as { recommendation: string; reasoning?: string; confidence?: string; actions?: unknown[] };

    res.json({
      recommendation: result.recommendation ?? "",
      reasoning: result.reasoning,
      confidence: result.confidence ?? "medium",
      actions: result.actions ?? [],
    });
  } catch (error) {
    console.error("[CRM] Generate recommendation error:", error);
    res.status(500).json({
      error: "Recommendation generation failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

export default crmAgentsRouter;
