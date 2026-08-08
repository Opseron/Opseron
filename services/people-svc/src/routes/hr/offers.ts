import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { hrOffersTable, hrApplicantsTable, hrJobPostingsTable } from "../../schema/hr/index.js";
import { hireApplicant } from "./hireWorkflow.js";
import { emitAuditEvent } from "../../../../shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const offersRouter = Router();

const OFFER_STATUSES = ["draft", "pending_approval", "approved", "sent", "accepted", "rejected", "withdrawn"] as const;
const TERMINAL_STATUSES = ["accepted", "rejected", "withdrawn"] as const;

const createOfferSchema = z.object({
  applicantId: z.string().uuid(),
  jobPostingId: z.string().uuid().optional().nullable(),
  offerDate: z.string().optional().nullable(),
  baseSalary: z.coerce.string().optional().nullable(),
  currency: z.string().default("USD"),
  status: z.enum(OFFER_STATUSES).optional(),
  requiredApprovalLevel: z.number().int().min(1).optional(),
  expiresAt: z.string().datetime().optional().nullable(),
  decision: z.string().optional().nullable(),
});

const updateOfferSchema = createOfferSchema.omit({ applicantId: true, status: true }).partial();

const TERMINAL_SET = new Set<string>(TERMINAL_STATUSES);

function offerBaseUrl(req: import("express").Request): string {
  return process.env["PUBLIC_API_URL"] ?? `${req.protocol}://${req.get("host")}`;
}

offersRouter.post("/offers", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const parsed = createOfferSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const [applicant] = await db.select({ id: hrApplicantsTable.id }).from(hrApplicantsTable)
    .where(and(eq(hrApplicantsTable.id, parsed.data.applicantId), eq(hrApplicantsTable.tenantId, tenantId)));
  if (!applicant) return errorResponse(res, 404, "NOT_FOUND", "Applicant not found");
  const [offer] = await db.insert(hrOffersTable).values({
    tenantId,
    applicantId: parsed.data.applicantId,
    jobPostingId: parsed.data.jobPostingId ?? null,
    offerDate: parsed.data.offerDate ?? null,
    baseSalary: parsed.data.baseSalary ?? null,
    currency: parsed.data.currency,
    status: parsed.data.status ?? "draft",
    requiredApprovalLevel: parsed.data.requiredApprovalLevel,
    expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null,
    decision: parsed.data.decision ?? null,
  }).returning();
  if (!offer) return errorResponse(res, 500, "INTERNAL_ERROR", "Failed to create offer");
  const offerLetterUrl = `${offerBaseUrl(req)}/hr/offers/${offer.id}/letter`;
  const [updated] = await db.update(hrOffersTable).set({ offerLetterUrl, updatedAt: new Date() }).where(eq(hrOffersTable.id, offer.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "CREATE", "offer", offer.id, "hr-service", "success", {
    applicantId: parsed.data.applicantId, jobPostingId: parsed.data.jobPostingId ?? null, baseSalary: parsed.data.baseSalary ?? null, status: updated!.status,
  });
  return res.status(201).json(updated);
});

offersRouter.get("/offers", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const { applicantId, status } = req.query as Record<string, string | undefined>;
  const conditions = [eq(hrOffersTable.tenantId, tenantId)] as Parameters<typeof and>;
  if (applicantId) conditions.push(eq(hrOffersTable.applicantId, applicantId));
  if (status) conditions.push(eq(hrOffersTable.status, status));
  const rows = await db.select().from(hrOffersTable).where(and(...conditions));
  return res.json(rows);
});

offersRouter.get("/offers/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [offer] = await db.select().from(hrOffersTable).where(and(eq(hrOffersTable.id, req.params.id as string), eq(hrOffersTable.tenantId, tenantId)));
  if (!offer) return errorResponse(res, 404, "NOT_FOUND", "Offer not found");
  return res.json(offer);
});

