import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { marketingScoringModelsTable, marketingScoringRulesTable, marketingLeadScoresTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const scoringModelsRouter = Router();

// ── Schemas ──────────────────────────────────────────────────────────────────

const createModelSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional().nullable(),
});

const updateModelSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional().nullable(),
  isDefault: z.boolean().optional(),
});

// ── GET /scoring-models ───────────────────────────────────────────────────────

scoringModelsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const models = await db
      .select()
      .from(marketingScoringModelsTable)
      .where(eq(marketingScoringModelsTable.tenantId, tenantId));

    return res.json(models);
  } catch (err) {
    console.error("[marketing-service] GET /scoring-models error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── POST /scoring-models ──────────────────────────────────────────────────────

scoringModelsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createModelSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  try {
    const [model] = await db
      .insert(marketingScoringModelsTable)
      .values({
        tenantId,
        name: parsed.data.name,
        description: parsed.data.description ?? null,
        createdAt: new Date(),
      })
      .returning();

    return res.status(201).json(model);
  } catch (err) {
    console.error("[marketing-service] POST /scoring-models error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── PATCH /scoring-models/:id ─────────────────────────────────────────────────

scoringModelsRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = updateModelSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  try {
    const updates: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.description !== undefined) updates.description = parsed.data.description;
    if (parsed.data.isDefault !== undefined) updates.isDefault = parsed.data.isDefault;

    if (Object.keys(updates).length === 0) {
      return errorResponse(res, 400, "BAD_REQUEST", "No fields to update");
    }

    const [updated] = await db
      .update(marketingScoringModelsTable)
      .set(updates)
      .where(
        and(
          eq(marketingScoringModelsTable.id, req.params.id as string),
          eq(marketingScoringModelsTable.tenantId, tenantId),
        ),
      )
      .returning();

    if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
    return res.json(updated);
  } catch (err) {
    console.error("[marketing-service] PATCH /scoring-models/:id error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── DELETE /scoring-models/:id ────────────────────────────────────────────────

scoringModelsRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [deleted] = await db
      .delete(marketingScoringModelsTable)
      .where(
        and(
          eq(marketingScoringModelsTable.id, req.params.id as string),
          eq(marketingScoringModelsTable.tenantId, tenantId),
        ),
      )
      .returning();

    if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
    return res.status(204).send();
  } catch (err) {
    console.error("[marketing-service] DELETE /scoring-models/:id error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── Scoring Rule Schemas ──────────────────────────────────────────────────────

const createRuleSchema = z.object({
  name: z.string().min(1),
  signalType: z.enum(["demographic", "engagement", "behavioral"]),
  condition: z.record(z.unknown()),
  points: z.number().int(),
  isActive: z.boolean().optional(),
  ruleCategory: z.enum(["demographic", "behavioral", "negative", "decay"]).optional().nullable(),
  decayPct: z.number().optional().nullable(),
});

const updateRuleSchema = createRuleSchema.partial();

// ── Condition evaluator (mirrors scoring.ts logic) ────────────────────────────

type ScoringCondition = {
  field: string;
  operator: "eq" | "neq" | "gt" | "lt" | "contains" | "in";
  value: unknown;
};

function evaluateCondition(
  condition: ScoringCondition,
  leadAttributes: Record<string, unknown>,
): boolean {
  const value = leadAttributes[condition.field];
  switch (condition.operator) {
    case "eq":      return value === condition.value;
    case "neq":     return value !== condition.value;
    case "gt":      return Number(value) > Number(condition.value);
    case "lt":      return Number(value) < Number(condition.value);
    case "contains":return String(value).toLowerCase().includes(String(condition.value).toLowerCase());
    case "in":      return Array.isArray(condition.value) && condition.value.includes(value);
    default:        return false;
  }
}

// ── GET /scoring-models/:id/rules ─────────────────────────────────────────────

scoringModelsRouter.get("/:id/rules", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    // Verify model belongs to tenant
    const [model] = await db
      .select()
      .from(marketingScoringModelsTable)
      .where(and(eq(marketingScoringModelsTable.id, req.params.id as string), eq(marketingScoringModelsTable.tenantId, tenantId)));
    if (!model) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const rules = await db
      .select()
      .from(marketingScoringRulesTable)
      .where(and(eq(marketingScoringRulesTable.modelId, req.params.id as string), eq(marketingScoringRulesTable.tenantId, tenantId)));

    return res.json(rules);
  } catch (err) {
    console.error("[marketing-service] GET /scoring-models/:id/rules error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── POST /scoring-models/:id/rules ────────────────────────────────────────────

scoringModelsRouter.post("/:id/rules", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = createRuleSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  try {
    const [model] = await db
      .select()
      .from(marketingScoringModelsTable)
      .where(and(eq(marketingScoringModelsTable.id, req.params.id as string), eq(marketingScoringModelsTable.tenantId, tenantId)));
    if (!model) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const [rule] = await db
      .insert(marketingScoringRulesTable)
      .values({
        tenantId,
        modelId: req.params.id as string,
        name: parsed.data.name,
        signalType: parsed.data.signalType,
        condition: parsed.data.condition,
        points: parsed.data.points,
        isActive: parsed.data.isActive ?? true,
        ruleCategory: parsed.data.ruleCategory ?? null,
        decayPct: parsed.data.decayPct != null ? String(parsed.data.decayPct) : null,
      })
      .returning();

    return res.status(201).json(rule);
  } catch (err) {
    console.error("[marketing-service] POST /scoring-models/:id/rules error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── PATCH /scoring-models/:id/rules/:ruleId ───────────────────────────────────

scoringModelsRouter.patch("/:id/rules/:ruleId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = updateRuleSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  try {
    const updates: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.signalType !== undefined) updates.signalType = parsed.data.signalType;
    if (parsed.data.condition !== undefined) updates.condition = parsed.data.condition;
    if (parsed.data.points !== undefined) updates.points = parsed.data.points;
    if (parsed.data.isActive !== undefined) updates.isActive = parsed.data.isActive;
    if (parsed.data.ruleCategory !== undefined) updates.ruleCategory = parsed.data.ruleCategory;
    if (parsed.data.decayPct !== undefined) updates.decayPct = parsed.data.decayPct != null ? String(parsed.data.decayPct) : null;

    if (Object.keys(updates).length === 0) {
      return errorResponse(res, 400, "BAD_REQUEST", "No fields to update");
    }

    updates.updatedAt = new Date();

    const [updated] = await db
      .update(marketingScoringRulesTable)
      .set(updates)
      .where(
        and(
          eq(marketingScoringRulesTable.id, req.params.ruleId as string),
          eq(marketingScoringRulesTable.modelId, req.params.id as string),
          eq(marketingScoringRulesTable.tenantId, tenantId),
        ),
      )
      .returning();

    if (!updated) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
    return res.json(updated);
  } catch (err) {
    console.error("[marketing-service] PATCH /scoring-models/:id/rules/:ruleId error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── DELETE /scoring-models/:id/rules/:ruleId ──────────────────────────────────

scoringModelsRouter.delete("/:id/rules/:ruleId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [deleted] = await db
      .delete(marketingScoringRulesTable)
      .where(
        and(
          eq(marketingScoringRulesTable.id, req.params.ruleId as string),
          eq(marketingScoringRulesTable.modelId, req.params.id as string),
          eq(marketingScoringRulesTable.tenantId, tenantId),
        ),
      )
      .returning();

    if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
    return res.status(204).send();
  } catch (err) {
    console.error("[marketing-service] DELETE /scoring-models/:id/rules/:ruleId error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── GET /scoring-models/:id/analytics ────────────────────────────────────────
// Returns { distribution, conversionByBucket, topRules }
// Buckets: 0-25, 26-50, 51-75, 76-100

scoringModelsRouter.get("/:id/analytics", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const [model] = await db
      .select()
      .from(marketingScoringModelsTable)
      .where(and(eq(marketingScoringModelsTable.id, req.params.id as string), eq(marketingScoringModelsTable.tenantId, tenantId)));
    if (!model) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    // Fetch all lead scores for this tenant
    const scores = await db
      .select()
      .from(marketingLeadScoresTable)
      .where(eq(marketingLeadScoresTable.tenantId, tenantId));

    // Build score distribution histogram (buckets: 0-25, 26-50, 51-75, 76-100)
    const buckets = [
      { range: "0-25",  min: 0,  max: 25,  count: 0, qualified: 0 },
      { range: "26-50", min: 26, max: 50,  count: 0, qualified: 0 },
      { range: "51-75", min: 51, max: 75,  count: 0, qualified: 0 },
      { range: "76-100",min: 76, max: 100, count: 0, qualified: 0 },
    ];

    for (const s of scores) {
      const score = Number(s.score ?? 0);
      const bucket = buckets.find(b => score >= b.min && score <= b.max);
      if (bucket) {
        bucket.count++;
        if (s.isQualified) bucket.qualified++;
      }
    }

    const distribution = buckets.map(b => ({ range: b.range, count: b.count }));

    const conversionByBucket = buckets.map(b => ({
      range: b.range,
      total: b.count,
      converted: b.qualified,
      conversionRate: b.count > 0 ? parseFloat(((b.qualified / b.count) * 100).toFixed(1)) : 0,
    }));

    // Fetch rules for this model to compute topRules
    const rules = await db
      .select()
      .from(marketingScoringRulesTable)
      .where(and(eq(marketingScoringRulesTable.modelId, req.params.id as string), eq(marketingScoringRulesTable.tenantId, tenantId)));

    // topRules: rank by absolute points contribution (higher points = more impact)
    const topRules = rules
      .filter(r => r.isActive)
      .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
      .slice(0, 10)
      .map(r => ({
        ruleId: r.id,
        ruleName: r.name,
        points: r.points,
        ruleCategory: r.ruleCategory,
        signalType: r.signalType,
      }));

    return res.json({ distribution, conversionByBucket, topRules });
  } catch (err) {
    console.error("[marketing-service] GET /scoring-models/:id/analytics error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// ── POST /scoring-models/:id/simulate ────────────────────────────────────────
// Body: { leadAttributes } → { score, breakdown }

const simulateSchema = z.object({
  leadAttributes: z.record(z.unknown()),
});

scoringModelsRouter.post("/:id/simulate", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = simulateSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  try {
    const [model] = await db
      .select()
      .from(marketingScoringModelsTable)
      .where(and(eq(marketingScoringModelsTable.id, req.params.id as string), eq(marketingScoringModelsTable.tenantId, tenantId)));
    if (!model) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

    const rules = await db
      .select()
      .from(marketingScoringRulesTable)
      .where(
        and(
          eq(marketingScoringRulesTable.modelId, req.params.id as string),
          eq(marketingScoringRulesTable.tenantId, tenantId),
          eq(marketingScoringRulesTable.isActive, true),
        ),
      );

    const { leadAttributes } = parsed.data;
    let score = 0;
    const breakdown: { ruleId: string; ruleName: string; matched: boolean; points: number; ruleCategory: string | null }[] = [];

    for (const rule of rules) {
      const condition = rule.condition as ScoringCondition;
      const matched = evaluateCondition(condition, leadAttributes);
      const contribution = matched ? rule.points : 0;
      breakdown.push({
        ruleId: rule.id,
        ruleName: rule.name,
        matched,
        points: contribution,
        ruleCategory: rule.ruleCategory,
      });
      if (matched) score += rule.points;
    }

    // Score must be >= 0 (P1 requirement)
    score = Math.max(0, score);

    return res.json({ score, breakdown });
  } catch (err) {
    console.error("[marketing-service] POST /scoring-models/:id/simulate error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});
