import { Router, Request, Response } from "express";
import { eq, and, desc, gte, lte, gt, asc, or, isNull, lt, inArray } from "drizzle-orm";
import { db, pool } from "../../db.js";
import { quotationsTable, quoteLineItemsTable, quoteApprovalsTable, discountRulesTable, quotationVersionsTable, cpqRulesTable, quoteCommentsTable, insertQuotationSchema, insertLineItemSchema, insertApprovalSchema, insertDiscountRuleSchema, updateQuoteStatusSchema, leadsTable, opportunitiesTable, opportunityContactsTable, crmContactsTable, emailSignaturesTable } from "../../schema/index.js";
import type { Quotation, QuoteLineItem } from "../../schema/index.js";
import { nanoid } from "nanoid";
import PDFDocument from "pdfkit";
import {
  publishQuoteAccepted,
  publishQuoteExpired,
  publishQuoteExpiring,
} from "../../kafka/producer.js";
import { emitAuditEvent } from "@Opseron/shared/createService.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";
import { RecycleBinService } from "@Opseron/shared/lifecycle/RecycleBinService.js";
import { txClient } from "../../utils/txClient.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { z } from "zod";
import { CURRENCIES } from "./currencies.js";
import { createCalculateTaxHandler } from "./taxRates.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;
const pid = (req: Request, key = "id") => String(req.params[key]);
const recycleBin = new RecycleBinService(pool);

const NOTIF_URL = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";

/**
 * E-signature signing secret — read once at module init.
 * Production refuses to boot with a missing/shipped-default/too-short secret so
 * signing tokens can never be forged against a known value.
 */
const esignJwtSecret = (() => {
  const configured = process.env["JWT_SECRET"];
  const knownInsecureDefaults = new Set([
    "change-me-in-production",
    "change-me-super-secret-jwt-key-at-least-32-chars",
  ]);
  const insecure = !configured || knownInsecureDefaults.has(configured) || configured.length < 32;
  if (insecure) {
    if (process.env["NODE_ENV"] === "production") {
      throw new Error(
        "[quotation-service] Refusing to start: JWT_SECRET must be set to a strong value (>= 32 chars, not a shipped default) in production (used to sign e-signature tokens)",
      );
    }
    return "development-only-insecure-secret";
  }
  return configured;
})();

