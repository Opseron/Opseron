import { Router, Request, Response } from "express";
import { eq, and, sql, ilike, gte, lte, isNull, isNotNull } from "drizzle-orm";
import crypto from "node:crypto";
import { db } from "../../db.js";
import {
  notificationsTable, emailQueueTable, notificationPreferencesTable,
  notificationDigestQueueTable, notificationDigestSchedulesTable,
  notificationDigestRunsTable, notificationPushSubscriptionsTable,
  sendNotificationSchema, ALL_EVENT_TYPES, ALL_CHANNELS,
} from "../../schema/notifications/index.js";
import { processEmailQueue } from "../../email.js";
import { previewTemplate, renderTemplate, withTracking } from "../../email/templating.js";
import { broadcastToUser } from "../../sse.js";
import { sendPushToUser, type PushPayload } from "../../push.js";
import { loadUserPreferences, isChannelEnabled } from "../../preferenceHelpers.js";
import { validateEmitPayload } from "../../notifications/emitPayload.js";
import { ensureUnsubscribeToken, buildUnsubscribeUrl } from "../../notifications/unsubscribe.js";

setInterval(() => { processEmailQueue().catch(console.error); }, 30_000);

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;
const pathId = (req: Request) => String(req.params["id"] ?? "");

function extractTags(message: string | null | undefined): string[] {
  if (!message) return [];
  const matches = message.match(/#[a-zA-Z0-9_]+/g) ?? [];
  return Array.from(new Set(matches.map((m) => m.slice(1))));
}

function normalizeMentionIds(raw: unknown, fallbackUserId: string, type: string): string[] {
  if (Array.isArray(raw)) {
    const values = raw.map((item) => String(item ?? "").trim()).filter((item) => item.length > 0);
    if (values.length > 0) return Array.from(new Set(values));
  }
  return type === "mentioned" ? [fallbackUserId] : [];
}

function getEmailFrequency(prefs: Map<string, { enabled: boolean; emailFrequency: string }>, eventType: string): string {
  const specific = prefs.get(`${eventType}:email`);
  if (specific !== undefined) return specific.emailFrequency;
  const global = prefs.get(`__global__:email`);
  if (global !== undefined) return global.emailFrequency;
  return "instant";
}

async function listNotificationsHandler(req: Request, res: Response): Promise<void> {
  const search = String(req.query["search"] ?? "").trim();
  const type = String(req.query["type"] ?? "").trim();
  const isRead = String(req.query["isRead"] ?? "").trim();
  const from = String(req.query["from"] ?? "").trim();
  const to = String(req.query["to"] ?? "").trim();
  const archived = String(req.query["archived"] ?? "false").trim() === "true";
  const page = Math.max(1, Number(req.query["page"] ?? 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query["pageSize"] ?? 20)));
  const offset = (page - 1) * pageSize;

  const filters = [
    eq(notificationsTable.userId, uid(req)),
    eq(notificationsTable.tenantId, tid(req)),
    archived ? isNotNull(notificationsTable.archivedAt) : isNull(notificationsTable.archivedAt),
  ];
  if (search) filters.push(sql`(${ilike(notificationsTable.title, `%${search}%`)} OR ${ilike(notificationsTable.message, `%${search}%`)})`);
  if (type) filters.push(eq(notificationsTable.type, type));
  if (isRead === "true" || isRead === "false") filters.push(eq(notificationsTable.isRead, isRead === "true"));
  if (from) filters.push(gte(notificationsTable.createdAt, new Date(from)));
  if (to) filters.push(lte(notificationsTable.createdAt, new Date(to)));

  const whereClause = and(...filters);
  const notifications = await db.query.notificationsTable.findMany({
    where: whereClause, orderBy: (t, { desc }) => [desc(t.createdAt)], limit: pageSize, offset,
  });
  const totalRes = await db.select({ count: sql<number>`count(*)::int` }).from(notificationsTable).where(whereClause);
  res.json({ notifications, total: totalRes[0]?.count ?? 0, page, pageSize });
}

router.get("/", async (req: Request, res: Response) => { await listNotificationsHandler(req, res); });

router.get("/unread-count", async (req: Request, res: Response) => {
  const result = await db.select({ count: sql<number>`count(*)::int` }).from(notificationsTable).where(
    and(eq(notificationsTable.userId, uid(req)), eq(notificationsTable.tenantId, tid(req)), eq(notificationsTable.isRead, false), isNull(notificationsTable.archivedAt)),
  );
  res.json({ count: result[0]?.count ?? 0 });
});

