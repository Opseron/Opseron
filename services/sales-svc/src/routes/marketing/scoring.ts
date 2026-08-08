import { Router } from "express";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { marketingScoringRulesTable, marketingLeadScoresTable } from "../../schema/index.js";
import { emitWorkflowEvent } from "../../../../shared/createService.js";
import { publishLeadScoreThresholdCrossed, publishLeadScoreUpdated } from "../../kafka/leadProducer.js";
import pino from "pino";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const scoringRouter = Router();

const logger = pino({ base: { service: "marketing-service" } });

// ── Types ────────────────────────────────────────────────────────────────────

type ScoringCondition = {
  field: string;
  operator: "eq" | "neq" | "gt" | "lt" | "contains" | "in";
  value: unknown;
};

// ── evaluateCondition (10.1) ─────────────────────────────────────────────────

function evaluateCondition(
  condition: ScoringCondition,
  leadAttributes: Record<string, unknown>,
): boolean {
  const value = leadAttributes[condition.field];
  switch (condition.operator) {
    case "eq":
      return value === condition.value;
    case "neq":
      return value !== condition.value;
    case "gt":
      return Number(value) > Number(condition.value);
    case "lt":
      return Number(value) < Number(condition.value);
    case "contains":
      return String(value).toLowerCase().includes(String(condition.value).toLowerCase());
    case "in":
      return Array.isArray(condition.value) && condition.value.includes(value);
    default:
      return false;
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

const createRuleSchema = z.object({
  name: z.string().min(1),
  signalType: z.enum(["demographic", "engagement", "behavioral"]),
  condition: z.record(z.unknown()),
  points: z.number().int(),
  isActive: z.boolean().optional(),
});

// ── Scoring Rules CRUD ───────────────────────────────────────────────────────

// GET /scoring-rules
scoringRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const rules = await db
    .select()
    .from(marketingScoringRulesTable)
    .where(eq(marketingScoringRulesTable.tenantId, tenantId));

  return res.json(rules);
});

// POST /scoring-rules
scoringRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createRuleSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const [rule] = await db
    .insert(marketingScoringRulesTable)
    .values({ ...parsed.data, tenantId })
    .returning();

  return res.status(201).json(rule);
});

// ── Core compute logic (shared by both compute endpoints) ────────────────────

