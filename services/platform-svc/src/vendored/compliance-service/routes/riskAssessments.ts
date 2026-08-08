import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import { complianceRiskAssessmentsTable, complianceAuditLogTable } from "../schema/index.js";

export const riskAssessmentsRouter = Router();

const riskScoreRange = z.number().int().min(1).max(5);

const createRiskSchema = z.object({
  title: z.string().min(1),
  category: z.enum(["operational", "financial", "legal", "reputational", "technical"]),
  riskLevel: z.enum(["low", "medium", "high", "critical"]).optional(),
  description: z.string().optional(),
  likelihood: riskScoreRange,
  impact: riskScoreRange,
  mitigationPlan: z.string().optional(),
  ownerId: z.string().uuid().optional(),
});

const updateRiskSchema = z.object({
  title: z.string().min(1).optional(),
  category: z.enum(["operational", "financial", "legal", "reputational", "technical"]).optional(),
  riskLevel: z.enum(["low", "medium", "high", "critical"]).optional(),
  description: z.string().optional(),
  likelihood: riskScoreRange.optional(),
  impact: riskScoreRange.optional(),
  mitigationPlan: z.string().optional(),
  ownerId: z.string().uuid().optional(),
  status: z.enum(["open", "mitigated", "accepted", "closed"]).optional(),
});

function extractRangeError(error: z.ZodError): boolean {
  return error.issues.some(
    (i) =>
      (i.path[0] === "likelihood" || i.path[0] === "impact") &&
      (i.code === "too_small" || i.code === "too_big"),
  );
}

// GET /risk-assessments
riskAssessmentsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const records = await db
    .select()
    .from(complianceRiskAssessmentsTable)
    .where(eq(complianceRiskAssessmentsTable.tenantId, tenantId));

  return res.json(records);
});

// POST /risk-assessments
riskAssessmentsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = createRiskSchema.safeParse(req.body);
  if (!parsed.success) {
    if (extractRangeError(parsed.error)) {
      return res.status(422).json({
        error: "INVALID_RISK_SCORE",
        message: "likelihood and impact must be integers between 1 and 5",
      });
    }
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const riskScore = parsed.data.likelihood * parsed.data.impact;

  const [record] = await db
    .insert(complianceRiskAssessmentsTable)
    .values({
      tenantId,
      title: parsed.data.title,
      category: parsed.data.category,
      riskLevel: parsed.data.riskLevel,
      description: parsed.data.description,
      likelihood: parsed.data.likelihood,
      impact: parsed.data.impact,
      riskScore,
      mitigationPlan: parsed.data.mitigationPlan,
      ownerId: parsed.data.ownerId,
      status: "open",
    })
    .returning();

  const actorId = (req.headers["x-user-id"] as string) || "unknown";
  await db.insert(complianceAuditLogTable).values({
    tenantId,
    actionType: "risk_assessment_created",
    actorId,
    targetResourceId: record!.id,
    targetResourceType: "risk_assessment",
    outcome: "success",
    metadata: { title: record!.title, riskLevel: record!.riskLevel },
  });

  return res.status(201).json(record);
});

// GET /risk-assessments/:id
riskAssessmentsRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [record] = await db
    .select()
    .from(complianceRiskAssessmentsTable)
    .where(
      and(
        eq(complianceRiskAssessmentsTable.id, req.params.id!),
        eq(complianceRiskAssessmentsTable.tenantId, tenantId),
      ),
    );

  if (!record) return res.status(404).json({ error: "Risk assessment not found" });
  return res.json(record);
});