router.get("/count", async (req: Request, res: Response) => {
  const result = await db.select({ count: sql<number>`count(*)::int` }).from(notificationsTable).where(
    and(eq(notificationsTable.userId, uid(req)), eq(notificationsTable.tenantId, tid(req)), eq(notificationsTable.isRead, false), isNull(notificationsTable.archivedAt)),
  );
  res.json({ count: result[0]?.count ?? 0 });
});

router.post("/send", async (req: Request, res: Response) => {
  const parsed = sendNotificationSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
  const { channel, emailTo, emailSubject, ...notifData } = parsed.data;
  const [notification] = await db.insert(notificationsTable).values({ ...notifData, tags: extractTags(notifData.message) }).returning();
  if (notification) { broadcastToUser(notification.userId, notification.tenantId, { eventType: "notification", data: notification, timestamp: new Date().toISOString() }); }
  if ((channel === "email" || channel === "both") && emailTo) {
    const trackingId = crypto.randomUUID();
    await db.insert(emailQueueTable).values({ tenantId: parsed.data.tenantId, toEmail: emailTo, subject: emailSubject ?? parsed.data.title, htmlBody: `<p>${parsed.data.message}</p>`, textBody: parsed.data.message, trackingId, messageType: "template", eventType: parsed.data.type });
    processEmailQueue().catch(console.error);
  }
  res.status(201).json(notification);
});

router.put("/:id/read", async (req: Request, res: Response) => {
  const [updated] = await db.update(notificationsTable).set({ isRead: true, readAt: new Date() }).where(and(eq(notificationsTable.id, pathId(req)), eq(notificationsTable.userId, uid(req)))).returning();
  if (!updated) { res.status(404).json({ error: "Notification not found" }); return; }
  res.json(updated);
});

router.put("/read-all", async (req: Request, res: Response) => {
  await db.update(notificationsTable).set({ isRead: true, readAt: new Date() }).where(and(eq(notificationsTable.userId, uid(req)), eq(notificationsTable.tenantId, tid(req))));
  res.json({ message: "All notifications marked as read" });
});

router.patch("/read-all", async (req: Request, res: Response) => {
  await db.update(notificationsTable).set({ isRead: true, readAt: new Date() }).where(and(eq(notificationsTable.userId, uid(req)), eq(notificationsTable.tenantId, tid(req))));
  res.json({ message: "All notifications marked as read" });
});

router.delete("/", async (req: Request, res: Response) => {
  await db.delete(notificationsTable).where(and(eq(notificationsTable.userId, uid(req)), eq(notificationsTable.tenantId, tid(req))));
  res.json({ message: "All notifications deleted" });
});

router.get("/by-type/:type", async (req: Request, res: Response) => {
  const type = req.params["type"] as string;
  req.query["type"] = type;
  req.query["page"] = String(req.query["page"] ?? "1");
  req.query["pageSize"] = String(req.query["pageSize"] ?? "20");
  res.setHeader("Deprecation", "true");
  res.setHeader("Link", `</api/notifications?type=${encodeURIComponent(type)}>; rel="successor-version"`);
  await listNotificationsHandler(req, res);
});

router.get("/notification-preferences", async (req: Request, res: Response) => {
  const userId = uid(req);
  const rows = await db.query.notificationPreferencesTable.findMany({ where: eq(notificationPreferencesTable.userId, userId) });
  const matrix: Record<string, Record<string, boolean | string>> = {};
  const globalDefaults: Record<string, boolean | string> = {};
  for (const channel of ALL_CHANNELS) { globalDefaults[channel] = true; }
  globalDefaults["emailFrequency"] = "instant";
  for (const row of rows) {
    if (!row.eventType) {
      globalDefaults[row.channel] = row.enabled;
      if (row.channel === "email") globalDefaults["emailFrequency"] = row.emailFrequency;
    } else {
      if (!matrix[row.eventType]) matrix[row.eventType] = {};
      matrix[row.eventType]![row.channel] = row.enabled;
      if (row.channel === "email") matrix[row.eventType]!["emailFrequency"] = row.emailFrequency;
    }
  }
  res.json({ preferences: matrix, globalDefaults, eventTypes: ALL_EVENT_TYPES, channels: ALL_CHANNELS });
});

