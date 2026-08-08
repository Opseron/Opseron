/**
 * Agent Registry
 * 
 * Central registry of all available agents with their capabilities.
 */

export type AgentCapability = 
  | "reasoning"
  | "research"
  | "planning"
  | "execution"
  | "verification"
  | "communication"
  | "coding"
  | "data_analysis"
  | "image_generation"
  | "lead_qualification"
  | "opportunity_scoring"
  | "autonomous_selling";

export interface Agent {
  id: string;
  name: string;
  description: string;
  capabilities: AgentCapability[];
  isAvailable: boolean;
  maxConcurrentTasks: number;
  currentLoad: number;
  avgExecutionTimeMs: number;
  successRate: number;
  cost: number;
  provider: string;
}

class AgentRegistry {
  private agents: Map<string, Agent> = new Map();

  constructor() {
    this.registerDefaultAgents();
  }

  private registerDefaultAgents() {
    this.registerAgent({
      id: "claude-opus",
      name: "Claude Opus",
      description: "Best for complex reasoning, planning, and analysis",
      capabilities: ["reasoning", "planning", "verification"],
      isAvailable: true,
      maxConcurrentTasks: 3,
      currentLoad: 0,
      avgExecutionTimeMs: 2500,
      successRate: 0.95,
      cost: 15,
      provider: "anthropic",
    });

    this.registerAgent({
      id: "gpt-4o",
      name: "GPT-4O",
      description: "Best for execution, coding, and data tasks",
      capabilities: ["execution", "coding", "data_analysis", "communication"],
      isAvailable: true,
      maxConcurrentTasks: 5,
      currentLoad: 0,
      avgExecutionTimeMs: 1800,
      successRate: 0.93,
      cost: 10,
      provider: "openai",
    });

    this.registerAgent({
      id: "gemini-pro",
      name: "Gemini Pro",
      description: "Best for research and multimodal tasks",
      capabilities: ["research", "reasoning", "image_generation"],
      isAvailable: true,
      maxConcurrentTasks: 4,
      currentLoad: 0,
      avgExecutionTimeMs: 2000,
      successRate: 0.91,
      cost: 8,
      provider: "google",
    });

    this.registerAgent({
      id: "openrouter-balanced",
      name: "OpenRouter Balanced",
      description: "Cost-effective fallback agent",
      capabilities: ["reasoning", "execution", "communication"],
      isAvailable: true,
      maxConcurrentTasks: 10,
      currentLoad: 0,
      avgExecutionTimeMs: 2200,
      successRate: 0.88,
      cost: 3,
      provider: "openrouter",
    });

    this.registerAgent({
      id: "ollama-local",
      name: "Ollama Local",
      description: "Local deployment for sensitive data",
      capabilities: ["reasoning", "execution"],
      isAvailable: false,
      maxConcurrentTasks: 2,
      currentLoad: 0,
      avgExecutionTimeMs: 500,
      successRate: 0.85,
      cost: 1,
      provider: "local",
    });
  }

  registerAgent(agent: Agent): void {
    this.agents.set(agent.id, agent);
    console.log(`[AgentRegistry] Registered agent: ${agent.name} (${agent.id})`);
  }

  getAgent(id: string): Agent | undefined {
    return this.agents.get(id);
  }

  getAllAgents(): Agent[] {
    return Array.from(this.agents.values());
  }

  getAvailableAgents(): Agent[] {
    return this.getAllAgents().filter((a) => a.isAvailable);
  }

  getAgentsByCapability(capability: AgentCapability): Agent[] {
    return this.getAllAgents().filter(
      (a) => a.isAvailable && a.capabilities.includes(capability)
    );
  }

  selectBestAgent(capability: AgentCapability): Agent | undefined {
    const candidates = this.getAgentsByCapability(capability);
    if (candidates.length === 0) return undefined;

    return candidates.sort((a, b) => {
      const scoreA = (a.successRate * 100) / a.cost;
      const scoreB = (b.successRate * 100) / b.cost;
      return scoreB - scoreA;
    })[0];
  }

  selectAgentsForTask(requiredCapabilities: AgentCapability[]): Agent[] {
    const selected: Agent[] = [];
    const usedAgentIds = new Set<string>();

    for (const capability of requiredCapabilities) {
      const agent = this.selectBestAgent(capability);
      if (agent && !usedAgentIds.has(agent.id)) {
        selected.push(agent);
        usedAgentIds.add(agent.id);
      }
    }

    return selected;
  }

  updateAgentLoad(agentId: string, delta: number): void {
    const agent = this.agents.get(agentId);
    if (agent) {
      agent.currentLoad = Math.max(0, agent.currentLoad + delta);
    }
  }

  markAgentBusy(agentId: string): void {
    const agent = this.agents.get(agentId);
    if (agent && agent.currentLoad < agent.maxConcurrentTasks) {
      agent.currentLoad++;
    }
  }

  markAgentFree(agentId: string): void {
    const agent = this.agents.get(agentId);
    if (agent) {
      agent.currentLoad = Math.max(0, agent.currentLoad - 1);
    }
  }

  getAgentStats(): {
    totalAgents: number;
    availableAgents: number;
    totalLoad: number;
    avgSuccessRate: number;
  } {
    const agents = this.getAllAgents();
    return {
      totalAgents: agents.length,
      availableAgents: agents.filter((a) => a.isAvailable).length,
      totalLoad: agents.reduce((sum, a) => sum + a.currentLoad, 0),
      avgSuccessRate:
        agents.reduce((sum, a) => sum + a.successRate, 0) / agents.length,
    };
  }
}

export const agentRegistry = new AgentRegistry();