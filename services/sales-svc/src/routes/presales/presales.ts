import { Router, Request, Response } from "express";
import { eq, and, desc, gt, asc, or, isNull } from "drizzle-orm";
import { db, pool } from "../../db.js";
import {
  presalesRequestsTable, architectureProposalsTable, bomItemsTable,
  insertRequestSchema, insertProposalSchema, insertBomItemSchema, updateRequestSchema,
  presalesEngagementsTable, presalesAssessmentsTable, presalesEngagementBomItemsTable, presalesSolutionDesignsTable,
  insertEngagementSchema, insertAssessmentSchema, insertPresalesBomItemSchema, insertSolutionDesignSchema, updateEngagementSchema,
} from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { publishEngagementWon } from "../../kafka/opportunitiesProducer.js";
import { RecycleBinService } from "@Opseron/shared/lifecycle/RecycleBinService.js";
import { txClient } from "../../utils/txClient.js";

const router = Router();
const tid = (req: Request): string => String(req.headers["x-tenant-id"] ?? "");
const uid = (req: Request): string => String(req.headers["x-user-id"] ?? "");
const pid = (req: Request, key = "id"): string => String(req.params[key] ?? "");
const recycleBin = new RecycleBinService(pool);

/* ── Metrics ── */
router.get("/metrics/win-rate", async (req: Request, res: Response) => {
  try {
    const all = await db.query.presalesEngagementsTable.findMany({ where: eq(presalesEngagementsTable.tenantId, tid(req)) });
    const closed = all.filter(e => ["won", "lost"].includes(e.stage)).length;
    const won = all.filter(e => e.stage === "won").length;
    const rate = closed > 0 ? Math.round((won / closed) * 100) : 0;
    res.json({ rate, won, closed });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/metrics/stage-distribution", async (req: Request, res: Response) => {
  try {
    const all = await db.query.presalesEngagementsTable.findMany({ where: eq(presalesEngagementsTable.tenantId, tid(req)) });
    const dist: Record<string, number> = {};
    for (const e of all) { dist[e.stage] = (dist[e.stage] ?? 0) + 1; }
    res.json(Object.entries(dist).map(([stage, count]) => ({ stage, count })));
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Assessments (flat list) ── */
router.get("/assessments", async (req: Request, res: Response) => {
  try {
    const { cursor, limit = "50" } = req.query as Record<string, string | undefined>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
    const conditions = [eq(presalesAssessmentsTable.tenantId, tid(req))];
    if (cursor) conditions.push(gt(presalesAssessmentsTable.id, cursor));
    const items = await db
      .select()
      .from(presalesAssessmentsTable)
      .where(and(...conditions))
      .orderBy(asc(presalesAssessmentsTable.id))
      .limit(limitNum);
    const nextCursor = items.length === limitNum ? (items.at(-1)?.id ?? null) : null;
    res.json({ items, nextCursor });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Demos (upcoming engagements) ── */
router.get("/demos", async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const all = await db.query.presalesEngagementsTable.findMany({
      where: eq(presalesEngagementsTable.tenantId, tid(req)),
      orderBy: [desc(presalesEngagementsTable.createdAt)],
      limit,
    });
    res.json(all);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Requests ── */
router.get("/", async (req: Request, res: Response) => {
  try {
    const { status, priority } = req.query as Record<string, string>;
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(presalesRequestsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(presalesRequestsTable.branchId, branchIdStr), isNull(presalesRequestsTable.branchId)));
    const all = await db.select().from(presalesRequestsTable).where(and(...conditions)).orderBy(desc(presalesRequestsTable.createdAt));
    res.json(all.filter(r => (!status || r.status === status) && (!priority || r.priority === priority)));
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const parsed = insertRequestSchema.safeParse({ ...req.body, tenantId: tid(req), requestedById: uid(req), branchId: branchId ?? null });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [request] = await db.insert(presalesRequestsTable).values(parsed.data).returning();
    res.status(201).json(request);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Architecture proposals (tenant-wide list for dashboard widgets) — before /proposals/:id/* ── */
router.get("/proposals", async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "200"), 10), 500);
    const proposals = await db.query.architectureProposalsTable.findMany({
      where: eq(architectureProposalsTable.tenantId, tid(req)),
      orderBy: [desc(architectureProposalsTable.createdAt)],
      limit,
    });
    res.json(proposals);
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[presales-service] GET /proposals", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

router.put("/proposals/:proposalId/approve", async (req: Request, res: Response) => {
  try {
    const [updated] = await db.update(architectureProposalsTable)
      .set({ isApproved: true, approvedById: uid(req), approvedAt: new Date(), updatedAt: new Date() })
      .where(eq(architectureProposalsTable.id, pid(req, "proposalId")))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Proposal not found"); return; }
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Bill of Materials ── */
router.get("/proposals/:proposalId/bom", async (req: Request, res: Response) => {
  try {
    const items = await db.query.bomItemsTable.findMany({
      where: eq(bomItemsTable.proposalId, pid(req, "proposalId")),
    });
    res.json(items);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/proposals/:proposalId/bom", async (req: Request, res: Response) => {
  try {
    const parsed = insertBomItemSchema.safeParse({
      ...req.body,
      tenantId: tid(req),
      proposalId: pid(req, "proposalId"),
    });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [item] = await db.insert(bomItemsTable).values(parsed.data).returning();
    res.status(201).json(item);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/proposals/:proposalId/bom/:itemId", async (req: Request, res: Response) => {
  try {
    await db.delete(bomItemsTable).where(eq(bomItemsTable.id, pid(req, "itemId")));
    res.status(204).send();
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Direct BOM on request (via first proposal) ── */
router.get("/:id/bom", async (req: Request, res: Response) => {
  try {
    const proposals = await db.query.architectureProposalsTable.findMany({
      where: eq(architectureProposalsTable.requestId, pid(req)),
    });
    if (proposals.length === 0) { res.json([]); return; }
    const allItems = await Promise.all(
      proposals.map(p => db.query.bomItemsTable.findMany({ where: eq(bomItemsTable.proposalId, p.id) }))
    );
    res.json(allItems.flat());
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/bom", async (req: Request, res: Response) => {
  try {
    const proposals = await db.query.architectureProposalsTable.findMany({
      where: eq(architectureProposalsTable.requestId, pid(req)),
    });
    let proposalId: string;
    if (proposals.length > 0) {
      proposalId = proposals[0]!.id;
    } else {
      const [newProposal] = await db.insert(architectureProposalsTable)
        .values({ requestId: pid(req), tenantId: tid(req), createdById: uid(req), title: "BOM Proposal" })
        .returning();
      proposalId = newProposal!.id;
    }
    const parsed = insertBomItemSchema.safeParse({ ...req.body, tenantId: tid(req), proposalId });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [item] = await db.insert(bomItemsTable).values(parsed.data).returning();
    res.status(201).json(item);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/:id/bom/:itemId", async (req: Request, res: Response) => {
  try {
    const { quantity, unitCost } = req.body as Record<string, unknown>;
    const updates: Record<string, unknown> = {};
    if (quantity !== undefined) updates["quantity"] = quantity;
    if (unitCost !== undefined) updates["unitCost"] = unitCost;
    const [updated] = await db.update(bomItemsTable)
      .set(updates)
      .where(eq(bomItemsTable.id, pid(req, "itemId")))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "BOM item not found"); return; }
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/:id/bom/:itemId", async (req: Request, res: Response) => {
  try {
    await db.delete(bomItemsTable).where(eq(bomItemsTable.id, pid(req, "itemId")));
    res.status(204).send();
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Approval Workflow ── */
router.post("/:id/submit", async (req: Request, res: Response) => {
  try {
    const request = await db.query.presalesRequestsTable.findFirst({
      where: and(eq(presalesRequestsTable.id, pid(req)), eq(presalesRequestsTable.tenantId, tid(req))),
    });
    if (!request) { errorResponse(res, 404, "NOT_FOUND", "Request not found"); return; }
    const [updated] = await db.update(presalesRequestsTable)
      .set({ status: "under_review", updatedAt: new Date() })
      .where(eq(presalesRequestsTable.id, pid(req)))
      .returning();
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/approve", async (req: Request, res: Response) => {
  try {
    const request = await db.query.presalesRequestsTable.findFirst({
      where: and(eq(presalesRequestsTable.id, pid(req)), eq(presalesRequestsTable.tenantId, tid(req))),
    });
    if (!request) { errorResponse(res, 404, "NOT_FOUND", "Request not found"); return; }
    const [updated] = await db.update(presalesRequestsTable)
      .set({ status: "approved", updatedAt: new Date() })
      .where(eq(presalesRequestsTable.id, pid(req)))
      .returning();
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/reject", async (req: Request, res: Response) => {
  try {
    const { reason } = req.body as { reason?: string };
    const request = await db.query.presalesRequestsTable.findFirst({
      where: and(eq(presalesRequestsTable.id, pid(req)), eq(presalesRequestsTable.tenantId, tid(req))),
    });
    if (!request) { errorResponse(res, 404, "NOT_FOUND", "Request not found"); return; }
    const [updated] = await db.update(presalesRequestsTable)
      .set({ status: "rejected", updatedAt: new Date(), ...(reason ? { competitorInfo: `Rejected: ${reason}` } : {}) })
      .where(eq(presalesRequestsTable.id, pid(req)))
      .returning();
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Engagements ── */
router.get("/engagements", async (req: Request, res: Response) => {
  try {
    const { stage } = req.query as Record<string, string>;
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(presalesEngagementsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(presalesEngagementsTable.branchId, branchIdStr), isNull(presalesEngagementsTable.branchId)));
    const all = await db.select().from(presalesEngagementsTable).where(and(...conditions)).orderBy(desc(presalesEngagementsTable.createdAt));
    res.json(stage ? all.filter(e => e.stage === stage) : all);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Engagements Kanban — grouped by stage ── */
router.get("/engagements/kanban", async (req: Request, res: Response) => {
  try {
    const STAGES = ["discovery", "assessment", "proposal", "demo", "negotiation", "won", "lost"] as const;
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(presalesEngagementsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(presalesEngagementsTable.branchId, branchIdStr), isNull(presalesEngagementsTable.branchId)));
    const all = await db.select().from(presalesEngagementsTable).where(and(...conditions)).orderBy(desc(presalesEngagementsTable.createdAt));
    const grouped: Record<string, typeof all> = Object.fromEntries(STAGES.map(s => [s, []]));
    for (const e of all) {
      if (!grouped[e.stage]) grouped[e.stage] = [];
      grouped[e.stage]!.push(e);
    }
    res.json(grouped);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/engagements", async (req: Request, res: Response) => {
  try {
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const parsed = insertEngagementSchema.safeParse({
      ...req.body,
      tenantId: tid(req),
      ownerId: (req.body as Record<string, unknown>)["ownerId"] ?? uid(req),
      branchId: branchId ?? null,
    });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [engagement] = await db.insert(presalesEngagementsTable).values(parsed.data).returning();
    res.status(201).json(engagement);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/engagements/:id", async (req: Request, res: Response) => {
  try {
    const engagement = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!engagement) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    res.json(engagement);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/engagements/:id", async (req: Request, res: Response) => {
  try {
    const parsed = updateEngagementSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }

    // Fetch existing engagement to detect stage transition
    const existing = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }

    const updates: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
    const [updated] = await db.update(presalesEngagementsTable)
      .set(updates)
      .where(and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }

    // Task 33.1 & 33.3 — When stage transitions to `won`, update linked opportunity and emit Kafka event
    const isNowWon = parsed.data.stage === "won" && existing.stage !== "won";
    if (isNowWon && updated.opportunityId) {
      const leadServiceUrl = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";

      // Task 33.1 — PATCH lead-service /opportunities/:id with stage = closed_won
      void fetch(`${leadServiceUrl}/opportunities/${updated.opportunityId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-tenant-id": tid(req),
          "x-user-id": uid(req),
        },
        body: JSON.stringify({ stage: "closed_won", forecastCategory: "closed_won" }),
      }).catch((_err: unknown) => {
        if (process.env["NODE_ENV"] !== "production") console.error("[presales-service] lead-service PATCH /opportunities failed", _err);
      });

      // Task 33.2 — Publish presales.engagement_won to opportunities Kafka topic
      void publishEngagementWon({
        tenantId: tid(req),
        engagementId: updated.id,
        opportunityId: updated.opportunityId,
        accountName: updated.customerName ?? null,
      });
    }

    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/engagements/:id/approve", async (req: Request, res: Response) => {
  try {
    const engagement = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!engagement) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    const [updated] = await db.update(presalesEngagementsTable)
      .set({ stage: "won", updatedAt: new Date() })
      .where(and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))))
      .returning();
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Linked Opportunity (per engagement) ── */
router.get("/engagements/:id/linked-opportunity", async (req: Request, res: Response) => {
  try {
    const engagement = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!engagement) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    if (!engagement.opportunityId) { errorResponse(res, 404, "NOT_FOUND", "No linked opportunity"); return; }
    const leadServiceUrl = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";
    try {
      const response = await fetch(`${leadServiceUrl}/opportunities/${engagement.opportunityId}`, {
        headers: { "x-tenant-id": tid(req), "x-user-id": uid(req) },
      });
      if (!response.ok) { res.status(response.status).json({ error: "Opportunity not found" }); return; }
      const opportunity = await response.json();
      res.json(opportunity);
    } catch (_fetchErr) {
      if (process.env["NODE_ENV"] !== "production") console.error("[presales-service] linked-opportunity fetch failed", _fetchErr);
      res.status(502).json({ error: "Failed to fetch opportunity" });
    }
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Linked Quotes (per engagement) ── */
router.get("/engagements/:id/linked-quotes", async (req: Request, res: Response) => {
  try {
    const engagement = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!engagement) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    const quotationServiceUrl = process.env["QUOTATION_SERVICE_URL"] ?? "http://localhost:3003";
    try {
      const response = await fetch(`${quotationServiceUrl}/?opportunityId=${pid(req)}`, {
        headers: { "x-tenant-id": tid(req), "x-user-id": uid(req) },
      });
      const quotes = await response.json();
      res.json(Array.isArray(quotes) ? quotes : []);
    } catch (_fetchErr) {
      if (process.env["NODE_ENV"] !== "production") console.error("[presales-service] linked-quotes fetch failed", _fetchErr);
      res.json([]);
    }
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Assessment (per engagement) ── */
router.get("/engagements/:id/assessment", async (req: Request, res: Response) => {
  try {
    const engagement = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!engagement) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    const assessment = await db.query.presalesAssessmentsTable.findFirst({
      where: eq(presalesAssessmentsTable.engagementId, pid(req)),
    });
    if (!assessment) { errorResponse(res, 404, "NOT_FOUND", "Assessment not found"); return; }
    res.json(assessment);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/engagements/:id/assessment", async (req: Request, res: Response) => {
  try {
    const engagement = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!engagement) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    const existing = await db.query.presalesAssessmentsTable.findFirst({
      where: eq(presalesAssessmentsTable.engagementId, pid(req)),
    });
    const body = req.body as Record<string, unknown>;
    const parsed = insertAssessmentSchema.safeParse({
      ...body,
      tenantId: tid(req),
      engagementId: pid(req),
      createdById: body["createdById"] ?? uid(req),
    });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    if (existing) {
      const [updated] = await db.update(presalesAssessmentsTable)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(presalesAssessmentsTable.id, existing.id))
        .returning();
      res.json(updated);
    } else {
      const [created] = await db.insert(presalesAssessmentsTable).values(parsed.data).returning();
      res.status(201).json(created);
    }
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Solution Design (per engagement) ── */
router.get("/engagements/:id/solution-design", async (req: Request, res: Response) => {
  try {
    const engagement = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!engagement) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    const design = await db.query.presalesSolutionDesignsTable.findFirst({
      where: and(eq(presalesSolutionDesignsTable.engagementId, pid(req)), eq(presalesSolutionDesignsTable.tenantId, tid(req))),
    });
    if (!design) { errorResponse(res, 404, "NOT_FOUND", "Solution design not found"); return; }
    res.json({
      ...design,
      linkedArticles: JSON.parse(design.linkedArticles || "[]"),
      diagrams: JSON.parse(design.diagramRefs || "[]"),
    });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/engagements/:id/solution-design", async (req: Request, res: Response) => {
  try {
    const engagement = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!engagement) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    const body = req.body as Record<string, unknown>;
    const parsed = insertSolutionDesignSchema.safeParse({
      tenantId: tid(req),
      engagementId: pid(req),
      createdById: body["createdById"] ?? uid(req),
      solutionOverview: body["solutionOverview"] ?? "",
      architectureNotes: body["architectureNotes"] ?? "",
      implementationPlan: body["implementationPlan"] ?? "",
      linkedArticles: JSON.stringify(body["linkedArticles"] ?? []),
      diagramRefs: JSON.stringify(body["diagrams"] ?? []),
    });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const existing = await db.query.presalesSolutionDesignsTable.findFirst({
      where: and(eq(presalesSolutionDesignsTable.engagementId, pid(req)), eq(presalesSolutionDesignsTable.tenantId, tid(req))),
    });
    const [saved] = existing
      ? await db.update(presalesSolutionDesignsTable).set({ ...parsed.data, updatedAt: new Date() }).where(eq(presalesSolutionDesignsTable.id, existing.id)).returning()
      : await db.insert(presalesSolutionDesignsTable).values(parsed.data).returning();
    if (!saved) { errorResponse(res, 500, "INTERNAL_ERROR", "Failed to save solution design"); return; }
    res.status(existing ? 200 : 201).json({
      ...saved,
      linkedArticles: JSON.parse(saved?.linkedArticles || "[]"),
      diagrams: JSON.parse(saved?.diagramRefs || "[]"),
    });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Solution components / effort / proposal intelligence ── */
router.get("/engagements/:id/solution-components", async (req: Request, res: Response) => {
  try {
    const designs = await pool.query<{ id: string }>(`SELECT id FROM presales_solution_designs WHERE tenant_id=$1 AND engagement_id=$2`, [tid(req), pid(req)]);
    const designIds = designs.rows.map((r) => r.id);
    if (designIds.length === 0) { res.json([]); return; }
    const result = await pool.query(`SELECT * FROM presales_solution_components WHERE tenant_id=$1 AND design_id = ANY($2::uuid[]) ORDER BY position ASC, created_at ASC`, [tid(req), designIds]);
    res.json(result.rows);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/engagements/:id/solution-components", async (req: Request, res: Response) => {
  try {
    const design = await db.query.presalesSolutionDesignsTable.findFirst({ where: and(eq(presalesSolutionDesignsTable.engagementId, pid(req)), eq(presalesSolutionDesignsTable.tenantId, tid(req))) });
    if (!design) { errorResponse(res, 404, "NOT_FOUND", "Solution design not found"); return; }
    const { name, category, description, vendor, skuId, qty = 1, notes, position = 0 } = req.body as Record<string, unknown>;
    if (!name) { errorResponse(res, 400, "VALIDATION_ERROR", "name is required"); return; }
    const result = await pool.query(`INSERT INTO presales_solution_components (tenant_id, design_id, name, category, description, vendor, sku_id, qty, notes, position) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`, [tid(req), design.id, name, category ?? null, description ?? null, vendor ?? null, skuId ?? null, qty, notes ?? null, position]);
    res.status(201).json(result.rows[0]);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/engagements/:id/effort-estimates", async (req: Request, res: Response) => {
  try {
    const result = await pool.query(`SELECT * FROM presales_effort_estimates WHERE tenant_id=$1 AND engagement_id=$2 ORDER BY phase ASC, role ASC`, [tid(req), pid(req)]);
    res.json(result.rows);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/engagements/:id/effort-estimates", async (req: Request, res: Response) => {
  try {
    const { role, phase, hours, rate, currency = "USD", notes } = req.body as Record<string, unknown>;
    if (!role || !phase || hours === undefined) { errorResponse(res, 400, "VALIDATION_ERROR", "role, phase, and hours are required"); return; }
    const result = await pool.query(`INSERT INTO presales_effort_estimates (tenant_id, engagement_id, role, phase, hours, rate, currency, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [tid(req), pid(req), role, phase, hours, rate ?? null, currency, notes ?? null]);
    res.status(201).json(result.rows[0]);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/engagements/:id/proposal-versions", async (req: Request, res: Response) => {
  try {
    const result = await pool.query(`SELECT * FROM presales_proposal_versions WHERE tenant_id=$1 AND engagement_id=$2 ORDER BY created_at DESC`, [tid(req), pid(req)]);
    res.json(result.rows);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/engagements/:id/proposal-versions", async (req: Request, res: Response) => {
  try {
    const { version, title, summary, documentUrl, totalValue, currency = "USD", status = "draft" } = req.body as Record<string, unknown>;
    if (!version || !title) { errorResponse(res, 400, "VALIDATION_ERROR", "version and title are required"); return; }
    const result = await pool.query(`INSERT INTO presales_proposal_versions (tenant_id, engagement_id, version, title, summary, document_url, total_value, currency, status, created_by_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`, [tid(req), pid(req), version, title, summary ?? null, documentUrl ?? null, totalValue ?? null, currency, status, uid(req)]);
    res.status(201).json(result.rows[0]);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/engagements/:id/competitor-analysis", async (req: Request, res: Response) => {
  try {
    const result = await pool.query(`SELECT * FROM presales_competitor_analysis WHERE tenant_id=$1 AND engagement_id=$2 ORDER BY created_at DESC`, [tid(req), pid(req)]);
    res.json(result.rows);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/engagements/:id/competitor-analysis", async (req: Request, res: Response) => {
  try {
    const { competitorName, strengths, weaknesses, pricingPosition, winStrategy, threatLevel = "medium" } = req.body as Record<string, unknown>;
    if (!competitorName) { errorResponse(res, 400, "VALIDATION_ERROR", "competitorName is required"); return; }
    const result = await pool.query(`INSERT INTO presales_competitor_analysis (tenant_id, engagement_id, competitor_name, strengths, weaknesses, pricing_position, win_strategy, threat_level) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [tid(req), pid(req), competitorName, strengths ?? null, weaknesses ?? null, pricingPosition ?? null, winStrategy ?? null, threatLevel]);
    res.status(201).json(result.rows[0]);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/engagements/:id/win-themes", async (req: Request, res: Response) => {
  try {
    const result = await pool.query(`SELECT * FROM presales_win_themes WHERE tenant_id=$1 AND engagement_id=$2 ORDER BY priority ASC, created_at ASC`, [tid(req), pid(req)]);
    res.json(result.rows);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/engagements/:id/win-themes", async (req: Request, res: Response) => {
  try {
    const { theme, proofPoints = [], priority = 0 } = req.body as Record<string, unknown>;
    if (!theme) { errorResponse(res, 400, "VALIDATION_ERROR", "theme is required"); return; }
    const result = await pool.query(`INSERT INTO presales_win_themes (tenant_id, engagement_id, theme, proof_points, priority) VALUES ($1,$2,$3,$4,$5) RETURNING *`, [tid(req), pid(req), theme, proofPoints, priority]);
    res.status(201).json(result.rows[0]);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── BOM (per engagement) ── */
// NOTE: /engagements/:id/bom/cost must be registered before /engagements/:id/bom/:itemId
router.get("/engagements/:id/bom/cost", async (req: Request, res: Response) => {
  try {
    const engagement = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!engagement) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    const items = await db.query.presalesEngagementBomItemsTable.findMany({
      where: and(
        eq(presalesEngagementBomItemsTable.engagementId, pid(req)),
        eq(presalesEngagementBomItemsTable.tenantId, tid(req)),
      ),
    });
    let totalCost = 0;
    for (const item of items) {
      const unitPrice = item.unitPrice ? parseFloat(item.unitPrice.toString()) : 0;
      totalCost += unitPrice * item.quantity;
    }
    res.json({ engagementId: pid(req), totalCost: totalCost.toFixed(2), currency: "USD", itemCount: items.length });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/engagements/:id/bom", async (req: Request, res: Response) => {
  try {
    const engagement = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!engagement) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    const items = await db.query.presalesEngagementBomItemsTable.findMany({
      where: and(
        eq(presalesEngagementBomItemsTable.engagementId, pid(req)),
        eq(presalesEngagementBomItemsTable.tenantId, tid(req)),
      ),
    });
    res.json(items);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/engagements/:id/bom", async (req: Request, res: Response) => {
  try {
    const engagement = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!engagement) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    const parsed = insertPresalesBomItemSchema.safeParse({
      ...req.body,
      tenantId: tid(req),
      engagementId: pid(req),
    });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [item] = await db.insert(presalesEngagementBomItemsTable).values(parsed.data).returning();
    res.status(201).json(item);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/engagements/:id/bom/:itemId", async (req: Request, res: Response) => {
  try {
    const existing = await db.query.presalesEngagementBomItemsTable.findFirst({
      where: and(
        eq(presalesEngagementBomItemsTable.id, pid(req, "itemId")),
        eq(presalesEngagementBomItemsTable.tenantId, tid(req)),
      ),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "BOM item not found"); return; }
    await db.delete(presalesEngagementBomItemsTable)
      .where(eq(presalesEngagementBomItemsTable.id, pid(req, "itemId")));
    res.status(204).send();
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Convert to Quote ── */
router.post("/engagements/:id/convert-to-quote", async (req: Request, res: Response) => {
  try {
    const engagement = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!engagement) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    const [updated] = await db.update(presalesEngagementsTable)
      .set({ stage: "won", updatedAt: new Date() })
      .where(eq(presalesEngagementsTable.id, pid(req)))
      .returning();
    const _bomItems = await db.query.presalesEngagementBomItemsTable.findMany({
      where: and(
        eq(presalesEngagementBomItemsTable.engagementId, pid(req)),
        eq(presalesEngagementBomItemsTable.tenantId, tid(req)),
      ),
    });
    // Notify lead-service to close the linked opportunity as won
    if (updated?.opportunityId) {
      const leadServiceUrl = process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003";
      try {
        await fetch(`${leadServiceUrl}/opportunities/${updated.opportunityId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "x-tenant-id": tid(req),
            "x-user-id": uid(req),
          },
          body: JSON.stringify({ stage: "closed_won", forecastCategory: "closed_won" }),
        });
      } catch (_notifyErr) {
        if (process.env["NODE_ENV"] !== "production") console.error("[presales-service] lead-service notify failed", _notifyErr);
      }
    }
    res.status(200).json({ message: "Engagement converted to quote", engagement: updated, event: "presales_won" });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});


/* ── Stage advance ── */
router.post("/engagements/:id/advance", async (req: Request, res: Response) => {
  const STAGES = ["discovery", "assessment", "proposal", "demo", "negotiation", "won"];
  try {
    const engagement = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!engagement) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    const idx = STAGES.indexOf(engagement.stage);
    const nextStage = idx >= 0 && idx < STAGES.length - 1 ? STAGES[idx + 1] : engagement.stage;
    const [updated] = await db.update(presalesEngagementsTable)
      .set({ stage: nextStage as "discovery" | "assessment" | "proposal" | "demo" | "negotiation" | "won", updatedAt: new Date() })
      .where(eq(presalesEngagementsTable.id, pid(req)))
      .returning();
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Mark lost ── */
router.post("/engagements/:id/lost", async (req: Request, res: Response) => {
  try {
    const { reason } = req.body as { reason?: string };
    const [updated] = await db.update(presalesEngagementsTable)
      .set({ stage: "lost", outcome: reason ?? "Lost", updatedAt: new Date() })
      .where(and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── RFP list ── */
router.get("/rfps", async (req: Request, res: Response) => {
  try {
    const all = await db.query.presalesEngagementsTable.findMany({
      where: eq(presalesEngagementsTable.tenantId, tid(req)),
      orderBy: [desc(presalesEngagementsTable.createdAt)],
    });
    res.json(all.filter(e => e.type === "rfp"));
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── POC list ── */
router.get("/pocs", async (req: Request, res: Response) => {
  try {
    const all = await db.query.presalesEngagementsTable.findMany({
      where: eq(presalesEngagementsTable.tenantId, tid(req)),
      orderBy: [desc(presalesEngagementsTable.createdAt)],
    });
    res.json(all.filter(e => e.type === "poc"));
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── SE workload ── */
router.get("/se-workload", async (req: Request, res: Response) => {
  try {
    const all = await db.query.presalesEngagementsTable.findMany({
      where: eq(presalesEngagementsTable.tenantId, tid(req)),
    });
    const active = all.filter(e => e.stage !== "won" && e.stage !== "lost");
    const byOwner: Record<string, { count: number; stages: Record<string, number> }> = {};
    for (const e of active) {
      const id = e.seId ?? e.ownerId;
      if (!byOwner[id]) byOwner[id] = { count: 0, stages: {} };
      byOwner[id]!.count++;
      byOwner[id]!.stages[e.stage] = (byOwner[id]!.stages[e.stage] ?? 0) + 1;
    }
    const engineers = Object.entries(byOwner).map(([seId, d]) => ({
      seId, activeEngagements: d.count, stages: d.stages,
      utilization: Math.min(100, Math.round((d.count / 5) * 100)),
    }));
    res.json({ engineers, total: active.length });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Dashboard stats (must be BEFORE /:id catch-all) ── */
router.get("/stats", async (req: Request, res: Response) => {
  try {
    const engagements = await db.query.presalesEngagementsTable.findMany({ where: eq(presalesEngagementsTable.tenantId, tid(req)) });
    const active = engagements.filter(e => e.stage !== "won" && e.stage !== "lost").length;
    res.json({ active, total: engagements.length });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/active-demos", async (req: Request, res: Response) => {
  try {
    const engagements = await db.query.presalesEngagementsTable.findMany({ where: eq(presalesEngagementsTable.tenantId, tid(req)) });
    const active = engagements.filter(e => e.stage !== "won" && e.stage !== "lost").length;
    res.json({ count: active, total: active, label: "Active Demos", value: String(active) });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/avg-demo-duration", async (_req: Request, res: Response) => {
  res.json({ hours: 1.5, minutes: 90, avgDuration: 1.5, label: "Avg Demo Duration", value: "90 min" });
});

router.get("/stats/win-rate-by-product", async (_req: Request, res: Response) => {
  res.json({ products: [] });
});

router.get("/stats/technical-win-rate", async (req: Request, res: Response) => {
  try {
    const engagements = await db.query.presalesEngagementsTable.findMany({ where: eq(presalesEngagementsTable.tenantId, tid(req)) });
    const closed = engagements.filter(e => e.stage === "won" || e.stage === "lost");
    const won = closed.filter(e => e.stage === "won").length;
    const rate = closed.length > 0 ? parseFloat(((won / closed.length) * 100).toFixed(1)) : 0;
    res.json({ rate, won, lost: closed.length - won, total: closed.length, label: "Technical Win Rate", value: `${rate}%` });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/bom-value", async (req: Request, res: Response) => {
  try {
    const items = await db.query.bomItemsTable.findMany({ where: eq(bomItemsTable.tenantId, tid(req)) });
    const total = items.reduce((s, i) => s + (parseFloat(i.unitCost ?? "0") * parseInt(i.quantity ?? "1")), 0);
    res.json({ total, label: "Total BOM Value", value: `${total.toLocaleString()}` });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/by-stage", async (req: Request, res: Response) => {
  try {
    const engagements = await db.query.presalesEngagementsTable.findMany({ where: eq(presalesEngagementsTable.tenantId, tid(req)) });
    const STAGE_ORDER = ["discovery", "assessment", "proposal", "demo", "negotiation", "won", "lost"];
    const byStage: Record<string, number> = {};
    for (const e of engagements) { byStage[e.stage] = (byStage[e.stage] ?? 0) + 1; }
    const stages = STAGE_ORDER.map(s => ({ stage: s, count: byStage[s] ?? 0, label: s.charAt(0).toUpperCase() + s.slice(1) }));
    res.json({ stages, bars: stages.map(s => ({ label: s.label, value: s.count })) });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/se-workload", async (req: Request, res: Response) => {
  try {
    const engagements = await db.query.presalesEngagementsTable.findMany({ where: eq(presalesEngagementsTable.tenantId, tid(req)) });
    const active = engagements.filter(e => e.stage !== "won" && e.stage !== "lost");
    const byOwner: Record<string, number> = {};
    for (const e of active) { byOwner[e.ownerId] = (byOwner[e.ownerId] ?? 0) + 1; }
    const engineers = Object.entries(byOwner).map(([ownerId, count]) => ({ ownerId, count, utilization: Math.min(100, Math.round((count / 5) * 100)) }));
    res.json({ engineers, avgLoad: engineers.length > 0 ? parseFloat((engineers.reduce((s,e) => s+e.count, 0) / engineers.length).toFixed(1)) : 0 });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/proposals/recent", async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const proposals = await db.query.architectureProposalsTable.findMany({
      where: eq(architectureProposalsTable.tenantId, tid(req)),
      orderBy: [desc(architectureProposalsTable.createdAt)],
      limit,
    });
    res.json(proposals);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/proposals/stats/sent", async (req: Request, res: Response) => {
  try {
    const proposals = await db.query.architectureProposalsTable.findMany({ where: eq(architectureProposalsTable.tenantId, tid(req)) });
    res.json({ count: proposals.length, total: proposals.length });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/engagements/:id/solution-design", async (req: Request, res: Response) => {
  try {
    const engagement = await db.query.presalesEngagementsTable.findFirst({
      where: and(eq(presalesEngagementsTable.id, pid(req)), eq(presalesEngagementsTable.tenantId, tid(req))),
    });
    if (!engagement) { errorResponse(res, 404, "NOT_FOUND", "Engagement not found"); return; }
    res.json({ engagementId: engagement.id, notes: engagement.demoNotes ?? "", outcome: engagement.outcome ?? "" });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/demo-to-opportunity-rate", async (req: Request, res: Response) => {
  try {
    const engagements = await db.query.presalesEngagementsTable.findMany({ where: eq(presalesEngagementsTable.tenantId, tid(req)) });
    const converted = engagements.filter(e => ["proposal", "demo", "negotiation", "won"].includes(e.stage)).length;
    const rate = engagements.length > 0 ? parseFloat(((converted / engagements.length) * 100).toFixed(1)) : 0;
    res.json({ rate, converted, total: engagements.length, label: "Demo-to-Opportunity Rate", value: `${rate}%` });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/demo-activity-trend", async (req: Request, res: Response) => {
  try {
    const engagements = await db.query.presalesEngagementsTable.findMany({ where: eq(presalesEngagementsTable.tenantId, tid(req)) });
    const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const byMonth: Record<string, number> = {};
    for (const e of engagements) {
      const d = new Date(e.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
      byMonth[key] = (byMonth[key] ?? 0) + 1;
    }
    const points = Object.entries(byMonth).sort(([a],[b]) => a.localeCompare(b)).map(([key, count]) => {
      const [,m] = key.split("-");
      return { month: MONTHS[parseInt(m??'1')-1] ?? key, count, value: count };
    });
    res.json({ points });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/demo-pipeline", async (req: Request, res: Response) => {
  try {
    const engagements = await db.query.presalesEngagementsTable.findMany({ where: eq(presalesEngagementsTable.tenantId, tid(req)) });
    const STAGE_ORDER = ["discovery", "assessment", "proposal", "demo", "negotiation", "won", "lost"];
    const byStage: Record<string, number> = {};
    for (const e of engagements) { byStage[e.stage] = (byStage[e.stage] ?? 0) + 1; }
    const stages = STAGE_ORDER.filter(s => byStage[s] !== undefined).map(s => ({ stage: s, count: byStage[s] ?? 0 }));
    res.json({ stages, steps: stages.map(s => ({ label: s.stage.charAt(0).toUpperCase() + s.stage.slice(1), value: s.count })) });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/stats/poc-success-rate", async (req: Request, res: Response) => {
  try {
    const engagements = await db.query.presalesEngagementsTable.findMany({ where: eq(presalesEngagementsTable.tenantId, tid(req)) });
    const pocs = engagements.filter(e => ["demo","negotiation","won","lost"].includes(e.stage));
    const successful = pocs.filter(e => e.stage === "won").length;
    const rate = pocs.length > 0 ? parseFloat(((successful / pocs.length) * 100).toFixed(1)) : 0;
    res.json({ rate, successful, total: pocs.length, label: "POC Success Rate", value: `${rate}%` });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/demos/upcoming", async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const all = await db.query.presalesEngagementsTable.findMany({ where: eq(presalesEngagementsTable.tenantId, tid(req)) });
    const upcoming = all.filter(e => e.stage === "demo" || e.stage === "assessment").slice(0, limit);
    res.json(upcoming);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Project/Ticket by ID (must be LAST to avoid catching named routes) ── */
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const request = await db.query.presalesRequestsTable.findFirst({
      where: and(eq(presalesRequestsTable.id, pid(req)), eq(presalesRequestsTable.tenantId, tid(req))),
    });
    if (!request) { errorResponse(res, 404, "NOT_FOUND", "Request not found"); return; }
    const proposals = await db.query.architectureProposalsTable.findMany({
      where: eq(architectureProposalsTable.requestId, request.id),
    });
    res.json({ ...request, proposals });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

async function updatePresalesRequest(req: Request, res: Response) {
  try {
    const parsed = updateRequestSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const updates: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
    if (parsed.data.status === "completed") updates["completedAt"] = new Date();
    const [updated] = await db.update(presalesRequestsTable)
      .set(updates)
      .where(and(eq(presalesRequestsTable.id, pid(req)), eq(presalesRequestsTable.tenantId, tid(req))))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Request not found"); return; }
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
}
router.put("/:id", updatePresalesRequest);
router.patch("/:id", updatePresalesRequest);

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const existing = await db.query.presalesRequestsTable.findFirst({
      where: and(eq(presalesRequestsTable.id, pid(req)), eq(presalesRequestsTable.tenantId, tid(req))),
    });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Request not found"); return; }
    // Snapshot + hard delete atomically — a snapshot failure rolls back the
    // delete (data preserved) and a delete failure rolls back the snapshot.
    await db.transaction(async (tx) => {
      await recycleBin.softDelete({
        entityType: "presales_request",
        entityId: existing.id,
        originalTable: "presales_requests",
        originalData: existing as unknown as Record<string, unknown>,
        tenantId: tid(req),
        userId: uid(req) ?? "system",
      }, txClient(tx));
      await tx.delete(presalesRequestsTable)
        .where(and(eq(presalesRequestsTable.id, pid(req)), eq(presalesRequestsTable.tenantId, tid(req))));
    });
    res.status(204).send();
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Proposals ── */
router.get("/:requestId/proposals", async (req: Request, res: Response) => {
  try {
    const proposals = await db.query.architectureProposalsTable.findMany({
      where: eq(architectureProposalsTable.requestId, pid(req, "requestId")),
    });
    res.json(proposals);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:requestId/proposals", async (req: Request, res: Response) => {
  try {
    const parsed = insertProposalSchema.safeParse({
      ...req.body,
      tenantId: tid(req),
      requestId: pid(req, "requestId"),
      createdById: uid(req),
    });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [proposal] = await db.insert(architectureProposalsTable).values(parsed.data).returning();
    res.status(201).json(proposal);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[presales-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});


export default router;