router.patch("/notification-preferences", async (req: Request, res: Response) => {
  const userId = uid(req);
  const tenantId = tid(req);
  const { preferences, globalDefaults } = req.body as { preferences?: Record<string, Record<string, boolean | string>>; globalDefaults?: Record<string, boolean | string>; };
  const upserts: Array<{ userId: string; tenantId: string; eventType: string | null; channel: string; enabled: boolean; emailFrequency: string; updatedAt: Date; }> = [];
  if (globalDefaults) {
    for (const channel of ALL_CHANNELS) {
      if (channel in globalDefaults) {
        upserts.push({ userId, tenantId, eventType: null, channel, enabled: Boolean(globalDefaults[channel]), emailFrequency: channel === "email" ? String(globalDefaults["emailFrequency"] ?? "instant") : "instant", updatedAt: new Date() });
      }
    }
  }
  if (preferences) {
    for (const [eventType, channelPrefs] of Object.entries(preferences)) {
      for (const channel of ALL_CHANNELS) {
        if (channel in channelPrefs) {
          upserts.push({ userId, tenantId, eventType, channel, enabled: Boolean(channelPrefs[channel]), emailFrequency: channel === "email" ? String(channelPrefs["emailFrequency"] ?? "instant") : "instant", updatedAt: new Date() });
        }
      }
    }
  }
  for (const row of upserts) {
    const existing = await db.query.notificationPreferencesTable.findFirst({
      where: and(eq(notificationPreferencesTable.userId, userId), row.eventType ? eq(notificationPreferencesTable.eventType, row.eventType) : sql`${notificationPreferencesTable.eventType} IS NULL`, eq(notificationPreferencesTable.channel, row.channel)),
    });
    if (existing) {
      await db.update(notificationPreferencesTable).set({ enabled: row.enabled, emailFrequency: row.emailFrequency, updatedAt: row.updatedAt }).where(eq(notificationPreferencesTable.id, existing.id));
    } else {
      await db.insert(notificationPreferencesTable).values(row);
    }
  }
  res.json({ message: "Preferences updated", updated: upserts.length });
});

async function getPrefsLegacy(req: Request, res: Response) {
  const userId = uid(req);
  const rows = await db.query.notificationPreferencesTable.findMany({ where: and(eq(notificationPreferencesTable.userId, userId), sql`${notificationPreferencesTable.eventType} IS NULL`), });
  const emailRow = rows.find(r => r.channel === "email");
  const inAppRow = rows.find(r => r.channel === "in_app");
  res.json({ emailEnabled: emailRow?.enabled ?? true, inAppEnabled: inAppRow?.enabled ?? true, emailFrequency: emailRow?.emailFrequency ?? "instant", });
}

async function upsertPrefsLegacy(req: Request, res: Response) {
  const userId = uid(req);
  const tenantId = tid(req);
  const { emailEnabled, inAppEnabled, emailFrequency } = req.body as Record<string, unknown>;
  const updates = [
    { channel: "email", enabled: emailEnabled !== false, emailFrequency: String(emailFrequency ?? "instant") },
    { channel: "in_app", enabled: inAppEnabled !== false, emailFrequency: "instant" },
  ];
  for (const upd of updates) {
    const existing = await db.query.notificationPreferencesTable.findFirst({ where: and(eq(notificationPreferencesTable.userId, userId), eq(notificationPreferencesTable.channel, upd.channel), sql`${notificationPreferencesTable.eventType} IS NULL`), });
    if (existing) {
      await db.update(notificationPreferencesTable).set({ enabled: upd.enabled, emailFrequency: upd.emailFrequency, updatedAt: new Date() }).where(eq(notificationPreferencesTable.id, existing.id));
    } else {
      await db.insert(notificationPreferencesTable).values({ userId, tenantId, eventType: null, channel: upd.channel, enabled: upd.enabled, emailFrequency: upd.emailFrequency });
    }
  }
  res.json({ emailEnabled: emailEnabled !== false, inAppEnabled: inAppEnabled !== false, emailFrequency: emailFrequency ?? "instant" });
}

router.get("/preferences", getPrefsLegacy);
router.put("/preferences", upsertPrefsLegacy);
router.get("/settings", getPrefsLegacy);
router.patch("/settings", upsertPrefsLegacy);
router.put("/settings", upsertPrefsLegacy);

