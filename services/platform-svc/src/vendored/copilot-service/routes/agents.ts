import { Router } from "express";
import { z } from "zod";
import { agentSupervisor, agentRegistry } from "../agents/index.js";

const agentsRouter = Router();

const ExecuteTaskSchema = z.object({
  description: z.string().min(1),
  capabilities: z.array(z.enum(["reasoning", "research", "planning", "execution", "verification", "communication", "coding", "data_analysis", "image_generation", "lead_qualification", "opportunity_scoring", "autonomous_selling"])).nullish(),
  context: z.record(z.unknown()).nullish(),
  priority: z.enum(["low", "normal", "high", "urgent"]).nullish(),
});

const FallbackTaskSchema = z.object({
  description: z.string().min(1),
  capabilities: z.array(z.enum(["reasoning", "research", "planning", "execution", "verification", "communication", "coding", "data_analysis", "image_generation", "lead_qualification", "opportunity_scoring", "autonomous_selling"])).nullish(),
  context: z.record(z.unknown()).nullish(),
});

agentsRouter.post("/execute", async (req, res) => {
  try {
    const parsed = ExecuteTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const { description, capabilities, context, priority } = parsed.data;

    const task = {
      id: `task-${Date.now()}`,
      description,
      requiredCapabilities: capabilities ?? ["reasoning"],
      context: context ?? {},
      priority: priority ?? "normal",
    };

    const result = await agentSupervisor.executeTask(task);

    res.json({
      success: result.success,
      taskId: result.taskId,
      results: result.results,
      executionTimeMs: result.totalExecutionTimeMs,
      error: result.error,
    });
  } catch (error) {
    console.error("[Agents] Execute error:", error);
    res.status(500).json({
      error: "Task execution failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

agentsRouter.get("/registry", (_req, res) => {
  const agents = agentRegistry.getAllAgents();
  const stats = agentRegistry.getAgentStats();

  res.json({
    agents: agents.map((a) => ({
      id: a.id,
      name: a.name,
      capabilities: a.capabilities,
      isAvailable: a.isAvailable,
      currentLoad: a.currentLoad,
      maxConcurrentTasks: a.maxConcurrentTasks,
      successRate: a.successRate,
    })),
    stats,
  });
});

agentsRouter.get("/registry/:id", (req, res) => {
  const { id } = req.params;
  const agent = agentRegistry.getAgent(id);

  if (!agent) {
    res.status(404).json({ error: "Agent not found" });
    return;
  }

  res.json(agent);
});

agentsRouter.post("/fallback", async (req, res) => {
  try {
    const parsed = FallbackTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      return;
    }

    const { description, capabilities, context } = parsed.data;

    const task = {
      id: `task-fallback-${Date.now()}`,
      description,
      requiredCapabilities: capabilities ?? ["reasoning"],
      context: context ?? {},
    };

    const result = await agentSupervisor.executeWithFallback(task);

    res.json({
      success: result.success,
      results: result.results,
    });
  } catch {
    res.status(500).json({ error: "Fallback execution failed" });
  }
});

agentsRouter.get("/health", (_req, res) => {
  const stats = agentRegistry.getAgentStats();
  res.json({
    status: stats.availableAgents > 0 ? "healthy" : "degraded",
    ...stats,
  });
});

export default agentsRouter;