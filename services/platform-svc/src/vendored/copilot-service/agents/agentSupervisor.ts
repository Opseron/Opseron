/**
 * Agent Supervisor
 * 
 * Top-level orchestration for multi-agent task execution.
 * Decomposes complex tasks and delegates to specialized agents.
 */

import { taskDecompositionEngine } from "./taskDecomposition.js";
import { agentRegistry, AgentCapability } from "./agentRegistry.js";
import { agentExecutor } from "./agentExecutor.js";

export interface AgentTask {
  id: string;
  description: string;
  requiredCapabilities: AgentCapability[];
  context: Record<string, unknown>;
  priority?: "low" | "normal" | "high" | "urgent";
  deadline?: Date;
}

export interface AgentResult {
  taskId: string;
  success: boolean;
  output?: unknown;
  error?: string;
  agentId: string;
  executionTimeMs: number;
}

export interface SupervisorResult {
  taskId: string;
  success: boolean;
  results: AgentResult[];
  totalExecutionTimeMs: number;
  error?: string;
}

export class AgentSupervisor {
  private maxParallelAgents: number;
  private defaultTimeoutMs: number;

  constructor(options?: { maxParallelAgents?: number; defaultTimeoutMs?: number }) {
    this.maxParallelAgents = options?.maxParallelAgents ?? 5;
    this.defaultTimeoutMs = options?.defaultTimeoutMs ?? 30000;
  }

  async executeTask(task: AgentTask): Promise<SupervisorResult> {
    const startTime = Date.now();
    const taskId = task.id ?? `task-${Date.now()}`;

    try {
      console.log(`[Supervisor] Starting task ${taskId}: ${task.description}`);

      const decomposition = await taskDecompositionEngine.decompose(task);
      console.log(`[Supervisor] Decomposed into ${decomposition.subtasks.length} subtasks`);

      const results = await agentExecutor.executeSubtasks(
        decomposition.subtasks,
        this.maxParallelAgents
      );

      const executionTimeMs = Date.now() - startTime;
      const allSuccessful = results.every((r) => r.success);

      console.log(`[Supervisor] Task ${taskId} completed in ${executionTimeMs}ms`);

      return {
        taskId,
        success: allSuccessful,
        results,
        totalExecutionTimeMs: executionTimeMs,
      };
    } catch (error) {
      const executionTimeMs = Date.now() - startTime;
      console.error(`[Supervisor] Task ${taskId} failed:`, error);

      return {
        taskId,
        success: false,
        results: [],
        totalExecutionTimeMs: executionTimeMs,
        error: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }

  async executeWithFallback(task: AgentTask): Promise<SupervisorResult> {
    const primaryResult = await this.executeTask(task);

    if (!primaryResult.success) {
      console.log(`[Supervisor] Primary execution failed, attempting fallback...`);

      const fallbackAgents = agentRegistry.getAgentsByCapability(
        task.requiredCapabilities[0] ?? "reasoning"
      ).filter((a) => a.isAvailable);

      if (fallbackAgents.length > 0) {
        const fallbackTask: AgentTask = {
          ...task,
          id: `${task.id}-fallback`,
        };
        return this.executeTask(fallbackTask);
      }
    }

    return primaryResult;
  }
}

export const agentSupervisor = new AgentSupervisor();