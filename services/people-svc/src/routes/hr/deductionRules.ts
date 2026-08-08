import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { hrDeductionRulesTable } from "../../schema/hr/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const deductionRulesRouter = Router();

const createRuleSchema = z.object({
  name: z.string().min(1),
  type: z.enum(["tax", "pension", "health_insurance", "social_security", "custom"]),
  calculationMethod: z.enum(["percentage", "fixed_amount", "tiered_bracket"]),
  value: z.string().default("0"),
  bracketDefinition: z.array(z.object({ upTo: z.number(), rate: z.number() })).optional().nullable(),
  appliesTo: z.enum(["all", "full_time", "part_time", "contractor", "intern", "freelance"]).default("all"),
  isActive: z.boolean().default(true),
  effectiveFrom: z.string().datetime(),
  effectiveTo: z.string().datetime().optional().nullable(),
});

const updateRuleSchema = createRuleSchema.partial().omit({ effectiveFrom: true }).extend({ effectiveFrom: z.string().datetime().optional() });

deductionRulesRouter.get("/deduction-rules", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const conditions = [eq(hrDeductionRulesTable.tenantId, tenantId)];
  if (req.query["isActive"] !== undefined) { conditions.push(eq(hrDeductionRulesTable.isActive, req.query["isActive"] === "true")); }
  const rows = await db.select().from(hrDeductionRulesTable).where(and(...conditions));
  return res.json(rows);
});

deductionRulesRouter.post("/deduction-rules", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createRuleSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { effectiveFrom, effectiveTo, bracketDefinition, ...rest } = parsed.data;
  const [rule] = await db.insert(hrDeductionRulesTable).values({ tenantId, ...rest, bracketDefinition: bracketDefinition ?? null, effectiveFrom: new Date(effectiveFrom), effectiveTo: effectiveTo ? new Date(effectiveTo) : null }).returning();
  return res.status(201).json(rule);
});

deductionRulesRouter.patch("/deduction-rules/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrDeductionRulesTable).where(and(eq(hrDeductionRulesTable.id, req.params.id as string), eq(hrDeductionRulesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  const parsed = updateRuleSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const { effectiveFrom, effectiveTo, bracketDefinition, ...rest } = parsed.data;
  const updates: Partial<typeof hrDeductionRulesTable.$inferInsert> = { ...rest };
  if (effectiveFrom !== undefined) updates.effectiveFrom = new Date(effectiveFrom);
  if (effectiveTo !== undefined) updates.effectiveTo = effectiveTo ? new Date(effectiveTo) : null;
  if (bracketDefinition !== undefined) updates.bracketDefinition = bracketDefinition ?? null;
  const [updated] = await db.update(hrDeductionRulesTable).set(updates).where(eq(hrDeductionRulesTable.id, existing.id)).returning();
  return res.json(updated);
});

deductionRulesRouter.delete("/deduction-rules/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrDeductionRulesTable).where(and(eq(hrDeductionRulesTable.id, req.params.id as string), eq(hrDeductionRulesTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  await db.delete(hrDeductionRulesTable).where(eq(hrDeductionRulesTable.id, existing.id));
  return res.status(200).json({ success: true });
});
