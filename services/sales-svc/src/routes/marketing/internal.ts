/**
 * Internal routes for marketing-service — called by other services (not exposed via API Gateway).
 */
import { Router } from "express";
import { eq, and, sql, inArray } from "drizzle-orm";
import { db } from "../../db.js";
import { marketingEmailEventsTable, marketingCampaignSendQueueTable, marketingCampaignsTable, marketingCampaignAbTestsTable } from "../../schema/index.js";
import pino from "pino";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

const logger = pino({ base: { service: "marketing-service/internal" } });

export const internalRouter = Router();

/**
 * GET /internal/accounts/:accountId/engagement-stats
 * Returns email engagement metrics for a given account (matched by recipientId),
 * used by CRM health score computation.
 */
internalRouter.get("/accounts/:accountId/engagement-stats", async (req, res) => {
  const { accountId } = req.params as { accountId: string };
  const tenantId = req.headers["x-tenant-id"] as string | undefined;

  try {
    const conditions = tenantId
      ? and(
          eq(marketingEmailEventsTable.recipientId, accountId),
          eq(marketingEmailEventsTable.tenantId, tenantId),
        )
      : eq(marketingEmailEventsTable.recipientId, accountId);

    const [stats] = await db
      .select({
        totalSent: sql<number>`count(*) filter (where ${marketingEmailEventsTable.eventType} = 'delivered')::int`,
        totalOpened: sql<number>`count(*) filter (where ${marketingEmailEventsTable.eventType} = 'opened')::int`,
        totalClicked: sql<number>`count(*) filter (where ${marketingEmailEventsTable.eventType} = 'clicked')::int`,
        lastActivityDays: sql<number>`
          coalesce(
            extract(epoch from (now() - max(${marketingEmailEventsTable.occurredAt}))) / 86400.0,
            999
          )::float
        `,
      })
      .from(marketingEmailEventsTable)
      .where(conditions);

    const totalSent = stats?.totalSent ?? 0;
    const totalOpened = stats?.totalOpened ?? 0;
    const emailOpenRate = totalSent > 0 ? totalOpened / totalSent : 0;

    return res.json({
      totalSent,
      totalOpened,
      totalClicked: stats?.totalClicked ?? 0,
      emailOpenRate: Math.round(emailOpenRate * 100) / 100,
      lastActivityDays: Math.round(stats?.lastActivityDays ?? 999),
      campaignResponses: totalOpened + (stats?.totalClicked ?? 0),
    });
  } catch (err) {
    console.error("[marketing-service/internal] engagement-stats error:", err);
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/**
 * POST /internal/campaigns/process-send-queue
 * Called by job-service campaignExecution worker.
 * Processes up to `batchSize` pending queue entries, calls notification-service per recipient.
 */
internalRouter.post("/campaigns/process-send-queue", async (req, res) => {
  const batchSize: number = typeof req.body?.batchSize === "number" ? req.body.batchSize : 100;
  const notificationUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";

  try {
    // Fetch pending entries across all tenants (batch)
    const pending = await db
      .select()
      .from(marketingCampaignSendQueueTable)
      .where(eq(marketingCampaignSendQueueTable.status, "pending"))
      .limit(batchSize);

    if (pending.length === 0) {
      return res.json({ processed: 0, succeeded: 0, failed: 0 });
    }

    // Mark all as 'sending' atomically
    const ids = pending.map((e) => e.id);
    await db
      .update(marketingCampaignSendQueueTable)
      .set({ status: "sending" })
      .where(inArray(marketingCampaignSendQueueTable.id, ids));

    let succeeded = 0;
    let failed = 0;

    // Process each entry
    await Promise.allSettled(
      pending.map(async (entry) => {
        try {
          // Call notification-service to send the email
          const resp = await fetch(`${notificationUrl}/api/notifications/internal/email/send`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-tenant-id": entry.tenantId, ...internalAuthHeaders() },
            body: JSON.stringify({
              recipientId: entry.recipientId,
              recipientType: entry.recipientType,
              templateId: entry.templateId,
              campaignId: entry.campaignId,
            }),
            signal: AbortSignal.timeout(15_000),
          });

          if (resp.ok) {
            await db
              .update(marketingCampaignSendQueueTable)
              .set({ status: "sent", processedAt: new Date() })
              .where(eq(marketingCampaignSendQueueTable.id, entry.id));

            // Record delivered email event
            await db.insert(marketingEmailEventsTable).values({
              tenantId: entry.tenantId,
              campaignId: entry.campaignId,
              recipientId: entry.recipientId,
              eventType: "delivered",
              occurredAt: new Date(),
            });

            succeeded++;
          } else {
            const errText = await resp.text().catch(() => "");
            await db
              .update(marketingCampaignSendQueueTable)
              .set({ status: "failed", processedAt: new Date(), errorMessage: `HTTP ${resp.status}: ${errText}` })
              .where(eq(marketingCampaignSendQueueTable.id, entry.id));
            failed++;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          await db
            .update(marketingCampaignSendQueueTable)
            .set({ status: "failed", processedAt: new Date(), errorMessage: msg })
            .where(eq(marketingCampaignSendQueueTable.id, entry.id));
          failed++;
        }
      }),
    );

    // Update campaign spent count based on sent entries
    const campaignIds = [...new Set(pending.map((e) => e.campaignId))];
    for (const campaignId of campaignIds) {
      const sentCount = pending.filter((e) => e.campaignId === campaignId).length;
      await db
        .update(marketingCampaignsTable)
        .set({ spent: sql`coalesce(${marketingCampaignsTable.spent}, 0) + ${sentCount}` })
        .where(eq(marketingCampaignsTable.id, campaignId));
    }

    logger.info({ processed: pending.length, succeeded, failed }, "Campaign send queue batch processed");
    return res.json({ processed: pending.length, succeeded, failed });
  } catch (err) {
    logger.error({ err }, "Failed to process campaign send queue");
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/**
 * GET /internal/campaigns/:campaignId/send-progress
 * Returns send queue progress stats for a campaign.
 */
internalRouter.get("/campaigns/:campaignId/send-progress", async (req, res) => {
  const { campaignId } = req.params as { campaignId: string };
  const tenantId = req.headers["x-tenant-id"] as string | undefined;

  try {
    const conditions = tenantId
      ? and(
          eq(marketingCampaignSendQueueTable.campaignId, campaignId),
          eq(marketingCampaignSendQueueTable.tenantId, tenantId),
        )
      : eq(marketingCampaignSendQueueTable.campaignId, campaignId);

    const [stats] = await db
      .select({
        total: sql<number>`count(*)::int`,
        pending: sql<number>`count(*) filter (where ${marketingCampaignSendQueueTable.status} = 'pending')::int`,
        sending: sql<number>`count(*) filter (where ${marketingCampaignSendQueueTable.status} = 'sending')::int`,
        sent: sql<number>`count(*) filter (where ${marketingCampaignSendQueueTable.status} = 'sent')::int`,
        failed: sql<number>`count(*) filter (where ${marketingCampaignSendQueueTable.status} = 'failed')::int`,
        skipped: sql<number>`count(*) filter (where ${marketingCampaignSendQueueTable.status} = 'skipped')::int`,
      })
      .from(marketingCampaignSendQueueTable)
      .where(conditions);

    const total = stats?.total ?? 0;
    const sent = stats?.sent ?? 0;
    const pct = total > 0 ? Math.round((sent / total) * 100) : 0;

    return res.json({
      campaignId,
      total,
      pending: stats?.pending ?? 0,
      sending: stats?.sending ?? 0,
      sent,
      failed: stats?.failed ?? 0,
      skipped: stats?.skipped ?? 0,
      progressPct: pct,
    });
  } catch (err) {
    logger.error({ err, campaignId }, "Failed to fetch send progress");
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/**
 * POST /internal/ab-tests/pick-winners
 * Auto-pick winners for running tests whose winner window elapsed.
 */
internalRouter.post("/ab-tests/pick-winners", async (_req, res) => {
  try {
    const running = await db
      .select()
      .from(marketingCampaignAbTestsTable)
      .where(eq(marketingCampaignAbTestsTable.status, "running"));
    const now = Date.now();
    let processed = 0;
    for (const test of running) {
      if (!test.startedAt || !test.winnerAfterH) continue;
      const pickAt = new Date(test.startedAt).getTime() + (Number(test.winnerAfterH) * 60 * 60 * 1000);
      if (pickAt > now) continue;
      const variants = (test.variants ?? []) as Array<{ name: string; openRate?: number; clickRate?: number }>;
      if (variants.length === 0) continue;
      const metric = test.winnerMetric === "click_rate" ? "clickRate" : "openRate";
      const winner = variants
        .slice()
        .sort((a, b) => Number(b[metric] ?? 0) - Number(a[metric] ?? 0))[0];
      if (!winner?.name) continue;
      await db
        .update(marketingCampaignAbTestsTable)
        .set({
          winnerVariant: winner.name,
          status: "completed",
          completedAt: new Date(),
        })
        .where(and(
          eq(marketingCampaignAbTestsTable.id, test.id),
          eq(marketingCampaignAbTestsTable.status, "running"),
        ));
      processed += 1;
    }
    return res.json({ processed });
  } catch (err) {
    logger.error({ err }, "Failed to auto-pick AB winners");
    return errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});