router.post("/send-email", async (req: Request, res: Response) => {
  const { to, toName, subject, templateId, params, htmlBody, textBody, attachments, signatureHtml, trackingId: providedTrackingId } = req.body as {
    to: string; toName?: string; subject: string; templateId?: string; params?: Record<string, string>;
    htmlBody?: string; textBody?: string;
    attachments?: { filename: string; contentBase64: string }[];
    signatureHtml?: string; trackingId?: string;
  };
  if (!to || !subject) { res.status(400).json({ error: "to and subject are required" }); return; }
  const validatedAttachments = Array.isArray(attachments)
    ? attachments.slice(0, 10).map((a) => ({
        filename: String(a?.filename ?? "attachment").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 255),
        base64: String(a?.contentBase64 ?? ""),
      })).filter((a) => a.filename && a.base64.length > 0)
    : [];
  if (validatedAttachments.some((a) => a.base64.length > 25 * 1024 * 1024)) {
    res.status(413).json({ error: "Attachment too large (max 25MB per file)" });
    return;
  }
  const trackingId = providedTrackingId && providedTrackingId.length > 0 ? providedTrackingId : crypto.randomUUID();
  let rendered: { html: string; text: string; subject: string };
  if (htmlBody) {
    const baseHtml = signatureHtml ? `${htmlBody}\n${signatureHtml}` : htmlBody;
    const tracked = withTracking(baseHtml, trackingId, tid(req));
    rendered = {
      html: tracked,
      text: textBody ?? baseHtml.replace(/<[^>]+>/g, ""),
      subject,
    };
  } else {
    const base = await renderTemplate(templateId ?? "generic", { ...(params ?? {}), body: textBody ?? "", subject, title: subject }, { tenantId: tid(req), locale: String(req.query["locale"] ?? "en"), trackingId });
    rendered = {
      html: signatureHtml ? base.html.replace("</body>", `${signatureHtml}\n</body>`) : base.html,
      text: signatureHtml ? `${base.text}\n${signatureHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()}` : base.text,
      subject: base.subject,
    };
  }
  const [queued] = await db.insert(emailQueueTable).values({
    tenantId: tid(req) ?? "system", toEmail: to, toName,
    subject: rendered.subject || subject, htmlBody: rendered.html, textBody: rendered.text,
    status: "pending", trackingId, messageType: templateId ?? "generic", eventType: templateId ?? null,
    ...(validatedAttachments.length > 0 ? { attachmentName: validatedAttachments[0]!.filename, attachmentBase64: validatedAttachments[0]!.base64 } : {}),
  }).returning();
  processEmailQueue().catch(console.error);
  res.status(202).json({ message: "Email queued", id: queued!.id, attachments: validatedAttachments.length, trackingId });
});

const EMAIL_TEMPLATE_MAP: Record<string, { templateId: string; subject: string }> = {
  invite_user:              { templateId: "invite_user",              subject: "You've been invited to Opseron" },
  password_reset:           { templateId: "password_reset",           subject: "Reset Your Password" },
  quote_sent:               { templateId: "quote_sent",               subject: "Your Quotation from Opseron" },
  sla_breach:               { templateId: "sla_breach_alert",         subject: "SLA Breach Alert" },
  ticket_assigned:          { templateId: "ticket_assigned",          subject: "Ticket Assigned to You" },
  ticket_created:           { templateId: "ticket_created",           subject: "New Ticket Created" },
  ticket_updated:           { templateId: "ticket_updated",           subject: "Ticket Updated" },
  ticket_escalated:         { templateId: "ticket_escalated",         subject: "Ticket Escalated" },
  nps_survey:               { templateId: "nps_survey",               subject: "How likely are you to recommend us?" },
  ticket_csat_survey:       { templateId: "ticket_csat_survey",       subject: "How was your support experience?" },
  lead_status_changed:      { templateId: "lead_status_changed",      subject: "Lead Status Updated" },
  invoice_approved:         { templateId: "invoice_approved",         subject: "Invoice Approved" },
  payroll_paid:             { templateId: "payroll_paid",             subject: "Payroll Processed" },
  contract_renewal_due:     { templateId: "contract_renewal_due",     subject: "Contract Renewal Due" },
  activity_due:             { templateId: "activity_due",             subject: "Activity Due Soon" },
  budget_overrun:           { templateId: "budget_overrun",           subject: "Budget Overrun Alert" },
  contract_expiring:        { templateId: "contract_expiring",        subject: "Contract Expiring Soon" },
  job_failed:               { templateId: "job_failed",               subject: "Background Job Failed" },
  account_health_critical:  { templateId: "account_health_critical",  subject: "Account Health Critical" },
  lead_score_qualified:     { templateId: "lead_score_qualified",     subject: "Lead Qualified" },
  deal_won:                 { templateId: "deal_won",                 subject: "Deal Won!" },
  deal_lost:                { templateId: "deal_lost",                subject: "Deal Lost" },
  project_assigned:         { templateId: "project_assigned",         subject: "Project Assigned to You" },
  project_updated:          { templateId: "project_updated",          subject: "Project Updated" },
  comment_added:            { templateId: "comment_added",            subject: "New Comment" },
  mentioned:                { templateId: "mentioned",                subject: "You Were Mentioned" },
  quote_approved:           { templateId: "quote_approved",           subject: "Quote Approved" },
  quote_rejected:           { templateId: "quote_rejected",           subject: "Quote Rejected" },
  quote_expired:            { templateId: "quote_expired",            subject: "Quotation Expired" },
  quote_expiring:           { templateId: "quote_expiring",           subject: "Quotation Expiring Soon" },
  system_alert:             { templateId: "system_alert",             subject: "System Alert" },
  lead_assigned:            { templateId: "lead_assigned",            subject: "New Lead Assigned to You" },
  deal_at_risk:             { templateId: "deal_at_risk",             subject: "Deal At Risk" },
  deal_stage_changed:       { templateId: "deal_stage_changed",       subject: "Deal Stage Changed" },
  quote_viewed:             { templateId: "quote_viewed",             subject: "Your Quote Was Viewed" },
  campaign_budget_80pct:    { templateId: "campaign_budget_80pct",    subject: "Campaign Budget Alert: 80% Used" },
  account_health_declined:  { templateId: "account_health_declined",  subject: "Account Health Score Declined" },
  lead_score_threshold:     { templateId: "lead_score_threshold",     subject: "Lead Ready for Sales" },
  onboarding_complete:      { templateId: "onboarding_complete",      subject: "Your workspace is ready!" },
  workflow_task_assigned:   { templateId: "workflow_task_assigned",   subject: "Workflow Task Assigned to You" },
  invoice_approval_required:{ templateId: "invoice_approval_required",subject: "Invoice Approval Required" },
  applicant_hired:          { templateId: "applicant_hired",          subject: "Welcome aboard — your account is ready" },
  approval_escalated:       { templateId: "approval_escalated",       subject: "Approval Escalated" },
  workflow_notification:    { templateId: "workflow_notification",    subject: "New Workflow Notification" },
};

