/**
 * Agent Executor
 * 
 * Executes subtasks using selected agents with proper error handling.
 */

import { agentRegistry } from "./agentRegistry.js";
import type { SubTask } from "./taskDecomposition.js";
import type { AgentResult } from "./agentSupervisor.js";

export class AgentExecutor {
  private timeoutMs: number;
  private maxRetries: number;

  constructor(options?: { timeoutMs?: number; maxRetries?: number }) {
    this.timeoutMs = options?.timeoutMs ?? 30000;
    this.maxRetries = options?.maxRetries ?? 2;
  }

  async executeSubtasks(
    subtasks: SubTask[],
    maxParallel: number
  ): Promise<AgentResult[]> {
    const results: AgentResult[] = [];

    const readyTasks = subtasks.filter((t) => t.dependsOn.length === 0);
    const pendingTasks = new Set(subtasks.map((t) => t.id));
    const completedTasks = new Set<string>();

    while (pendingTasks.size > 0) {
      const batch = readyTasks.splice(0, maxParallel);
      if (batch.length === 0) break;

      const batchResults = await Promise.all(
        batch.map(async (task) => {
          const result = await this.executeSingleTask(task, completedTasks);
          completedTasks.add(task.id);
          pendingTasks.delete(task.id);

          const dependents = this.findDependentTasks(task.id, subtasks);
          for (const dep of dependents) {
            const allDepsDone = dep.dependsOn.every((dId) => completedTasks.has(dId));
            if (allDepsDone && pendingTasks.has(dep.id)) {
              readyTasks.push(dep);
            }
          }

          return result;
        })
      );

      results.push(...batchResults);
    }

    return results;
  }

  private findDependentTasks(completedId: string, allTasks: SubTask[]): SubTask[] {
    return allTasks.filter((t) => t.dependsOn.includes(completedId));
  }

  private async executeSingleTask(
    task: SubTask,
    _completedTaskIds: Set<string>
  ): Promise<AgentResult> {
    const startTime = Date.now();
    const agent = agentRegistry.selectBestAgent(task.requiredCapability);

    if (!agent) {
      return {
        taskId: task.id,
        success: false,
        error: `No available agent for capability: ${task.requiredCapability}`,
        agentId: "none",
        executionTimeMs: Date.now() - startTime,
      };
    }

    console.log(`[AgentExecutor] Executing ${task.id} with ${agent.name}`);

    agentRegistry.markAgentBusy(agent.id);

    try {
      const result = await this.executeWithRetry(task, agent.id);
      return {
        taskId: task.id,
        success: true,
        output: result,
        agentId: agent.id,
        executionTimeMs: Date.now() - startTime,
      };
    } catch (error) {
      return {
        taskId: task.id,
        success: false,
        error: error instanceof Error ? error.message : "Execution failed",
        agentId: agent.id,
        executionTimeMs: Date.now() - startTime,
      };
    } finally {
      agentRegistry.markAgentFree(agent.id);
    }
  }

  private async executeWithRetry(task: SubTask, agentId: string): Promise<unknown> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        return await this.callAgent(task, agentId);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        console.log(`[AgentExecutor] Attempt ${attempt + 1} failed:`, lastError.message);
      }
    }

    throw lastError ?? new Error("Max retries exceeded");
  }

  private async callAgent(task: SubTask, agentId: string): Promise<unknown> {
    const agent = agentRegistry.getAgent(agentId);
    if (!agent) {
      throw new Error(`Agent ${agentId} not found`);
    }

    const contextWithHistory = {
      ...task.context,
      completedTasks: Array.from(agentRegistry["agents"].values())
        .filter((a) => a.id === agentId)
        .map((a) => a.currentLoad),
    };

    const prompt = this.buildPrompt(task, contextWithHistory);

    const response = await this.makeAIPromptCall(agent.provider, prompt);

    return response;
  }

  private buildPrompt(task: SubTask, context: Record<string, unknown>): string {
    return `Task: ${task.description}

Context: ${JSON.stringify(context, null, 2)}

Execute this task and return the result.`;
  }

  private async makeAIPromptCall(provider: string, prompt: string): Promise<unknown> {
    const apiUrl = this.getProviderUrl(provider);
    const apiKey = this.getProviderApiKey(provider);

    if (!apiUrl || !apiKey) {
      console.warn(`[AgentExecutor] Provider ${provider} not configured, using mock response`);
      return { status: "mock", message: "Task executed (mock mode)" };
    }

    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: this.getModelForProvider(provider),
        messages: [{ role: "user", content: prompt }],
        max_tokens: 2000,
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      throw new Error(`AI API error: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content ?? data;
  }

  private getProviderUrl(provider: string): string | undefined {
    const urls: Record<string, string | undefined> = {
      anthropic: process.env["ANTHROPIC_API_URL"],
      openai: process.env["OPENAI_API_URL"],
      google: process.env["GOOGLE_API_URL"],
      openrouter: process.env["OPENROUTER_API_URL"],
    };
    return urls[provider];
  }

  private getProviderApiKey(provider: string): string | undefined {
    const keys: Record<string, string | undefined> = {
      anthropic: process.env["ANTHROPIC_API_KEY"],
      openai: process.env["OPENAI_API_KEY"],
      google: process.env["GOOGLE_API_KEY"],
      openrouter: process.env["OPENROUTER_API_KEY"],
    };
    return keys[provider];
  }

  private getModelForProvider(provider: string): string {
    const models: Record<string, string> = {
      anthropic: "claude-3-opus-20240229",
      openai: "gpt-4o",
      google: "gemini-pro",
      openrouter: "meta-llama/llama-3-70b-instruct",
    };
    return models[provider] ?? "gpt-4o";
  }
}

export const agentExecutor = new AgentExecutor();