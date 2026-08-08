import { Router, Request, Response } from "express";
import { eq, and, desc, isNull } from "drizzle-orm";
import { db } from "../../db.js";
import { quoteViewEventsTable, quotationsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router({ mergeParams: true });

const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const pid = (req: Request, key = "id") => String(req.params[key]);

/* POST /quotes/:id/track-view — public, token-based auth */
router.post("/track-view", async (req: Request, res: Response) => {
  try {
    const quoteId = pid(req);
    const token = (req.query["token"] ?? req.body?.token) as string | undefined;

    if (!token) { errorResponse(res, 401, "UNAUTHORIZED", "Missing token"); return; }

    const quote = await db.query.quotationsTable.findFirst({
      where: eq(quotationsTable.id, quoteId),
    });

    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    if (quote.viewToken !== token) { errorResponse(res, 401, "UNAUTHORIZED", "Invalid token"); return; }

    const viewedAt = new Date();

    await db.insert(quoteViewEventsTable).values({
      quotationId: quote.id,
      viewedAt,
      ipCountry: null,
      durationSec: req.body?.durationSec ?? null,
      token,
    });

    if (quote.firstViewedAt === null) {
      await db
        .update(quotationsTable)
        .set({ firstViewedAt: viewedAt })
        .where(and(eq(quotationsTable.id, quote.id), isNull(quotationsTable.firstViewedAt)));
    }

    res.json({ success: true, viewedAt });
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* GET /quotes/:id/view-events — requires tenant auth */
router.get("/view-events", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }

    const quote = await db.query.quotationsTable.findFirst({
      where: and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tenantId)),
    });

    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }

    const events = await db
      .select({
        id: quoteViewEventsTable.id,
        viewedAt: quoteViewEventsTable.viewedAt,
        ipCountry: quoteViewEventsTable.ipCountry,
        durationSec: quoteViewEventsTable.durationSec,
      })
      .from(quoteViewEventsTable)
      .where(eq(quoteViewEventsTable.quotationId, quote.id))
      .orderBy(desc(quoteViewEventsTable.viewedAt));

    res.json(events);
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
