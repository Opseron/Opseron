import { useState, useCallback, useRef } from "react";
import { executePlan } from "../lib/taskOrchestrator";
import type { OrchestrationPlan, OrchestrationProgress } from "../lib/taskOrchestrator";

export interface UseTaskOrchestrationReturn<TInput = unknown> {
  execute: (input: TInput) => Promise<OrchestrationProgress>;
  progress: OrchestrationProgress | null;
  isRunning: boolean;
  reset: () => void;
}

export function useTaskOrchestration<TInput = unknown>(
  plan: OrchestrationPlan<TInput>,
): UseTaskOrchestrationReturn<TInput> {
  const [progress, setProgress] = useState<OrchestrationProgress | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const execute = useCallback(
    async (input: TInput): Promise<OrchestrationProgress> => {
      abortRef.current?.abort();
      const abort = new AbortController();
      abortRef.current = abort;

      const result = await executePlan(plan, input, {
        onProgress: setProgress,
        signal: abort.signal,
      });

      return result;
    },
    [plan],
  );

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setProgress(null);
  }, []);

  return {
    execute,
    progress,
    isRunning: progress?.status === "running" || progress?.status === "rolling-back",
    reset,
  };
}
