import { Router } from "express";
import { z } from "zod";

export const aiRouter = Router();

const completeSchema = z.object({
  prompt: z.string().min(1),
  maxTokens: z.number().int().min(1).max(4096).optional().default(512),
  model: z.string().optional(),
});

/**
 * POST /ai/complete — call the configured AI provider and return the text response.
 * Dev providers (Ollama, OpenRouter) take exclusive priority — when either is configured,
 * paid providers (OpenAI, Anthropic, Gemini) are NOT used.
 * Detection order: Ollama (local) → OpenRouter (dev) → OpenAI → Anthropic → Gemini
 */
aiRouter.post("/chat", async (req, res) => {
  const parsed = completeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const prompt = parsed.data.prompt;
  const maxTokens = parsed.data.maxTokens;

  try {
    if (process.env["OLLAMA_API_ENABLED"] === "true") {
      return res.json({ text: await callOllama(prompt, maxTokens), provider: "ollama" });
    }
    if (process.env["OPENROUTER_API_KEY"]) {
      return res.json({ text: await callOpenRouter(prompt, maxTokens, process.env["OPENROUTER_API_KEY"]), provider: "openrouter" });
    }
    if (process.env["OPENAI_API_KEY"]) {
      return res.json({ text: await callOpenAI(prompt, maxTokens, process.env["OPENAI_API_KEY"]), provider: "openai" });
    }
    if (process.env["ANTHROPIC_API_KEY"]) {
      return res.json({ text: await callAnthropic(prompt, maxTokens, process.env["ANTHROPIC_API_KEY"]), provider: "anthropic" });
    }
    const geminiKey = process.env["GOOGLE_AI_API_KEY"] ?? process.env["GEMINI_API_KEY"] ?? process.env["GOOGLE_API_KEY"];
    if (geminiKey) {
      return res.json({ text: await callGemini(prompt, maxTokens, geminiKey), provider: "gemini" });
    }
    return res.status(503).json({ error: "NO_AI_PROVIDER", message: "No AI provider configured." });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return res.status(502).json({ error: "AI_PROVIDER_ERROR", message });
  }
});

aiRouter.post("/complete", async (req, res) => {
  const parsed = completeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { prompt, maxTokens } = parsed.data;

  const ollamaEnabled = process.env["OLLAMA_API_ENABLED"] === "true";
  const openrouterKey = process.env["OPENROUTER_API_KEY"];
  const openaiKey = process.env["OPENAI_API_KEY"];
  const anthropicKey = process.env["ANTHROPIC_API_KEY"];
  const geminiKey =
    process.env["GOOGLE_AI_API_KEY"] ??
    process.env["GEMINI_API_KEY"] ??
    process.env["GOOGLE_API_KEY"];

  try {
    if (ollamaEnabled) {
      const text = await callOllama(prompt, maxTokens);
      return res.json({ text, provider: "ollama" });
    }

    if (openrouterKey) {
      const text = await callOpenRouter(prompt, maxTokens, openrouterKey);
      return res.json({ text, provider: "openrouter" });
    }

    if (openaiKey) {
      const text = await callOpenAI(prompt, maxTokens, openaiKey);
      return res.json({ text, provider: "openai" });
    }

    if (anthropicKey) {
      const text = await callAnthropic(prompt, maxTokens, anthropicKey);
      return res.json({ text, provider: "anthropic" });
    }

    if (geminiKey) {
      const text = await callGemini(prompt, maxTokens, geminiKey);
      return res.json({ text, provider: "gemini" });
    }

    return res.status(503).json({
      error: "NO_AI_PROVIDER",
      message:
        "No AI provider configured. Set OLLAMA_API_ENABLED, OPENROUTER_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, or GEMINI_API_KEY.",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return res.status(502).json({ error: "AI_PROVIDER_ERROR", message });
  }
});

async function callOllama(prompt: string, maxTokens: number): Promise<string> {
  const baseUrl = process.env["OLLAMA_BASE_URL"] ?? "http://localhost:11434";
  const model = process.env["OLLAMA_MODEL"] ?? "llama3";
  const res = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      stream: false,
      options: { num_predict: maxTokens },
    }),
  });
  if (!res.ok) throw new Error(`Ollama error ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { message: { content: string } };
  return data.message?.content ?? "";
}

async function callOpenRouter(prompt: string, maxTokens: number, apiKey: string): Promise<string> {
  const baseUrl = process.env["OPENROUTER_BASE_URL"] ?? "https://openrouter.ai/api/v1";
  const model = process.env["OPENROUTER_MODEL"] ?? "mistralai/mistral-7b-instruct";
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      max_tokens: maxTokens,
      temperature: 0.3,
    }),
  });
  if (!res.ok) throw new Error(`OpenRouter error ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { choices: { message: { content: string } }[] };
  return data.choices[0]?.message?.content ?? "";
}

async function callOpenAI(prompt: string, maxTokens: number, apiKey: string): Promise<string> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: process.env["OPENAI_MODEL"] ?? "gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
      max_tokens: maxTokens,
      temperature: 0.3,
    }),
  });
  if (!res.ok) throw new Error(`OpenAI error ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { choices: { message: { content: string } }[] };
  return data.choices[0]?.message?.content ?? "";
}

async function callAnthropic(prompt: string, maxTokens: number, apiKey: string): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: process.env["ANTHROPIC_MODEL"] ?? "claude-3-haiku-20240307",
      max_tokens: maxTokens,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic error ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { content: { type: string; text: string }[] };
  return data.content.find((c) => c.type === "text")?.text ?? "";
}

async function callGemini(prompt: string, maxTokens: number, apiKey: string): Promise<string> {
  const model =
    process.env["GOOGLE_AI_MODEL"] ?? process.env["GEMINI_MODEL"] ?? "gemini-2.0-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: maxTokens, temperature: 0.3 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini error ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as {
    candidates: { content: { parts: { text: string }[] } }[];
  };
  return data.candidates[0]?.content?.parts[0]?.text ?? "";
}
