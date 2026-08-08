import { Router, type Request, type Response } from "express";
import { readFileSync, readdirSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { z } from "zod";
import pino from "pino";
import { and, eq, isNull, or, gt, sql } from "drizzle-orm";
import { db } from "../db.js";
import { copilotInteractionsTable, copilotInsightCardsTable } from "../schema/index.js";
import { fetchEntityContext } from "./context.js";
import { detectIntent, dispatch, buildProactiveSuggestionBlock } from "../actions/dispatcher.js";
import { detectSkill } from "./skillRouter.js";
import { getToolSystemPrompt, executeToolCall, type ToolCall, type ToolResult } from "./tools.js";
import { isBlockedTarget } from "@Opseron/shared/utils/ssrfGuard.js";

const logger = pino({ base: { service: "copilot-service" } });
const router = Router();

const __dirname = dirname(fileURLToPath(import.meta.url));
const SYSTEM_PROMPT = readFileSync(
  join(__dirname, "../skills/copilot.md"),
  "utf-8"
);

// Load a skill-specific prompt if available, falling back to the main system prompt
function loadSkillPrompt(skillType: string | undefined): string {
  if (!skillType) return SYSTEM_PROMPT;
  try {
    const skillPath = join(__dirname, `../skills/${skillType}.md`);
    const skillContent = readFileSync(skillPath, "utf-8");
    // Prepend the skill-specific instructions to the main system prompt
    return `${skillContent}\n\n---\n\n${SYSTEM_PROMPT}`;
  } catch {
    // Skill file not found — use main system prompt
    return SYSTEM_PROMPT;
  }
}

const ChatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1).max(8000),
});

const ChatRequestSchema = z.object({
  messages: z.array(ChatMessageSchema).min(1).max(50),
  entityType: z.string().optional(),
  entityId: z.string().uuid().optional(),
  sessionId: z.string().min(1).max(128),
  skillType: z.string().optional(), // e.g. "deal_risk", "next_best_action", etc.
});

const ActionRequestSchema = z.object({
  message: z.string().min(1).max(8000),
  entityType: z.string().optional(),
  entityId: z.string().uuid().optional(),
  sessionId: z.string().min(1).max(128),
});

type Provider = "openai" | "anthropic" | "google" | "openrouter" | "ollama";

function detectProvider(): Provider {
  // Dev providers take exclusive priority — if either is configured, use it and don't fall back to paid APIs.
  // Order: Ollama (local) → OpenRouter (dev) → Anthropic → OpenAI → Google Gemini
  if (process.env["OLLAMA_API_ENABLED"] === "true") return "ollama";
  if (process.env["OPENROUTER_API_KEY"]) return "openrouter";
  // Production providers — only reached when no dev provider is configured
  if (process.env["ANTHROPIC_API_KEY"]) return "anthropic";
  if (process.env["OPENAI_API_KEY"]) return "openai";
  if (process.env["GOOGLE_AI_API_KEY"] || process.env["GEMINI_API_KEY"]) return "google";
  return "google"; // default fallback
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

// ── OpenAI streaming ─────────────────────────────────────────────────────────
async function streamOpenAI(
  messages: { role: "user" | "assistant"; content: string }[],
  systemPrompt: string,
  model: string,
  res: Response,
): Promise<{ promptTokens: number; completionTokens: number }> {
  const apiKey = process.env["OPENAI_API_KEY"];
  if (!apiKey) throw new Error("Missing OpenAI API key");

  const body = {
    model,
    stream: true,
    messages: [
      { role: "system", content: systemPrompt },
      ...messages.map((m) => ({ role: m.role, content: m.content })),
    ],
  };

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`OpenAI API Error: ${response.status} - ${errText}`);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("Failed to get response body reader");

  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let promptTokens = 0;
  let completionTokens = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.startsWith("data: ")) {
        const raw = line.slice(6).trim();
        if (!raw || raw === "[DONE]") continue;
        try {
          const parsed = JSON.parse(raw);
          const text = parsed.choices?.[0]?.delta?.content;
          if (text) res.write(`data: ${JSON.stringify({ content: text })}\n\n`);
          if (parsed.usage) {
            promptTokens = parsed.usage.prompt_tokens ?? 0;
            completionTokens = parsed.usage.completion_tokens ?? 0;
          }
        } catch { /* ignore */ }
      }
    }
  }

  return { promptTokens, completionTokens };
}