router.post("/emit", async (req: Request, res: Response) => {
  const parsed = validateEmitPayload(req.body as Record<string, unknown>, {
    fallbackTenantId: tid(req),
    knownTemplates: Object.keys(EMAIL_TEMPLATE_MAP),
  });
  if (!parsed.ok) {
    res.status(400).json({ error: "Validation Error", details: parsed.errors });
    return;
  }
  const n = parsed.normalized;
  const tenantId = n.tenantId ?? tid(req);
  if (!tenantId) { res.status(400).json({ error: "tenantId is required (via x-tenant-id header or body)" }); return; }
  const recipients = n.userId ? [n.userId] : n.recipients;
  const templateEntry = EMAIL_TEMPLATE_MAP[n.type];
  const ALWAYS_SEND_TYPES = new Set(["invite_user", "password_reset", "onboarding_complete"]);
  const created: Array<Record<string, unknown>> = [];

  for (const recipientUserId of recipients) {
    const prefs = await loadUserPreferences(recipientUserId);
    const isAlwaysSend = ALWAYS_SEND_TYPES.has(n.type);
    const inAppEnabled = isAlwaysSend ? false : isChannelEnabled(prefs, n.type, "in_app");
    const emailEnabled = isAlwaysSend ? true : isChannelEnabled(prefs, n.type, "email");
    const emailFrequency = isAlwaysSend ? "instant" : getEmailFrequency(prefs, n.type);
    const resolvedMentions = normalizeMentionIds(n.mentions, recipientUserId, n.type);

    if (inAppEnabled && n.title) {
      const [notification] = await db.insert(notificationsTable).values({
        tenantId, userId: recipientUserId, type: n.type, title: n.title, message: n.body ?? n.title,
        tags: extractTags(n.body ?? n.title), mentions: resolvedMentions,
        resourceType: n.entityType ?? undefined, resourceId: n.entityId ?? undefined, routingUrl: n.routingUrl ?? undefined,
      }).returning();
      if (notification) {
        created.push(notification);
        broadcastToUser(recipientUserId, tenantId, { eventType: "notification", data: notification, timestamp: new Date().toISOString() });
      }
    }

    if (n.emailTo && emailEnabled) {
      let unsubscribeUrl: string | undefined;
      try {
        const token = await ensureUnsubscribeToken(recipientUserId, tenantId);
        unsubscribeUrl = buildUnsubscribeUrl(token);
      } catch { unsubscribeUrl = undefined; }
      const params: Record<string, string> = { ...n.emailParams, title: n.title, body: n.body ?? n.title };
      if (n.routingUrl) params["actionUrl"] = n.routingUrl;
      if (unsubscribeUrl) params["unsubscribeUrl"] = unsubscribeUrl;
      if (emailFrequency === "daily") {
        const today = new Date().toISOString().slice(0, 10);
        await db.insert(notificationDigestQueueTable).values({ userId: recipientUserId, tenantId, toEmail: n.emailTo, eventType: n.type, title: n.title ?? templateEntry?.subject ?? n.type, message: n.body ?? n.title ?? "", digestDate: today });
      } else if (templateEntry) {
        const trackingId = crypto.randomUUID();
        const rendered = await renderTemplate(templateEntry.templateId, params, { tenantId, locale: n.locale, trackingId });
        await db.insert(emailQueueTable).values({ tenantId, toEmail: n.emailTo, subject: n.emailSubject ?? rendered.subject ?? templateEntry.subject, htmlBody: rendered.html, textBody: rendered.text, trackingId, messageType: "template", eventType: n.type });
        processEmailQueue().catch(console.error);
      } else if (n.channel === "email" || n.channel === "both") {
        const trackingId = crypto.randomUUID();
        const rendered = await renderTemplate("generic", { title: n.title ?? "Notification", subject: n.emailSubject ?? n.title ?? "Notification", message: n.body ?? n.title ?? "", ...(unsubscribeUrl ? { unsubscribeUrl } : {}) }, { tenantId, locale: n.locale, trackingId });
        await db.insert(emailQueueTable).values({ tenantId, toEmail: n.emailTo, subject: n.emailSubject ?? rendered.subject ?? n.title ?? "Notification", htmlBody: rendered.html, textBody: rendered.text, trackingId, messageType: "generic", eventType: n.type });
        processEmailQueue().catch(console.error);
      }
    }

    const pushEnabled = isChannelEnabled(prefs, n.type, "push");
    if (pushEnabled) {
      const pushSubs = await db.query.notificationPushSubscriptionsTable.findMany({ where: eq(notificationPushSubscriptionsTable.userId, recipientUserId) });
      if (pushSubs.length > 0) {
        const pushPayload: PushPayload = { title: n.title ?? templateEntry?.subject ?? n.type, body: n.body ?? n.title ?? "", data: { type: n.type, ...(n.entityType ? { entityType: n.entityType } : {}), ...(n.entityId ? { entityId: n.entityId } : {}), } };
        sendPushToUser(pushSubs, pushPayload).catch(console.error);
      }
    }
  }

  if (n.type === "mentioned") {
    const originMs = Number(new Date(String(n.mentionOriginSavedAt ?? "")).getTime());
    if (!Number.isNaN(originMs) && originMs > 0) {
      const elapsedMs = Date.now() - originMs;
      res.setHeader("x-mention-processing-ms", String(elapsedMs));
      res.setHeader("x-mention-sla-met", elapsedMs <= 2000 ? "true" : "false");
      if (elapsedMs > 2000) { console.warn("[notification-sla] mention processing exceeded 2s", { userId: recipients[0], tenantId, elapsedMs }); }
    }
  }
  res.status(201).json(created.length === 1 ? created[0] : { message: "Notification processed", count: created.length });
});