offersRouter.patch("/offers/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrOffersTable).where(and(eq(hrOffersTable.id, req.params.id as string), eq(hrOffersTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Offer not found");
  if (TERMINAL_SET.has(existing.status)) return errorResponse(res, 409, "CONFLICT", `Offer is ${existing.status} — cannot update`);
  const parsed = updateOfferSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.jobPostingId !== undefined) updates["jobPostingId"] = parsed.data.jobPostingId ?? null;
  if (parsed.data.offerDate !== undefined) updates["offerDate"] = parsed.data.offerDate ?? null;
  if (parsed.data.baseSalary !== undefined) updates["baseSalary"] = parsed.data.baseSalary ?? null;
  if (parsed.data.currency !== undefined) updates["currency"] = parsed.data.currency;
  if (parsed.data.requiredApprovalLevel !== undefined) updates["requiredApprovalLevel"] = parsed.data.requiredApprovalLevel;
  if (parsed.data.expiresAt !== undefined) updates["expiresAt"] = parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : null;
  if (parsed.data.decision !== undefined) updates["decision"] = parsed.data.decision ?? null;
  const [updated] = await db.update(hrOffersTable).set(updates).where(eq(hrOffersTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "UPDATE", "offer", existing.id, "hr-service", "success", {
    baseSalary: updates["baseSalary"] as string | null ?? null, currency: updates["currency"] as string | undefined,
  });
  return res.json(updated);
});

