import { Router, Request, Response } from "express";
import { z } from "zod";
import { eq, and, desc, sql, count } from "drizzle-orm";
import crypto from "node:crypto";
import { db } from "../../db.js";
import { emailMessagesTable, emailTrackingEventsTable } from "../../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";

export const emailMessagesRouter = Router();

const NOTIF_URL = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";
const SENDER_ADDRESS = process.env["EMAIL_FROM"] ?? "noreply@Opseron.io";
const API_BASE = (process.env["PUBLIC_API_BASE_URL"] ?? "https://app.opseron.com").replace(/\/$/, "");

const tid = (req: { headers: Record<string, unknown> }): string => String(req.headers["x-tenant-id"] ?? "");
const uid = (req: { headers: Record<string, unknown> }): string => String(req.headers["x-user-id"] ?? "");
const pathId = (req: Request): string => String(req.params["id"] ?? "");
const pathEntityType = (req: Request): string => String(req.params["entityType"] ?? "");
const pathEntityId = (req: Request): string => String(req.params["entityId"] ?? "");

const ENTITY_TYPES = ["account", "contact", "lead", "opportunity", "deal", "quotation", "ticket", "project"] as const;

const composeSchema = z.object({
  to: z.string().email(),
  from: z.string().email().optional(),
  subject: z.string().min(1),
  bodyHtml: z.string().min(1),
  bodyText: z.string().optional().nullable(),
  entityType: z.enum(ENTITY_TYPES),
  entityId: z.string().uuid(),
  inReplyTo: z.string().uuid().optional().nullable(),
  signatureHtml: z.string().optional().nullable(),
});

type ComposePayload = z.infer<typeof composeSchema>;

