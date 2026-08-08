import { Router, type Request, type Response } from "express";
import { eq, and, desc, sql } from "drizzle-orm";
import { db } from "../../db.js";
import { cpqRulesTable, quotationsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const pid = (req: Request, key = "id") => String(req.params[key]);

/* ── GET /cpq-rules/analytics ── MUST be before /:id to avoid route conflict */
router.get("/analytics", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }

    const rules = await db.query.cpqRulesTable.findMany({
      where: eq(cpqRulesTable.tenantId, tenantId),
      orderBy: [desc(cpqRulesTable.triggerCount)],
    });

    // mostTriggered — top 10 rules by trigger count
    const mostTriggered = rules
      .slice(0, 10)
      .map(r => ({ id: r.id, name: r.name ?? r.ruleType, ruleType: r.ruleType, triggerCount: r.triggerCount }));

    // violationRate — % of quotes that had at least one violation
    // A violation is a rule of type "required_option" or "incompatible_option" that fired
    const violationRuleTypes = ["required_option", "incompatible_option", "exclusion"];
    const violationRules = rules.filter(r => violationRuleTypes.includes(r.ruleType));
    const totalViolationTriggers = violationRules.reduce((s, r) => s + (r.triggerCount ?? 0), 0);

    const totalQuotes = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(quotationsTable)
      .where(eq(quotationsTable.tenantId, tenantId));
    const quoteCount = totalQuotes[0]?.count ?? 0;
    const violationRate = quoteCount > 0
      ? Math.round((Math.min(totalViolationTriggers, quoteCount) / quoteCount) * 10000) / 100
      : 0;

    // avgPriceImpact — average absolute price adjustment across pricing rules
    const pricingRules = rules.filter(r => r.ruleType === "conditional_pricing" || r.ruleType === "pricing");
    const avgPriceImpact = pricingRules.length > 0
      ? Math.round(
          (pricingRules.reduce((s, r) => s + Math.abs(parseFloat(r.priceAdjustment ?? "0")), 0) / pricingRules.length) * 100
        ) / 100
      : 0;

    res.json({ mostTriggered, violationRate, avgPriceImpact });
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service] cpq-rules/analytics", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── POST /cpq-rules/simulate ── MUST be before /:id */
router.post("/simulate", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }

    const { lineItems, productConfig } = req.body as {
      lineItems?: Array<{ productId?: string; quantity?: number; unitPrice?: number; options?: Record<string, unknown> }>;
      productConfig?: Record<string, unknown>;
    };

    if (!lineItems || !Array.isArray(lineItems)) {
      errorResponse(res, 400, "VALIDATION_ERROR", "lineItems array is required"); return;
    }

    // Load all active CPQ rules for this tenant
    const rules = await db.query.cpqRulesTable.findMany({
      where: and(eq(cpqRulesTable.tenantId, tenantId), eq(cpqRulesTable.isActive, true)),
    });

    const violations: Array<{ ruleId: string; ruleType: string; message: string; severity: "error" | "warning" }> = [];
    const recommendations: Array<{ ruleId: string; message: string; targetOptionId: string | null }> = [];
    let adjustedPrice = lineItems.reduce((s, item) => s + (item.quantity ?? 1) * (item.unitPrice ?? 0), 0);

    const selectedProductIds = new Set(lineItems.map(i => i.productId).filter(Boolean));
    const config = productConfig ?? {};

    for (const rule of rules) {
      const fired = evaluateCondition(rule.condition as Record<string, unknown> | null, lineItems, config, selectedProductIds);
      if (!fired) continue;

      // Increment trigger count (fire-and-forget, don't await to keep response fast)
      db.update(cpqRulesTable)
        .set({ triggerCount: sql`${cpqRulesTable.triggerCount} + 1` })
        .where(eq(cpqRulesTable.id, rule.id))
        .catch(() => { /* ignore */ });

      switch (rule.ruleType) {
        case "required_option":
        case "inclusion": {
          // Check if the required target is present
          const targetPresent = rule.targetOptionId ? selectedProductIds.has(rule.targetOptionId) : false;
          if (!targetPresent) {
            violations.push({
              ruleId: rule.id,
              ruleType: rule.ruleType,
              message: rule.errorMessage ?? `Required option "${rule.targetOptionId}" is missing`,
              severity: "error",
            });
          }
          break;
        }
        case "incompatible_option":
        case "exclusion": {
          // Check if the incompatible target is present (it shouldn't be)
          const targetPresent = rule.targetOptionId ? selectedProductIds.has(rule.targetOptionId) : false;
          if (targetPresent) {
            violations.push({
              ruleId: rule.id,
              ruleType: rule.ruleType,
              message: rule.errorMessage ?? `Option "${rule.targetOptionId}" is incompatible with the current selection`,
              severity: "error",
            });
          }
          break;
        }
        case "recommendation": {
          recommendations.push({
            ruleId: rule.id,
            message: rule.errorMessage ?? `Consider adding "${rule.targetOptionId}"`,
            targetOptionId: rule.targetOptionId ?? null,
          });
          break;
        }
        case "conditional_pricing":
        case "pricing": {
          if (rule.priceAdjustment) {
            const adj = parseFloat(rule.priceAdjustment);
            if (rule.priceAdjustmentType === "percentage") {
              adjustedPrice = adjustedPrice * (1 + adj / 100);
            } else {
              adjustedPrice = adjustedPrice + adj;
            }
          }
          break;
        }
      }
    }

    res.json({
      violations,
      recommendations,
      adjustedPrice: Math.round(adjustedPrice * 100) / 100,
    });
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service] cpq-rules/simulate", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── GET /cpq-rules/:id ── */
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }

    const rule = await db.query.cpqRulesTable.findFirst({
      where: and(eq(cpqRulesTable.id, pid(req)), eq(cpqRulesTable.tenantId, tenantId)),
    });
    if (!rule) { errorResponse(res, 404, "NOT_FOUND", "CPQ rule not found"); return; }
    res.json(rule);
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service] cpq-rules/:id GET", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── PATCH /cpq-rules/:id ── */
router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }

    const allowed = ["name", "ruleType", "sourceOptionId", "targetOptionId", "condition", "priceAdjustment", "priceAdjustmentType", "errorMessage", "isActive"];
    const updates: Record<string, unknown> = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }
    if (Object.keys(updates).length === 0) {
      errorResponse(res, 400, "BAD_REQUEST", "No updatable fields provided"); return;
    }
    updates["updatedAt"] = new Date();

    const [updated] = await db
      .update(cpqRulesTable)
      .set(updates)
      .where(and(eq(cpqRulesTable.id, pid(req)), eq(cpqRulesTable.tenantId, tenantId)))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "CPQ rule not found"); return; }
    res.json(updated);
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service] cpq-rules/:id PATCH", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── DELETE /cpq-rules/:id ── */
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }

    // Soft delete — set isActive = false
    const [deleted] = await db
      .update(cpqRulesTable)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(cpqRulesTable.id, pid(req)), eq(cpqRulesTable.tenantId, tenantId)))
      .returning();
    if (!deleted) { errorResponse(res, 404, "NOT_FOUND", "CPQ rule not found"); return; }
    res.status(204).send();
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service] cpq-rules/:id DELETE", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── helpers ── */
function evaluateCondition(
  condition: Record<string, unknown> | null,
  lineItems: Array<{ productId?: string; quantity?: number; unitPrice?: number; options?: Record<string, unknown> }>,
  productConfig: Record<string, unknown>,
  selectedProductIds: Set<string | undefined>,
): boolean {
  // If no condition, the rule always fires when its sourceOptionId is present
  if (!condition) return true;

  const { field, operator, value } = condition as { field?: string; operator?: string; value?: unknown };
  if (!field || !operator) return true;

  // Resolve the field value from lineItems or productConfig
  let fieldValue: unknown;
  if (field.startsWith("config.")) {
    fieldValue = productConfig[field.slice(7)];
  } else if (field === "totalQuantity") {
    fieldValue = lineItems.reduce((s, i) => s + (i.quantity ?? 1), 0);
  } else if (field === "totalPrice") {
    fieldValue = lineItems.reduce((s, i) => s + (i.quantity ?? 1) * (i.unitPrice ?? 0), 0);
  } else if (field === "productCount") {
    fieldValue = selectedProductIds.size;
  } else {
    fieldValue = productConfig[field];
  }

  switch (operator) {
    case "eq": return fieldValue === value;
    case "neq": return fieldValue !== value;
    case "gt": return Number(fieldValue) > Number(value);
    case "gte": return Number(fieldValue) >= Number(value);
    case "lt": return Number(fieldValue) < Number(value);
    case "lte": return Number(fieldValue) <= Number(value);
    case "contains": return String(fieldValue).includes(String(value));
    case "in": return Array.isArray(value) && (value as unknown[]).includes(fieldValue);
    default: return true;
  }
}

export default router;