offersRouter.post("/offers/:id/submit", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrOffersTable).where(and(eq(hrOffersTable.id, req.params.id as string), eq(hrOffersTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Offer not found");
  if (existing.status !== "draft") return errorResponse(res, 409, "CONFLICT", `Cannot submit an offer in status '${existing.status}'`);
  const [updated] = await db.update(hrOffersTable).set({ status: "pending_approval", updatedAt: new Date() }).where(eq(hrOffersTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "SUBMIT", "offer", existing.id, "hr-service", "success", { status: "pending_approval" });
  return res.json(updated);
});

offersRouter.post("/offers/:id/approve", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const userId = req.headers["x-user-id"] as string ?? null;
  const [existing] = await db.select().from(hrOffersTable).where(and(eq(hrOffersTable.id, req.params.id as string), eq(hrOffersTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Offer not found");
  if (TERMINAL_SET.has(existing.status)) return errorResponse(res, 409, "CONFLICT", `Offer is ${existing.status} — cannot approve`);
  const nextLevel = (existing.approvalLevel ?? 0) + 1;
  const approved = nextLevel >= (existing.requiredApprovalLevel ?? 1);
  const [updated] = await db.update(hrOffersTable).set({
    approvalLevel: nextLevel,
    ...(approved ? { status: "approved", approvedById: userId, approvedAt: new Date() } : { status: "pending_approval" }),
    updatedAt: new Date(),
  }).where(eq(hrOffersTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, userId, "APPROVE", "offer", existing.id, "hr-service", "success", {
    approvalLevel: nextLevel, requiredApprovalLevel: existing.requiredApprovalLevel ?? 1, status: updated!.status,
  });
  return res.json(updated);
});

offersRouter.post("/offers/:id/send", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrOffersTable).where(and(eq(hrOffersTable.id, req.params.id as string), eq(hrOffersTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Offer not found");
  if (TERMINAL_SET.has(existing.status)) return errorResponse(res, 409, "CONFLICT", `Offer is ${existing.status} — cannot send`);
  const [updated] = await db.update(hrOffersTable).set({
    status: "sent",
    offerDate: existing.offerDate ?? new Date().toISOString().slice(0, 10),
    updatedAt: new Date(),
  }).where(eq(hrOffersTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "SEND", "offer", existing.id, "hr-service", "success", { status: "sent" });
  return res.json(updated);
});

offersRouter.post("/offers/:id/accept", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string ?? null;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrOffersTable).where(and(eq(hrOffersTable.id, req.params.id as string), eq(hrOffersTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Offer not found");
  if (existing.status === "accepted") return res.json(existing);
  if (existing.status === "rejected" || existing.status === "withdrawn") return errorResponse(res, 409, "CONFLICT", `Offer is ${existing.status} — cannot accept`);
  const outcome = await hireApplicant({
    tenantId,
    applicantId: existing.applicantId,
    jobPostingId: existing.jobPostingId,
    actorUserId: userId,
  });
  const [updated] = await db.update(hrOffersTable).set({
    status: "accepted",
    decision: "accepted",
    signedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(hrOffersTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, userId, "ACCEPT", "offer", existing.id, "hr-service", "success", {
    employeeId: outcome.employeeId, employeeNumber: outcome.employeeNumber, status: "accepted",
  });
  return res.json({ ...updated, hired: { employeeId: outcome.employeeId, employeeNumber: outcome.employeeNumber } });
});

offersRouter.post("/offers/:id/reject", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrOffersTable).where(and(eq(hrOffersTable.id, req.params.id as string), eq(hrOffersTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Offer not found");
  if (existing.status === "rejected") return res.json(existing);
  if (existing.status === "accepted" || existing.status === "withdrawn") return errorResponse(res, 409, "CONFLICT", `Offer is ${existing.status} — cannot reject`);
  const [updated] = await db.update(hrOffersTable).set({ status: "rejected", decision: "rejected", updatedAt: new Date() }).where(eq(hrOffersTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "REJECT", "offer", existing.id, "hr-service", "success", { status: "rejected" });
  return res.json(updated);
});

offersRouter.post("/offers/:id/withdraw", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [existing] = await db.select().from(hrOffersTable).where(and(eq(hrOffersTable.id, req.params.id as string), eq(hrOffersTable.tenantId, tenantId)));
  if (!existing) return errorResponse(res, 404, "NOT_FOUND", "Offer not found");
  if (existing.status === "withdrawn") return res.json(existing);
  if (existing.status === "accepted") return errorResponse(res, 409, "CONFLICT", "Offer already accepted — cannot withdraw");
  const [updated] = await db.update(hrOffersTable).set({ status: "withdrawn", decision: "withdrawn", updatedAt: new Date() }).where(eq(hrOffersTable.id, existing.id)).returning();
  void emitAuditEvent(tenantId, req.headers["x-user-id"] as string ?? null, "WITHDRAW", "offer", existing.id, "hr-service", "success", { status: "withdrawn" });
  return res.json(updated);
});

offersRouter.get("/offers/:id/letter", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");
  const [offer] = await db.select().from(hrOffersTable).where(and(eq(hrOffersTable.id, req.params.id as string), eq(hrOffersTable.tenantId, tenantId)));
  if (!offer) return errorResponse(res, 404, "NOT_FOUND", "Offer not found");
  const [applicant] = await db.select().from(hrApplicantsTable).where(and(eq(hrApplicantsTable.id, offer.applicantId), eq(hrApplicantsTable.tenantId, tenantId)));
  const [posting] = offer.jobPostingId
    ? await db.select().from(hrJobPostingsTable).where(and(eq(hrJobPostingsTable.id, offer.jobPostingId), eq(hrJobPostingsTable.tenantId, tenantId)))
    : [];
  const applicantName = applicant?.name ?? "Candidate";
  const jobTitle = posting?.title ?? "the position";
  const salary = offer.baseSalary ?? "—";
  const currency = offer.currency ?? "USD";
  const offerDate = offer.offerDate ? new Date(offer.offerDate).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
  res.type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Offer Letter</title>
<style>body{font-family:Georgia,serif;line-height:1.6;color:#1f2937;max-width:720px;margin:48px auto;padding:0 24px}h1{font-size:24px;border-bottom:2px solid #0ea5a4;padding-bottom:12px}p{font-size:16px}.meta{color:#6b7280;font-size:14px}</style></head>
<body>
<h1>Letter of Offer</h1>
<p class="meta">Date: ${offerDate}</p>
<p>Dear ${applicantName},</p>
<p>Following your interviews, we are pleased to offer you the position of <strong>${jobTitle}</strong>.</p>
<p>Your proposed base compensation is <strong>${currency} ${salary}</strong>, subject to the detailed terms of your employment contract and the company's policies.</p>
<p>We look forward to welcoming you to the team.</p>
<p>Best regards,<br>The Opseron HR Team</p>
</body></html>`);
});
