import { Router, Request, Response } from "express";
import { eq, and, desc } from "drizzle-orm";
import { db } from "../db.js";
import { ticketEmailThreadsTable, insertEmailThreadSchema } from "../schema/index.js";
import { publishPlatformEvent, emitAuditEvent } from "@Opseron/shared/createService.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;

/**
 * Stored-XSS hardening for outbound email bodies: strips script/object/embed
 * elements, inline event handlers, and javascript: URLs before persisting.
 * Regex-based (no DOM, no deps) — defense in depth; the client also renders
 * through DOMPurify.
 */
function sanitizeEmailHtml(html: string): string {
  let out = html;
  out = out.replace(/<\s*script[\s\S]*?<\s*\/\s*script\s*>/gi, "");
  out = out.replace(/<\s*(iframe|object|embed|form|meta|link|base|style)[\s\S]*?<\s*\/\s*\1\s*>/gi, "");
  out = out.replace(/<\s*(iframe|object|embed|form|meta|link|base|style)[^>]*>/gi, "");
  out = out.replace(/\s+on[a-z_]+\s*=\s*"[^"]*"/gi, "");
  out = out.replace(/\s+on[a-z_]+\s*=\s*'[^']*'/gi, "");
  out = out.replace(/\s+on[a-z_]+\s*=\s*[^\s>]+/gi, "");
  out = out.replace(/(href|src)\s*=\s*["']?\s*javascript:[^"'\s>]*/gi, '$1="#"');
  return out;
}

// GET /:ticketId/email-threads — list all email messages in a ticket thread
router.get("/:ticketId/email-threads", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const ticketId = String(req.params.ticketId);
    if (!ticketId) return errorResponse(res, 400, "VALIDATION_ERROR", "ticketId is required");

    const threads = await db
      .select()
      .from(ticketEmailThreadsTable)
      .where(and(
        eq(ticketEmailThreadsTable.ticketId, ticketId),
        eq(ticketEmailThreadsTable.tenantId, tenantId),
      ))
      .orderBy(desc(ticketEmailThreadsTable.sentAt));

    res.json(threads);
  } catch (err) {
    console.error("Error fetching email threads:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST /:ticketId/email-threads — add an outbound email to the thread
router.post("/:ticketId/email-threads", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const userId = uid(req);
    const ticketId = String(req.params.ticketId);
    if (!ticketId) return errorResponse(res, 400, "VALIDATION_ERROR", "ticketId is required");

    const body = req.body as Record<string, unknown>;
    if (!body.toAddresses || !body.subject || !body.bodyText) {
      return errorResponse(res, 400, "VALIDATION_ERROR", "toAddresses, subject, and bodyText are required");
    }

    const parsed = insertEmailThreadSchema.parse({
      ticketId,
      tenantId,
      fromAddress: body.fromAddress || userId,
      toAddresses: body.toAddresses,
      ccAddresses: body.ccAddresses || null,
      subject: body.subject,
      bodyHtml: body.bodyHtml ? sanitizeEmailHtml(String(body.bodyHtml)) : null,
      bodyText: body.bodyText,
      direction: "outbound",
      attachments: body.attachments || [],
      sentAt: new Date(),
    });

    const [created] = await db.insert(ticketEmailThreadsTable).values(parsed).returning();

    void emitAuditEvent(tenantId, userId, "CREATE", "email_thread", created.id, "ticket-service", "success", { ticketId, to: body.toAddresses, subject: body.subject });
    void publishPlatformEvent(tenantId, "ticket.email.sent", "ticket", ticketId, { emailId: created.id, to: body.toAddresses, subject: body.subject }, userId);

    res.status(201).json(created);
  } catch (err) {
    console.error("Error creating email thread entry:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