async function emitNotification(tenantId: string, userId: string, type: string, title: string, body: string, entityType: string, entityId: string, recipientId?: string) {
  try {
    await fetch(`${NOTIF_URL}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system" },
      body: JSON.stringify({ userId: recipientId ?? userId, type, title, body, entityType, entityId }),
    });
  } catch { /* fire-and-forget */ }
}

/**
 * Resolve the customer contact email for a quotation via the opportunity
 * chain: opportunity.lead → leads.contact_email, then opportunity contacts
 * (crm_contacts.email). Quotations do not store a customer email column.
 */
async function resolveQuoteCustomerEmail(quote: Pick<Quotation, "opportunityId">): Promise<{ email: string; name: string } | null> {
  if (!quote.opportunityId) return null;
  const opportunity = await db.query.opportunitiesTable.findFirst({ where: eq(opportunitiesTable.id, quote.opportunityId) });
  if (!opportunity) return null;
  if (opportunity.leadId) {
    const lead = await db.query.leadsTable.findFirst({ where: eq(leadsTable.id, opportunity.leadId) });
    if (lead?.contactEmail) return { email: lead.contactEmail, name: opportunity.companyName };
  }
  const links = await db.query.opportunityContactsTable.findMany({ where: eq(opportunityContactsTable.opportunityId, opportunity.id) });
  for (const link of links) {
    const contact = await db.query.crmContactsTable.findFirst({ where: eq(crmContactsTable.id, link.contactId) });
    if (contact?.email) return { email: contact.email, name: `${contact.firstName} ${contact.lastName}`.trim() || opportunity.companyName };
  }
  return null;
}

/** Queue an email (with an optional PDF attachment) via people-svc mail path. */
async function sendQuoteEmail(opts: {
  tenantId: string; to: string; toName: string; subject: string; templateId: string;
  params: Record<string, string>; attachment: { filename: string; base64: string } | null;
  signatureHtml?: string;
}): Promise<void> {
  const resp = await fetch(`${NOTIF_URL}/api/notifications/send-email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-tenant-id": opts.tenantId },
    body: JSON.stringify({
      to: opts.to,
      toName: opts.toName,
      subject: opts.subject,
      templateId: opts.templateId,
      params: opts.params,
      ...(opts.signatureHtml ? { signatureHtml: opts.signatureHtml } : {}),
      ...(opts.attachment ? { attachments: [{ filename: opts.attachment.filename, contentBase64: opts.attachment.base64 }] } : {}),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => "");
    throw new Error(`Email service returned HTTP ${resp.status}${detail ? `: ${detail.slice(0, 300)}` : ""}`);
  }
}

/** Resolve a sender's email signature (by id, falling back to their default). */
async function resolveSenderSignature(tenantId: string, userId: string, signatureId?: string): Promise<string | undefined> {
  try {
    const scope = and(eq(emailSignaturesTable.tenantId, tenantId), eq(emailSignaturesTable.userId, userId));
    let signature = signatureId
      ? await db.query.emailSignaturesTable.findFirst({ where: and(scope, eq(emailSignaturesTable.id, signatureId)) })
      : null;
    if (!signature) {
      signature = await db.query.emailSignaturesTable.findFirst({ where: and(scope, eq(emailSignaturesTable.isDefault, true)) })
        ?? await db.query.emailSignaturesTable.findFirst({ where: scope });
    }
    return signature?.bodyHtml ?? undefined;
  } catch { return undefined; }
}

const updateLineItemSchema = z.object({
  description: z.string().min(1).optional(),
  quantity: z.number().int().positive().optional(),
  unitPrice: z.number().positive().optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  discount: z.number().min(0).max(100).optional(),
});

async function decideQuoteApproval(req: Request, res: Response) {
  try {
    const { decision, reason } = req.body as { decision: "approved" | "rejected"; reason?: string };
    if (!["approved", "rejected"].includes(decision)) { errorResponse(res, 400, "VALIDATION_ERROR", "decision must be approved or rejected"); return; }
    const [approval] = await db.update(quoteApprovalsTable).set({ status: decision, approvedById: uid(req), reason, decidedAt: new Date() }).where(eq(quoteApprovalsTable.id, pid(req, "approvalId"))).returning();
    if (!approval) { errorResponse(res, 404, "NOT_FOUND", "Approval not found"); return; }
    await db.update(quotationsTable).set({ status: decision, updatedAt: new Date() }).where(eq(quotationsTable.id, approval.quotationId));
    void emitAuditEvent(tid(req), uid(req), "STATUS_CHANGE", "quotation", approval.quotationId, "quotation-service", "success", { approvalId: approval.id, status: decision, reason });
    res.json(approval);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
}

/** Fire-and-forward: notify commerce-service to create a Sales_Order from an accepted quotation. */
async function notifyCommerceOrderCreation(
  tenantId: string,
  userId: string,
  quotationId: string,
): Promise<void> {
  try {
    const quote = await db.query.quotationsTable.findFirst({ where: eq(quotationsTable.id, quotationId) });
    if (!quote) return;
    const lineItems = await db.query.quoteLineItemsTable.findMany({ where: eq(quoteLineItemsTable.quotationId, quotationId) });

    const commerceUrl = process.env["COMMERCE_SERVICE_URL"] ?? "http://localhost:3003";
    const r = await fetch(`${commerceUrl}/api/commerce/internal/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        "x-user-id": userId,
        ...internalAuthHeaders(),
      },
      body: JSON.stringify({
        tenantId,
        quotationId,
        lineItems: lineItems.map((i) => ({
          description: i.description,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
          lineTotal: i.lineTotal,
        })),
        customerDetails: {
          opportunityId: quote.opportunityId ?? undefined,
        },
      }),
    });
    if (!r.ok) {
      console.error(`[quotation-service] commerce-service /internal/orders returned HTTP ${r.status} (502 upstream)`);
    }
  } catch (err: unknown) {
    console.error("[quotation-service] commerce-service /internal/orders call failed (502 upstream):", err);
  }
}

async function recalcTotals(quotationId: string) {
  const items = await db.query.quoteLineItemsTable.findMany({ where: eq(quoteLineItemsTable.quotationId, quotationId) });
  const subtotal = items.reduce((sum, i) => sum + parseFloat(i.lineTotal), 0);
  await db.update(quotationsTable).set({ subtotal: subtotal.toFixed(2), total: subtotal.toFixed(2), updatedAt: new Date() }).where(eq(quotationsTable.id, quotationId));
}

/* ── Metrics ── */
router.get("/metrics/win-rate", async (req: Request, res: Response) => {
  try {
    const all = await db.query.quotationsTable.findMany({ where: eq(quotationsTable.tenantId, tid(req)) });
    const sent = all.filter(q => ["sent", "accepted", "rejected"].includes(q.status)).length;
    const accepted = all.filter(q => q.status === "accepted").length;
    const rate = sent > 0 ? Math.round((accepted / sent) * 100) : 0;
    res.json({ rate, accepted, sent });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/metrics/average-value", async (req: Request, res: Response) => {
  try {
    const all = await db.query.quotationsTable.findMany({ where: eq(quotationsTable.tenantId, tid(req)) });
    const withValue = all.filter(q => q.total && parseFloat(q.total) > 0);
    const avg = withValue.length > 0
      ? withValue.reduce((sum, q) => sum + parseFloat(q.total ?? "0"), 0) / withValue.length
      : 0;
    res.json({ average: Math.round(avg * 100) / 100, count: withValue.length });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.get("/metrics/status-distribution", async (req: Request, res: Response) => {
  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(quotationsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(quotationsTable.branchId, branchIdStr), isNull(quotationsTable.branchId)));
    const all = await db.query.quotationsTable.findMany({ where: and(...conditions) });
    const dist: Record<string, number> = {};
    for (const q of all) { dist[q.status] = (dist[q.status] ?? 0) + 1; }
    res.json(Object.entries(dist).map(([status, count]) => ({ status, count })));
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Quotations ── */
router.get("/", async (req: Request, res: Response) => {
  try {
    const { status, cursor, limit = "50" } = req.query as Record<string, string>;
    const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? "50", 10) || 50));
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(quotationsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(quotationsTable.branchId, branchIdStr), isNull(quotationsTable.branchId)));
    if (cursor) conditions.push(gt(quotationsTable.id, cursor));
    const items = await db
      .select()
      .from(quotationsTable)
      .where(and(...conditions))
      .orderBy(asc(quotationsTable.id))
      .limit(limitNum);
    const nextCursor = items.length === limitNum ? (items.at(-1)?.id ?? null) : null;
    res.json({ items: items.filter(q => !status || q.status === status), nextCursor });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/", async (req: Request, res: Response) => {
  try {
    const quoteNumber = `Q-${Date.now()}-${nanoid(6)}`;
    const branchId = req.headers["x-branch-id"] as string | undefined;
    const parsed = insertQuotationSchema.safeParse({ ...req.body, tenantId: tid(req), createdById: uid(req), quoteNumber, branchId: branchId ?? null });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [quote] = await db.insert(quotationsTable).values(parsed.data).returning();
    void emitAuditEvent(tid(req), uid(req), "CREATE", "quotation", quote!.id, "quotation-service", "success", { quoteNumber: quote!.quoteNumber, status: quote!.status });
    res.status(201).json(quote);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.put("/approvals/:approvalId/decide", decideQuoteApproval);
/* Ingress / proxies that preserve the service mount segment (e.g. /quotations/approvals/... on upstream). */
router.put("/quotations/approvals/:approvalId/decide", decideQuoteApproval);

/* ── Approval Workflow shortcuts ── */
router.post("/:id/submit", async (req: Request, res: Response) => {
  try {
    const [updated] = await db.update(quotationsTable).set({ status: "pending_approval", updatedAt: new Date() }).where(and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req)))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/approve", async (req: Request, res: Response) => {
  try {
    const [updated] = await db.update(quotationsTable).set({ status: "approved", updatedAt: new Date() }).where(and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req)))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    void emitAuditEvent(tid(req), uid(req), "STATUS_CHANGE", "quotation", updated.id, "quotation-service", "success", { quoteNumber: updated.quoteNumber, status: "approved" });
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/reject", async (req: Request, res: Response) => {
  try {
    const { reason } = req.body as { reason?: string };
    const updates: Record<string, unknown> = { status: "rejected", updatedAt: new Date() };
    if (reason) updates["notes"] = reason;
    const [updated] = await db.update(quotationsTable).set(updates).where(and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req)))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/send", requirePermission("quotations", "write"), async (req: Request, res: Response) => {
  try {
    const quote = await db.query.quotationsTable.findFirst({ where: and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))) });
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }

    const customer = await resolveQuoteCustomerEmail(quote);
    if (!customer?.email) {
      errorResponse(res, 422, "VALIDATION_ERROR", "No customer email on file for this quotation — add a contact email to the linked opportunity/lead and try again");
      return;
    }

    const signatureHtml = await resolveSenderSignature(tid(req), uid(req), String(req.body?.signatureId ?? ""));

    const lineItems = await db.query.quoteLineItemsTable.findMany({ where: eq(quoteLineItemsTable.quotationId, quote.id) });
    const pdf = await generateQuotePdf(quote, lineItems);
    const appUrl = process.env["APP_BASE_URL"] ?? "https://app.example.com";

    try {
      await sendQuoteEmail({
        tenantId: tid(req),
        to: customer.email,
        toName: customer.name,
        subject: `Your quotation ${quote.quoteNumber}`,
        templateId: "quote_sent",
        params: {
          quoteNumber: quote.quoteNumber,
          customerName: customer.name,
          total: quote.total ?? "0",
          currency: quote.currency ?? "USD",
          validUntil: quote.validUntil ? new Date(quote.validUntil).toLocaleDateString() : "",
          quoteUrl: `${appUrl}/quotations/${quote.id}`,
        },
        attachment: { filename: `quote-${quote.quoteNumber}.pdf`, base64: pdf.toString("base64") },
        signatureHtml,
      });
    } catch (emailErr) {
      if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service] email queue failed, status left unchanged:", emailErr);
      errorResponse(res, 502, "EMAIL_FAILED", "Quotation was not marked as sent because the email could not be queued");
      return;
    }

    const [updated] = await db.update(quotationsTable).set({ status: "sent", sentAt: new Date(), updatedAt: new Date() }).where(and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req)))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    void emitAuditEvent(tid(req), uid(req), "STATUS_CHANGE", "quotation", updated.id, "quotation-service", "success", { quoteNumber: updated.quoteNumber, status: "sent", emailedTo: customer.email });
    void emitNotification(tid(req), uid(req), "quote_sent", "Quotation Sent", `Quotation ${updated.quoteNumber} was emailed to ${customer.email}`, "quotation", updated.id, updated.createdById);
    res.json({ ...updated, email: { to: customer.email, status: "queued" } });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** POST /:id/convert-to-order — convert an approved/accepted quote to a sales order */

/* ── Internal expiry automation (invoked by platform-svc scheduler) ── */
const OPEN_QUOTE_STATUSES = ["draft", "pending_approval", "approved", "sent"] as const;
const CUSTOMER_QUOTE_STATUSES = ["approved", "sent"] as const;

/**
 * Lazily flips a quote whose `validUntil` has passed to `expired` (with audit,
 * notification + Kafka event). Returns true when the quote was just expired.
 */
async function expireQuoteIfOverdue(quote: Quotation, now: Date = new Date()): Promise<boolean> {
  if (quote.validUntil && quote.validUntil < now && (OPEN_QUOTE_STATUSES as readonly string[]).includes(quote.status)) {
    await db.update(quotationsTable)
      .set({ status: "expired", expiryRemindedAt: now, updatedAt: now })
      .where(eq(quotationsTable.id, quote.id));
    void emitAuditEvent(quote.tenantId, "system", "STATUS_CHANGE", "quotation", quote.id, "quotation-service", "success", { quoteNumber: quote.quoteNumber, status: "expired", reason: "valid_until_passed_lazy" });
    void emitNotification(quote.tenantId, "system", "quote_expired", "Quotation Expired", `Quotation ${quote.quoteNumber} expired on ${now.toLocaleDateString()}`, "quotation", quote.id, quote.createdById);
    publishQuoteExpired({
      eventId: `quote-expired-${quote.id}-${now.getTime()}`,
      tenantId: quote.tenantId,
      quoteId: quote.id,
      quoteNumber: quote.quoteNumber,
      opportunityId: quote.opportunityId ?? null,
      validUntil: quote.validUntil ? quote.validUntil.toISOString() : null,
      expiredAt: now.toISOString(),
    }).catch(() => {});
    return true;
  }
  return false;
}

/**
 * Guards lifecycle-mutating handlers. 404s a missing quote and 409s (with lazy
 * expiry audit) a quote past its validUntil. Returns false when a response was
 * already written.
 */
async function ensureQuoteActionable(req: Request, res: Response, quote: Quotation): Promise<boolean> {
  if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return false; }
  if (quote.status === "expired") { errorResponse(res, 409, "EXPIRED", "Quote has expired"); return false; }
  const now = new Date();
  if (quote.validUntil && quote.validUntil < now) {
    const justExpired = await expireQuoteIfOverdue(quote, now);
    if (justExpired) { errorResponse(res, 409, "EXPIRED", "Quote has expired (validUntil has passed)"); return false; }
  }
  return true;
}

router.post("/internal/check-expiry", async (req: Request, res: Response) => {
  const tenantId = String(req.body?.tenantId ?? "");
  if (!tenantId) { errorResponse(res, 400, "VALIDATION_ERROR", "tenantId is required"); return; }
  const headerTenant = req.headers["x-tenant-id"];
  const headerTenantStr = !headerTenant || Array.isArray(headerTenant) ? null : headerTenant;
  if (headerTenantStr && headerTenantStr !== tenantId) {
    errorResponse(res, 403, "FORBIDDEN", "tenantId does not match request tenant context"); return;
  }
  const now = new Date();
  try {
    const candidates = await db.query.quotationsTable.findMany({
      where: and(
        eq(quotationsTable.tenantId, tenantId),
        lt(quotationsTable.validUntil, now),
        inArray(quotationsTable.status, OPEN_QUOTE_STATUSES),
      ),
    });
    let expiredCount = 0;
    const appUrl = process.env["APP_BASE_URL"] ?? "https://app.example.com";
    for (const quote of candidates) {
      try {
        const wasCustomerFacing = (CUSTOMER_QUOTE_STATUSES as readonly string[]).includes(quote.status);
        if (wasCustomerFacing) {
          const customer = await resolveQuoteCustomerEmail(quote);
          if (customer?.email) {
            try {
              await sendQuoteEmail({
                tenantId,
                to: customer.email,
                toName: customer.name,
                subject: `Quotation ${quote.quoteNumber} has expired`,
                templateId: "quote_expired",
                params: {
                  quoteNumber: quote.quoteNumber,
                  recipientName: customer.name,
                  validUntil: quote.validUntil ? new Date(quote.validUntil).toLocaleDateString() : "",
                  quoteUrl: `${appUrl}/quotations/${quote.id}`,
                },
                attachment: null,
              });
            } catch (emailErr) {
              if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service] expired-quote email failed:", emailErr);
            }
          }
        }
        await db.update(quotationsTable)
          .set({ status: "expired", expiryRemindedAt: now, updatedAt: now })
          .where(eq(quotationsTable.id, quote.id));
        expiredCount += 1;
        void emitAuditEvent(tenantId, "system", "STATUS_CHANGE", "quotation", quote.id, "quotation-service", "success", { quoteNumber: quote.quoteNumber, status: "expired", reason: "valid_until_passed" });
        void emitNotification(tenantId, "system", "quote_expired", "Quotation Expired", `Quotation ${quote.quoteNumber} expired on ${now.toLocaleDateString()}`, "quotation", quote.id, quote.createdById);
        publishQuoteExpired({
          eventId: `quote-expired-${quote.id}-${now.getTime()}`,
          tenantId,
          quoteId: quote.id,
          quoteNumber: quote.quoteNumber,
          opportunityId: quote.opportunityId ?? null,
          validUntil: quote.validUntil ? quote.validUntil.toISOString() : null,
          expiredAt: now.toISOString(),
        }).catch(() => {});
      } catch (err) {
        if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service] expiry update failed:", err);
      }
    }
    res.json({ expired: expiredCount });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/internal/check-expiry-reminders", async (req: Request, res: Response) => {
  const tenantId = String(req.body?.tenantId ?? "");
  if (!tenantId) { errorResponse(res, 400, "VALIDATION_ERROR", "tenantId is required"); return; }
  const headerTenant = req.headers["x-tenant-id"];
  const headerTenantStr = !headerTenant || Array.isArray(headerTenant) ? null : headerTenant;
  if (headerTenantStr && headerTenantStr !== tenantId) {
    errorResponse(res, 403, "FORBIDDEN", "tenantId does not match request tenant context"); return;
  }
  const now = new Date();
  const horizon = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  try {
    const candidates = await db.query.quotationsTable.findMany({
      where: and(
        eq(quotationsTable.tenantId, tenantId),
        isNull(quotationsTable.expiryRemindedAt),
        gte(quotationsTable.validUntil, now),
        lte(quotationsTable.validUntil, horizon),
        inArray(quotationsTable.status, CUSTOMER_QUOTE_STATUSES),
      ),
    });
    let reminded = 0;
    const appUrl = process.env["APP_BASE_URL"] ?? "https://app.example.com";
    for (const quote of candidates) {
      let emailSent = false;
      try {
        const customer = await resolveQuoteCustomerEmail(quote);
        if (customer?.email) {
          await sendQuoteEmail({
            tenantId,
            to: customer.email,
            toName: customer.name,
            subject: `Quotation ${quote.quoteNumber} is expiring soon`,
            templateId: "quote_expiring",
            params: {
              quoteNumber: quote.quoteNumber,
              recipientName: customer.name,
              validUntil: quote.validUntil ? new Date(quote.validUntil).toLocaleDateString() : "",
              quoteUrl: `${appUrl}/quotations/${quote.id}`,
            },
            attachment: null,
          });
          emailSent = true;
        }
        await db.update(quotationsTable)
          .set({ expiryRemindedAt: now, updatedAt: now })
          .where(eq(quotationsTable.id, quote.id));
        reminded += 1;
        void emitAuditEvent(tenantId, "system", "NOTIFICATION_SENT", "quotation", quote.id, "quotation-service", "success", { quoteNumber: quote.quoteNumber, type: "quote_expiring", emailed: emailSent, sentAt: now.toISOString() });
        void emitNotification(tenantId, "system", "quote_expiring", "Quotation Expiring Soon", `Quotation ${quote.quoteNumber} expires on ${quote.validUntil ? new Date(quote.validUntil).toLocaleDateString() : ""}`, "quotation", quote.id, quote.createdById);
        publishQuoteExpiring({
          eventId: `quote-expiring-${quote.id}-${now.getTime()}`,
          tenantId,
          quoteId: quote.id,
          quoteNumber: quote.quoteNumber,
          opportunityId: quote.opportunityId ?? null,
          validUntil: quote.validUntil ? quote.validUntil.toISOString() : null,
          remindedAt: now.toISOString(),
        }).catch(() => {});
      } catch (err) {
        // Keep expiry_reminded_at unset on failure so the next hourly run retries
        if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service] expiry reminder failed:", err);
      }
    }
    res.json({ reminded });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});
router.post("/:id/convert-to-order", requirePermission("quotations", "write"), async (req: Request, res: Response) => {
  try {
    const quote = await db.query.quotationsTable.findFirst({
      where: and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))),
    });
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    if (!(await ensureQuoteActionable(req, res, quote))) { return; }
    if (!["approved", "accepted"].includes(quote.status)) {
      errorResponse(res, 409, "CONFLICT", "Quote must be approved or accepted before converting to order"); return;
    }
    if (quote.convertedToOrderAt) {
      errorResponse(res, 409, "ALREADY_CONVERTED", "Quote has already been converted to a sales order"); return;
    }
    await notifyCommerceOrderCreation(tid(req), uid(req), pid(req));
    const updates: Record<string, unknown> = {
      status: "accepted",
      acceptedAt: quote.acceptedAt ?? new Date(),
      convertedToOrderAt: new Date(),
      updatedAt: new Date(),
    };
    const [updated] = await db.update(quotationsTable)
      .set(updates)
      .where(and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    void emitAuditEvent(tid(req), uid(req), "CONVERT_TO_ORDER", "quotation", updated.id, "quotation-service", "success", { quoteNumber: updated.quoteNumber, status: "accepted", convertedToOrder: true, action: "quote.converted-to-order", convertedToOrderAt: updated.convertedToOrderAt ? new Date(updated.convertedToOrderAt).toISOString() : null });
    publishQuoteAccepted({
      eventId: `quote-accepted-${updated!.id}-${Date.now()}`,
      eventType: "quote.accepted",
      id: updated!.id,
      tenantId: tid(req),
      quoteId: updated!.id,
      quoteNumber: updated!.quoteNumber,
      customerId: String((updated as Record<string, unknown>)["customerId"] ?? ""),
      opportunityId: updated!.opportunityId ?? null,
      acceptedAt: new Date().toISOString(),
      totalAmount: String((updated as Record<string, unknown>)["total"] ?? "0"),
      currency: updated!.currency ?? "USD",
    }).catch(() => {});
    res.json({ message: "Quote converted to order", quote: updated });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/** POST/PATCH /:id/extend-expiry — extend the expiry date of a quote (newExpiryDate or relative days) */
const extendExpiryHandler = async (req: Request, res: Response) => {
  try {
    const { newExpiryDate, days, reason } = req.body as { newExpiryDate?: string; days?: number; reason?: string };
    let parsedDate: Date;
    if (newExpiryDate) {
      parsedDate = new Date(newExpiryDate);
      if (isNaN(parsedDate.getTime())) { errorResponse(res, 400, "BAD_REQUEST", "newExpiryDate is not a valid date"); return; }
    } else if (days !== undefined) {
      if (!Number.isFinite(days) || days <= 0 || days > 3650) { errorResponse(res, 400, "VALIDATION_ERROR", "days must be a positive number"); return; }
      parsedDate = new Date(Date.now() + days * 86400000);
    } else {
      errorResponse(res, 400, "VALIDATION_ERROR", "newExpiryDate or days is required"); return;
    }
    if (parsedDate <= new Date()) { errorResponse(res, 400, "VALIDATION_ERROR", "newExpiryDate must be in the future"); return; }

    const quote = await db.query.quotationsTable.findFirst({
      where: and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))),
    });
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    if (["accepted", "rejected"].includes(quote.status)) {
      errorResponse(res, 409, "CONFLICT", "Cannot extend expiry of an accepted or rejected quote"); return;
    }

    const updates: Record<string, unknown> = { validUntil: parsedDate, updatedAt: new Date() };
    // If quote was expired, revert it to sent (or draft if never sent)
    if (quote.status === "expired") {
      updates["status"] = quote.sentAt ? "sent" : "draft";
    }
    // Append reason to notes if provided
    if (reason) {
      const existingNotes = quote.notes ?? "";
      const separator = existingNotes ? "\n" : "";
      updates["notes"] = `${existingNotes}${separator}[Expiry extended: ${reason}]`;
    }

    const [updated] = await db.update(quotationsTable)
      .set(updates)
      .where(and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))))
      .returning();
    void emitAuditEvent(tid(req), uid(req), "EXTEND_EXPIRY", "quotation", updated.id, "quotation-service", "success", { quoteNumber: updated.quoteNumber, validUntil: parsedDate.toISOString() });
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
};

router.post("/:id/extend-expiry", extendExpiryHandler);
router.patch("/:id/extend-expiry", extendExpiryHandler);

router.patch("/:id/customer-response", async (req: Request, res: Response) => {
  try {
    const { accepted } = req.body as { accepted: boolean };
    if (typeof accepted !== "boolean") { errorResponse(res, 400, "VALIDATION_ERROR", "accepted (boolean) is required"); return; }
    const quote = await db.query.quotationsTable.findFirst({ where: and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))) });
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    if (!(await ensureQuoteActionable(req, res, quote))) { return; }
    const status = accepted ? "accepted" : "rejected";
    const updates: Record<string, unknown> = { status, updatedAt: new Date() };
    if (accepted) {
      updates["acceptedAt"] = new Date();
      // A customer acceptance also triggers commerce order creation — guard a
      // later duplicate convert with the same flag used by /convert-to-order.
      updates["convertedToOrderAt"] = new Date();
    }
    const [updated] = await db.update(quotationsTable).set(updates).where(and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req)))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    if (accepted) {
      notifyCommerceOrderCreation(tid(req), uid(req), updated.id).catch(() => {});
      // Publish quote.accepted event to Kafka
      publishQuoteAccepted({
        eventId: `quote-accepted-${updated.id}-${Date.now()}`,
        eventType: "quote.accepted",
        id: updated.id,
        tenantId: tid(req),
        quoteId: updated.id,
        quoteNumber: updated.quoteNumber,
        customerId: String((updated as Record<string, unknown>)["customerId"] ?? ""),
        opportunityId: updated.opportunityId ?? null,
        acceptedAt: new Date().toISOString(),
        totalAmount: String((updated as Record<string, unknown>)["total"] ?? "0"),
        currency: updated.currency ?? "USD",
      }).catch(() => {});
    }
    void emitAuditEvent(tid(req), uid(req), "STATUS_CHANGE", "quotation", updated.id, "quotation-service", "success", { quoteNumber: updated.quoteNumber, status, action: accepted ? "quote.accepted" : "quote.rejected" });
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── PDF Export ── */

/** Shared quote PDF generator — used by GET /:id/pdf and POST /:id/send (email attachment). */
function generateQuotePdf(quote: Quotation, lineItems: QuoteLineItem[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: "A4" });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const currency = quote.currency ?? "USD";
    const fmt = (v: string | null | undefined) => `${currency} ${parseFloat(v ?? "0").toFixed(2)}`;

    doc.fontSize(22).fillColor("#3B82F6").font("Helvetica-Bold").text("Opseron", { continued: false });
    doc.fontSize(16).fillColor("#1E293B").font("Helvetica-Bold").text("QUOTATION");
    doc.moveDown(0.5);

    doc.fontSize(10).fillColor("#334155").font("Helvetica");
    doc.text(`Quote #: ${quote.quoteNumber}   |   Date: ${new Date(quote.createdAt).toLocaleDateString()}${quote.validUntil ? `   |   Valid Until: ${new Date(quote.validUntil).toLocaleDateString()}` : ""}`);
    doc.text(`Status: ${quote.status.toUpperCase()}   |   Currency: ${currency}`);
    doc.moveDown(0.8);

    doc.fontSize(13).font("Helvetica-Bold").fillColor("#1E293B").text(quote.title);
    doc.moveDown(0.5);

    const tableTop = doc.y;
    const colWidths = [250, 50, 90, 90];
    const colX = [50, 300, 350, 440];
    const rowH = 20;

    doc.fontSize(9).font("Helvetica-Bold").fillColor("#374151");
    ["Description", "Qty", "Unit Price", "Total"].forEach((h, i) => {
      doc.text(h, colX[i]!, tableTop, { width: colWidths[i], align: i === 0 ? "left" : "right" });
    });
    doc.moveTo(50, tableTop + rowH - 4).lineTo(530, tableTop + rowH - 4).strokeColor("#CBD5E1").stroke();

    let rowY = tableTop + rowH;
    lineItems.forEach((item, idx) => {
      if (idx % 2 === 0) doc.rect(50, rowY - 3, 480, rowH).fillColor("#F8FAFC").fill();
      doc.fillColor("#1E293B").font("Helvetica").fontSize(9);
      doc.text(item.description ?? "", colX[0]!, rowY, { width: colWidths[0] });
      doc.text(String(item.quantity ?? 1), colX[1]!, rowY, { width: colWidths[1], align: "right" });
      doc.text(fmt(item.unitPrice), colX[2]!, rowY, { width: colWidths[2], align: "right" });
      doc.text(fmt(item.lineTotal), colX[3]!, rowY, { width: colWidths[3], align: "right" });
      rowY += rowH;
    });

    doc.moveTo(50, rowY).lineTo(530, rowY).strokeColor("#CBD5E1").stroke();
    rowY += 10;

    doc.fontSize(9).font("Helvetica").fillColor("#374151");
    doc.text("Subtotal:", 350, rowY, { width: 80, align: "right" });
    doc.text(fmt(quote.subtotal), colX[3]!, rowY, { width: colWidths[3], align: "right" });
    rowY += rowH;
    doc.text(`Tax:`, 350, rowY, { width: 80, align: "right" });
    doc.text(fmt(quote.taxAmount), colX[3]!, rowY, { width: colWidths[3], align: "right" });
    rowY += rowH;
    doc.font("Helvetica-Bold").fillColor("#1E293B");
    doc.text("Total:", 350, rowY, { width: 80, align: "right" });
    doc.text(fmt(quote.total), colX[3]!, rowY, { width: colWidths[3], align: "right" });

    if (quote.notes) {
      doc.moveDown(1.5).fontSize(9).font("Helvetica").fillColor("#555555").text(`Notes: ${quote.notes}`);
    }
    doc.moveDown(2).fontSize(8).fillColor("#9CA3AF")
      .text("Terms & Conditions: This quotation is valid for the period stated above. Prices are subject to change after the validity date. All amounts are in the specified currency.");

    doc.end();
  });
}

router.get("/:id/pdf", requirePermission("quotations", "read"), async (req: Request, res: Response) => {
  try {
    const branchId = req.headers["x-branch-id"];
    const branchIdStr = !branchId || Array.isArray(branchId) ? null : branchId;
    const conditions = [eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))] as Parameters<typeof and>;
    if (branchIdStr) conditions.push(or(eq(quotationsTable.branchId, branchIdStr), isNull(quotationsTable.branchId)));
    const quote = await db.query.quotationsTable.findFirst({ where: and(...conditions) });
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    const lineItems = await db.query.quoteLineItemsTable.findMany({ where: eq(quoteLineItemsTable.quotationId, quote.id) });
    const pdf = await generateQuotePdf(quote, lineItems);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="quote-${quote.quoteNumber}.pdf"`);
    res.setHeader("Content-Length", pdf.length);
    res.send(pdf);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Search ── */
router.get("/search", async (req: Request, res: Response) => {
  try {
    const q = String(req.query["q"] ?? "").trim();
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    if (!q) { res.json([]); return; }
    const all = await db.query.quotationsTable.findMany({ where: eq(quotationsTable.tenantId, tid(req)), limit: 200 });
    const lower = q.toLowerCase();
    const results = all
      .filter(qt => qt.title.toLowerCase().includes(lower) || qt.quoteNumber.toLowerCase().includes(lower))
      .slice(0, limit)
      .map(qt => ({ id: qt.id, type: "quotation", title: qt.title, subtitle: qt.quoteNumber, status: qt.status, url: `/quotations/${qt.id}` }));
    res.json(results);
  } catch { errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Expiry Management (Task 41) ── */

/** GET /expiring — quotes expiring in the next 7 days */
router.get("/expiring", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }
    const now = new Date();
    const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const all = await db.query.quotationsTable.findMany({
      where: and(
        eq(quotationsTable.tenantId, tenantId),
        gte(quotationsTable.validUntil, now),
        lte(quotationsTable.validUntil, in7Days),
      ),
      orderBy: [quotationsTable.validUntil],
    });
    // Exclude already-terminal statuses
    const active = all.filter(q => !["accepted", "rejected", "expired"].includes(q.status));
    res.json(active);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Recently closed ── */
router.get("/recently-closed", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "5"), 10), 20);
    const rows = await db.query.quotationsTable.findMany({
      where: and(
        eq(quotationsTable.tenantId, tenantId),
        inArray(quotationsTable.status, ["accepted", "rejected", "expired"]),
      ),
      orderBy: [desc(quotationsTable.updatedAt)],
      limit,
    });
    res.json(rows);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Duplicate ── */
router.post("/:id/duplicate", async (req: Request, res: Response) => {
  try {
    const source = await db.query.quotationsTable.findFirst({ where: and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))) });
    if (!source) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    const quoteNumber = `Q-${Date.now()}-${nanoid(6)}`;
    const [newQuote] = await db.insert(quotationsTable).values({ ...source, id: undefined as unknown as string, quoteNumber, status: "draft", createdById: uid(req), sentAt: null, acceptedAt: null, createdAt: new Date(), updatedAt: new Date() }).returning();
    const sourceItems = await db.query.quoteLineItemsTable.findMany({ where: eq(quoteLineItemsTable.quotationId, source.id) });
    if (sourceItems.length > 0) {
      await db.insert(quoteLineItemsTable).values(sourceItems.map(i => ({ ...i, id: undefined as unknown as string, quotationId: newQuote!.id })));
    }
    res.status(201).json(newQuote);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── CPQ: Configure Bundle (Task 29.3) ── */
router.post("/:id/configure", async (req: Request, res: Response) => {
  try {
    const { bundleId, selectedComponents = [], discountPercent = 0 } = req.body as {
      bundleId: string;
      selectedComponents: { componentId: string; quantity: number }[];
      discountPercent?: number;
    };

    const catalogUrl = process.env["CATALOG_SERVICE_URL"] ?? "http://localhost:3003";
    const bundleRes = await fetch(`${catalogUrl}/api/catalog/bundles/${bundleId}`, {
      headers: { "x-tenant-id": tid(req) },
    });
    if (!bundleRes.ok) { errorResponse(res, 404, "NOT_FOUND", "Bundle not found"); return; }
    const bundle = await bundleRes.json() as {
      id: string; name: string; basePrice: string; currency: string;
      components: { id: string; componentName: string; priceContribution: string; defaultQuantity: number }[];
    };

    let componentTotal = 0;
    const selectedDetails: { componentId: string; name: string; quantity: number; unitPrice: number; lineTotal: number }[] = [];
    for (const sel of selectedComponents) {
      const comp = bundle.components.find(c => c.id === sel.componentId);
      if (!comp) continue;
      const unitPrice = parseFloat(comp.priceContribution);
      const lineTotal = unitPrice * sel.quantity;
      componentTotal += lineTotal;
      selectedDetails.push({ componentId: sel.componentId, name: comp.componentName, quantity: sel.quantity, unitPrice, lineTotal });
    }

    const basePrice = parseFloat(bundle.basePrice);
    const subtotalBeforeDiscount = basePrice + componentTotal;
    const discountAmount = subtotalBeforeDiscount * (discountPercent / 100);
    const finalPrice = subtotalBeforeDiscount - discountAmount;

    const [lineItem] = await db.insert(quoteLineItemsTable).values({
      quotationId: pid(req),
      tenantId: tid(req),
      productId: bundle.id,
      description: `${bundle.name} (Bundle)`,
      quantity: 1,
      unitCost: finalPrice.toFixed(2),
      unitPrice: finalPrice.toFixed(2),
      discountPercent: discountPercent.toFixed(2),
      lineTotal: finalPrice.toFixed(2),
      sortOrder: 0,
    }).returning();

    await recalcTotals(pid(req));

    res.status(201).json({
      lineItem,
      priceBreakdown: {
        basePrice,
        componentTotal,
        subtotalBeforeDiscount,
        discountPercent,
        discountAmount,
        finalPrice,
        selectedComponents: selectedDetails,
      },
    });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── CPQ: Discount Rules (Task 29.4) ── */

function computeDiscount(
  rule: { discountType: string; discountValue: string; minQuantity: number | null; maxDiscountPercent: string | null },
  unitPrice: number,
  quantity: number,
): number {
  let discountPercent = 0;
  if (rule.discountType === "percentage") {
    discountPercent = parseFloat(rule.discountValue);
  } else if (rule.discountType === "fixed") {
    discountPercent = unitPrice > 0 ? (parseFloat(rule.discountValue) / unitPrice) * 100 : 0;
  } else if (rule.discountType === "quantity_based") {
    if (rule.minQuantity && quantity >= rule.minQuantity) {
      discountPercent = parseFloat(rule.discountValue);
    }
  }
  if (rule.maxDiscountPercent) {
    discountPercent = Math.min(discountPercent, parseFloat(rule.maxDiscountPercent));
  }
  return Math.min(discountPercent, 100);
}

// Task 29.5 — check discount approval threshold and emit workflow event
async function checkDiscountApproval(tenantId: string, quotationId: string, discountPercent: number): Promise<boolean> {
  const rules = await db.query.discountRulesTable.findMany({
    where: and(eq(discountRulesTable.tenantId, tenantId), eq(discountRulesTable.isActive, true), eq(discountRulesTable.requiresApproval, true)),
  });
  for (const rule of rules) {
    if (rule.approvalThresholdPercent && discountPercent > parseFloat(rule.approvalThresholdPercent)) {
      const workflowUrl = process.env["WORKFLOW_SERVICE_URL"] ?? "http://localhost:3007";
      await fetch(`${workflowUrl}/api/workflows/internal/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...internalAuthHeaders() },
        body: JSON.stringify({
          eventType: "discount_approval_required",
          tenantId,
          payload: { quotationId, discountPercent, thresholdPercent: parseFloat(rule.approvalThresholdPercent) },
        }),
      }).catch(err => console.warn("[quotation] Failed to emit discount_approval_required:", err));
      return true;
    }
  }
  return false;
}