// ── Anthropic streaming ───────────────────────────────────────────────────────
async function streamAnthropic(
  messages: { role: "user" | "assistant"; content: string }[],
  systemPrompt: string,
  model: string,
  res: Response,
): Promise<{ promptTokens: number; completionTokens: number }> {
  const apiKey = process.env["ANTHROPIC_API_KEY"];
  if (!apiKey) throw new Error("Missing Anthropic API key");

  const body = {
    model,
    max_tokens: 4096,
    stream: true,
    system: systemPrompt,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
  };

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Anthropic API Error: ${response.status} - ${errText}`);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("Failed to get response body reader");

  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let promptTokens = 0;
  let completionTokens = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.startsWith("data: ")) {
        const raw = line.slice(6).trim();
        if (!raw || raw === "[DONE]") continue;
        try {
          const parsed = JSON.parse(raw);
          if (parsed.type === "content_block_delta" && parsed.delta?.text) {
            res.write(`data: ${JSON.stringify({ content: parsed.delta.text })}\n\n`);
          }
          if (parsed.type === "message_delta" && parsed.usage) {
            completionTokens = parsed.usage.output_tokens ?? 0;
          }
          if (parsed.type === "message_start" && parsed.message?.usage) {
            promptTokens = parsed.message.usage.input_tokens ?? 0;
          }
        } catch { /* ignore */ }
      }
    }
  }

  return { promptTokens, completionTokens };
}

// ── Google Gemini streaming ───────────────────────────────────────────────────
async function streamGoogle(
  messages: { role: "user" | "assistant"; content: string }[],
  systemPrompt: string,
  model: string,
  res: Response,
): Promise<{ promptTokens: number; completionTokens: number }> {
  const apiKey = process.env["GOOGLE_AI_API_KEY"] ?? process.env["GEMINI_API_KEY"];
  if (!apiKey) throw new Error("Missing Google/Gemini API key");

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`;

  const history = messages.slice(0, -1).map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  const lastMessage = messages[messages.length - 1]?.content;
  if (!lastMessage) throw new Error("Empty message");

  const body = {
    contents: [...history, { role: "user", parts: [{ text: lastMessage }] }],
    systemInstruction: { parts: [{ text: systemPrompt }] },
  };

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API Error: ${response.status} - ${errText}`);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("Failed to get response body reader");

  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.startsWith("data: ")) {
        const raw = line.slice(6).trim();
        if (!raw || raw === "[DONE]") continue;
        try {
          const parsed = JSON.parse(raw);
          const text = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) res.write(`data: ${JSON.stringify({ content: text })}\n\n`);
        } catch { /* ignore */ }
      }
    }
  }

  return { promptTokens: 0, completionTokens: 0 };
}

// ── OpenRouter streaming (OpenAI-compatible) ──────────────────────────────────
// Free model fallback chain — tried in order if the primary returns 429
const FREE_MODEL_FALLBACKS = [
  "openrouter/free",
  "google/gemini-2.0-flash-exp:free",
  "meta-llama/llama-3.3-70b-instruct:free",
  "deepseek/deepseek-r1-0528:free",
  "mistralai/mistral-7b-instruct:free",
  "qwen/qwen3-8b:free",
];

async function streamOpenRouter(
  messages: { role: "user" | "assistant"; content: string }[],
  systemPrompt: string,
  model: string,
  res: Response,
): Promise<{ promptTokens: number; completionTokens: number }> {
  const apiKey = process.env["OPENROUTER_API_KEY"];
  if (!apiKey) throw new Error("Missing OpenRouter API key");

  const baseUrl = process.env["OPENROUTER_BASE_URL"] ?? "https://openrouter.ai/api/v1";
  if (await isBlockedTarget(`${baseUrl}/chat/completions`)) throw new Error("AI provider base URL is not allowed");

  // Build fallback list: configured model first, then the rest
  const modelsToTry = [model, ...FREE_MODEL_FALLBACKS.filter(m => m !== model)];

  let lastError = "";
  for (const tryModel of modelsToTry) {
    const body = {
      model: tryModel,
      stream: true,
      messages: [
        { role: "system", content: systemPrompt },
        ...messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    };

    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
        "HTTP-Referer": "Opseron",
        "X-Title": "Opseron Copilot",
      },
      body: JSON.stringify(body),
    });

    // On 429 try next model in the fallback chain
    if (response.status === 429) {
      lastError = `429 on ${tryModel}`;
      logger.warn({ tryModel }, "OpenRouter 429 — trying next free model");
      continue;
    }

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`OpenRouter API Error: ${response.status} - ${errText}`);
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error("Failed to get response body reader");

    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let promptTokens = 0;
    let completionTokens = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (line.startsWith("data: ")) {
          const raw = line.slice(6).trim();
          if (!raw || raw === "[DONE]") continue;
          try {
            const parsed = JSON.parse(raw);
            const text = parsed.choices?.[0]?.delta?.content;
            if (text) res.write(`data: ${JSON.stringify({ content: text })}\n\n`);
            if (parsed.usage) {
              promptTokens = parsed.usage.prompt_tokens ?? 0;
              completionTokens = parsed.usage.completion_tokens ?? 0;
            }
          } catch { /* ignore */ }
        }
      }
    }

    return { promptTokens, completionTokens };
  }

  // All models exhausted
  throw new Error(`All free models rate-limited. Last error: ${lastError}`);
}

// ── Ollama streaming (newline-delimited JSON) ─────────────────────────────────
async function streamOllama(
  messages: { role: "user" | "assistant"; content: string }[],
  systemPrompt: string,
  model: string,
  res: Response,
): Promise<{ promptTokens: number; completionTokens: number }> {
  const baseUrl = process.env["OLLAMA_BASE_URL"] ?? "http://localhost:11434";
  if (await isBlockedTarget(`${baseUrl}/api/chat`)) throw new Error("AI provider base URL is not allowed");

  const body = {
    model,
    stream: true,
    messages: [
      { role: "system", content: systemPrompt },
      ...messages.map((m) => ({ role: m.role, content: m.content })),
    ],
  };

  const response = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Ollama API Error: ${response.status} - ${errText}`);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("Failed to get response body reader");

  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let promptTokens = 0;
  let completionTokens = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed);
        const text = parsed.message?.content;
        if (text) res.write(`data: ${JSON.stringify({ content: text })}\n\n`);
        if (parsed.done === true) {
          promptTokens = parsed.prompt_eval_count ?? 0;
          completionTokens = parsed.eval_count ?? 0;
        }
      } catch { /* ignore */ }
    }
  }

  return { promptTokens, completionTokens };
}

