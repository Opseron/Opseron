import { Router, Request, Response } from "express";
import { eq, and, asc } from "drizzle-orm";
import { db } from "../../db.js";
import { leadAssignmentRulesTable } from "../../schema/index.js";
import { z } from "zod";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { normalizeConditions } from "./assignmentEngine.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const pid = (req: Request) => String(req.params["id"]);

/* ── Condition schema ── */
// Accepts canonical spellings (eq/neq/gt/lt) and the human-friendly aliases the
// assignment-rules UI emits (equals/not_equals/greater_than/less_than). The
// aliases are normalized to canonical form at evaluation time (assignmentEngine
// normalizeConditions), so stored values in either spelling evaluate correctly.
const conditionSchema = z.object({
  field: z.string(),
  operator: z.enum(["eq", "neq", "contains", "gt", "lt", "in", "equals", "not_equals", "greater_than", "less_than"]),
  value: z.unknown(),
});

const createRuleSchema = z.object({
  name: z.string().min(1, "name is required"),
  conditions: z.array(conditionSchema).default([]),
  assignTo: z.string().uuid().nullable().optional(),
  method: z.enum(["round_robin", "specific"]),
  priority: z.number().int().optional().default(0),
  isActive: z.boolean().optional().default(true),
});

const updateRuleSchema = z.object({
  name: z.string().min(1).optional(),
  conditions: z.array(conditionSchema).optional(),
  assignTo: z.string().uuid().nullable().optional(),
  method: z.enum(["round_robin", "specific"]).optional(),
  priority: z.number().int().optional(),
  isActive: z.boolean().optional(),
});

/* ── Condition evaluation ── */
function evaluateCondition(condition: z.infer<typeof conditionSchema>, lead: Record<string, unknown>): boolean {
  const leadValue = lead[condition.field];
  const condValue = condition.value;

  switch (condition.operator) {
    case "eq":
      return String(leadValue ?? "").toLowerCase() === String(condValue ?? "").toLowerCase();
    case "neq":
      return String(leadValue ?? "").toLowerCase() !== String(condValue ?? "").toLowerCase();
    case "contains":
      return String(leadValue ?? "").toLowerCase().includes(String(condValue ?? "").toLowerCase());
    case "gt":
      return Number(leadValue) > Number(condValue);
    case "lt":
      return Number(leadValue) < Number(condValue);
    case "in":
      if (Array.isArray(condValue)) {
        return condValue.map(v => String(v).toLowerCase()).includes(String(leadValue ?? "").toLowerCase());
      }
      return false;
    default:
      return false;
  }
}

function ruleMatchesLead(conditions: unknown, lead: Record<string, unknown>): boolean {
  const normalized = normalizeConditions(conditions);
  if (normalized.length === 0) return true; // no conditions = matches all
  return normalized.every(c => evaluateCondition(c, lead));
}