// PATCH /risk-assessments/:id
riskAssessmentsRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = updateRiskSchema.safeParse(req.body);
  if (!parsed.success) {
    if (extractRangeError(parsed.error)) {
      return res.status(422).json({
        error: "INVALID_RISK_SCORE",
        message: "likelihood and impact must be integers between 1 and 5",
      });
    }
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const [existing] = await db
    .select()
    .from(complianceRiskAssessmentsTable)
    .where(
      and(
        eq(complianceRiskAssessmentsTable.id, req.params.id!),
        eq(complianceRiskAssessmentsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return res.status(404).json({ error: "Risk assessment not found" });

  const newLikelihood = parsed.data.likelihood ?? existing.likelihood;
  const newImpact = parsed.data.impact ?? existing.impact;

  if (newLikelihood < 1 || newLikelihood > 5 || newImpact < 1 || newImpact > 5) {
    return res.status(422).json({
      error: "INVALID_RISK_SCORE",
      message: "likelihood and impact must be integers between 1 and 5",
    });
  }

  const actorId = (req.headers["x-user-id"] as string) || "unknown";

  const [updated] = await db
    .update(complianceRiskAssessmentsTable)
    .set({
      ...parsed.data,
      riskScore: newLikelihood * newImpact,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(complianceRiskAssessmentsTable.id, req.params.id!),
        eq(complianceRiskAssessmentsTable.tenantId, tenantId),
      ),
    )
    .returning();

  await db.insert(complianceAuditLogTable).values({
    tenantId,
    actionType: "risk_assessment_updated",
    actorId,
    targetResourceId: updated!.id,
    targetResourceType: "risk_assessment",
    outcome: "success",
    metadata: { changes: parsed.data },
  });

  return res.json(updated);
});

// DELETE /risk-assessments/:id
riskAssessmentsRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [existing] = await db
    .select()
    .from(complianceRiskAssessmentsTable)
    .where(
      and(
        eq(complianceRiskAssessmentsTable.id, req.params.id!),
        eq(complianceRiskAssessmentsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return res.status(404).json({ error: "Risk assessment not found" });

  const actorId = (req.headers["x-user-id"] as string) || "unknown";

  await db.delete(complianceRiskAssessmentsTable).where(
    and(
      eq(complianceRiskAssessmentsTable.id, req.params.id!),
      eq(complianceRiskAssessmentsTable.tenantId, tenantId),
    ),
  );

  await db.insert(complianceAuditLogTable).values({
    tenantId,
    actionType: "risk_assessment_deleted",
    actorId,
    targetResourceId: existing.id,
    targetResourceType: "risk_assessment",
    outcome: "success",
  });

  return res.status(204).send();
});

// PUT /risk-assessments/:id — full update; writes previous state to audit log first
riskAssessmentsRouter.put("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = updateRiskSchema.safeParse(req.body);
  if (!parsed.success) {
    if (extractRangeError(parsed.error)) {
      return res.status(422).json({
        error: "INVALID_RISK_SCORE",
        message: "likelihood and impact must be integers between 1 and 5",
      });
    }
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  // Fetch existing record to snapshot previous state
  const [existing] = await db
    .select()
    .from(complianceRiskAssessmentsTable)
    .where(
      and(
        eq(complianceRiskAssessmentsTable.id, req.params.id!),
        eq(complianceRiskAssessmentsTable.tenantId, tenantId),
      ),
    );

  if (!existing) return res.status(404).json({ error: "Risk assessment not found" });

  const newLikelihood = parsed.data.likelihood ?? existing.likelihood;
  const newImpact = parsed.data.impact ?? existing.impact;

  if (newLikelihood < 1 || newLikelihood > 5 || newImpact < 1 || newImpact > 5) {
    return res.status(422).json({
      error: "INVALID_RISK_SCORE",
      message: "likelihood and impact must be integers between 1 and 5",
    });
  }

  const actorId = (req.headers["x-user-id"] as string) || "unknown";

  // Write previous state snapshot to audit log BEFORE persisting the update
  await db.insert(complianceAuditLogTable).values({
    tenantId,
    actionType: "risk_assessment_updated",
    actorId,
    targetResourceId: existing.id,
    targetResourceType: "risk_assessment",
    outcome: "success",
    metadata: {
      previousState: {
        title: existing.title,
        category: existing.category,
        riskLevel: existing.riskLevel,
        description: existing.description,
        likelihood: existing.likelihood,
        impact: existing.impact,
        riskScore: existing.riskScore,
        mitigationPlan: existing.mitigationPlan,
        status: existing.status,
      },
    },
  });

  const [updated] = await db
    .update(complianceRiskAssessmentsTable)
    .set({
      ...parsed.data,
      riskScore: newLikelihood * newImpact,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(complianceRiskAssessmentsTable.id, req.params.id!),
        eq(complianceRiskAssessmentsTable.tenantId, tenantId),
      ),
    )
    .returning();

  return res.json(updated);
});