// ── Non‑streaming AI call for tool planning ───────────────────────────────────
async function askAI(
  messages: { role: "user" | "assistant"; content: string }[],
  systemPrompt: string,
  provider: Provider,
  model: string,
): Promise<string> {
  switch (provider) {
    case "anthropic": {
      const apiKey = process.env["ANTHROPIC_API_KEY"];
      if (!apiKey) throw new Error("Missing Anthropic API key");
      const body = { model, max_tokens: 1024, system: systemPrompt, messages: messages.map(m => ({ role: m.role, content: m.content })) };
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`Anthropic error: ${res.status}`);
      const json = await res.json() as { content: Array<{ text?: string }> };
      return json.content?.map(c => c.text ?? "").join("") ?? "";
    }
    case "google": {
      const apiKey = process.env["GOOGLE_AI_API_KEY"] ?? process.env["GEMINI_API_KEY"];
      if (!apiKey) throw new Error("Missing Google API key");
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const history = messages.slice(0, -1).map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
      const last = messages[messages.length - 1]?.content ?? "";
      const body = { contents: [...history, { role: "user", parts: [{ text: last }] }], systemInstruction: { parts: [{ text: systemPrompt }] } };
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(`Gemini error: ${res.status}`);
      const json = await res.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      return json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    }
    case "ollama": {
      const baseUrl = process.env["OLLAMA_BASE_URL"] ?? "http://localhost:11434";
      if (await isBlockedTarget(`${baseUrl}/api/chat`)) throw new Error("AI provider base URL is not allowed");
      const body = { model, stream: false, messages: [{ role: "system", content: systemPrompt }, ...messages.map(m => ({ role: m.role, content: m.content }))] };
      const res = await fetch(`${baseUrl}/api/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(`Ollama error: ${res.status}`);
      const json = await res.json() as { message?: { content?: string } };
      return json.message?.content ?? "";
    }
    default: {
      const apiKey = process.env["OPENAI_API_KEY"] ?? process.env["OPENROUTER_API_KEY"];
      if (!apiKey) throw new Error("Missing API key");
      const baseUrl = provider === "openrouter"
        ? (process.env["OPENROUTER_BASE_URL"] ?? "https://openrouter.ai/api/v1")
        : "https://api.openai.com/v1";
      if (await isBlockedTarget(`${baseUrl}/chat/completions`)) throw new Error("AI provider base URL is not allowed");
      const body = { model, messages: [{ role: "system", content: systemPrompt }, ...messages.map(m => ({ role: m.role, content: m.content }))] };
      const headers: Record<string, string> = { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` };
      if (provider === "openrouter") { headers["HTTP-Referer"] = "Opseron"; headers["X-Title"] = "Opseron Copilot"; }
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST", headers, body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`${provider} error: ${res.status}`);
      const json = await res.json() as { choices?: Array<{ message?: { content?: string } }> };
      return json.choices?.[0]?.message?.content ?? "";
    }
  }
}

