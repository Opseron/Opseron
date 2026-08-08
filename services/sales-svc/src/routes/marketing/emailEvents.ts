import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import {
  marketingEmailEventsTable,
  marketingCampaignsTable,
  marketingCampaignMembersTable,
} from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { emitWorkflowEvent } from "@Opseron/shared/createService.js";
import { publishCampaignEngaged } from "../../kafka/producer.js";

export const emailEventsRouter = Router({ mergeParams: true });

const createEmailEventSchema = z.object({
  recipientId: z.string().uuid(),
  eventType: z.enum(["delivered", "opened", "clicked", "bounced", "unsubscribed"]),
  occurredAt: z.string().datetime().optional(),
  metadata: z.record(z.unknown()).optional(),
});

// POST /campaigns/:id/email-events
emailEventsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const campaignId = String((req.params as Record<string, string>)["id"]);

  // Verify campaign belongs to tenant
  const [campaign] = await db
    .select()
    .from(marketingCampaignsTable)
    .where(
      and(
        eq(marketingCampaignsTable.id, campaignId),
        eq(marketingCampaignsTable.tenantId, tenantId),
      ),
    );
  if (!campaign) return errorResponse(res, 404, "NOT_FOUND", "NOT_FOUND");

  const parsed = createEmailEventSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);

  // If unsubscribe event, record unsubscribedAt on the campaign member
  if (parsed.data.eventType === "unsubscribed") {
    await db
      .update(marketingCampaignMembersTable)
      .set({ unsubscribedAt: new Date() })
      .where(
        and(
          eq(marketingCampaignMembersTable.campaignId, campaignId),
          eq(marketingCampaignMembersTable.memberId, parsed.data.recipientId),
          eq(marketingCampaignMembersTable.tenantId, tenantId),
        ),
      );
  }

  const [event] = await db
    .insert(marketingEmailEventsTable)
    .values({
      tenantId,
      campaignId,
      recipientId: parsed.data.recipientId,
      eventType: parsed.data.eventType,
      occurredAt: parsed.data.occurredAt ? new Date(parsed.data.occurredAt) : new Date(),
      metadata: parsed.data.metadata ?? null,
    })
    .returning();

  // campaign_engaged workflow trigger + platform event on open/click
  if (parsed.data.eventType === "opened" || parsed.data.eventType === "clicked") {
    const metadata = (parsed.data.metadata ?? {}) as Record<string, unknown>;
    const linkUrl = typeof metadata["linkUrl"] === "string"
      ? metadata["linkUrl"]
      : typeof metadata["url"] === "string"
        ? metadata["url"]
        : undefined;
    const engagementPayload = {
      campaignId,
      campaignName: campaign.name,
      contactId: parsed.data.recipientId,
      engagementType: parsed.data.eventType === "opened" ? "open" as const : "click" as const,
      ...(linkUrl ? { linkUrl } : {}),
      engagedAt: event.occurredAt.toISOString(),
    };
    emitWorkflowEvent(tenantId, "campaign_engaged", engagementPayload).catch(() => {});
    void publishCampaignEngaged({ ...engagementPayload, tenantId });
  }

  return res.status(201).json(event);
});

// GET /campaigns/:id/email-events
emailEventsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header");

  const events = await db
    .select()
    .from(marketingEmailEventsTable)
    .where(
      and(
        eq(marketingEmailEventsTable.campaignId, String((req.params as Record<string, string>)["id"])),
        eq(marketingEmailEventsTable.tenantId, tenantId),
      ),
    );

  return res.json(events);
});
