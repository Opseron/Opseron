/**
 * Cross-bundle command registration: modules emit events; shell CommandRegistryContext listens.
 */
export const COMMAND_REGISTER = "op:command:register";
export const COMMAND_UNREGISTER = "op:command:unregister";

export type CommandCategory = "navigation" | "action" | "system";

export interface CommandDefinition {
  id: string;
  label: string;
  description?: string;
  keywords: string[];
  category: CommandCategory;
  icon?: string;
  module?: string;
  href?: string;
  requiredPermission?: string;
  shortcut?: string;
}

export interface CommandBridgePayload {
  moduleId: string;
  commands: CommandDefinition[];
}

export function emitCommandRegistration(payload: CommandBridgePayload): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(COMMAND_REGISTER, { detail: payload }));
}

export function emitCommandUnregister(moduleId: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(COMMAND_UNREGISTER, { detail: { moduleId } }));
}