// ── Helper: build entity context block ───────────────────────────────────────
async function buildContextBlock(
  entityType: string | undefined,
  entityId: string | undefined,
  tenantId: string,
  userId: string,
): Promise<{ block: string; raw: Record<string, unknown> | null }> {
  if (entityType && entityId) {
    const ctx = await fetchEntityContext(entityType, entityId, tenantId, userId);
    const proactive = buildProactiveSuggestionBlock(ctx);
    const block = `\n\n## ENTITY CONTEXT\n\`\`\`json\n${JSON.stringify(ctx, null, 2)}\n\`\`\`\n${proactive}`;
    return { block, raw: ctx };
  } else {
    try {
      const { fetchTenantContext } = await import("./context.js");
      const tenantCtx = await fetchTenantContext(tenantId, userId);
      const block = `\n\n## TENANT DB CONTEXT (Global Summary)\n\`\`\`json\n${JSON.stringify(tenantCtx, null, 2)}\n\`\`\`\n`;
      return { block, raw: tenantCtx };
    } catch (tenantCtxErr) {
      logger.warn({ tenantCtxErr }, "Failed to fetch tenant context");
      return { block: "", raw: null };
    }
  }
}

// ── POST /copilot/action — direct action execution (no AI stream) ─────────────
//
// Used when the frontend wants to execute a workflow or record action directly
// (e.g. user clicks "Create workflow" button, or the AI decides to call an action).
// Returns JSON, not SSE.
router.post("/action", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;

  if (!tenantId || !userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const parsed = ActionRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
    return;
  }

  const { message, entityType, entityId } = parsed.data;
  const ctx = { tenantId, userId };

  // Fetch entity context for record ID resolution
  let entityContext: Record<string, unknown> | null = null;
  if (entityType && entityId) {
    try {
      entityContext = await fetchEntityContext(entityType, entityId, tenantId, userId);
    } catch { /* non-fatal */ }
  }

  const intent = detectIntent(message);

  if (intent.type === "none") {
    res.status(400).json({ error: "NO_ACTION_DETECTED", message: "No actionable intent found in message." });
    return;
  }

  const result = await dispatch(intent, ctx, entityContext ?? undefined);

  res.json({
    actionExecuted: result.actionExecuted,
    response: result.resultBlock,
  });
});

