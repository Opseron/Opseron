import React, { createContext, useContext, useEffect, useState, useCallback, useRef, useMemo } from "react";
import type { AIActionDefinition, AIStreamChunk } from "../lib/aiBridge";
import { AI_ACTION_REGISTER, AI_ACTION_UNREGISTER } from "../lib/aiBridge";

export interface AIInteractionConfig {
  apiEndpoint: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
}

export interface AIActionResult {
  text: string;
  toolUses?: Array<{ toolName: string; content: string }>;
}

export interface AIExecutionState {
  status: "idle" | "loading" | "streaming" | "error" | "success";
  text: string;
  error: string | null;
}

interface AIInteractionContextValue {
  config: AIInteractionConfig;
  registeredActions: AIActionDefinition[];
  executeAction: (actionId: string, input: string, context?: Record<string, unknown>) => Promise<AIActionResult>;
  executionState: AIExecutionState;
  resetExecution: () => void;
}

const DEFAULT_CONFIG: AIInteractionConfig = {
  apiEndpoint: "/api/ai/chat",
  model: "gpt-4o-mini",
  maxTokens: 4096,
  temperature: 0.7,
};

const AIInteractionContext = createContext<AIInteractionContextValue | null>(null);

async function parseStream(reader: ReadableStreamDefaultReader<Uint8Array>, onChunk: (chunk: AIStreamChunk) => void): Promise<AIActionResult> {
  const decoder = new TextDecoder();
  const toolUses: Array<{ toolName: string; content: string }> = [];
  let text = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const lines = decoder.decode(value, { stream: true }).split("\n");
      for (const line of lines) {
        if (!line.trim() || !line.startsWith("data: ")) continue;
        const data = line.slice(6).trim();
        if (data === "[DONE]") continue;

        try {
          const raw = JSON.parse(data) as Record<string, unknown>;
          let chunk: AIStreamChunk | null = null;
          if (typeof raw.type === "string" && (raw.type === "text" || raw.type === "error" || raw.type === "done" || raw.type === "tool_use")) {
            chunk = raw as unknown as AIStreamChunk;
          } else if (typeof raw.content === "string") {
            chunk = { type: "text", content: raw.content };
          } else if (raw.done === true) {
            chunk = { type: "done", content: "" };
          } else if (typeof raw.error === "string") {
            chunk = { type: "error", content: raw.error };
          }
          if (!chunk) continue;

          onChunk(chunk);
          if (chunk.type === "text") {
            text += chunk.content;
          } else if (chunk.type === "tool_use" && chunk.toolName) {
            toolUses.push({ toolName: chunk.toolName, content: chunk.content });
          } else if (chunk.type === "error") {
            throw new Error(chunk.content);
          } else if (chunk.type === "done") {
            break;
          }
        } catch {
          // skip malformed chunks
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  return { text, toolUses: toolUses.length > 0 ? toolUses : undefined };
}

export function AIInteractionProvider({
  children,
  config,
}: {
  children: React.ReactNode;
  config?: Partial<AIInteractionConfig>;
}) {
  const mergedConfig = useMemo(() => ({ ...DEFAULT_CONFIG, ...config }), [config]);
  const [registeredActions, setRegisteredActions] = useState<AIActionDefinition[]>([]);
  const [executionState, setExecutionState] = useState<AIExecutionState>({
    status: "idle",
    text: "",
    error: null,
  });
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const onRegister = (ev: Event) => {
      const detail = (ev as CustomEvent<{ moduleId: string; actions: AIActionDefinition[] }>).detail;
      setRegisteredActions((prev) => {
        const map = new Map(prev.map((a) => [a.id, a]));
        for (const action of detail.actions) {
          map.set(action.id, { ...action, module: detail.moduleId });
        }
        return Array.from(map.values());
      });
    };

    const onUnregister = (ev: Event) => {
      const { moduleId } = (ev as CustomEvent<{ moduleId: string }>).detail;
      setRegisteredActions((prev) => prev.filter((a) => a.module !== moduleId));
    };

    window.addEventListener(AI_ACTION_REGISTER, onRegister);
    window.addEventListener(AI_ACTION_UNREGISTER, onUnregister);
    return () => {
      window.removeEventListener(AI_ACTION_REGISTER, onRegister);
      window.removeEventListener(AI_ACTION_UNREGISTER, onUnregister);
    };
  }, []);

  const resetExecution = useCallback(() => {
    abortRef.current?.abort();
    setExecutionState({ status: "idle", text: "", error: null });
  }, []);

  const executeAction = useCallback(
    async (actionId: string, input: string, context?: Record<string, unknown>): Promise<AIActionResult> => {
      abortRef.current?.abort();
      const abort = new AbortController();
      abortRef.current = abort;

      setExecutionState({ status: "loading", text: "", error: null });

      try {
        const sessionId = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `fe-${Date.now()}`;
        const ctx = context ?? {};
        const entityType = typeof ctx.entityType === "string" ? ctx.entityType : undefined;
        const entityIdRaw = typeof ctx.entityId === "string" ? ctx.entityId : (typeof ctx.leadId === "string" ? ctx.leadId : undefined);
        const skillType = typeof ctx.skillType === "string" ? ctx.skillType : undefined;

        const response = await fetch(mergedConfig.apiEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: [{ role: "user", content: input }],
            sessionId,
            entityType,
            entityId: entityIdRaw,
            skillType,
          }),
          signal: abort.signal,
        });

        if (!response.ok) {
          const errBody = await response.text().catch(() => "Unknown error");
          throw new Error(`AI request failed (${response.status}): ${errBody}`);
        }

        if (response.body) {
          setExecutionState({ status: "streaming", text: "", error: null });
          const reader = response.body.getReader();
          const result = await parseStream(reader, (chunk) => {
            if (chunk.type === "text") {
              setExecutionState((prev) => ({
                ...prev,
                status: "streaming" as const,
                text: prev.text + chunk.content,
              }));
            }
          });
          setExecutionState((prev) => ({ ...prev, status: "success", text: result.text }));
          return result;
        } else {
          const result: AIActionResult = { text: await response.text() };
          setExecutionState({ status: "success", text: result.text, error: null });
          return result;
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          setExecutionState((prev) => ({ ...prev, status: "idle" }));
          return { text: "" };
        }
        const message = (err as Error).message ?? "AI action failed";
        setExecutionState({ status: "error", text: "", error: message });
        throw err;
      }
    },
    [mergedConfig],
  );

  const value = useMemo(
    () => ({ config: mergedConfig, registeredActions, executeAction, executionState, resetExecution }),
    [mergedConfig, registeredActions, executeAction, executionState, resetExecution],
  );

  return <AIInteractionContext.Provider value={value}>{children}</AIInteractionContext.Provider>;
}

export function useAIInteraction(): AIInteractionContextValue {
  const ctx = useContext(AIInteractionContext);
  if (!ctx) throw new Error("useAIInteraction must be used within AIInteractionProvider");
  return ctx;
}
