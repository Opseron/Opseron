import { Router, type Request, type Response } from "express";
import { eq, inArray } from "drizzle-orm";
import { db } from "../../db.js";
import { quotationsTable, quoteLineItemsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;

/* ── helpers ── */
function daysBetween(a: Date, b: Date): number {
  return Math.abs(b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24);
}

function periodKey(date: Date, period: "month" | "quarter"): string {
  const y = date.getFullYear();
  if (period === "month") {
    return `${y}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  }
  const q = Math.ceil((date.getMonth() + 1) / 3);
  return `${y}-Q${q}`;
}

/* ── GET /analytics/win-loss ── */
router.get("/win-loss", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }

    const quotes = await db
      .select()
      .from(quotationsTable)
      .where(eq(quotationsTable.tenantId, tenantId));

    const closed = quotes.filter(q => q.status === "accepted" || q.status === "rejected");
    const won = closed.filter(q => q.status === "accepted").length;
    const lost = closed.filter(q => q.status === "rejected").length;

    const byReason: Record<string, number> = {};
    for (const q of closed.filter(q => q.status === "rejected")) {
      const reason = q.rejectionReason ?? "unspecified";
      byReason[reason] = (byReason[reason] ?? 0) + 1;
    }

    const byRep: Record<string, { won: number; lost: number }> = {};
    for (const q of closed) {
      const rep = q.createdById;
      if (!byRep[rep]) byRep[rep] = { won: 0, lost: 0 };
      if (q.status === "accepted") byRep[rep]!.won++;
      else byRep[rep]!.lost++;
    }

    const closedIds = closed.map(q => q.id);
    const byProduct: Record<string, { won: number; lost: number }> = {};
    if (closedIds.length > 0) {
      const lineItems = await db.select().from(quoteLineItemsTable).where(inArray(quoteLineItemsTable.quotationId, closedIds));
      const quoteStatusMap = new Map(closed.map(q => [q.id, q.status]));
      for (const item of lineItems) {
        const productKey = item.productId ?? item.description ?? "unknown";
        if (!byProduct[productKey]) byProduct[productKey] = { won: 0, lost: 0 };
        const status = quoteStatusMap.get(item.quotationId);
        if (status === "accepted") byProduct[productKey]!.won++;
        else if (status === "rejected") byProduct[productKey]!.lost++;
      }
    }

    const byDiscountLevel: Record<string, { won: number; lost: number }> = {
      "0%": { won: 0, lost: 0 }, "1-10%": { won: 0, lost: 0 },
      "11-20%": { won: 0, lost: 0 }, "21-30%": { won: 0, lost: 0 }, ">30%": { won: 0, lost: 0 },
    };
    for (const q of closed) {
      const total = parseFloat(String(q.total ?? "0"));
      const discount = parseFloat(String(q.discountAmount ?? "0"));
      const pct = total > 0 ? (discount / (total + discount)) * 100 : 0;
      const bucket = pct === 0 ? "0%" : pct <= 10 ? "1-10%" : pct <= 20 ? "11-20%" : pct <= 30 ? "21-30%" : ">30%";
      if (q.status === "accepted") byDiscountLevel[bucket]!.won++;
      else byDiscountLevel[bucket]!.lost++;
    }

    res.json({
      won, lost,
      byReason: Object.entries(byReason).map(([reason, count]) => ({ reason, count })),
      byRep: Object.entries(byRep).map(([repId, counts]) => ({ repId, ...counts })),
      byProduct: Object.entries(byProduct).map(([productId, counts]) => ({ productId, ...counts })),
      byDiscountLevel: Object.entries(byDiscountLevel).map(([level, counts]) => ({ level, ...counts })),
    });
  } catch (_e) {
    console.error("[quotation-service] analytics/win-loss", _e);
    res.json({ won: 0, lost: 0, byReason: [], byRep: [], byProduct: [], byDiscountLevel: [] });
  }
});

/* ── GET /analytics/cycle-time ── */
router.get("/cycle-time", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }

    const quotes = await db
      .select()
      .from(quotationsTable)
      .where(eq(quotationsTable.tenantId, tenantId));

    const closedQuotes = quotes.filter(q => q.status === "accepted" || q.status === "rejected");
    const cycleDays = closedQuotes.map(q => {
      const end = q.acceptedAt ?? q.updatedAt;
      return daysBetween(new Date(q.createdAt), new Date(end));
    });

    const avgDays = cycleDays.length > 0
      ? Math.round((cycleDays.reduce((s, d) => s + d, 0) / cycleDays.length) * 10) / 10
      : 0;

    let draftToSentTotal = 0, draftToSentCount = 0;
    let sentToClosedTotal = 0, sentToClosedCount = 0;
    for (const q of closedQuotes) {
      if (q.sentAt) {
        draftToSentTotal += daysBetween(new Date(q.createdAt), new Date(q.sentAt));
        draftToSentCount++;
        const closeDate = q.acceptedAt ?? q.updatedAt;
        sentToClosedTotal += daysBetween(new Date(q.sentAt), new Date(closeDate));
        sentToClosedCount++;
      }
    }

    res.json({
      avgDays,
      totalClosed: closedQuotes.length,
      byStage: [
        { stage: "draft_to_sent",  avgDays: draftToSentCount  > 0 ? Math.round((draftToSentTotal  / draftToSentCount)  * 10) / 10 : 0, count: draftToSentCount },
        { stage: "sent_to_closed", avgDays: sentToClosedCount > 0 ? Math.round((sentToClosedTotal / sentToClosedCount) * 10) / 10 : 0, count: sentToClosedCount },
      ],
    });
  } catch (_e) {
    console.error("[quotation-service] analytics/cycle-time", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── GET /analytics/discount ── */
router.get("/discount", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }

    const quoteRows = await db
      .select({
        id: quotationsTable.id,
        createdById: quotationsTable.createdById,
        subtotal: quotationsTable.subtotal,
        discountAmount: quotationsTable.discountAmount,
        paymentTerms: quotationsTable.paymentTerms,
      })
      .from(quotationsTable)
      .where(eq(quotationsTable.tenantId, tenantId));

    const quotesWithDiscount = quoteRows.map(q => {
      const subtotal = parseFloat(String(q.subtotal ?? "0"));
      const discount = parseFloat(String(q.discountAmount ?? "0"));
      const pct = subtotal > 0 ? (discount / subtotal) * 100 : 0;
      return {
        id: q.id,
        created_by_id: q.createdById,
        subtotal: String(q.subtotal ?? "0"),
        discount_amount: String(q.discountAmount ?? "0"),
        payment_terms: q.paymentTerms ?? "standard",
        discountPct: pct,
      };
    }).filter(q => q.discountPct > 0 || parseFloat(q.discount_amount ?? "0") > 0);

    const avgDiscount = quotesWithDiscount.length > 0
      ? Math.round((quotesWithDiscount.reduce((s, q) => s + q.discountPct, 0) / quotesWithDiscount.length) * 100) / 100
      : 0;

    const repMap: Record<string, { total: number; count: number }> = {};
    for (const q of quotesWithDiscount) {
      const rep = q.created_by_id;
      if (!repMap[rep]) repMap[rep] = { total: 0, count: 0 };
      repMap[rep]!.total += q.discountPct;
      repMap[rep]!.count++;
    }

    const quoteIds = quotesWithDiscount.map(q => q.id);
    const byProduct: Array<{ productId: string; avgDiscount: number; count: number }> = [];
    if (quoteIds.length > 0) {
      const lineItems = await db.select().from(quoteLineItemsTable).where(inArray(quoteLineItemsTable.quotationId, quoteIds));
      const productMap: Record<string, { total: number; count: number }> = {};
      const quoteDiscountMap = new Map(quotesWithDiscount.map(q => [q.id, q.discountPct]));
      for (const item of lineItems) {
        const productKey = item.productId ?? item.description ?? "unknown";
        const discountPct = quoteDiscountMap.get(item.quotationId) ?? 0;
        if (!productMap[productKey]) productMap[productKey] = { total: 0, count: 0 };
        productMap[productKey]!.total += discountPct;
        productMap[productKey]!.count++;
      }
      for (const [productId, { total, count }] of Object.entries(productMap)) {
        byProduct.push({ productId, avgDiscount: Math.round((total / count) * 100) / 100, count });
      }
    }

    const segmentMap: Record<string, { total: number; count: number }> = {};
    for (const q of quotesWithDiscount) {
      const segment = q.payment_terms;
      if (!segmentMap[segment]) segmentMap[segment] = { total: 0, count: 0 };
      segmentMap[segment]!.total += q.discountPct;
      segmentMap[segment]!.count++;
    }

    res.json({
      avgDiscount,
      byProduct,
      byRep: Object.entries(repMap).map(([repId, { total, count }]) => ({
        repId, avgDiscount: Math.round((total / count) * 100) / 100, count,
      })),
      bySegment: Object.entries(segmentMap).map(([segment, { total, count }]) => ({
        segment, avgDiscount: Math.round((total / count) * 100) / 100, count,
      })),
    });
  } catch (_e) {
    console.error("[quotation-service] analytics/discount", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/* ── GET /analytics/conversion-rate ── */
router.get("/conversion-rate", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }

    const periodParam = (req.query["period"] as string | undefined) ?? "month";
    const period: "month" | "quarter" = periodParam === "quarter" ? "quarter" : "month";

    const quotes = await db
      .select()
      .from(quotationsTable)
      .where(eq(quotationsTable.tenantId, tenantId));

    const sentQuotes = quotes.filter(q => ["sent", "accepted", "rejected", "expired"].includes(q.status));
    const totalSent = sentQuotes.length;
    const totalAccepted = sentQuotes.filter(q => q.status === "accepted").length;
    const quoteToOrder = totalSent > 0 ? Math.round((totalAccepted / totalSent) * 10000) / 100 : 0;

    const periodMap: Record<string, { sent: number; accepted: number }> = {};
    for (const q of sentQuotes) {
      const dateRef = q.sentAt ?? q.createdAt;
      const key = periodKey(new Date(dateRef), period);
      if (!periodMap[key]) periodMap[key] = { sent: 0, accepted: 0 };
      periodMap[key]!.sent++;
      if (q.status === "accepted") periodMap[key]!.accepted++;
    }

    const byPeriod = Object.entries(periodMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([p, { sent, accepted }]) => ({
        period: p, sent, accepted,
        conversionRate: sent > 0 ? Math.round((accepted / sent) * 10000) / 100 : 0,
      }));

    res.json({ quoteToOrder, totalSent, totalAccepted, byPeriod });
  } catch (_e) {
    console.error("[quotation-service] analytics/conversion-rate", _e);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export default router;
