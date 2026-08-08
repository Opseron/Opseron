import { useCallback } from "react";
import { useAIInteraction } from "../contexts/AIInteractionContext";
import type { AIActionDefinition } from "../lib/aiBridge";
import type { AIExecutionState } from "../contexts/AIInteractionContext";

export interface UseAIActionReturn {
  action: AIActionDefinition | undefined;
  execute: (input: string, context?: Record<string, unknown>) => Promise<void>;
  state: AIExecutionState;
  reset: () => void;
}

export function useAIAction(actionIdOrDef: string | AIActionDefinition): UseAIActionReturn {
  const { registeredActions, executeAction, executionState, resetExecution } = useAIInteraction();
  const actionId = typeof actionIdOrDef === "string" ? actionIdOrDef : actionIdOrDef.id;

  const action = typeof actionIdOrDef === "object"
    ? actionIdOrDef
    : registeredActions.find((a) => a.id === actionIdOrDef);

  const execute = useCallback(
    async (input: string, context?: Record<string, unknown>) => {
      await executeAction(actionId, input, context);
    },
    [actionId, executeAction],
  );

  return { action, execute, state: executionState, reset: resetExecution };
}
