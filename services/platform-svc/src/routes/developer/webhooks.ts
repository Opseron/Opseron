import { Router } from "express";
import { z } from "zod";
import { eq, and, desc, isNull } from "drizzle-orm";
import { createHmac } from "crypto";
import { db } from "../../db.js";
import { developerWebhooksTable, developerWebhookDeliveriesTable, developerWebhookDlqTable } from "../../schema/index.js";
import { safeFetch, isBlockedIp } from "@Opseron/shared/utils/ssrfGuard.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

export const webhooksRouter = Router();

const NOTIFICATION_SERVICE_URL =
  process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";

const AUTH_SERVICE_URL = process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";

// Sync pre-flight used inside the zod schema (async predicates would break
// .safeParse). Literal IPs (incl. 169.254.x.x metadata) and the SSRF blocklist
// are rejected here; DNS-resolved targets are rejected at delivery by safeFetch.
function isBlockedTargetSync(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return true;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return true;
  return isBlockedIp(parsed.hostname);
}

const createWebhookSchema = z.object({
  targetUrl: z.string().url().refine((url) => !isBlockedTargetSync(url), {
    message: "targetUrl must not resolve to a private or metadata address",
  }),
  eventTypes: z.array(z.string()).min(1),
  signingSecret: z.string().optional(),
});

// GET /webhooks
webhooksRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const hooks = await db
    .select({
      id: developerWebhooksTable.id,
      targetUrl: developerWebhooksTable.targetUrl,
      eventTypes: developerWebhooksTable.eventTypes,
      isActive: developerWebhooksTable.isActive,
      consecutiveFailures: developerWebhooksTable.consecutiveFailures,
      disabledAt: developerWebhooksTable.disabledAt,
      createdAt: developerWebhooksTable.createdAt,
    })
    .from(developerWebhooksTable)
    .where(eq(developerWebhooksTable.tenantId, tenantId));

  return res.json(hooks.map(h => ({
    ...h,
    eventTypes: Array.isArray(h.eventTypes) ? h.eventTypes : (h.eventTypes ? [h.eventTypes] : []),
  })));
});

// POST /webhooks
webhooksRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });
  if (!userId) return res.status(400).json({ error: "Missing x-user-id header" });

  const parsed = createWebhookSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const [webhook] = await db
    .insert(developerWebhooksTable)
    .values({
      tenantId,
      targetUrl: parsed.data.targetUrl,
      eventTypes: parsed.data.eventTypes,
      signingSecret: parsed.data.signingSecret ?? null,
      createdById: userId,
    })
    .returning();

  return res.status(201).json(webhook);
});

// GET /webhooks/deliveries — global list across all webhooks (must be before /:id)
webhooksRouter.get("/deliveries", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
  const deliveries = await db
    .select()
    .from(developerWebhookDeliveriesTable)
    .where(eq(developerWebhookDeliveriesTable.tenantId, tenantId))
    .orderBy(desc(developerWebhookDeliveriesTable.attemptedAt))
    .limit(limit);
  return res.json(deliveries);
});

// GET /webhooks/dlq — dead letter queue entries (must be before /:id)
webhooksRouter.get("/dlq", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });
  const entries = await db
    .select()
    .from(developerWebhookDlqTable)
    .where(and(eq(developerWebhookDlqTable.tenantId, tenantId), isNull(developerWebhookDlqTable.resolvedAt)))
    .orderBy(desc(developerWebhookDlqTable.createdAt))
    .limit(100);
  return res.json(entries);
});

// GET /webhooks/:id
webhooksRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [webhook] = await db
    .select()
    .from(developerWebhooksTable)
    .where(
      and(
        eq(developerWebhooksTable.id, req.params.id as string),
        eq(developerWebhooksTable.tenantId, tenantId),
      ),
    );

  if (!webhook) return res.status(404).json({ error: "Webhook not found" });
  return res.json(webhook);
});

