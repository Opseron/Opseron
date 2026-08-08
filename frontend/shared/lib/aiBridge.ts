/**
 * Cross-bundle AI action registration and execution.
 */
export const AI_ACTION_REGISTER = "op:ai:action-register";
export const AI_ACTION_UNREGISTER = "op:ai:action-unregister";

export type AIActionCategory = "summarize" | "generate" | "classify" | "extract" | "translate" | "custom";

export interface AIActionDefinition {
  id: string;
  label: string;
  description?: string;
  category: AIActionCategory;
  icon?: string;
  module?: string;
  requiredPermission?: string;
  maxInputLength?: number;
  systemPrompt?: string;
  /** If true, shows a text input before executing */
  requiresInput?: boolean;
  /** Placeholder text for the input prompt */
  inputPlaceholder?: string;
}

export interface AIActionBridgePayload {
  moduleId: string;
  actions: AIActionDefinition[];
}

export interface AIStreamChunk {
  type: "text" | "error" | "done" | "tool_use";
  content: string;
  toolName?: string;
}

export interface AIActionExecutePayload {
  actionId: string;
  input: string;
  context?: Record<string, unknown>;
}

export function emitAIActionRegistration(payload: AIActionBridgePayload): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(AI_ACTION_REGISTER, { detail: payload }));
}

export function emitAIActionUnregister(moduleId: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(AI_ACTION_UNREGISTER, { detail: { moduleId } }));
}