router.post("/internal/archive-old", async (req: Request, res: Response) => {
  const tenantId = String((req.body as Record<string, unknown>)["tenantId"] ?? "").trim();
  if (!tenantId) { res.status(400).json({ error: "tenantId is required" }); return; }
  const result = await db.execute<{ archived_count: string }>(sql`
    WITH archived AS (UPDATE notifications SET archived_at = NOW() WHERE created_at < NOW() - INTERVAL '30 days' AND archived_at IS NULL AND tenant_id = ${tenantId}::uuid RETURNING 1)
    SELECT COUNT(*)::text AS archived_count FROM archived
  `);
  const archivedCount = Number(result.rows[0]?.archived_count ?? "0");
  res.json({ tenantId, archivedCount, ranAt: new Date().toISOString() });
});

router.post("/internal/notify-admins", async (req: Request, res: Response) => {
  const { event, payload } = req.body as { event: string; payload: Record<string, unknown> };
  console.warn("[notify-admins]", event, payload);
  res.json({ message: "Admin notification logged" });
});

router.post("/internal/digest/send", async (req: Request, res: Response) => {
  const { digestDate } = req.body as { digestDate?: string };
  const date = digestDate ?? new Date().toISOString().slice(0, 10);
  const items = await db.query.notificationDigestQueueTable.findMany({ where: and(eq(notificationDigestQueueTable.digestDate, date), eq(notificationDigestQueueTable.sent, false)) });
  if (items.length === 0) { res.json({ message: "No digest items to send", date }); return; }
  const byUser = new Map<string, typeof items>();
  for (const item of items) { const existing = byUser.get(item.userId) ?? []; existing.push(item); byUser.set(item.userId, existing); }
  let sent = 0;
  for (const [, userItems] of byUser) {
    const first = userItems[0]!;
    const itemsHtml = userItems.map(i => `<tr><td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;font-size:13px;font-weight:600;color:#1e293b;">${i.title}</td><td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;font-size:13px;color:#64748b;">${i.message}</td></tr>`).join("");
    const digestTrackingId = crypto.randomUUID();
    const rendered = await renderTemplate("generic", { title: `Daily digest — ${date}`, subject: `Daily digest — ${date}`, message: `You have ${userItems.length} notification(s) today.`, actionLabel: "Open notifications", actionUrl: "https://app.opseron.com/notifications", itemsHtml, }, { tenantId: first.tenantId, locale: "en", trackingId: digestTrackingId });
    await db.insert(emailQueueTable).values({ tenantId: first.tenantId, toEmail: first.toEmail, subject: `Your daily digest — ${date} (${userItems.length} notification${userItems.length !== 1 ? "s" : ""})`, htmlBody: rendered.html, textBody: rendered.text, trackingId: digestTrackingId, messageType: "digest", eventType: "digest" });
    for (const item of userItems) { await db.update(notificationDigestQueueTable).set({ sent: true }).where(eq(notificationDigestQueueTable.id, item.id)); }
    sent++;
  }
  processEmailQueue().catch(console.error);
  res.json({ message: "Digest emails queued", usersNotified: sent, itemsProcessed: items.length, date });
});