async function computeLeadScore(
  tenantId: string,
  leadId: string,
  leadAttributes: Record<string, unknown>,
): Promise<{
  leadId: string;
  score: number;
  qualificationThreshold: number;
  isQualified: boolean;
  computedAt: string;
  breakdown: { ruleId: string; ruleName: string; matched: boolean; points: number }[];
}> {
  // Fetch all active rules for this tenant
  const rules = await db
    .select()
    .from(marketingScoringRulesTable)
    .where(
      and(
        eq(marketingScoringRulesTable.tenantId, tenantId),
        eq(marketingScoringRulesTable.isActive, true),
      ),
    );

  // Evaluate each rule and build breakdown
  const breakdown: { ruleId: string; ruleName: string; matched: boolean; points: number }[] = [];
  let score = 0;

  for (const rule of rules) {
    const condition = rule.condition as ScoringCondition;
    const matched = evaluateCondition(condition, leadAttributes);
    breakdown.push({
      ruleId: rule.id,
      ruleName: rule.name,
      matched,
      points: matched ? rule.points : 0,
    });
    if (matched) score += rule.points;
  }

  // Determine qualification threshold from existing record or default
  const existing = await db
    .select()
    .from(marketingLeadScoresTable)
    .where(
      and(
        eq(marketingLeadScoresTable.leadId, leadId),
        eq(marketingLeadScoresTable.tenantId, tenantId),
      ),
    );

  const qualificationThreshold = existing[0]?.qualificationThreshold ?? 100;
  const isQualified = score >= qualificationThreshold;
  const wasQualifiedBefore = existing[0]?.isQualified ?? false;

  // Upsert lead score record (10.4)
  let leadScore;
  if (existing.length > 0) {
    const [updated] = await db
      .update(marketingLeadScoresTable)
      .set({ score, isQualified, computedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(marketingLeadScoresTable.leadId, leadId),
          eq(marketingLeadScoresTable.tenantId, tenantId),
        ),
      )
      .returning();
    leadScore = updated;
  } else {
    const [inserted] = await db
      .insert(marketingLeadScoresTable)
      .values({ tenantId, leadId, score, qualificationThreshold, isQualified })
      .returning();
    leadScore = inserted;
  }

  // Task 24.5 — Always publish lead.score_updated to leads Kafka topic on every score change
  publishLeadScoreUpdated({
    eventId: randomUUID(),
    tenantId,
    leadId,
    score,
    scoringModelId: undefined,
    triggeredBy: "scoring-engine",
  }).catch((err: unknown) => {
    logger.warn({ err, tenantId, leadId }, "Failed to publish lead.score_updated");
  });

  // Emit lead_score_qualified workflow event when threshold is crossed (10.5)
  if (isQualified && !wasQualifiedBefore) {
    emitWorkflowEvent(tenantId, "lead_score_qualified", {
      leadId,
      score,
    }).catch((err: unknown) => {
      logger.warn({ err, tenantId, leadId }, "Failed to emit lead_score_qualified event");
    });

    // Task 2.8.1 — Publish lead.score_threshold_crossed to Kafka leads topic
    publishLeadScoreThresholdCrossed({
      eventId: randomUUID(),
      tenantId,
      leadId,
      score,
      qualificationThreshold: leadScore!.qualificationThreshold,
    }).catch((err: unknown) => {
      logger.warn({ err, tenantId, leadId }, "Failed to publish lead.score_threshold_crossed");
    });

    // Task 2.8.2 — Idempotent status update to 'qualified' in lead-service
    const leadServiceUrl = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";
    fetch(`${leadServiceUrl}/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system" },
      body: JSON.stringify({ status: "qualified" }),
    }).catch((err: unknown) => {
      logger.warn({ err, tenantId, leadId }, "Failed to update lead status to qualified");
    });
  }

  // Write score history to lead-service (fire-and-forget)
  const leadServiceUrl = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";
  const historyBreakdown = breakdown
    .filter(b => b.matched)
    .map(b => ({ rule: b.ruleName, points: b.points }));
  fetch(`${leadServiceUrl}/${leadId}/score-history`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
    body: JSON.stringify({ score, breakdown: historyBreakdown }),
  }).catch((err: unknown) => {
    logger.warn({ err, tenantId, leadId }, "Failed to write lead score history");
  });

  return {
    leadId,
    score,
    qualificationThreshold: leadScore!.qualificationThreshold,
    isQualified,
    computedAt: leadScore!.computedAt.toISOString(),
    breakdown,
  };
}

// ── POST /lead-scores/compute/:leadId (10.2, 10.3, 10.4, 10.5) ──────────────

scoringRouter.post("/compute/:leadId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { leadId } = req.params as { leadId: string };
  if (!leadId) return errorResponse(res, 400, "BAD_REQUEST", "Missing leadId");

  // Fetch lead attributes from Lead_Service (10.3)
  const leadServiceUrl = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";
  let leadAttributes: Record<string, unknown>;

  try {
    const resp = await fetch(`${leadServiceUrl}/${leadId}`, {
      headers: { "x-tenant-id": tenantId },
    });
    if (resp.ok) {
      const lead = await resp.json() as Record<string, unknown>;
      // Flatten lead fields as attributes for rule evaluation
      leadAttributes = {
        status: lead["status"],
        source: lead["source"],
        industry: lead["industry"],
        companySize: lead["companySize"],
        estimatedValue: lead["estimatedValue"] ? Number(lead["estimatedValue"]) : undefined,
        jobTitle: lead["jobTitle"],
        currency: lead["currency"],
        ...((lead["attributes"] as Record<string, unknown>) ?? {}),
      };
    } else {
      logger.warn({ tenantId, leadId, status: resp.status }, "Lead not found in Lead_Service");
      return errorResponse(res, 404, "NOT_FOUND", "Lead not found");
    }
  } catch (err) {
    logger.warn({ err, tenantId, leadId }, "Failed to fetch lead from Lead_Service");
    return res.status(502).json({ error: "Failed to fetch lead attributes" });
  }

  const result = await computeLeadScore(tenantId, leadId, leadAttributes);
  return res.json(result);
});

// ── POST /lead-scores/compute (legacy body-based endpoint for API client compat) ──

scoringRouter.post("/compute", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const bodySchema = z.object({
    leadId: z.string().uuid(),
    qualificationThreshold: z.number().int().optional(),
    attributes: z.record(z.unknown()).optional(),
  });

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { leadId, attributes = {} } = parsed.data;

  // Try to fetch from Lead_Service first, fall back to provided attributes
  const leadServiceUrl = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";
  let leadAttributes: Record<string, unknown> = attributes;

  try {
    const resp = await fetch(`${leadServiceUrl}/${leadId}`, {
      headers: { "x-tenant-id": tenantId },
    });
    if (resp.ok) {
      const lead = await resp.json() as Record<string, unknown>;
      leadAttributes = {
        status: lead["status"],
        source: lead["source"],
        industry: lead["industry"],
        companySize: lead["companySize"],
        estimatedValue: lead["estimatedValue"] ? Number(lead["estimatedValue"]) : undefined,
        jobTitle: lead["jobTitle"],
        currency: lead["currency"],
        ...((lead["attributes"] as Record<string, unknown>) ?? {}),
        ...attributes,
      };
    }
  } catch {
    // Fall back to provided attributes
  }

  const result = await computeLeadScore(tenantId, leadId, leadAttributes);
  return res.json(result);
});

// ── GET /lead-scores/:leadId/history ─────────────────────────────────────────
// Returns score over time: [{ score, computedAt, breakdown: [{rule, points}] }]
// Data is stored in lead-service's lead_score_history table; we proxy the request.

scoringRouter.get("/:leadId/history", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { leadId } = req.params as { leadId: string };

  const leadServiceUrl = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";

  try {
    const resp = await fetch(`${leadServiceUrl}/${leadId}/score-history`, {
      headers: { "x-tenant-id": tenantId },
    });

    if (resp.status === 404) {
      return errorResponse(res, 404, "NOT_FOUND", "Lead not found");
    }

    if (!resp.ok) {
      logger.warn({ tenantId, leadId, status: resp.status }, "Lead service returned error for score history");
      return res.status(502).json({ error: "Failed to fetch score history from lead service" });
    }

    const history = await resp.json() as Array<{
      score: number;
      computedAt: string;
      breakdown: Array<{ rule: string; points: number }>;
    }>;

    return res.json(history);
  } catch (err) {
    logger.error({ err, tenantId, leadId }, "[marketing-service] GET /lead-scores/:leadId/history error");
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── GET /lead-scores/:leadId (10.7) ──────────────────────────────────────────

scoringRouter.get("/:leadId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const { leadId } = req.params as { leadId: string };

  const existing = await db
    .select()
    .from(marketingLeadScoresTable)
    .where(
      and(
        eq(marketingLeadScoresTable.leadId, leadId),
        eq(marketingLeadScoresTable.tenantId, tenantId),
      ),
    );

  if (existing.length === 0) {
    return errorResponse(res, 404, "NOT_FOUND", "Lead score not found");
  }

  const leadScore = existing[0]!;

  // Fetch all active rules to build breakdown
  const rules = await db
    .select()
    .from(marketingScoringRulesTable)
    .where(
      and(
        eq(marketingScoringRulesTable.tenantId, tenantId),
        eq(marketingScoringRulesTable.isActive, true),
      ),
    );

  // We don't have the lead attributes cached, so we fetch them to rebuild breakdown
  const leadServiceUrl = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";
  let leadAttributes: Record<string, unknown> = {};

  try {
    const resp = await fetch(`${leadServiceUrl}/${leadId}`, {
      headers: { "x-tenant-id": tenantId },
    });
    if (resp.ok) {
      const lead = await resp.json() as Record<string, unknown>;
      leadAttributes = {
        status: lead["status"],
        source: lead["source"],
        industry: lead["industry"],
        companySize: lead["companySize"],
        estimatedValue: lead["estimatedValue"] ? Number(lead["estimatedValue"]) : undefined,
        jobTitle: lead["jobTitle"],
        currency: lead["currency"],
        ...((lead["attributes"] as Record<string, unknown>) ?? {}),
      };
    }
  } catch {
    // Return score without breakdown if lead service unavailable
  }

  const breakdown = rules.map((rule) => {
    const condition = rule.condition as ScoringCondition;
    const matched = Object.keys(leadAttributes).length > 0
      ? evaluateCondition(condition, leadAttributes)
      : false;
    return {
      ruleId: rule.id,
      ruleName: rule.name,
      signalType: rule.signalType,
      matched,
      points: matched ? rule.points : 0,
    };
  });

  return res.json({
    leadId,
    score: leadScore.score,
    qualificationThreshold: leadScore.qualificationThreshold,
    isQualified: leadScore.isQualified,
    computedAt: leadScore.computedAt,
    breakdown,
  });
});