async function queueOutboundEmail(payload: ComposePayload, composedHtml: string, composedText: string, trackingId: string, tenantId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const resp = await fetch(`${NOTIF_URL}/api/notifications/send-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
      body: JSON.stringify({
        to: payload.to,
        subject: payload.subject,
        htmlBody: composedHtml,
        textBody: composedText || undefined,
        trackingId,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!resp.ok) {
      const detail = await resp.text().catch(() => "");
      return { ok: false, error: `Email service returned HTTP ${resp.status}${detail ? `: ${detail.slice(0, 300)}` : ""}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

emailMessagesRouter.post("/", requirePermission("crm", "write"), async (req: Request, res: Response) => {
  const tenantId = tid(req);
  const userId = uid(req);
  if (!tenantId || !userId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenant or user context");

  const parsed = composeSchema.safeParse(req.body);
  if (!parsed.success) return errorResponse(res, 422, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten() as Record<string, unknown>);
  const data = parsed.data;

  const trackingId = crypto.randomUUID();
  const messageId = `<${crypto.randomUUID()}@opseron.com>`;

  let threadId: string;
  let inReplyTo: string | null = null;
  if (data.inReplyTo) {
    const [parent] = await db.select().from(emailMessagesTable).where(
      and(eq(emailMessagesTable.id, data.inReplyTo), eq(emailMessagesTable.tenantId, tenantId)),
    );
    if (parent) {
      inReplyTo = parent.id;
      threadId = parent.threadId ?? parent.id;
    } else {
      threadId = crypto.randomUUID();
    }
  } else {
    threadId = crypto.randomUUID();
  }

  let composedHtml = data.bodyHtml;
  if (data.signatureHtml) composedHtml = `${composedHtml}\n${data.signatureHtml}`;
  const plainText = data.bodyText ?? composedHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

  const [message] = await db.insert(emailMessagesTable).values({
    tenantId,
    customerEntityType: data.entityType,
    entityId: data.entityId,
    direction: "outbound",
    to: data.to,
    from: data.from ?? SENDER_ADDRESS,
    subject: data.subject,
    bodyHtml: composedHtml,
    bodyText: plainText,
    inReplyTo,
    threadId,
    messageId,
    trackingId,
    sentAt: new Date(),
  }).returning();

  const delivery = await queueOutboundEmail(data, composedHtml, plainText, trackingId, tenantId);
  if (!delivery.ok) {
    console.error("[crm-email] queued message but outbound send failed:", delivery.error);
  }

  void emitAuditEvent(tenantId, userId, "CREATE", "email_message", message.id, "sales-svc", "success", {
    entityType: data.entityType, entityId: data.entityId, to: data.to, subject: data.subject, threadId: message.threadId,
  });

  return res.status(201).json({ ...message, deliveryStatus: delivery.ok ? "queued" : "failed", deliveryError: delivery.error ?? null });
});

emailMessagesRouter.get("/:id/tracking", requirePermission("crm", "read"), async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenant context");

  const [message] = await db.select().from(emailMessagesTable).where(
    and(eq(emailMessagesTable.id, pathId(req)), eq(emailMessagesTable.tenantId, tenantId)),
  );
  if (!message) return errorResponse(res, 404, "NOT_FOUND", "Email message not found");
  if (!message.trackingId) return res.json({ openCount: 0, clickCount: 0, firstOpenedAt: null, firstClickedAt: null, lastOpenedAt: null, lastClickedAt: null, events: [] });

  const events = await db.select().from(emailTrackingEventsTable)
    .where(eq(emailTrackingEventsTable.trackingId, message.trackingId))
    .orderBy(desc(emailTrackingEventsTable.occurredAt));

  let openCount = 0;
  let clickCount = 0;
  for (const event of events) {
    if (event.eventType === "open") openCount++;
    else if (event.eventType === "click") clickCount++;
  }
  const opens = events.filter((e) => e.eventType === "open");
  const clicks = events.filter((e) => e.eventType === "click");
  const recent = [...opens, ...clicks].sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()).slice(0, 50);

  return res.json({
    openCount,
    clickCount,
    firstOpenedAt: opens.length > 0 ? opens[opens.length - 1]!.occurredAt : null,
    firstClickedAt: clicks.length > 0 ? clicks[clicks.length - 1]!.occurredAt : null,
    lastOpenedAt: opens.length > 0 ? opens[0]!.occurredAt : null,
    lastClickedAt: clicks.length > 0 ? clicks[0]!.occurredAt : null,
    events: recent,
  });
});

emailMessagesRouter.get("/:entityType/:entityId", requirePermission("crm", "read"), async (req: Request, res: Response) => {
  const tenantId = tid(req);
  if (!tenantId) return errorResponse(res, 400, "BAD_REQUEST", "Missing tenant context");
  const entityType = pathEntityType(req);
  const entityId = pathEntityId(req);
  if (!ENTITY_TYPES.includes(entityType as (typeof ENTITY_TYPES)[number])) {
    return errorResponse(res, 422, "VALIDATION_ERROR", `entityType must be one of: ${ENTITY_TYPES.join(", ")}`);
  }
  if (!z.string().uuid().safeParse(entityId).success) {
    return errorResponse(res, 422, "VALIDATION_ERROR", "entityId must be a UUID");
  }

  const messages = await db.select().from(emailMessagesTable)
    .where(and(eq(emailMessagesTable.tenantId, tenantId), eq(emailMessagesTable.customerEntityType, entityType), eq(emailMessagesTable.entityId, entityId)))
    .orderBy(desc(emailMessagesTable.sentAt));

  const threadsMap = new Map<string, typeof messages>();
  for (const message of messages) {
    const key = message.threadId ?? message.id;
    const existing = threadsMap.get(key) ?? [];
    existing.push(message);
    threadsMap.set(key, existing);
  }
  const threads = Array.from(threadsMap.entries()).map(([threadIdValue, threadMessages]) => {
    const chronological = [...threadMessages].sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime());
    const first = chronological[0]!;
    return {
      threadId: threadIdValue,
      subject: first.subject,
      startedAt: first.sentAt,
      lastActivityAt: chronological[chronological.length - 1]!.sentAt,
      messageCount: chronological.length,
      messages: chronological,
    };
  }).sort((a, b) => new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime());

  return res.json({ entityType, entityId, total: messages.length, threads });
});
