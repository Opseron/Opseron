import { Router } from "express";
import { z } from "zod";
import { eq, desc } from "drizzle-orm";
import crypto from "crypto";
import pino from "pino";
import { db } from "../../db.js";
import { crmNpsSurveysTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const logger = pino({ base: { service: "crm-service" } });

export const npsSurveysRouter = Router();

const sendSurveySchema = z.object({
  accountId: z.string().uuid(),
  contactId: z.string().uuid().optional(),
  triggerEvent: z.string().optional(),
});

const respondSurveySchema = z.object({
  token: z.string().min(1),
  score: z.number().int().min(0).max(10),
  comment: z.string().optional(),
});

function computeCategory(score: number): "promoter" | "passive" | "detractor" {
  if (score >= 9) return "promoter";
  if (score >= 7) return "passive";
  return "detractor";
}

async function sendNpsSurvey(req: import("express").Request, res: import("express").Response) {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = sendSurveySchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { accountId, contactId, triggerEvent } = parsed.data;
  const surveyToken = crypto.randomBytes(16).toString("hex");

  const [survey] = await db
    .insert(crmNpsSurveysTable)
    .values({
      tenantId,
      accountId,
      contactId,
      triggerEvent,
      surveyToken,
      sentAt: new Date(),
    })
    .returning();

  const notificationUrl = process.env["NOTIFICATION_SERVICE_URL"];
  if (notificationUrl && survey) {
    fetch(`${notificationUrl}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "nps_survey",
        userId: contactId,
        payload: {
          surveyId: survey.id,
          surveyToken,
          accountId,
          contactId,
          triggerEvent,
        },
      }),
    }).catch((err) => {
      logger.warn({ err }, "Failed to emit nps_survey notification");
    });
  }

  return res.status(201).json(survey);
}

// POST /nps-surveys/send — authenticated (canonical)
npsSurveysRouter.post("/send", sendNpsSurvey);

// POST /nps-surveys — alias for BFF / clients that POST to collection root
npsSurveysRouter.post("/", sendNpsSurvey);

// POST /nps-surveys/:id/respond — PUBLIC (no auth)
npsSurveysRouter.post("/:id/respond", async (req, res) => {
  const parsed = respondSurveySchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  const { token, score, comment } = parsed.data;

  const [survey] = await db
    .select()
    .from(crmNpsSurveysTable)
    .where(eq(crmNpsSurveysTable.id, req.params.id as string));

  if (!survey) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
  if (survey.surveyToken !== token) return errorResponse(res, 403, "FORBIDDEN", "INVALID_TOKEN");
  if (survey.respondedAt) return errorResponse(res, 409, "CONFLICT", "ALREADY_RESPONDED");

  const category = computeCategory(score);

  const [updated] = await db
    .update(crmNpsSurveysTable)
    .set({ score, comment, category, respondedAt: new Date() })
    .where(eq(crmNpsSurveysTable.id, survey.id))
    .returning();

  return res.json(updated);
});

// GET /nps-surveys — list surveys for tenant (newest first)
npsSurveysRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const surveys = await db
    .select()
    .from(crmNpsSurveysTable)
    .where(eq(crmNpsSurveysTable.tenantId, tenantId))
    .orderBy(desc(crmNpsSurveysTable.sentAt))
    .limit(200);

  return res.json(surveys);
});

// GET /nps-surveys/summary — authenticated
npsSurveysRouter.get("/summary", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const allSurveys = await db
    .select()
    .from(crmNpsSurveysTable)
    .where(eq(crmNpsSurveysTable.tenantId, tenantId));

  const responded = allSurveys.filter((s) => s.respondedAt !== null);
  const promoters = responded.filter((s) => s.category === "promoter").length;
  const passives = responded.filter((s) => s.category === "passive").length;
  const detractors = responded.filter((s) => s.category === "detractor").length;
  const totalSent = allSurveys.length;
  const totalResponded = responded.length;

  const npsScore =
    totalResponded > 0
      ? Math.round(((promoters - detractors) / totalResponded) * 100 * 10) / 10
      : 0;

  const responseRate =
    totalSent > 0 ? Math.round((totalResponded / totalSent) * 100 * 10) / 10 : 0;

  // Trend: last 6 months
  const now = new Date();
  const trend: { month: string; npsScore: number }[] = [];

  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const monthStart = new Date(d.getFullYear(), d.getMonth(), 1);
    const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    const monthLabel = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

    const monthResponded = responded.filter((s) => {
      const t = s.respondedAt ? new Date(s.respondedAt) : null;
      return t && t >= monthStart && t < monthEnd;
    });

    const mPromoters = monthResponded.filter((s) => s.category === "promoter").length;
    const mDetractors = monthResponded.filter((s) => s.category === "detractor").length;
    const mTotal = monthResponded.length;
    const monthNps =
      mTotal > 0 ? Math.round(((mPromoters - mDetractors) / mTotal) * 100 * 10) / 10 : 0;

    trend.push({ month: monthLabel, npsScore: monthNps });
  }

  return res.json({
    totalSent,
    totalResponded,
    promoters,
    passives,
    detractors,
    npsScore,
    responseRate,
    trend,
  });
});
