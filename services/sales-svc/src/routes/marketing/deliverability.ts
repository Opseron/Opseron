import { Router } from "express";
import { z } from "zod";
import { eq, and, count } from "drizzle-orm";
import { db } from "../../db.js";
import {
  marketingEmailEventsTable,
  marketingSuppressionListTable,
} from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const deliverabilityRouter = Router();

// GET /deliverability/stats
deliverabilityRouter.get("/stats", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  try {
    const rows = await db
      .select({ eventType: marketingEmailEventsTable.eventType, total: count() })
      .from(marketingEmailEventsTable)
      .where(eq(marketingEmailEventsTable.tenantId, tenantId))
      .groupBy(marketingEmailEventsTable.eventType);

    const m: Record<string, number> = { delivered: 0, opened: 0, clicked: 0, bounced: 0, unsubscribed: 0 };
    for (const r of rows) m[r.eventType] = Number(r.total);

    const totalSent = m.delivered + m.bounced;
    const deliveryRate = totalSent > 0 ? parseFloat(((m.delivered / totalSent) * 100).toFixed(2)) : 0;
    const bounceRate = totalSent > 0 ? parseFloat(((m.bounced / totalSent) * 100).toFixed(2)) : 0;
    const spamRate = m.delivered > 0 ? parseFloat(((m.unsubscribed / m.delivered) * 100).toFixed(2)) : 0;

    // Hard bounces vs soft bounces: derive from suppression list hard_bounce entries vs email events
    const hardBounceRows = await db
      .select({ total: count() })
      .from(marketingSuppressionListTable)
      .where(
        and(
          eq(marketingSuppressionListTable.tenantId, tenantId),
          eq(marketingSuppressionListTable.reason, "hard_bounce"),
        ),
      );
    const hardBounces = Number(hardBounceRows[0]?.total ?? 0);
    const softBounces = Math.max(0, m.bounced - hardBounces);

    // reputationScore: 100 - bounceRate*2 - spamRate*10, clamped 0-100
    const reputationScore = Math.max(0, Math.min(100, parseFloat((100 - bounceRate * 2 - spamRate * 10).toFixed(1))));

    return res.json({ deliveryRate, bounceRate, hardBounces, softBounces, spamRate, reputationScore });
  } catch (err) {
    console.error("[marketing-service] GET /deliverability/stats error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// GET /deliverability/suppression-list
deliverabilityRouter.get("/suppression-list", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const reason = req.query["reason"] as string | undefined;

  try {
    const conditions = [eq(marketingSuppressionListTable.tenantId, tenantId)];
    if (reason) conditions.push(eq(marketingSuppressionListTable.reason, reason));

    const entries = await db
      .select()
      .from(marketingSuppressionListTable)
      .where(and(...conditions));

    return res.json(entries);
  } catch (err) {
    console.error("[marketing-service] GET /deliverability/suppression-list error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

const addSuppressionSchema = z.object({
  email: z.string().email(),
});

// POST /deliverability/suppression-list
deliverabilityRouter.post("/suppression-list", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const parsed = addSuppressionSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  try {
    const [entry] = await db
      .insert(marketingSuppressionListTable)
      .values({
        tenantId,
        email: parsed.data.email,
        reason: "manual",
        addedAt: new Date(),
      })
      .onConflictDoNothing()
      .returning();

    if (!entry) {
      // Already exists — return existing record
      const [existing] = await db
        .select()
        .from(marketingSuppressionListTable)
        .where(
          and(
            eq(marketingSuppressionListTable.tenantId, tenantId),
            eq(marketingSuppressionListTable.email, parsed.data.email),
          ),
        );
      return res.status(200).json(existing);
    }

    return res.status(201).json(entry);
  } catch (err) {
    console.error("[marketing-service] POST /deliverability/suppression-list error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

// DELETE /deliverability/suppression-list/:email
deliverabilityRouter.delete("/suppression-list/:email", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const email = decodeURIComponent(req.params.email as string);

  try {
    const [deleted] = await db
      .delete(marketingSuppressionListTable)
      .where(
        and(
          eq(marketingSuppressionListTable.tenantId, tenantId),
          eq(marketingSuppressionListTable.email, email),
        ),
      )
      .returning();

    if (!deleted) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");
    return res.status(204).send();
  } catch (err) {
    console.error("[marketing-service] DELETE /deliverability/suppression-list/:email error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});