// DELETE /webhooks/:id
webhooksRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [deleted] = await db
    .delete(developerWebhooksTable)
    .where(
      and(
        eq(developerWebhooksTable.id, req.params.id as string),
        eq(developerWebhooksTable.tenantId, tenantId),
      ),
    )
    .returning({ id: developerWebhooksTable.id });

  if (!deleted) return res.status(404).json({ error: "Not found" });
  return res.json({ success: true });
});

// POST /webhooks/:id/test
webhooksRouter.post("/:id/test", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [webhook] = await db
    .select()
    .from(developerWebhooksTable)
    .where(
      and(
        eq(developerWebhooksTable.id, req.params.id as string),
        eq(developerWebhooksTable.tenantId, tenantId),
      ),
    );

  if (!webhook) return res.status(404).json({ error: "Webhook not found" });

  const eventTypes = webhook.eventTypes as string[];
  const eventType = eventTypes[0] ?? "test";

  const syntheticPayload = {
    event: eventType,
    data: {},
    timestamp: new Date().toISOString(),
    synthetic: true,
  };

  const body = JSON.stringify(syntheticPayload);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (webhook.signingSecret) {
    headers["X-Webhook-Signature"] = `sha256=${signPayload(webhook.signingSecret, body)}`;
  }

  let httpStatus: number | null = null;
  let responseBody: string;
  let success = false;
  const startTime = Date.now();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);
    const response = await safeFetch(webhook.targetUrl, {
      method: "POST",
      headers,
      body,
      signal: controller.signal,
    });
    clearTimeout(timer);

    httpStatus = response.status;
    const rawBody = await response.text().catch(() => "");
    responseBody = rawBody.slice(0, 4096); // truncate to 4 KB
    success = response.status >= 200 && response.status < 300;
  } catch {
    responseBody = "timeout or network error";
  }

  const latencyMs = Date.now() - startTime;

  const [delivery] = await db
    .insert(developerWebhookDeliveriesTable)
    .values({
      tenantId,
      webhookId: webhook.id,
      eventType,
      payload: syntheticPayload,
      httpStatus,
      responseBody,
      retryCount: 0,
      success,
      latencyMs,
      isReplay: false,
    })
    .returning();

  return res.status(201).json(delivery);
});

// GET /webhooks/:id/deliveries
webhooksRouter.get("/:id/deliveries", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const deliveries = await db
    .select()
    .from(developerWebhookDeliveriesTable)
    .where(
      and(
        eq(developerWebhookDeliveriesTable.webhookId, req.params.id as string),
        eq(developerWebhookDeliveriesTable.tenantId, tenantId),
      ),
    )
    .orderBy(desc(developerWebhookDeliveriesTable.attemptedAt))
    .limit(100);

  return res.json(deliveries);
});

// POST /webhooks/:id/deliveries/:deliveryId/replay
webhooksRouter.post("/:id/deliveries/:deliveryId/replay", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  // Look up webhook by id + tenantId
  const [webhook] = await db
    .select()
    .from(developerWebhooksTable)
    .where(
      and(
        eq(developerWebhooksTable.id, req.params.id as string),
        eq(developerWebhooksTable.tenantId, tenantId),
      ),
    );

  if (!webhook) return res.status(404).json({ error: "Webhook not found" });

  // Look up original delivery by deliveryId + webhookId + tenantId
  const [originalDelivery] = await db
    .select()
    .from(developerWebhookDeliveriesTable)
    .where(
      and(
        eq(developerWebhookDeliveriesTable.id, req.params.deliveryId!),
        eq(developerWebhookDeliveriesTable.webhookId, webhook.id),
        eq(developerWebhookDeliveriesTable.tenantId, tenantId),
      ),
    );

  if (!originalDelivery) return res.status(404).json({ error: "Delivery not found" });

  // Resend original payload using same signing logic
  const body = JSON.stringify(originalDelivery.payload);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (webhook.signingSecret) {
    headers["X-Webhook-Signature"] = `sha256=${signPayload(webhook.signingSecret, body)}`;
  }

  let httpStatus: number | null = null;
  let responseBody: string;
  let success = false;
  const startTime = Date.now();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);
    const response = await safeFetch(webhook.targetUrl, {
      method: "POST",
      headers,
      body,
      signal: controller.signal,
    });
    clearTimeout(timer);

    httpStatus = response.status;
    const rawBody = await response.text().catch(() => "");
    responseBody = rawBody.slice(0, 4096); // truncate to 4 KB
    success = response.status >= 200 && response.status < 300;
  } catch {
    responseBody = "timeout or network error";
  }

  const latencyMs = Date.now() - startTime;

  // Insert new delivery record with isReplay=true, originalDeliveryId set
  const [replayDelivery] = await db
    .insert(developerWebhookDeliveriesTable)
    .values({
      tenantId,
      webhookId: webhook.id,
      eventType: originalDelivery.eventType,
      payload: originalDelivery.payload as Record<string, unknown>,
      httpStatus,
      responseBody,
      retryCount: 0,
      success,
      latencyMs,
      isReplay: true,
      originalDeliveryId: originalDelivery.id,
    })
    .returning();

  return res.status(201).json(replayDelivery);
});