router.get("/dev/email-preview", async (req: Request, res: Response) => {
  const template = String(req.query["template"] ?? "generic");
  const locale = String(req.query["locale"] ?? "en");
  const html = await previewTemplate(template, { firstName: "User", inviterName: "Admin", orgName: "Opseron", inviteUrl: "https://app.opseron.com/invite/demo", resetUrl: "https://app.opseron.com/reset/demo", ticketNumber: "TCK-1001", priority: "High", ticketUrl: "https://app.opseron.com/tickets/1001", title: "Preview email", subject: "Preview email", message: "This is a live email preview generated from Handlebars templates.", actionLabel: "Open app", actionUrl: "https://app.opseron.com/", }, { locale, tenantId: tid(req) });
  res.setHeader("content-type", "text/html; charset=utf-8");
  res.send(html);
});

router.get("/digest-schedules", async (req: Request, res: Response) => {
  const schedule = await db.query.notificationDigestSchedulesTable.findFirst({ where: and(eq(notificationDigestSchedulesTable.userId, uid(req)), eq(notificationDigestSchedulesTable.tenantId, tid(req))) });
  res.json(schedule ?? { frequency: "daily", timeOfDay: "08:00", timezone: "UTC", enabled: true, dayOfWeek: null });
});

router.put("/digest-schedules", async (req: Request, res: Response) => {
  const userId = uid(req);
  const tenantId = tid(req);
  const { frequency, timeOfDay, timezone, enabled, dayOfWeek } = req.body as { frequency?: string; timeOfDay?: string; timezone?: string; enabled?: boolean; dayOfWeek?: string; };
  const existing = await db.query.notificationDigestSchedulesTable.findFirst({ where: and(eq(notificationDigestSchedulesTable.userId, userId), eq(notificationDigestSchedulesTable.tenantId, tenantId)) });
  if (existing) {
    const [updated] = await db.update(notificationDigestSchedulesTable).set({ frequency: frequency ?? existing.frequency, timeOfDay: timeOfDay ?? existing.timeOfDay, timezone: timezone ?? existing.timezone, enabled: enabled ?? existing.enabled, dayOfWeek: dayOfWeek ?? existing.dayOfWeek, updatedAt: new Date() }).where(eq(notificationDigestSchedulesTable.id, existing.id)).returning();
    res.json(updated);
  } else {
    const [created] = await db.insert(notificationDigestSchedulesTable).values({ userId, tenantId, frequency: frequency ?? "daily", timeOfDay: timeOfDay ?? "08:00", timezone: timezone ?? "UTC", enabled: enabled ?? true, dayOfWeek: dayOfWeek ?? null }).returning();
    res.status(201).json(created);
  }
});

