import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { isBlockedTarget } from "@Opseron/shared/utils/ssrfGuard.js";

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
    case "anthropic":  return process.env["ANTHROPIC_MODEL"] ?? "claude-3-5-haiku-20241022";
    case "google":      return process.env["GOOGLE_AI_MODEL"] ?? process.env["GEMINI_MODEL"] ?? "gemini-2.0-flash";
    case "openrouter":  return process.env["OPENROUTER_MODEL"] ?? "mistralai/mistral-7b-instruct";
    case "ollama":      return process.env["OLLAMA_MODEL"] ?? "llama3";
    default:           return process.env["OPENAI_MODEL"] ?? "gpt-4o-mini";
  }
}

export function loadSkillPrompt(skillType: string): string {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  try {
    return readFileSync(join(__dirname, `../skills/${skillType}.md`), "utf-8");
  } catch {
    return "";
  }
}

export async function callAI(prompt: string, systemPrompt: string): Promise<string> {
  const provider = detectProvider();
  const model = detectModel(provider);

  if (provider === "openai") {
    return callOpenAI(prompt, systemPrompt, model);
  }
  if (provider === "anthropic") {
    return callAnthropic(prompt, systemPrompt, model);
  }
  if (provider === "openrouter") {
    return callOpenRouter(prompt, systemPrompt, model);
  }
  if (provider === "ollama") {
    return callOllama(prompt, systemPrompt, model);
  }
  return callGoogle(prompt, systemPrompt, model);
}

async function callOpenAI(prompt: string, systemPrompt: string, model: string): Promise<string> {
  const apiKey = process.env["OPENAI_API_KEY"];
  if (!apiKey) throw new Error("Missing OpenAI API key");

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: prompt },
      ],
      max_tokens: 2000,
      temperature: 0.3,
    }),
    signal: AbortSignal.timeout(90000),
  });

  if (!res.ok) throw new Error(`OpenAI error: ${res.status}`);
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content ?? "{}";
}

async function callAnthropic(prompt: string, systemPrompt: string, model: string): Promise<string> {
  const apiKey = process.env["ANTHROPIC_API_KEY"];
  if (!apiKey) throw new Error("Missing Anthropic API key");

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 2000,
      system: systemPrompt,
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(90000),
  });

  if (!res.ok) throw new Error(`Anthropic error: ${res.status}`);
  const data = (await res.json()) as { content?: Array<{ text?: string }> };
  return data.content?.[0]?.text ?? "{}";
}

async function callOpenRouter(prompt: string, systemPrompt: string, model: string): Promise<string> {
  const apiKey = process.env["OPENROUTER_API_KEY"];
  const baseUrl = process.env["OPENROUTER_BASE_URL"] ?? "https://openrouter.ai/api/v1";
  if (!apiKey) throw new Error("Missing OpenRouter API key");
  if (await isBlockedTarget(`${baseUrl}/chat/completions`)) throw new Error("AI provider base URL is not allowed");

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "HTTP-Referer": "Opseron",
      "X-Title": "Opseron Copilot",
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: prompt },
      ],
      max_tokens: 2000,
      temperature: 0.3,
    }),
    signal: AbortSignal.timeout(90000),
  });

  if (!res.ok) throw new Error(`OpenRouter error: ${res.status}`);
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content ?? "{}";
}

async function callOllama(prompt: string, systemPrompt: string, model: string): Promise<string> {
  const baseUrl = process.env["OLLAMA_BASE_URL"] ?? "http://localhost:11434";
  if (await isBlockedTarget(`${baseUrl}/api/chat`)) throw new Error("AI provider base URL is not allowed");

  const res = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(90000),
  });

  if (!res.ok) throw new Error(`Ollama error: ${res.status}`);
  const data = (await res.json()) as { message?: { content?: string } };
  return data.message?.content ?? "{}";
}

async function callGoogle(prompt: string, systemPrompt: string, model: string): Promise<string> {
  const apiKey = process.env["GOOGLE_AI_API_KEY"] ?? process.env["GEMINI_API_KEY"];
  if (!apiKey) throw new Error("Missing Google API key");

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      systemInstruction: { parts: [{ text: systemPrompt }] },
    }),
    signal: AbortSignal.timeout(90000),
  });

  if (!res.ok) throw new Error(`Google error: ${res.status}`);
  const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "{}";
}

export function parseAIResponse(content: string): unknown {
  const cleaned = content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // fall through to balanced-brace extraction
  }
  // Some providers wrap the JSON in prose or extra text — extract the first
  // balanced {...} object and parse just that.
  const start = cleaned.indexOf("{");
  if (start >= 0) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < cleaned.length; i++) {
      const ch = cleaned[i]!;
      if (escaped) { escaped = false; continue; }
      if (inString) {
        if (ch === "\\") escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') { inString = true; continue; }
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(cleaned.slice(start, i + 1)); } catch { break; }
        }
      }
    }
  }
  throw new Error("AI returned an invalid response format");
}