// ── POST /copilot/chat — SSE streaming chat with action interception ──────────
router.post("/chat", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;

  if (!tenantId || !userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const parsed = ChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
    return;
  }

  const { messages, entityType, entityId, sessionId, skillType } = parsed.data;
  const provider = detectProvider();
  const model = detectModel(provider);
  const startTime = Date.now();

  // ── Skill detection: auto-detect skill from message if not sent by frontend ─
  const lastUserMessage = [...messages].reverse().find((m) => m.role === "user");
  const resolvedSkillType = skillType ?? (lastUserMessage ? detectSkill(lastUserMessage.content) : undefined);
  const baseSystemPrompt = loadSkillPrompt(resolvedSkillType);
  const toolSystemPrompt = getToolSystemPrompt();
  const activeSystemPrompt = baseSystemPrompt + toolSystemPrompt;

  // Set SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  let promptTokens = 0;
  let completionTokens = 0;
  let status: "success" | "error" = "success";
  let errorCode: string | undefined;

  async function streamResponse(systemPrompt: string, msgs: { role: "user" | "assistant"; content: string }[]): Promise<{ promptTokens: number; completionTokens: number }> {
    if (provider === "anthropic") return streamAnthropic(msgs, systemPrompt, model, res);
    if (provider === "openai") return streamOpenAI(msgs, systemPrompt, model, res);
    if (provider === "openrouter") return streamOpenRouter(msgs, systemPrompt, model, res);
    if (provider === "ollama") return streamOllama(msgs, systemPrompt, model, res);
    return streamGoogle(msgs, systemPrompt, model, res);
  }

  try {
    // ── Step 1: Fetch entity context ─────────────────────────────────────────
    let contextBlock = "";
    let entityContext: Record<string, unknown> | null = null;
    try {
      const ctx = await buildContextBlock(entityType, entityId, tenantId, userId);
      contextBlock = ctx.block;
      entityContext = ctx.raw;
    } catch (ctxErr) {
      contextBlock = "\n\n## CONTEXT FETCH FAILED\nI was unable to connect to the database to fetch context data. I should use my search tools to look up any records I need.\n";
      logger.warn({ ctxErr }, "Context fetch failed — AI will use tools instead");
    }

    // ── Step 2: Detect and dispatch action from last user message ─────────────
    if (lastUserMessage) {
      const intent = detectIntent(lastUserMessage.content);

      if (intent.type !== "none") {
        // The previous assistant message may hold the details of a recommended
        // action the user just confirmed with a bare "yes" — pass it along so
        // the record extractor can source fields from the recommendation.
        const priorAssistant = [...messages]
          .reverse()
          .find((m) => m.role === "assistant");
        const dispatchResult = await dispatch(
          intent,
          { tenantId, userId },
          entityContext ?? undefined,
          priorAssistant?.content,
        );

        if (dispatchResult.actionExecuted && dispatchResult.directResponse) {
          res.write(`data: ${JSON.stringify({ content: dispatchResult.resultBlock })}\n\n`);
          res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
          res.end();

          db.insert(copilotInteractionsTable).values({
            tenantId, userId, sessionId,
            entityType: entityType ?? null,
            entityId: entityId ?? null,
            provider: "action",
            model: "dispatcher",
            promptTokens: 0, completionTokens: 0,
            durationMs: Date.now() - startTime,
            status: "success", errorCode: null,
          }).catch((e) => logger.error({ e }, "Failed to log action interaction"));
          return;
        }

        if (dispatchResult.actionExecuted) {
          const systemWithContext = activeSystemPrompt + contextBlock + `\n\n## ACTION RESULT\n${dispatchResult.resultBlock}\n`;
          ({ promptTokens, completionTokens } = await streamResponse(systemWithContext, messages.map((m) => ({ role: m.role, content: m.content }))));
          res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
          res.end();
          return;
        }
      }
    }

    // ── Step 3: Tool‑calling planning round ─────────────────────────────────
    const planningSystemPrompt = activeSystemPrompt + contextBlock + `\n\n## PLANNING INSTRUCTION\nAnalyze the user's request. If you need any data from the database to answer (records, counts, statuses, summaries, etc.), output a \`\`\`tool_requests JSON block at the very end of your response. If you already have all the information you need to answer, output "NO_TOOL_NEEDED".`;
    let planningResponse = await askAI(messages, planningSystemPrompt, provider, model);

    let toolResults: ToolResult[] = [];
    let toolCallAttempts = 0;
    const maxToolRounds = 3;

    while (toolCallAttempts < maxToolRounds) {
      const toolRequestMatch = planningResponse.match(/```tool_requests\s*\n([\s\S]*?)```/);
      if (!toolRequestMatch?.[1]) break;

      let requestedTools: ToolCall[];
      try {
        requestedTools = JSON.parse(toolRequestMatch[1].trim()) as ToolCall[];
        if (!Array.isArray(requestedTools) || requestedTools.length === 0) break;
      } catch {
        break;
      }

      const results = await Promise.allSettled(
        requestedTools.map(tc => executeToolCall(tc, tenantId, userId)),
      );
      for (const r of results) {
        if (r.status === "fulfilled") toolResults.push(r.value);
        else toolResults.push({ name: "unknown", success: false, data: null, error: r.reason?.message });
      }

      const toolResultBlock = toolResults.map(tr => {
        const dataStr = JSON.stringify(tr.data, null, 2).slice(0, 3000);
        return `**${tr.name}**: ${tr.success ? "✅ success" : `❌ error: ${tr.error}`}\n\`\`\`json\n${dataStr}\n\`\`\``;
      }).join("\n\n");

      const followUpPrompt = `## TOOL RESULTS\n${toolResultBlock}\n\nBased on this data, answer the user's original question. If you still need more data, output another \`\`\`tool_requests block. Otherwise, write your full answer below.`;
      planningResponse = await askAI(
        [...messages, { role: "assistant", content: planningResponse }, { role: "user", content: followUpPrompt }],
        activeSystemPrompt, provider, model,
      );
      toolCallAttempts++;
    }

    // ── Step 4: Stream final response ─────────────────────────────────────────
    let finalSystemPrompt = activeSystemPrompt + contextBlock;

    if (toolResults.length > 0) {
      const toolResultBlock = toolResults.map(tr => {
        const dataStr = JSON.stringify(tr.data, null, 2).slice(0, 5000);
        return `**${tr.name}**: ${tr.success ? "success" : `error: ${tr.error}`}\n\`\`\`json\n${dataStr}\n\`\`\``;
      }).join("\n\n");
      finalSystemPrompt += `\n\n## TOOL RESULTS (fetched from database)\n${toolResultBlock}\n`;
    }

    const cleanedPlan = planningResponse.replace(/```tool_requests[\s\S]*?```/g, "").trim();
    if (cleanedPlan && cleanedPlan !== "NO_TOOL_NEEDED" && toolResults.length > 0) {
      res.write(`data: ${JSON.stringify({ content: cleanedPlan })}\n\n`);
      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
      return;
    }

    ({ promptTokens, completionTokens } = await streamResponse(
      finalSystemPrompt,
      messages.map((m) => ({ role: m.role, content: m.content })),
    ));

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    status = "error";
    errorCode = (err as Error).message?.slice(0, 100) ?? "UNKNOWN_ERROR";
    logger.error({ err, provider, model }, "Copilot chat error");
    res.write(`data: ${JSON.stringify({ error: `AI provider error: ${errorCode}` })}\n\n`);
  } finally {
    res.end();

    const durationMs = Date.now() - startTime;
    db.insert(copilotInteractionsTable).values({
      tenantId, userId, sessionId,
      entityType: entityType ?? null,
      entityId: entityId ?? null,
      provider, model,
      promptTokens, completionTokens,
      durationMs, status,
      errorCode: errorCode ?? null,
    }).catch((logErr) => logger.error({ logErr }, "Failed to log copilot interaction"));
  }
});