router.get("/discount-rules", async (req: Request, res: Response) => {
  try {
    const rules = await db.query.discountRulesTable.findMany({
      where: and(eq(discountRulesTable.tenantId, tid(req)), eq(discountRulesTable.isActive, true)),
    });
    res.json(rules);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/discount-rules", async (req: Request, res: Response) => {
  try {
    const parsed = insertDiscountRuleSchema.safeParse({ ...req.body, tenantId: tid(req) });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [rule] = await db.insert(discountRulesTable).values(parsed.data).returning();
    res.status(201).json(rule);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/discount-rules/:ruleId", async (req: Request, res: Response) => {
  try {
    const allowed = ["name", "discountType", "discountValue", "minQuantity", "maxDiscountPercent", "requiresApproval", "approvalThresholdPercent", "isActive"];
    const updates: Record<string, unknown> = {};
    for (const key of allowed) { if (req.body[key] !== undefined) updates[key] = req.body[key]; }
    const [updated] = await db.update(discountRulesTable)
      .set(updates)
      .where(and(eq(discountRulesTable.id, pid(req, "ruleId")), eq(discountRulesTable.tenantId, tid(req))))
      .returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Discount rule not found"); return; }
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/discount-rules/:ruleId", async (req: Request, res: Response) => {
  try {
    const [deleted] = await db.delete(discountRulesTable)
      .where(and(eq(discountRulesTable.id, pid(req, "ruleId")), eq(discountRulesTable.tenantId, tid(req))))
      .returning();
    if (!deleted) { errorResponse(res, 404, "NOT_FOUND", "Discount rule not found"); return; }
    res.status(204).send();
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/apply-discount", async (req: Request, res: Response) => {
  try {
    const { lineItemId, ruleId, discountPercent: manualDiscount } = req.body as {
      lineItemId: string;
      ruleId?: string;
      discountPercent?: number;
    };

    const lineItem = await db.query.quoteLineItemsTable.findFirst({ where: eq(quoteLineItemsTable.id, lineItemId) });
    if (!lineItem) { errorResponse(res, 404, "NOT_FOUND", "Line item not found"); return; }

    let finalDiscountPercent = manualDiscount ?? 0;

    if (ruleId) {
      const rule = await db.query.discountRulesTable.findFirst({
        where: and(eq(discountRulesTable.id, ruleId), eq(discountRulesTable.tenantId, tid(req))),
      });
      if (!rule) { errorResponse(res, 404, "NOT_FOUND", "Discount rule not found"); return; }
      finalDiscountPercent = computeDiscount(rule, parseFloat(lineItem.unitPrice), lineItem.quantity);
    }

    const unitPrice = parseFloat(lineItem.unitPrice);
    const newLineTotal = unitPrice * lineItem.quantity * (1 - finalDiscountPercent / 100);

    const [updated] = await db.update(quoteLineItemsTable)
      .set({ discountPercent: finalDiscountPercent.toFixed(2), lineTotal: newLineTotal.toFixed(2) })
      .where(eq(quoteLineItemsTable.id, lineItemId))
      .returning();

    await recalcTotals(pid(req));

    const requiresApproval = await checkDiscountApproval(tid(req), pid(req), finalDiscountPercent);

    res.json({ lineItem: updated, requiresApproval });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Approvals Queue ── */
router.get("/approvals", async (req: Request, res: Response) => {
  try {
    const pending = await db.query.quotationsTable.findMany({
      where: and(eq(quotationsTable.tenantId, tid(req)), eq(quotationsTable.status, "pending_approval")),
      orderBy: [desc(quotationsTable.updatedAt)],
    });
    const results = await Promise.all(pending.map(async (q) => {
      const approval = await db.query.quoteApprovalsTable.findFirst({
        where: and(eq(quoteApprovalsTable.quotationId, q.id), eq(quoteApprovalsTable.status, "pending")),
        orderBy: [desc(quoteApprovalsTable.createdAt)],
      });
      return { ...q, pendingApproval: approval ?? null };
    }));
    res.json(results);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── CPQ Rules ── */
router.get("/cpq-rules", async (req: Request, res: Response) => {
  try {
    const { productId } = req.query as Record<string, string>;
    const rules = await db.query.cpqRulesTable.findMany({
      where: and(
        eq(cpqRulesTable.tenantId, tid(req)),
        eq(cpqRulesTable.isActive, true),
        ...(productId ? [eq(cpqRulesTable.productId, productId)] : []),
      ),
    });
    res.json(rules);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/cpq-rules", async (req: Request, res: Response) => {
  try {
    const { productId, ruleType, sourceOptionId, targetOptionId, condition, priceAdjustment, priceAdjustmentType, errorMessage } = req.body as Record<string, unknown>;
    if (!productId || !ruleType || !sourceOptionId) {
      errorResponse(res, 400, "VALIDATION_ERROR", "productId, ruleType, and sourceOptionId are required"); return;
    }
    const [rule] = await db.insert(cpqRulesTable).values({
      tenantId: tid(req),
      productId: String(productId),
      ruleType: String(ruleType),
      sourceOptionId: String(sourceOptionId),
      targetOptionId: targetOptionId ? String(targetOptionId) : undefined,
      condition: condition as Record<string, unknown> ?? null,
      priceAdjustment: priceAdjustment ? String(priceAdjustment) : undefined,
      priceAdjustmentType: priceAdjustmentType ? String(priceAdjustmentType) : undefined,
      errorMessage: errorMessage ? String(errorMessage) : undefined,
    }).returning();
    res.status(201).json(rule);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── E-Signature ── */

const ESIGN_ALLOWED_STATUSES = ["approved", "sent"] as const;

/**
 * Shared e-sign request handler — canonical route is POST /:id/send-for-signature;
 * POST /:id/esign/send is registered as an alias for clients that follow the
 * legacy /esign/send contract. Generates a JWT-based signing link (verified by
 * POST /sign/:token) and emails the signing link + quotation PDF to the customer
 * contact resolved via the opportunity chain.
 */
async function sendForSignature(req: Request, res: Response): Promise<void> {
  try {
    const quote = await db.query.quotationsTable.findFirst({
      where: and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))),
    });
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    if (!(ESIGN_ALLOWED_STATUSES as readonly string[]).includes(quote.status)) {
      errorResponse(res, 409, "CONFLICT", "Quote must be approved or sent before requesting e-signature"); return;
    }

    const customer = await resolveQuoteCustomerEmail(quote);
    if (!customer?.email) {
      errorResponse(res, 422, "VALIDATION_ERROR", "No customer email on file for this quotation — add a contact email to the linked opportunity/lead and try again");
      return;
    }

    // Generate a signing URL with JWT-based token for security
    const jwt = await import("jsonwebtoken");
    const signingToken = jwt.sign(
      { quoteId: pid(req), tenantId: tid(req), userId: uid(req), purpose: "esignature", iat: Math.floor(Date.now() / 1000) },
      esignJwtSecret,
      { expiresIn: "7d" },
    );
    const encoded = Buffer.from(signingToken).toString("base64url");
    const appUrl = process.env["APP_BASE_URL"] ?? "https://app.example.com";
    const signingUrl = `${appUrl}/api/quotations/sign/${encoded}`;
    const providerId = `esig_jwt_${pid(req).slice(0, 8)}`;

    const lineItems = await db.query.quoteLineItemsTable.findMany({ where: eq(quoteLineItemsTable.quotationId, quote.id) });
    const pdf = await generateQuotePdf(quote, lineItems);

    try {
      await sendQuoteEmail({
        tenantId: tid(req),
        to: customer.email,
        toName: customer.name,
        subject: `Sign your quotation ${quote.quoteNumber}`,
        templateId: "quote_sent",
        params: {
          quoteNumber: quote.quoteNumber,
          customerName: customer.name,
          total: quote.total ?? "0",
          currency: quote.currency ?? "USD",
          validUntil: quote.validUntil ? new Date(quote.validUntil).toLocaleDateString() : "",
          quoteUrl: `${appUrl}/quotations/${quote.id}`,
          signingUrl,
        },
        attachment: { filename: `quote-${quote.quoteNumber}.pdf`, base64: pdf.toString("base64") },
      });
    } catch (emailErr) {
      if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service] e-sign email queue failed, esig status left unchanged:", emailErr);
      errorResponse(res, 502, "EMAIL_FAILED", "E-signature request was not created because the email could not be queued");
      return;
    }

    await db.update(quotationsTable)
      .set({ esigStatus: "pending", esigProviderId: providerId, updatedAt: new Date() })
      .where(and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))));

    void emitAuditEvent(tid(req), uid(req), "UPDATE", "quotation", pid(req), "quotation-service", "success", { action: "quotation.esig.sent", quoteId: pid(req), emailedTo: customer.email });
    void emitNotification(tid(req), uid(req), "quote_sent", "E-Signature Request Sent", `Signing request for quotation ${quote.quoteNumber} emailed to ${customer.email}`, "quotation", pid(req), quote.createdById);

    res.json({ signingUrl, providerId, status: "pending", emailedTo: customer.email });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
}

router.post("/:id/send-for-signature", requirePermission("quotations", "write"), sendForSignature);
router.post("/:id/esign/send", requirePermission("quotations", "write"), sendForSignature);

// POST /sign/:token — e-signature callback (verifies JWT and marks quote as signed)
router.post("/sign/:token", async (req: Request, res: Response) => {
  try {
    const jwt = await import("jsonwebtoken");
    let payload: { quoteId: string; tenantId: string; purpose: string };
    try {
      const decoded = jwt.verify(Buffer.from(String(req.params.token), "base64url").toString(), esignJwtSecret);
      payload = decoded as typeof payload;
    } catch {
      return errorResponse(res, 401, "INVALID_TOKEN", "Invalid or expired signing token");
    }
    if (payload.purpose !== "esignature") {
      return errorResponse(res, 400, "INVALID_PURPOSE", "Token is not for e-signature");
    }
    const [quote] = await db.update(quotationsTable)
      .set({ esigStatus: "signed", esigSignedAt: new Date(), status: "approved", updatedAt: new Date() })
      .where(and(eq(quotationsTable.id, payload.quoteId), eq(quotationsTable.tenantId, payload.tenantId)))
      .returning();
    if (!quote) return errorResponse(res, 404, "NOT_FOUND", "Quote not found");

    void emitAuditEvent(payload.tenantId, req.headers["x-user-id"] as string ?? "system", "UPDATE", "quotation", payload.quoteId, "quotation-service", "success", { action: "quotation.esig.signed", quoteId: payload.quoteId, signedAt: new Date().toISOString() });
    res.json({ status: "signed", quoteId: payload.quoteId });
  } catch (_e) {
    if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service] esig callback error:", _e);
    res.status(500).json({ error: "Internal server error" });
  }
});

/* ── Versions ── */
router.get("/:id/versions", async (req: Request, res: Response) => {
  try {
    const versions = await db.query.quotationVersionsTable.findMany({
      where: and(eq(quotationVersionsTable.quotationId, pid(req)), eq(quotationVersionsTable.tenantId, tid(req))),
      orderBy: [desc(quotationVersionsTable.versionNumber)],
    });
    res.json(versions);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/versions", async (req: Request, res: Response) => {
  try {
    const quote = await db.query.quotationsTable.findFirst({
      where: and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))),
    });
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    const lineItems = await db.query.quoteLineItemsTable.findMany({
      where: eq(quoteLineItemsTable.quotationId, pid(req)),
    });

    // Get next version number
    const existing = await db.query.quotationVersionsTable.findMany({
      where: eq(quotationVersionsTable.quotationId, pid(req)),
    });
    const nextVersion = existing.length > 0 ? Math.max(...existing.map(v => v.versionNumber)) + 1 : 1;

    const [version] = await db.insert(quotationVersionsTable).values({
      quotationId: pid(req),
      tenantId: tid(req),
      versionNumber: nextVersion,
      snapshot: { quote, lineItems } as unknown as Record<string, unknown>,
      createdById: uid(req),
    }).returning();

    res.status(201).json(version);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});


router.post("/:id/versions/:versionId/restore", async (req: Request, res: Response) => {
  try {
    const version = await db.query.quotationVersionsTable.findFirst({
      where: and(
        eq(quotationVersionsTable.id, pid(req, "versionId")),
        eq(quotationVersionsTable.quotationId, pid(req)),
        eq(quotationVersionsTable.tenantId, tid(req)),
      ),
    });
    if (!version) { errorResponse(res, 404, "NOT_FOUND", "Version not found"); return; }

    const snap = version.snapshot as { quote: Record<string, unknown>; lineItems: Array<Record<string, unknown>> };
    const { quote: snapQuote, lineItems: snapItems } = snap;

    // Restore quote fields
    const allowedFields = ["title", "notes", "validUntil", "discountAmount", "taxAmount", "currency", "subtotal", "total", "status"];
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    for (const key of allowedFields) {
      if (snapQuote[key] !== undefined) updates[key] = snapQuote[key];
    }
    const [restored] = await db.update(quotationsTable)
      .set(updates)
      .where(and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))))
      .returning();
    if (!restored) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }

    // Restore line items: delete existing, re-insert from snapshot
    await db.delete(quoteLineItemsTable).where(eq(quoteLineItemsTable.quotationId, pid(req)));
    if (snapItems.length > 0) {
      await db.insert(quoteLineItemsTable).values(
        snapItems.map(item => ({
          id: nanoid(),
          quotationId: pid(req),
          tenantId: tid(req),
          description: String(item["description"] ?? ""),
          quantity: Number(item["quantity"] ?? 1),
          unitPrice: String(item["unitPrice"] ?? "0"),
          unitCost: String(item["unitCost"] ?? "0"),
          lineTotal: String(item["lineTotal"] ?? "0"),
          discountPercent: String(item["discountPercent"] ?? "0"),
          lineDiscountAmt: String(item["lineDiscountAmt"] ?? "0"),
          sku: item["sku"] ? String(item["sku"]) : null,
          productId: item["productId"] ? String(item["productId"]) : null,
        }))
      );
    }

    // Save a new version snapshot after restore
    const existing = await db.query.quotationVersionsTable.findMany({
      where: eq(quotationVersionsTable.quotationId, pid(req)),
    });
    const nextVersion = existing.length > 0 ? Math.max(...existing.map(v => v.versionNumber)) + 1 : 1;
    await db.insert(quotationVersionsTable).values({
      quotationId: pid(req),
      tenantId: tid(req),
      versionNumber: nextVersion,
      snapshot: snap as unknown as Record<string, unknown>,
      createdById: uid(req),
    });

    res.json({ ...restored, restoredFromVersion: version.versionNumber });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Activity Timeline ── */
router.get("/:id/activity", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const quote = await db.query.quotationsTable.findFirst({
      where: and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tenantId)),
    });
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }

    const [approvals, versions, comments] = await Promise.all([
      db.query.quoteApprovalsTable.findMany({ where: eq(quoteApprovalsTable.quotationId, quote.id) }),
      db.query.quotationVersionsTable.findMany({ where: eq(quotationVersionsTable.quotationId, quote.id) }),
      db.query.quoteCommentsTable.findMany({ where: eq(quoteCommentsTable.quotationId, quote.id) }),
    ]);

    type TimelineEntry = {
      id: string;
      eventType: string;
      entityType: string;
      entityId: string;
      actorId: string | null;
      summary: string;
      payload?: Record<string, unknown> | null;
      occurredAt: string;
      source: string;
    };

    const events: TimelineEntry[] = [
      {
        id: `created-${quote.id}`,
        eventType: "record_created",
        entityType: "quotation",
        entityId: quote.id,
        actorId: quote.createdById,
        summary: `Quotation ${quote.quoteNumber} created`,
        occurredAt: new Date(quote.createdAt).toISOString(),
        source: "audit_log",
      },
    ];

    if (quote.sentAt) {
      events.push({
        id: `sent-${quote.id}`,
        eventType: "status_changed",
        entityType: "quotation",
        entityId: quote.id,
        actorId: quote.createdById,
        summary: "Quotation sent to customer",
        payload: { fromStatus: "draft", toStatus: "sent" },
        occurredAt: new Date(quote.sentAt).toISOString(),
        source: "audit_log",
      });
    }

    if (quote.acceptedAt) {
      events.push({
        id: `accepted-${quote.id}`,
        eventType: "status_changed",
        entityType: "quotation",
        entityId: quote.id,
        actorId: quote.createdById,
        summary: "Quotation accepted by customer",
        payload: { fromStatus: "sent", toStatus: "accepted" },
        occurredAt: new Date(quote.acceptedAt).toISOString(),
        source: "audit_log",
      });
    }

    if (quote.expiryRemindedAt) {
      events.push({
        id: `expiry-reminder-${quote.id}`,
        eventType: "status_changed",
        entityType: "quotation",
        entityId: quote.id,
        actorId: null,
        summary: "Expiry reminder sent",
        payload: { fromStatus: quote.status, toStatus: quote.status },
        occurredAt: new Date(quote.expiryRemindedAt).toISOString(),
        source: "audit_log",
      });
    }

    for (const approval of approvals) {
      events.push({
        id: `approval-${approval.id}`,
        eventType: "approval_action",
        entityType: "quotation",
        entityId: quote.id,
        actorId: approval.approvedById ?? approval.requestedById,
        summary: `Approval ${approval.status}`,
        payload: { approvalAction: approval.status, reason: approval.reason ?? null },
        occurredAt: new Date(approval.decidedAt ?? approval.createdAt).toISOString(),
        source: "audit_log",
      });
    }

    for (const comment of comments) {
      events.push({
        id: `comment-${comment.id}`,
        eventType: "comment_added",
        entityType: "quotation",
        entityId: quote.id,
        actorId: comment.userId,
        summary: comment.text,
        occurredAt: new Date(comment.createdAt).toISOString(),
        source: "activity_feed",
      });
    }

    for (const version of versions) {
      events.push({
        id: `version-${version.id}`,
        eventType: "record_updated",
        entityType: "quotation",
        entityId: quote.id,
        actorId: version.createdById,
        summary: `Version ${version.versionNumber} saved`,
        occurredAt: new Date(version.createdAt).toISOString(),
        source: "audit_log",
      });
    }

    events.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
    res.json(events);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Project/Ticket by ID (must be LAST to avoid catching named routes) ── */
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const quote = await db.query.quotationsTable.findFirst({ where: and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))) });
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    const lineItems = await db.query.quoteLineItemsTable.findMany({ where: eq(quoteLineItemsTable.quotationId, quote.id) });
    const approvals = await db.query.quoteApprovalsTable.findMany({ where: eq(quoteApprovalsTable.quotationId, quote.id) });
    const approvalHistory = approvals.map((a) => ({
      id: a.id,
      quotationId: a.quotationId,
      requestedById: a.requestedById,
      approvedById: a.approvedById,
      status: a.status,
      reason: a.reason,
      requestedAt: a.createdAt,
      decidedAt: a.decidedAt,
    }));
    res.json({ ...quote, lineItems, approvals, approvalHistory });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.put("/:id/status", async (req: Request, res: Response) => {
  try {
    const parsed = updateQuoteStatusSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const updates: Record<string, unknown> = { status: parsed.data.status, updatedAt: new Date() };
    if (parsed.data.notes) updates["notes"] = parsed.data.notes;
    if (parsed.data.status === "sent") updates["sentAt"] = new Date();
    if (parsed.data.status === "accepted") updates["acceptedAt"] = new Date();
    const [updated] = await db.update(quotationsTable).set(updates).where(and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req)))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    if (parsed.data.status === "accepted") {
      notifyCommerceOrderCreation(tid(req), uid(req), updated.id).catch(() => {});
      publishQuoteAccepted({
        eventId: `quote-accepted-${updated.id}-${Date.now()}`,
        eventType: "quote.accepted",
        id: updated.id,
        tenantId: tid(req),
        quoteId: updated.id,
        quoteNumber: updated.quoteNumber,
      customerId: String((updated as Record<string, unknown>)["customerId"] ?? "") || null,
      opportunityId: updated.opportunityId ?? null,
      acceptedAt: new Date().toISOString(),
      totalAmount: ((updated as Record<string, unknown>)["total"] as string | number | undefined) ?? "0",
      currency: updated.currency ?? "USD",
    }).catch(() => {});
    }
    void emitAuditEvent(tid(req), uid(req), "STATUS_CHANGE", "quotation", updated.id, "quotation-service", "success", { quoteNumber: updated.quoteNumber, status: parsed.data.status });
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const existing = await db.query.quotationsTable.findFirst({ where: and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))) });
    if (!existing) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    if (!["draft", "rejected"].includes(existing.status)) { errorResponse(res, 409, "CONFLICT", "Only draft or rejected quotes can be deleted"); return; }
    // Snapshot + hard delete atomically — a snapshot failure rolls back the
    // delete (data preserved) and a delete failure rolls back the snapshot.
    await db.transaction(async (tx) => {
      await recycleBin.softDelete({
        entityType: "quotation",
        entityId: existing.id,
        originalTable: "quotations",
        originalData: existing as unknown as Record<string, unknown>,
        tenantId: tid(req),
        userId: uid(req) ?? "system",
      }, txClient(tx));
      await tx.delete(quotationsTable).where(eq(quotationsTable.id, pid(req)));
    });
    res.status(204).send();
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/:id", requirePermission("quotations", "write"), async (req: Request, res: Response) => {
  try {
    const quote = await db.query.quotationsTable.findFirst({ where: and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))) });
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    if (!(await ensureQuoteActionable(req, res, quote))) { return; }
    const allowed = ["title", "notes", "validUntil", "discountAmount", "taxAmount", "currency"];
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    for (const key of allowed) { if (req.body[key] !== undefined) updates[key] = req.body[key]; }
    // Snapshot the pre-change quote + line items so every edit lands in the
    // version history (PA-112: version-level diffing); atomic with the update.
    const updated = await db.transaction(async (tx) => {
      const lineItems = await tx.query.quoteLineItemsTable.findMany({ where: eq(quoteLineItemsTable.quotationId, quote.id) });
      const existing = await tx.query.quotationVersionsTable.findMany({ where: eq(quotationVersionsTable.quotationId, quote.id) });
      const nextVersion = existing.length > 0 ? Math.max(...existing.map(v => v.versionNumber)) + 1 : 1;
      await tx.insert(quotationVersionsTable).values({
        quotationId: quote.id,
        tenantId: quote.tenantId,
        versionNumber: nextVersion,
        snapshot: { quote, lineItems } as unknown as Record<string, unknown>,
        createdById: uid(req) ?? "system",
      });
      const [result] = await tx.update(quotationsTable).set(updates).where(and(eq(quotationsTable.id, quote.id), eq(quotationsTable.tenantId, quote.tenantId))).returning();
      return result;
    });
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Line Items ── */
router.get("/:id/line-items", async (req: Request, res: Response) => {
  try {
    const items = await db.query.quoteLineItemsTable.findMany({ where: and(eq(quoteLineItemsTable.quotationId, pid(req)), eq(quoteLineItemsTable.tenantId, tid(req))) });
    res.json(items);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.post("/:id/line-items", async (req: Request, res: Response) => {
  try {
    const parsed = insertLineItemSchema.safeParse({ ...req.body, quotationId: pid(req), tenantId: tid(req) });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [item] = await db.insert(quoteLineItemsTable).values(parsed.data).returning();
    await recalcTotals(pid(req));
    res.status(201).json(item);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/:id/line-items/:lineItemId", async (req: Request, res: Response) => {
  try {
    await db.delete(quoteLineItemsTable).where(and(eq(quoteLineItemsTable.id, pid(req, "lineItemId")), eq(quoteLineItemsTable.quotationId, pid(req)), eq(quoteLineItemsTable.tenantId, tid(req))));
    await recalcTotals(pid(req));
    res.status(204).send();
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Items aliases (frontend uses /items instead of /line-items) ── */
router.post("/:id/items", async (req: Request, res: Response) => {
  try {
    const parsed = insertLineItemSchema.safeParse({ ...req.body, quotationId: pid(req), tenantId: tid(req) });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [item] = await db.insert(quoteLineItemsTable).values(parsed.data).returning();
    await recalcTotals(pid(req));
    res.status(201).json(item);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.patch("/:id/items/:itemId", async (req: Request, res: Response) => {
  try {
    const parsed = updateLineItemSchema.safeParse(req.body);
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const { description, quantity, unitPrice, discount, discountPercent } = parsed.data;
    const updates: Record<string, unknown> = {};
    if (description !== undefined) updates["description"] = description;
    if (quantity !== undefined) updates["quantity"] = quantity;
    if (unitPrice !== undefined) updates["unitPrice"] = unitPrice.toFixed(2);
    const discountValue = discountPercent ?? discount;
    if (discountValue !== undefined) updates["discountPercent"] = discountValue;
    const [updated] = await db.update(quoteLineItemsTable).set(updates).where(and(eq(quoteLineItemsTable.id, pid(req, "itemId")), eq(quoteLineItemsTable.quotationId, pid(req)), eq(quoteLineItemsTable.tenantId, tid(req)))).returning();
    if (!updated) { errorResponse(res, 404, "NOT_FOUND", "Line item not found"); return; }
    await recalcTotals(pid(req));
    // Check discount approval if discount was updated
    let requiresApproval = false;
    if (discountValue !== undefined) {
      requiresApproval = await checkDiscountApproval(tid(req), pid(req), Number(discountValue));
    }
    res.json({ ...updated, requiresApproval });
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

router.delete("/:id/items/:itemId", async (req: Request, res: Response) => {
  try {
    await db.delete(quoteLineItemsTable).where(and(eq(quoteLineItemsTable.id, pid(req, "itemId")), eq(quoteLineItemsTable.quotationId, pid(req)), eq(quoteLineItemsTable.tenantId, tid(req))));
    await recalcTotals(pid(req));
    res.status(204).send();
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

/* ── Approvals ── */
router.post("/:id/approvals", async (req: Request, res: Response) => {
  try {
    const parsed = insertApprovalSchema.safeParse({ quotationId: pid(req), tenantId: tid(req), requestedById: uid(req) });
    if (!parsed.success) { errorResponse(res, 400, "VALIDATION_ERROR", "Validation Error", parsed.error.flatten()); return; }
    const [approval] = await db.insert(quoteApprovalsTable).values(parsed.data).returning();
    await db.update(quotationsTable).set({ status: "pending_approval", updatedAt: new Date() }).where(eq(quotationsTable.id, pid(req)));
    res.status(201).json(approval);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// GET /:id/approvals — approval history for a single quote (tenant-scoped)
router.get("/:id/approvals", async (req: Request, res: Response) => {
  try {
    const quote = await db.query.quotationsTable.findFirst({
      where: and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tid(req))),
    });
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }
    const approvals = await db.query.quoteApprovalsTable.findMany({
      where: eq(quoteApprovalsTable.quotationId, quote.id),
      orderBy: [desc(quoteApprovalsTable.createdAt)],
    });
    res.json(approvals);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service]", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

// POST /:id/calculate-tax — compute tax from the selected tax rate and persist it
router.post("/:id/calculate-tax", createCalculateTaxHandler());


/* ── Multi-Currency: Convert Quote (Task 44) ── */

router.post("/:id/convert-currency", async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id"); return; }

    const { targetCurrency } = req.body as { targetCurrency?: string };
    if (!targetCurrency) { errorResponse(res, 400, "VALIDATION_ERROR", "targetCurrency is required"); return; }

    const target = CURRENCIES.find(c => c.code === targetCurrency.toUpperCase());
    if (!target) {
      errorResponse(res, 400, "BAD_REQUEST", `Unsupported currency: ${targetCurrency}`, { supported: CURRENCIES.map(c => c.code) });
      return;
    }

    const quote = await db.query.quotationsTable.findFirst({
      where: and(eq(quotationsTable.id, pid(req)), eq(quotationsTable.tenantId, tenantId)),
    });
    if (!quote) { errorResponse(res, 404, "NOT_FOUND", "Quote not found"); return; }

    // Determine conversion factor: current currency → USD → target currency
    const currentCode = quote.currency ?? "USD";
    const currentCurrency = CURRENCIES.find(c => c.code === currentCode);
    const currentRateToUsd = currentCurrency ? currentCurrency.exchangeRate : 1;
    const conversionFactor = target.exchangeRate / currentRateToUsd;

    // Convert all line items
    const lineItems = await db.query.quoteLineItemsTable.findMany({
      where: eq(quoteLineItemsTable.quotationId, quote.id),
    });

    for (const item of lineItems) {
      const newUnitPrice      = parseFloat(item.unitPrice) * conversionFactor;
      const newUnitCost       = parseFloat(item.unitCost)  * conversionFactor;
      const discPct           = parseFloat(item.discountPercent ?? "0");
      const newLineTotal      = newUnitPrice * item.quantity * (1 - discPct / 100);
      const newLineDiscountAmt = parseFloat(item.lineDiscountAmt ?? "0") * conversionFactor;

      await db.update(quoteLineItemsTable)
        .set({
          unitPrice:       newUnitPrice.toFixed(2),
          unitCost:        newUnitCost.toFixed(2),
          lineTotal:       newLineTotal.toFixed(2),
          lineDiscountAmt: newLineDiscountAmt.toFixed(2),
        })
        .where(eq(quoteLineItemsTable.id, item.id));
    }

    // Recalculate quote-level totals
    const updatedItems = await db.query.quoteLineItemsTable.findMany({
      where: eq(quoteLineItemsTable.quotationId, quote.id),
    });
    const newSubtotal      = updatedItems.reduce((s, i) => s + parseFloat(i.lineTotal), 0);
    const newDiscountAmt   = parseFloat(quote.discountAmount ?? "0") * conversionFactor;
    const newTaxAmount     = parseFloat(quote.taxAmount ?? "0") * conversionFactor;
    const newShipping      = parseFloat(quote.shippingAmount ?? "0") * conversionFactor;
    const newTotal         = newSubtotal - newDiscountAmt + newTaxAmount + newShipping;

    const [updated] = await db.update(quotationsTable)
      .set({
        currency:       target.code,
        exchangeRate:   target.exchangeRate.toFixed(6),
        subtotal:       newSubtotal.toFixed(2),
        discountAmount: newDiscountAmt.toFixed(2),
        taxAmount:      newTaxAmount.toFixed(2),
        shippingAmount: newShipping.toFixed(2),
        total:          newTotal.toFixed(2),
        updatedAt:      new Date(),
      })
      .where(and(eq(quotationsTable.id, quote.id), eq(quotationsTable.tenantId, tenantId)))
      .returning();

    res.json(updated);
  } catch (_e) { if (process.env["NODE_ENV"] !== "production") console.error("[quotation-service] convert-currency:", _e); errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error"); }
});

export default router;
