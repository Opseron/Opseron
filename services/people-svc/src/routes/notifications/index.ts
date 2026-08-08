import { Router } from "express";
import notificationsRouter from "./notifications.js";
import streamRouter from "./stream.js";
import { dlqRouter } from "./dlq.js";
import { emailTrackingRouter } from "../emailTracking.js";
import { emailMessagesTable, emailTrackingEventsTable } from "../../schema/email/index.js";
import { deriveEmailStats, deriveEmailTrend } from "../../notifications/emailStats.js";
import { resolveUnsubscribeToken, applyUnsubscribe } from "../../notifications/unsubscribe.js";

export { default as notificationsRouter } from "./notifications.js";
export { default as streamRouter } from "./stream.js";
export { dlqRouter } from "./dlq.js";
export { emailTrackingRouter } from "../emailTracking.js";

const router = Router();

router.use("/", streamRouter);
router.use("/internal/events/dlq", dlqRouter);
router.use("/email", emailTrackingRouter);

async function loadEmailStats(tenantId: string) {
  const { db } = await import("../../db.js");
  const { eq } = await import("drizzle-orm");
  const messages = await db.select().from(emailMessagesTable).where(eq(emailMessagesTable.tenantId, tenantId));
  const opens = await db.select().from(emailTrackingEventsTable)
    .where(eq(emailTrackingEventsTable.eventType, "open"));
  const tenantTrackingIds = new Set(messages.map((m) => m.trackingId ?? ""));
  return {
    messages,
    opens: opens.filter((o) => tenantTrackingIds.has(o.trackingId ?? "")),
  };
}

// Dashboard stats (real, derived from the email_messages ledger)
router.get("/stats/sent-today", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { db } = await import("../../db.js");
    const { notificationsTable } = await import("../../schema/notifications/index.js");
    const { eq } = await import("drizzle-orm");
    const all = await db.select().from(notificationsTable).where(eq(notificationsTable.tenantId, tenantId));
    const today = new Date(); today.setHours(0,0,0,0);
    const sent = all.filter(n => new Date(n.createdAt) >= today).length;
    res.json({ count: sent, total: sent, label: "Sent Today", value: String(sent) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/delivery-rate", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { messages, opens } = await loadEmailStats(tenantId);
    const stats = deriveEmailStats(messages, opens);
    res.json({ rate: stats.deliveryRate, label: "Delivery Rate", value: `${stats.deliveryRate}%` });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/open-rate", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { messages, opens } = await loadEmailStats(tenantId);
    const stats = deriveEmailStats(messages, opens);
    res.json({ rate: stats.openRate, label: "Open Rate", value: `${stats.openRate}%` });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/failed", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { messages } = await loadEmailStats(tenantId);
    const stats = deriveEmailStats(messages);
    res.json({ count: stats.failed, total: messages.length, label: "Failed", value: String(stats.failed) });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/by-channel", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { db } = await import("../../db.js");
    const { notificationsTable } = await import("../../schema/notifications/index.js");
    const { eq } = await import("drizzle-orm");
    const all = await db.select().from(notificationsTable).where(eq(notificationsTable.tenantId, tenantId));
    const byType: Record<string, number> = {};
    for (const n of all) { const c = n.type ?? "in_app"; byType[c] = (byType[c] ?? 0) + 1; }
    const channels = Object.entries(byType).slice(0, 6).map(([channel, count]) => ({ channel, count }));
    res.json({ channels });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/stats/delivery-trend", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { messages } = await loadEmailStats(tenantId);
    const points = deriveEmailTrend(messages);
    res.json({ points });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/recent", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const limit = Math.min(parseInt(String(req.query["limit"] ?? "8"), 10), 50);
    const { db } = await import("../../db.js");
    const { notificationsTable } = await import("../../schema/notifications/index.js");
    const { eq, desc } = await import("drizzle-orm");
    const notifications = await db.select().from(notificationsTable).where(eq(notificationsTable.tenantId, tenantId)).orderBy(desc(notificationsTable.createdAt)).limit(limit);
    res.json(notifications);
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/failed", async (_req, res) => { res.json([]); });

router.get("/subscriptions", async (req, res) => {
  try {
    const tenantId = req.headers["x-tenant-id"] as string;
    if (!tenantId) { res.status(400).json({ error: "Missing x-tenant-id" }); return; }
    const { db } = await import("../../db.js");
    const { notificationPushSubscriptionsTable } = await import("../../schema/notifications/index.js");
    const { eq } = await import("drizzle-orm");
    const subs = await db.select().from(notificationPushSubscriptionsTable).where(eq(notificationPushSubscriptionsTable.tenantId, tenantId));
    res.json({ subscriptions: subs, total: subs.length });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.get("/health", (_req, res) => { res.json({ status: "ok", service: "people-svc" }); });

// ── Tokenized unsubscribe (P3.6.9) ───────────────────────────────────────────
// The token is delivered in the footer of every notification email and scoped to
// a single subscriber via notification_preferences.unsubscribe_token. Both GET
// (email link landing) and POST (API) disable the email channel for the token's
// owner — optionally for a single event type.

router.get("/unsubscribe", async (req, res) => {
  try {
    const token = String(req.query["token"] ?? "").trim();
    const eventType = req.query["eventType"] != null ? String(req.query["eventType"]).trim() || null : null;
    if (!token) { res.status(400).json({ error: "Missing token" }); return; }
    const subscriber = await resolveUnsubscribeToken(token);
    if (!subscriber) { res.status(404).json({ error: "Invalid or expired unsubscribe token" }); return; }
    const result = await applyUnsubscribe(subscriber.userId, eventType ?? subscriber.eventType);
    res.json({ ok: true, message: eventType ? `Email disabled for ${eventType}` : "Email notifications disabled", ...result });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

router.post("/unsubscribe", async (req, res) => {
  try {
    const token = String((req.body as Record<string, unknown>)["token"] ?? "").trim();
    const eventType = (req.body as Record<string, unknown>)["eventType"] != null ? String((req.body as Record<string, unknown>)["eventType"]).trim() || null : null;
    if (!token) { res.status(400).json({ error: "Missing token" }); return; }
    const subscriber = await resolveUnsubscribeToken(token);
    if (!subscriber) { res.status(404).json({ error: "Invalid or expired unsubscribe token" }); return; }
    const result = await applyUnsubscribe(subscriber.userId, eventType ?? subscriber.eventType);
    res.json({ ok: true, message: eventType ? `Email disabled for ${eventType}` : "Email notifications disabled", ...result });
  } catch { res.status(500).json({ error: "Internal server error" }); }
});

// Mount the main notifications router last
router.use("/", notificationsRouter);

export default router;