// ── POST /copilot/internal/insights/upsert — upsert insight card (internal) ──
router.post("/internal/insights/upsert", async (req: Request, res: Response) => {
  const {
    tenantId, insightType, entityType, entityId,
    title, body, severity, score, expiresAt,
  } = req.body as {
    tenantId: string;
    insightType: string;
    entityType: string;
    entityId: string;
    title: string;
    body: string;
    severity: string;
    score?: number;
    expiresAt?: string;
  };

  if (!tenantId || !insightType || !entityType || !entityId || !title || !body) {
    res.status(400).json({ error: "Missing required fields" });
    return;
  }

  try {
    // Upsert: insert or update on conflict of (tenant_id, entity_type, entity_id, insight_type)
    await db
      .insert(copilotInsightCardsTable)
      .values({
        tenantId,
        insightType,
        entityType,
        entityId,
        title,
        body,
        severity: severity ?? "info",
        score: score != null ? String(score) : null,
        isDismissed: false,
        generatedAt: new Date(),
        expiresAt: expiresAt ? new Date(expiresAt) : null,
      })
      .onConflictDoUpdate({
        target: [
          copilotInsightCardsTable.tenantId,
          copilotInsightCardsTable.entityType,
          copilotInsightCardsTable.entityId,
          copilotInsightCardsTable.insightType,
        ],
        set: {
          title,
          body,
          severity: severity ?? "info",
          score: score != null ? String(score) : null,
          isDismissed: false,
          generatedAt: new Date(),
          expiresAt: expiresAt ? new Date(expiresAt) : null,
        },
      });

    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Failed to upsert insight card");
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── GET /copilot/insights — active insight cards for dashboard widgets ────────
router.get("/insights", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const entityType = req.query["entityType"] as string | undefined;
  const severity = req.query["severity"] as string | undefined;
  const now = new Date();

  try {
    const conditions = [
      eq(copilotInsightCardsTable.tenantId, tenantId),
      eq(copilotInsightCardsTable.isDismissed, false),
      // expires_at IS NULL OR expires_at > NOW()
      or(
        isNull(copilotInsightCardsTable.expiresAt),
        gt(copilotInsightCardsTable.expiresAt, now),
      ),
    ];

    if (entityType) {
      conditions.push(eq(copilotInsightCardsTable.entityType, entityType));
    }
    if (severity) {
      conditions.push(eq(copilotInsightCardsTable.severity, severity));
    }

    const cards = await db
      .select()
      .from(copilotInsightCardsTable)
      .where(and(...conditions))
      .orderBy(sql`${copilotInsightCardsTable.generatedAt} DESC`);

    res.json(cards);
  } catch (err) {
    logger.error({ err }, "Failed to fetch insight cards");
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /copilot/insights/:id/dismiss — dismiss an insight card ──────────────
router.post("/insights/:id/dismiss", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const id = req.params["id"] as string;
  try {
    await db
      .update(copilotInsightCardsTable)
      .set({ isDismissed: true })
      .where(
        and(
          eq(copilotInsightCardsTable.id, id),
          eq(copilotInsightCardsTable.tenantId, tenantId),
        ),
      );
    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Failed to dismiss insight card");
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── GET /copilot/skills — list available AI skills ────────────────────────────
router.get("/skills", (_req, res) => {
  try {
    const skillFiles = readdirSync(join(__dirname, "../skills"))
      .filter((f: string) => f.endsWith(".md"))
      .map((f: string) => ({
        id: f.replace(".md", ""),
        name: f.replace(".md", "").replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase()),
        file: f,
      }));
    res.json({ skills: skillFiles });
  } catch {
    res.json({ skills: [] });
  }
});

export default router;
