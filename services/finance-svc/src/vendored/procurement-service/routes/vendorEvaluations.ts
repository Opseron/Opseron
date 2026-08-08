import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, desc } from "drizzle-orm";
import { db } from "../db.js";
import { procurementVendorEvaluationsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const vendorEvaluationsRouter = Router({ mergeParams: true });

const evaluationSchema = z.object({
  periodYear: z.number().int().min(2000).max(2100),
  periodMonth: z.number().int().min(1).max(12),
  qualityScore: z.number().int().min(1).max(5),
  deliveryScore: z.number().int().min(1).max(5),
  pricingScore: z.number().int().min(1).max(5),
  communicationScore: z.number().int().min(1).max(5),
  notes: z.string().optional(),
});

// Weights for overall score computation
const WEIGHTS = { quality: 0.35, delivery: 0.30, pricing: 0.20, communication: 0.15 };

function computeOverall(q: number, d: number, p: number, c: number): number {
  return q * WEIGHTS.quality + d * WEIGHTS.delivery + p * WEIGHTS.pricing + c * WEIGHTS.communication;
}

// GET /vendors/:id/evaluations
vendorEvaluationsRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const rows = await db
    .select()
    .from(procurementVendorEvaluationsTable)
    .where(
      and(
        eq(procurementVendorEvaluationsTable.tenantId, tenantId),
        eq(procurementVendorEvaluationsTable.vendorId, req.params["id"] as string),
      ),
    )
    .orderBy(
      desc(procurementVendorEvaluationsTable.periodYear),
      desc(procurementVendorEvaluationsTable.periodMonth),
    );

  return res.json(rows);
});

// POST /vendors/:id/evaluations
vendorEvaluationsRouter.post("/", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = evaluationSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { qualityScore, deliveryScore, pricingScore, communicationScore, ...rest } = parsed.data;
  const overallScore = computeOverall(qualityScore, deliveryScore, pricingScore, communicationScore);

  const [row] = await db
    .insert(procurementVendorEvaluationsTable)
    .values({
      tenantId,
      vendorId: req.params["id"] as string,
      evaluatedById: userId ?? "00000000-0000-0000-0000-000000000000",
      qualityScore,
      deliveryScore,
      pricingScore,
      communicationScore,
      overallScore: String(overallScore.toFixed(2)),
      ...rest,
    })
    .onConflictDoUpdate({
      target: [
        procurementVendorEvaluationsTable.tenantId,
        procurementVendorEvaluationsTable.vendorId,
        procurementVendorEvaluationsTable.periodYear,
        procurementVendorEvaluationsTable.periodMonth,
      ],
      set: {
        qualityScore,
        deliveryScore,
        pricingScore,
        communicationScore,
        overallScore: String(overallScore.toFixed(2)),
        notes: rest.notes ?? null,
      },
    })
    .returning();

  return res.status(201).json(row);
});

// GET /vendors/:id/scorecard — 12-month performance trend
vendorEvaluationsRouter.get("/scorecard", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const rows = await db
    .select()
    .from(procurementVendorEvaluationsTable)
    .where(
      and(
        eq(procurementVendorEvaluationsTable.tenantId, tenantId),
        eq(procurementVendorEvaluationsTable.vendorId, req.params["id"] as string),
      ),
    )
    .orderBy(
      desc(procurementVendorEvaluationsTable.periodYear),
      desc(procurementVendorEvaluationsTable.periodMonth),
    )
    .limit(12);

  // Return in chronological order for charting
  const trend = rows.reverse().map((r) => ({
    period: `${r.periodYear}-${String(r.periodMonth).padStart(2, "0")}`,
    qualityScore: r.qualityScore,
    deliveryScore: r.deliveryScore,
    pricingScore: r.pricingScore,
    communicationScore: r.communicationScore,
    overallScore: parseFloat(r.overallScore),
  }));

  return res.json({ vendorId: req.params["id"], trend });
});
