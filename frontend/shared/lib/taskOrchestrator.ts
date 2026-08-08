/**
 * Framework-agnostic task orchestrator with dependency resolution,
 * progress tracking, rollback, and Event Bus integration.
 */
import { appEventBus } from "./eventBus";

// ── Types ──────────────────────────────────────────────────────────────────────

export type TaskStatus = "pending" | "running" | "completed" | "failed" | "skipped";

export interface TaskDefinition<TInput = unknown, TOutput = unknown> {
  id: string;
  label: string;
  /** IDs of tasks that must complete before this one runs */
  dependsOn?: string[];
  /** The actual work. Receives results of dependency tasks keyed by task ID. */
  execute: (context: TaskContext<TInput>) => Promise<TOutput>;
  /** Optional compensating action if the plan fails */
  rollback?: (result: TOutput, context: TaskContext<TInput>) => Promise<void>;
  /** Max retries (default: 0) */
  retries?: number;
  /** Timeout in ms (default: 30000) */
  timeout?: number;
}

export interface TaskContext<TInput = unknown> {
  input: TInput;
  getDependencyResult: <T = unknown>(taskId: string) => T | undefined;
}

export interface TaskResult<TOutput = unknown> {
  id: string;
  status: TaskStatus;
  output?: TOutput;
  error?: string;
  durationMs: number;
  attempts: number;
}

export interface OrchestrationPlan<TInput = unknown> {
  id: string;
  label: string;
  tasks: TaskDefinition<TInput>[];
}

export interface OrchestrationProgress {
  planId: string;
  status: "running" | "completed" | "failed" | "rolling-back";
  total: number;
  completed: number;
  failed: number;
  currentTask: string;
  taskResults: TaskResult[];
  error?: string;
}

// ── Event Names ────────────────────────────────────────────────────────────────

export const ORCHESTRATION_PROGRESS = "op:orchestration:progress";
export const ORCHESTRATION_COMPLETE = "op:orchestration:complete";
export const ORCHESTRATION_FAILED = "op:orchestration:failed";

// ── Error ──────────────────────────────────────────────────────────────────────

export class TaskExecutionError extends Error {
  constructor(
    message: string,
    public readonly taskId: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "TaskExecutionError";
  }
}

// ── Topological Sort ───────────────────────────────────────────────────────────

function topologicalSort<TInput>(tasks: TaskDefinition<TInput>[]): TaskDefinition<TInput>[] {
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const sorted: TaskDefinition<TInput>[] = [];
  const map = new Map(tasks.map((t) => [t.id, t]));

  function visit(taskId: string): void {
    if (visited.has(taskId)) return;
    if (visiting.has(taskId)) {
      throw new Error(`Circular dependency detected: task "${taskId}"`);
    }
    visiting.add(taskId);
    const task = map.get(taskId);
    if (task) {
      for (const dep of task.dependsOn ?? []) {
        visit(dep);
      }
      sorted.push(task);
      visited.add(taskId);
      visiting.delete(taskId);
    }
  }

  for (const task of tasks) {
    if (!visited.has(task.id)) visit(task.id);
  }

  return sorted;
}

// ── Orchestrator ───────────────────────────────────────────────────────────────

export async function executePlan<TInput>(
  plan: OrchestrationPlan<TInput>,
  input: TInput,
  options?: {
    onProgress?: (progress: OrchestrationProgress) => void;
    signal?: AbortSignal;
  },
): Promise<OrchestrationProgress> {
  const sorted = topologicalSort(plan.tasks);
  const results = new Map<string, TaskResult>();
  const completed: string[] = [];

  const progress: OrchestrationProgress = {
    planId: plan.id,
    status: "running",
    total: plan.tasks.length,
    completed: 0,
    failed: 0,
    currentTask: "",
    taskResults: [],
  };

  const emitProgress = () => {
    progress.taskResults = Array.from(results.values());
    options?.onProgress?.(progress);
    appEventBus.emit(ORCHESTRATION_PROGRESS, progress);
  };

  const getContext = (): TaskContext<TInput> => ({
    input,
    getDependencyResult: <T>(taskId: string): T | undefined => results.get(taskId)?.output as T | undefined,
  });

  try {
    for (const task of sorted) {
      if (options?.signal?.aborted) {
        progress.status = "failed";
        progress.error = "Aborted";
        emitProgress();
        appEventBus.emit(ORCHESTRATION_FAILED, progress);
        return progress;
      }

      // Check if dependencies are met
      const deps = task.dependsOn ?? [];
      const failedDep = deps.find((d) => results.get(d)?.status === "failed");
      if (failedDep) {
        results.set(task.id, {
          id: task.id,
          status: "skipped",
          durationMs: 0,
          attempts: 0,
          error: `Dependency "${failedDep}" failed`,
        });
        emitProgress();
        continue;
      }

      progress.currentTask = task.id;
      progress.status = "running";
      emitProgress();

      const maxRetries = task.retries ?? 0;
      let attempts = 0;

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        attempts++;
        const start = performance.now();
        try {
          const timeoutMs = task.timeout ?? 30000;
          const result = await withTimeout(task.execute(getContext()), timeoutMs);
          const durationMs = performance.now() - start;

          results.set(task.id, {
            id: task.id,
            status: "completed",
            output: result,
            durationMs,
            attempts,
          });
          completed.push(task.id);
          progress.completed = completed.length;
          break;
        } catch (err) {
          if (attempt < maxRetries) {
            continue;
          }
          const durationMs = performance.now() - start;
          results.set(task.id, {
            id: task.id,
            status: "failed",
            error: (err as Error)?.message ?? String(err),
            durationMs,
            attempts,
          });
          progress.failed++;
          emitProgress();

          // Rollback completed tasks in reverse order
          progress.status = "rolling-back";
          progress.error = `Task "${task.id}" failed: ${(err as Error)?.message ?? String(err)}`;
          emitProgress();

          for (const completedId of completed.reverse()) {
            const completedTask = plan.tasks.find((t) => t.id === completedId);
            const completedResult = results.get(completedId);
            if (completedTask?.rollback && completedResult?.output) {
              try {
                await completedTask.rollback(completedResult.output, getContext());
              } catch (rollbackErr) {
                // Genuine error path: rollback failure must not abort the remaining rollback loop.
                // eslint-disable-next-line no-console -- orchestrator error reporting
                console.error(`[Orchestrator] Rollback failed for "${completedId}":`, rollbackErr);
              }
            }
          }

          progress.status = "failed";
          emitProgress();
          appEventBus.emit(ORCHESTRATION_FAILED, progress);
          return progress;
        }
      }
    }

    progress.status = "completed";
    progress.completed = completed.length;
    progress.currentTask = "";
    emitProgress();
    appEventBus.emit(ORCHESTRATION_COMPLETE, progress);
    return progress;
  } catch (err) {
    progress.status = "failed";
    progress.error = (err as Error).message ?? "Unknown orchestrator error";
    emitProgress();
    appEventBus.emit(ORCHESTRATION_FAILED, progress);
    return progress;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms)),
  ]);
}