router.post("/internal/digest/run", async (req: Request, res: Response) => {
  const { userId, tenantId: bodyTenantId, digestDate, frequency } = req.body as { userId: string; tenantId: string; digestDate?: string; frequency?: string; };
  const date = digestDate ?? new Date().toISOString().slice(0, 10);
  const freq = frequency ?? "daily";
  const unread = await db.query.notificationsTable.findMany({
    where: and(eq(notificationsTable.userId, userId), eq(notificationsTable.tenantId, bodyTenantId), eq(notificationsTable.isRead, false)),
    orderBy: (t, { desc }) => [desc(t.createdAt)], limit: 100,
  });
  const [run] = await db.insert(notificationDigestRunsTable).values({ userId, tenantId: bodyTenantId, digestDate: date, frequency: freq, itemCount: String(unread.length), skipped: unread.length === 0, sentAt: unread.length > 0 ? new Date() : undefined }).returning();
  if (unread.length === 0) { res.json({ message: "Digest skipped — no unread notifications", skipped: true, run }); return; }
  const grouped = new Map<string, typeof unread>();
  for (const n of unread) {
    const key = `${n.type}:${n.resourceType ?? ""}:${n.resourceId ?? ""}`;
    const existing = grouped.get(key) ?? [];
    existing.push(n);
    grouped.set(key, existing);
  }
  for (const [, group] of grouped) {
    const first = group[0]!;
    const title = group.length > 1 ? `${first.title} (+${group.length - 1} more)` : first.title;
    const message = group.length > 1 ? `${first.message} and ${group.length - 1} similar notification${group.length > 2 ? "s" : ""}` : first.message;
    await db.insert(notificationDigestQueueTable).values({ userId, tenantId: bodyTenantId, toEmail: (req.body as Record<string, string>)["toEmail"] ?? "", eventType: first.type, title, message, digestDate: date });
  }
  res.json({ message: "Digest queued", itemCount: unread.length, groupCount: grouped.size, run });
});

router.get("/:id", async (req: Request, res: Response) => {
  const notification = await db.query.notificationsTable.findFirst({ where: and(eq(notificationsTable.id, pathId(req)), eq(notificationsTable.userId, uid(req))) });
  if (!notification) { res.status(404).json({ error: "Notification not found" }); return; }
  res.json(notification);
});

router.delete("/:id", async (req: Request, res: Response) => {
  const [deleted] = await db.delete(notificationsTable).where(and(eq(notificationsTable.id, pathId(req)), eq(notificationsTable.userId, uid(req)))).returning();
  if (!deleted) { res.status(404).json({ error: "Notification not found" }); return; }
  res.json({ message: "Notification deleted" });
});

router.patch("/:id", async (req: Request, res: Response) => {
  const [updated] = await db.update(notificationsTable).set({ isRead: true, readAt: new Date() }).where(and(eq(notificationsTable.id, pathId(req)), eq(notificationsTable.userId, uid(req)))).returning();
  if (!updated) { res.status(404).json({ error: "Notification not found" }); return; }
  res.json(updated);
});

router.post("/push/subscribe", async (req: Request, res: Response) => {
  const { userId, deviceToken, platform, deviceId } = req.body as { userId?: string; deviceToken?: string; platform?: string; deviceId?: string; };
  if (!userId || !deviceToken || !platform || !deviceId) { res.status(400).json({ error: "userId, deviceToken, platform, and deviceId are required" }); return; }
  if (platform !== "fcm" && platform !== "apns") { res.status(400).json({ error: "platform must be 'fcm' or 'apns'" }); return; }
  const tenantId = tid(req) ?? (req.body as Record<string, string>)["tenantId"];
  if (!tenantId) { res.status(400).json({ error: "tenantId is required (via x-tenant-id header or body)" }); return; }
  try {
    const existing = await db.query.notificationPushSubscriptionsTable.findFirst({ where: and(eq(notificationPushSubscriptionsTable.userId, userId), eq(notificationPushSubscriptionsTable.deviceId, deviceId)) });
    let subscription;
    if (existing) {
      [subscription] = await db.update(notificationPushSubscriptionsTable).set({ deviceToken, platform, updatedAt: new Date() }).where(eq(notificationPushSubscriptionsTable.id, existing.id)).returning();
    } else {
      [subscription] = await db.insert(notificationPushSubscriptionsTable).values({ tenantId, userId, deviceToken, platform, deviceId }).returning();
    }
    res.status(201).json({ success: true, subscriptionId: subscription!.id });
  } catch (err) { console.error("[push/subscribe] error:", err); res.status(500).json({ error: "Failed to store push subscription" }); }
});

export default router;