// POST /webhooks/:id/replay-from-event/:eventId
webhooksRouter.post("/:id/replay-from-event/:eventId", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  // Look up webhook by id + tenantId
  const [webhook] = await db
    .select()
    .from(developerWebhooksTable)
    .where(and(eq(developerWebhooksTable.id, req.params.id as string), eq(developerWebhooksTable.tenantId, tenantId)));

  if (!webhook) return res.status(404).json({ error: "Webhook not found" });

  // Fetch the platform event from Auth_Service
  let platformEvent: { id: string; eventType: string; payload: Record<string, unknown> } | null = null;
  try {
    const evtRes = await fetch(
      `${AUTH_SERVICE_URL}/internal/events/${req.params.eventId}`,
      { headers: { "x-tenant-id": tenantId, ...internalAuthHeaders() } },
    );
    if (evtRes.ok) {
      platformEvent = (await evtRes.json()) as { id: string; eventType: string; payload: Record<string, unknown> };
    }
  } catch {
    // ignore network errors — will return 404 below
  }

  if (!platformEvent) return res.status(404).json({ error: "Platform event not found" });

  // Build and deliver the payload
  const body = JSON.stringify({
    event: platformEvent.eventType,
    data: platformEvent.payload,
    timestamp: new Date().toISOString(),
    replayedFromEventId: req.params.eventId,
  });
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (webhook.signingSecret) {
    headers["X-Webhook-Signature"] = `sha256=${signPayload(webhook.signingSecret, body)}`;
  }

  let httpStatus: number | null = null;
  let responseBody: string;
  let success = false;
  const startTime = Date.now();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);
    const response = await safeFetch(webhook.targetUrl, { method: "POST", headers, body, signal: controller.signal });
    clearTimeout(timer);
    httpStatus = response.status;
    responseBody = (await response.text().catch(() => "")).slice(0, 4096);
    success = response.status >= 200 && response.status < 300;
  } catch {
    responseBody = "timeout or network error";
  }

  const latencyMs = Date.now() - startTime;

  const [delivery] = await db
    .insert(developerWebhookDeliveriesTable)
    .values({
      tenantId,
      webhookId: webhook.id,
      eventType: platformEvent.eventType,
      payload: { event: platformEvent.eventType, data: platformEvent.payload, replayedFromEventId: req.params.eventId },
      httpStatus,
      responseBody,
      retryCount: 0,
      success,
      latencyMs,
      isReplay: true,
    })
    .returning();

  return res.status(201).json(delivery);
});

// POST /webhooks/dlq/:id/resolve
webhooksRouter.post("/dlq/:id/resolve", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [entry] = await db
    .update(developerWebhookDlqTable)
    .set({ resolvedAt: new Date() })
    .where(and(eq(developerWebhookDlqTable.id, req.params.id as string), eq(developerWebhookDlqTable.tenantId, tenantId)))
    .returning();

  if (!entry) return res.status(404).json({ error: "DLQ entry not found" });
  return res.json(entry);
});