/* ── GET /assignment-rules — list all rules ── */
router.get("/", async (req: Request, res: Response) => {
  try {
    if (!tid(req)) {
      res.json([]);
      return;
    }
    const rules = await db.query.leadAssignmentRulesTable.findMany({
      where: eq(leadAssignmentRulesTable.tenantId, tid(req)),
      orderBy: [asc(leadAssignmentRulesTable.priority), asc(leadAssignmentRulesTable.createdAt)],
    });
    res.json(rules);
  } catch (_e) {
    console.error("[lead-service] GET /assignment-rules error:", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── POST /assignment-rules — create rule ── */
router.post("/", async (req: Request, res: Response) => {
  try {
    const parsed = createRuleSchema.safeParse(req.body);
    if (!parsed.success) {
      errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten());
      return;
    }
    const { name, conditions, assignTo, method, priority, isActive } = parsed.data;
    const [rule] = await db
      .insert(leadAssignmentRulesTable)
      .values({
        tenantId: tid(req),
        name,
        conditions: conditions as unknown as Record<string, unknown>[],
        assignTo: assignTo ?? null,
        method,
        priority: priority ?? 0,
        isActive: isActive ?? true,
      })
      .returning();
    res.status(201).json(rule);
  } catch (_e) {
    console.error("[lead-service] POST /assignment-rules error:", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── POST /assignment-rules/evaluate — dry-run evaluation ── */
// Must be before /:id to avoid "evaluate" being treated as a UUID
router.post("/evaluate", async (req: Request, res: Response) => {
  try {
    const lead = req.body as Record<string, unknown>;
    if (!lead || typeof lead !== "object") {
      errorResponse(res, 400, "VALIDATION_ERROR", "Request body must be a lead attributes object");
      return;
    }

    // Fetch all active rules ordered by priority (lower = higher priority)
    const rules = await db.query.leadAssignmentRulesTable.findMany({
      where: and(
        eq(leadAssignmentRulesTable.tenantId, tid(req)),
        eq(leadAssignmentRulesTable.isActive, true),
      ),
      orderBy: [asc(leadAssignmentRulesTable.priority), asc(leadAssignmentRulesTable.createdAt)],
    });

    // Find the first matching rule
    for (const rule of rules) {
      if (ruleMatchesLead(rule.conditions, lead)) {
        res.json({
          matched: true,
          rule: {
            id: rule.id,
            name: rule.name,
            priority: rule.priority,
            method: rule.method,
            assignTo: rule.assignTo,
          },
          assignment: rule.method === "specific"
            ? { method: "specific", assignTo: rule.assignTo }
            : { method: "round_robin", assignTo: null },
        });
        return;
      }
    }

    res.json({ matched: false, rule: null, assignment: null });
  } catch (_e) {
    console.error("[lead-service] POST /assignment-rules/evaluate error:", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── PATCH /assignment-rules/:id — update rule ── */
router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const parsed = updateRuleSchema.safeParse(req.body);
    if (!parsed.success) {
      errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten());
      return;
    }

    const existing = await db.query.leadAssignmentRulesTable.findFirst({
      where: and(
        eq(leadAssignmentRulesTable.id, pid(req)),
        eq(leadAssignmentRulesTable.tenantId, tid(req)),
      ),
    });
    if (!existing) {
      errorResponse(res, 404, "NOT_FOUND", "Assignment rule not found");
      return;
    }

    const updates: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) updates["name"] = parsed.data.name;
    if (parsed.data.conditions !== undefined) updates["conditions"] = parsed.data.conditions;
    if (parsed.data.assignTo !== undefined) updates["assignTo"] = parsed.data.assignTo;
    if (parsed.data.method !== undefined) updates["method"] = parsed.data.method;
    if (parsed.data.priority !== undefined) updates["priority"] = parsed.data.priority;
    if (parsed.data.isActive !== undefined) updates["isActive"] = parsed.data.isActive;

    const [updated] = await db
      .update(leadAssignmentRulesTable)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .set(updates as any)
      .where(and(
        eq(leadAssignmentRulesTable.id, pid(req)),
        eq(leadAssignmentRulesTable.tenantId, tid(req)),
      ))
      .returning();

    res.json(updated);
  } catch (_e) {
    console.error("[lead-service] PATCH /assignment-rules/:id error:", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── DELETE /assignment-rules/:id — delete rule ── */
router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const existing = await db.query.leadAssignmentRulesTable.findFirst({
      where: and(
        eq(leadAssignmentRulesTable.id, pid(req)),
        eq(leadAssignmentRulesTable.tenantId, tid(req)),
      ),
    });
    if (!existing) {
      errorResponse(res, 404, "NOT_FOUND", "Assignment rule not found");
      return;
    }

    await db
      .delete(leadAssignmentRulesTable)
      .where(and(
        eq(leadAssignmentRulesTable.id, pid(req)),
        eq(leadAssignmentRulesTable.tenantId, tid(req)),
      ));

    res.status(204).send();
  } catch (_e) {
    console.error("[lead-service] DELETE /assignment-rules/:id error:", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
