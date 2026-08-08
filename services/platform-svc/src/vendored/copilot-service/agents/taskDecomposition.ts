/**
 * Task Decomposition Engine
 * 
 * Breaks complex tasks into smaller, executable subtasks.
 */

import type { AgentTask } from "./agentSupervisor.js";
import type { AgentCapability } from "./agentRegistry.js";

export interface SubTask {
  id: string;
  description: string;
  requiredCapability: AgentCapability;
  dependsOn: string[];
  estimatedDurationMs?: number;
  context: Record<string, unknown>;
}

export interface TaskDecomposition {
  originalTask: AgentTask;
  subtasks: SubTask[];
  parallelGroups: string[][];
  estimatedTotalTimeMs: number;
}

export class TaskDecompositionEngine {
  private complexityThreshold = 10;

  async decompose(task: AgentTask): Promise<TaskDecomposition> {
    const subtasks: SubTask[] = [];

    const complexity = this.estimateComplexity(task);
    console.log(`[TaskDecomposition] Task complexity: ${complexity}`);

    if (complexity <= 3) {
      subtasks.push(this.createSimpleSubtask(task));
    } else if (complexity <= 7) {
      subtasks.push(...this.decomposeModerate(task));
    } else {
      subtasks.push(...this.decomposeComplex(task));
    }

    const parallelGroupsResult = this.computeParallelGroups(subtasks);
    const estimatedTotalTimeMs = this.estimateTotalTime(subtasks);

    return {
      originalTask: task,
      subtasks,
      parallelGroups: parallelGroupsResult,
      estimatedTotalTimeMs,
    };
  }

  private estimateComplexity(task: AgentTask): number {
    let complexity = 1;

    const descriptionLength = task.description.length;
    if (descriptionLength > 200) complexity += 2;
    else if (descriptionLength > 100) complexity += 1;

    const contextKeys = Object.keys(task.context ?? {}).length;
    complexity += Math.min(contextKeys, 3);

    complexity += task.requiredCapabilities.length;

    if (task.priority === "urgent") complexity += 2;
    else if (task.priority === "high") complexity += 1;

    return complexity;
  }

  private createSimpleSubtask(task: AgentTask): SubTask {
    return {
      id: `${task.id}-sub-1`,
      description: task.description,
      requiredCapability: task.requiredCapabilities[0] ?? "reasoning",
      dependsOn: [],
      context: task.context,
    };
  }

  private decomposeModerate(task: AgentTask): SubTask[] {
    const subTasks: SubTask[] = [];

    const analyzeStep: SubTask = {
      id: `${task.id}-analyze`,
      description: `Analyze: ${task.description}`,
      requiredCapability: "reasoning",
      dependsOn: [],
      context: task.context,
    };
    subTasks.push(analyzeStep);

    const actionStep: SubTask = {
      id: `${task.id}-action`,
      description: `Execute: ${task.description}`,
      requiredCapability: task.requiredCapabilities[0] ?? "execution",
      dependsOn: [analyzeStep.id],
      context: task.context,
    };
    subTasks.push(actionStep);

    if (task.context.shouldValidate !== false) {
      const validateStep: SubTask = {
        id: `${task.id}-validate`,
        description: `Validate results for: ${task.description}`,
        requiredCapability: "verification",
        dependsOn: [actionStep.id],
        context: task.context,
      };
      subTasks.push(validateStep);
    }

    return subTasks;
  }

  private decomposeComplex(task: AgentTask): SubTask[] {
    const subTasks: SubTask[] = [];

    const researchStep: SubTask = {
      id: `${task.id}-research`,
      description: `Research and gather data: ${task.description}`,
      requiredCapability: "research",
      dependsOn: [],
      context: task.context,
    };
    subTasks.push(researchStep);

    const analyzeStep: SubTask = {
      id: `${task.id}-analyze`,
      description: `Analyze gathered data: ${task.description}`,
      requiredCapability: "reasoning",
      dependsOn: [researchStep.id],
      context: task.context,
    };
    subTasks.push(analyzeStep);

    const planStep: SubTask = {
      id: `${task.id}-plan`,
      description: `Create action plan: ${task.description}`,
      requiredCapability: "planning",
      dependsOn: [analyzeStep.id],
      context: task.context,
    };
    subTasks.push(planStep);

    const executeStep: SubTask = {
      id: `${task.id}-execute`,
      description: `Execute action plan: ${task.description}`,
      requiredCapability: "execution",
      dependsOn: [planStep.id],
      context: task.context,
    };
    subTasks.push(executeStep);

    const reviewStep: SubTask = {
      id: `${task.id}-review`,
      description: `Review and refine: ${task.description}`,
      requiredCapability: "verification",
      dependsOn: [executeStep.id],
      context: task.context,
    };
    subTasks.push(reviewStep);

    return subTasks;
  }

  private computeParallelGroups(subtasks: SubTask[]): string[][] {
    const groups: string[][] = [];
    const inGroup = new Set<string>();

    for (const subtask of subtasks) {
      if (inGroup.has(subtask.id)) continue;

      const group = this.findIndependentSubtasks(subtask, subtasks, inGroup);
      groups.push(group.map((s) => s.id));
      group.forEach((s) => inGroup.add(s.id));
    }

    return groups;
  }

  private findIndependentSubtasks(
    start: SubTask,
    all: SubTask[],
    alreadyGrouped: Set<string>
  ): SubTask[] {
    const result: SubTask[] = [start];

    const canRunInParallel = (subtask: SubTask): boolean => {
      if (alreadyGrouped.has(subtask.id)) return false;
      const hasDependencyInResult = subtask.dependsOn.some((depId) =>
        result.some((r) => r.id === depId)
      );
      return !hasDependencyInResult;
    };

    for (const subtask of all) {
      if (canRunInParallel(subtask)) {
        result.push(subtask);
      }
    }

    return result;
  }

  private estimateTotalTime(subtasks: SubTask[]): number {
    const baseTimes: Record<AgentCapability, number> = {
      reasoning: 2000,
      research: 3000,
      planning: 1500,
      execution: 1000,
      verification: 1000,
      communication: 500,
      coding: 3000,
      data_analysis: 2500,
      image_generation: 5000,
      lead_qualification: 2000,
      opportunity_scoring: 2500,
      autonomous_selling: 5000,
    };

    let total = 0;
    for (const subtask of subtasks) {
      const base = baseTimes[subtask.requiredCapability] ?? 1000;
      const contextMultiplier = Object.keys(subtask.context).length > 5 ? 1.5 : 1;
      total += base * contextMultiplier;
    }

    const parallelGain = this.calculateParallelGain(subtasks);
    return total - parallelGain;
  }

  private calculateParallelGain(subtasks: SubTask[]): number {
    const parallelGroups = this.computeParallelGroups(subtasks);
    if (parallelGroups.length <= 1) return 0;

    const avgParallelTime = 2000;
    return Math.max(0, (parallelGroups.length - 1) * avgParallelTime);
  }
}

export const taskDecompositionEngine = new TaskDecompositionEngine();