// ── Delivery Engine ───────────────────────────────────────────────────────────

const DELIVERY_TIMEOUT_MS = 10_000;
const MAX_RETRIES = 5;
const AUTO_DISABLE_THRESHOLD = 10;

function signPayload(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

async function attemptDelivery(
  targetUrl: string,
  payload: unknown,
  signingSecret: string | null,
  signal: AbortSignal,
): Promise<{ status: number; body: string }> {
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (signingSecret) {
    headers["X-Webhook-Signature"] = `sha256=${signPayload(signingSecret, body)}`;
  }

  const response = await safeFetch(targetUrl, { method: "POST", headers, body, signal });
  const responseBody = await response.text().catch(() => "");
  return { status: response.status, body: responseBody };
}

export async function deliverWebhookEvent(
  tenantId: string,
  eventType: string,
  payload: unknown,
): Promise<void> {
  // Find all active webhooks subscribed to this event type for the tenant
  const hooks = await db
    .select()
    .from(developerWebhooksTable)
    .where(
      and(
        eq(developerWebhooksTable.tenantId, tenantId),
        eq(developerWebhooksTable.isActive, true),
      ),
    );

  const subscribed = hooks.filter((h) => {
    const types = h.eventTypes as string[];
    return types.includes(eventType) || types.includes("*");
  });

  for (const hook of subscribed) {
    let lastStatus: number | null = null;
    let lastBody = "";
    let success = false;
    let retryCount = 0;
    const deliveryStartTime = Date.now();

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      if (attempt > 0) {
        // Exponential backoff: 1s, 2s, 4s, 8s, 16s for retries 1–5
        await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt - 1)));
        retryCount = attempt;
      }

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);
        const result = await attemptDelivery(
          hook.targetUrl,
          payload,
          hook.signingSecret,
          controller.signal,
        );
        clearTimeout(timer);

        lastStatus = result.status;
        lastBody = result.body;

        if (result.status >= 200 && result.status < 300) {
          success = true;
          break;
        }
      } catch {
        lastStatus = null;
        lastBody = "timeout or network error";
      }
    }

    const latencyMs = Date.now() - deliveryStartTime;

    // Record delivery attempt
    await db.insert(developerWebhookDeliveriesTable).values({
      tenantId,
      webhookId: hook.id,
      eventType,
      payload: payload as Record<string, unknown>,
      httpStatus: lastStatus,
      responseBody: lastBody,
      retryCount,
      success,
      latencyMs,
      isReplay: false,
    });

    if (!success) {
      const newFailures = hook.consecutiveFailures + 1;

      // Insert into DLQ for manual review/replay
      await db.insert(developerWebhookDlqTable).values({
        tenantId,
        webhookId: hook.id,
        eventType,
        payload: payload as Record<string, unknown>,
        failureReason: lastBody || "All retries exhausted",
        totalAttempts: retryCount + 1,
      }).catch(() => {/* best-effort DLQ insert */});

      if (newFailures >= AUTO_DISABLE_THRESHOLD) {
        // Auto-disable and notify tenant admin
        await db
          .update(developerWebhooksTable)
          .set({
            isActive: false,
            consecutiveFailures: newFailures,
            disabledAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(developerWebhooksTable.id, hook.id));

        // Notify tenant admin via notification-service
        fetch(`${NOTIFICATION_SERVICE_URL}/api/notifications/emit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantId,
            type: "webhook_auto_disabled",
            payload: { webhookId: hook.id, targetUrl: hook.targetUrl },
          }),
        }).catch(() => {/* best-effort */});
      } else {
        await db
          .update(developerWebhooksTable)
          .set({ consecutiveFailures: newFailures, updatedAt: new Date() })
          .where(eq(developerWebhooksTable.id, hook.id));
      }
    } else {
      // Reset failure counter on success
      if (hook.consecutiveFailures > 0) {
        await db
          .update(developerWebhooksTable)
          .set({ consecutiveFailures: 0, updatedAt: new Date() })
          .where(eq(developerWebhooksTable.id, hook.id));
      }
    }
  }
}
