import { Router, Request, Response } from "express";
import { eq, and, isNull, desc, gt, lt } from "drizzle-orm";
import { db } from "../../db.js";
import {
  collabCommentThreadsTable,
  collabCommentsTable,
  collabMentionsTable,
  collabPresenceSessionsTable,
  collabActivityFeedEventsTable,
  insertThreadCommentSchema,
  insertActivityFeedEventSchema,
} from "../../schema/collab/index.js";
import { broadcastToEntity } from "../../sse.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;

async function getOrCreateThread(tenantId: string, entityType: string, entityId: string) {
  const existing = await db.query.collabCommentThreadsTable.findFirst({
    where: and(
      eq(collabCommentThreadsTable.tenantId, tenantId),
      eq(collabCommentThreadsTable.entityType, entityType),
      eq(collabCommentThreadsTable.entityId, entityId),
    ),
  });
  if (existing) return existing;
  const [created] = await db.insert(collabCommentThreadsTable).values({ tenantId, entityType, entityId }).returning();
  return created!;
}

async function notifyMentions(tenantId: string, mentionedUserIds: string[], entityType: string, entityId: string, actorName: string) {
  const notifUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";
  for (const userId of mentionedUserIds) {
    fetch(`${notifUrl}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenantId, userId, type: "mentioned",
        title: `${actorName} mentioned you`,
        body: `You were mentioned in a comment on ${entityType} ${entityId}.`,
        entityType, entityId, channel: "both",
      }),
    }).catch(() => {});
  }
}

setInterval(async () => {
  try {
    await db.delete(collabPresenceSessionsTable).where(lt(collabPresenceSessionsTable.expiresAt, new Date()));
  } catch {
    // Best-effort session cleanup — failures are retried on the next tick.
  }
}, 60_000);

router.get("/threads/:entityType/:entityId", async (req: Request, res: Response) => {
  const { entityType, entityId } = req.params as { entityType: string; entityId: string };
  const tenantId = tid(req);
  if (!tenantId) { res.status(401).json({ error: "x-tenant-id required" }); return; }
  const thread = await getOrCreateThread(tenantId, entityType, entityId);
  const comments = await db.query.collabCommentsTable.findMany({
    where: and(eq(collabCommentsTable.threadId, thread.id), isNull(collabCommentsTable.deletedAt)),
    orderBy: [desc(collabCommentsTable.createdAt)],
  });
  res.json({ thread, comments });
});

router.post("/threads/:entityType/:entityId/comments", async (req: Request, res: Response) => {
  const { entityType, entityId } = req.params as { entityType: string; entityId: string };
  const tenantId = tid(req);
  const authorId = uid(req);
  if (!tenantId || !authorId) { res.status(401).json({ error: "Auth headers required" }); return; }
  const thread = await getOrCreateThread(tenantId, entityType, entityId);
  const parsed = insertThreadCommentSchema.safeParse({ ...req.body, tenantId, threadId: thread.id, authorId, });
  if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
  const [comment] = await db.insert(collabCommentsTable).values(parsed.data).returning();
  const mentionMatches = Array.from((parsed.data.content ?? "").matchAll(/@([a-zA-Z0-9._-]+)/g)).map(m => m[1]!);
  const mentionedUserIds: string[] = mentionMatches.filter(m => /^[a-f0-9-]{36}$/.test(m));
  for (const mentionedUserId of mentionedUserIds) {
    await db.insert(collabMentionsTable).values({ tenantId, commentId: comment!.id, mentionedUserId, });
  }
  if (mentionedUserIds.length > 0) {
    const actorName = (req.headers["x-user-name"] as string | undefined) ?? "Someone";
    await notifyMentions(tenantId, mentionedUserIds, entityType, entityId, actorName);
  }
  broadcastToEntity(tenantId, entityType, entityId, {
    eventType: "comment_added", entityType, entityId, data: comment, timestamp: new Date().toISOString(),
  });
  const actorName = (req.headers["x-user-name"] as string | undefined) ?? "Unknown";
  await db.insert(collabActivityFeedEventsTable).values({
    tenantId, entityType, entityId, actorId: authorId, actorName,
    eventType: "comment_added", summary: `${actorName} added a comment`,
  });
  res.status(201).json(comment);
});

router.post("/mentions", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  const { mentionedUserId, entityType, entityId, commentId } = req.body as { mentionedUserId: string; entityType: string; entityId: string; commentId?: string; };
  if (!tenantId || !mentionedUserId || !entityType || !entityId) {
    res.status(400).json({ error: "mentionedUserId, entityType, entityId are required" }); return;
  }
  if (commentId) {
    await db.insert(collabMentionsTable).values({ tenantId, commentId, mentionedUserId });
  }
  const actorName = (req.headers["x-user-name"] as string | undefined) ?? "Someone";
  await notifyMentions(tenantId, [mentionedUserId], entityType, entityId, actorName);
  res.status(201).json({ message: "Mention notification sent" });
});

const PRESENCE_TTL_MS = 5 * 60 * 1000;

async function upsertPresence(tenantId: string, entityType: string, entityId: string, userId: string, userName: string, userColor: string, userAvatar?: string) {
  const expiresAt = new Date(Date.now() + PRESENCE_TTL_MS);
  const existing = await db.query.collabPresenceSessionsTable.findFirst({
    where: and(
      eq(collabPresenceSessionsTable.tenantId, tenantId),
      eq(collabPresenceSessionsTable.entityType, entityType),
      eq(collabPresenceSessionsTable.entityId, entityId),
      eq(collabPresenceSessionsTable.userId, userId),
    ),
  });
  if (existing) {
    await db.update(collabPresenceSessionsTable).set({ lastSeenAt: new Date(), expiresAt, userName, userColor, userAvatar }).where(eq(collabPresenceSessionsTable.id, existing.id));
  } else {
    await db.insert(collabPresenceSessionsTable).values({ tenantId, entityType, entityId, userId, userName, userColor, userAvatar, expiresAt });
  }
}

async function getActivePresence(tenantId: string, entityType: string, entityId: string) {
  const now = new Date();
  return db.query.collabPresenceSessionsTable.findMany({
    where: and(
      eq(collabPresenceSessionsTable.tenantId, tenantId),
      eq(collabPresenceSessionsTable.entityType, entityType),
      eq(collabPresenceSessionsTable.entityId, entityId),
      gt(collabPresenceSessionsTable.expiresAt, now),
    ),
  });
}

async function broadcastPresence(tenantId: string, entityType: string, entityId: string) {
  const users = await getActivePresence(tenantId, entityType, entityId);
  broadcastToEntity(tenantId, entityType, entityId, {
    eventType: "presence_updated", entityType, entityId, users, timestamp: new Date().toISOString(),
  }, "presence");
}

router.post("/presence/:entityType/:entityId/join", async (req: Request, res: Response) => {
  const { entityType, entityId } = req.params as { entityType: string; entityId: string };
  const tenantId = tid(req);
  const userId = uid(req);
  const { userName, userColor, userAvatar } = req.body as Record<string, string>;
  if (!tenantId || !userId) { res.status(401).json({ error: "Auth headers required" }); return; }
  await upsertPresence(tenantId, entityType, entityId, userId, userName ?? "Unknown", userColor ?? "#6366f1", userAvatar);
  await broadcastPresence(tenantId, entityType, entityId);
  const users = await getActivePresence(tenantId, entityType, entityId);
  res.json({ users });
});

router.post("/presence/:entityType/:entityId/heartbeat", async (req: Request, res: Response) => {
  const { entityType, entityId } = req.params as { entityType: string; entityId: string };
  const tenantId = tid(req);
  const userId = uid(req);
  const { userName, userColor, userAvatar } = req.body as Record<string, string>;
  if (!tenantId || !userId) { res.status(401).json({ error: "Auth headers required" }); return; }
  await upsertPresence(tenantId, entityType, entityId, userId, userName ?? "Unknown", userColor ?? "#6366f1", userAvatar);
  const users = await getActivePresence(tenantId, entityType, entityId);
  res.json({ users });
});

router.post("/presence/:entityType/:entityId/leave", async (req: Request, res: Response) => {
  const { entityType, entityId } = req.params as { entityType: string; entityId: string };
  const tenantId = tid(req);
  const userId = uid(req);
  if (!tenantId || !userId) { res.status(401).json({ error: "Auth headers required" }); return; }
  await db.delete(collabPresenceSessionsTable).where(and(
    eq(collabPresenceSessionsTable.tenantId, tenantId),
    eq(collabPresenceSessionsTable.entityType, entityType),
    eq(collabPresenceSessionsTable.entityId, entityId),
    eq(collabPresenceSessionsTable.userId, userId),
  ));
  await broadcastPresence(tenantId, entityType, entityId);
  res.json({ message: "Left" });
});

router.get("/presence/:entityType/:entityId", async (req: Request, res: Response) => {
  const { entityType, entityId } = req.params as { entityType: string; entityId: string };
  const tenantId = tid(req);
  if (!tenantId) { res.status(401).json({ error: "x-tenant-id required" }); return; }
  const users = await getActivePresence(tenantId, entityType, entityId);
  res.json({ users });
});

router.get("/feed/:entityType/:entityId", async (req: Request, res: Response) => {
  const { entityType, entityId } = req.params as { entityType: string; entityId: string };
  const tenantId = tid(req);
  if (!tenantId) { res.status(401).json({ error: "x-tenant-id required" }); return; }
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "50"), 10), 200);
  const events = await db.query.collabActivityFeedEventsTable.findMany({
    where: and(eq(collabActivityFeedEventsTable.tenantId, tenantId), eq(collabActivityFeedEventsTable.entityType, entityType), eq(collabActivityFeedEventsTable.entityId, entityId)),
    orderBy: [desc(collabActivityFeedEventsTable.createdAt)], limit,
  });
  res.json(events);
});

router.post("/feed", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  const actorId = uid(req);
  if (!tenantId || !actorId) { res.status(401).json({ error: "Auth headers required" }); return; }
  const actorName = (req.headers["x-user-name"] as string | undefined) ?? "Unknown";
  const parsed = insertActivityFeedEventSchema.safeParse({ ...req.body, tenantId, actorId, actorName });
  if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
  const [event] = await db.insert(collabActivityFeedEventsTable).values(parsed.data).returning();
  broadcastToEntity(tenantId, parsed.data.entityType, parsed.data.entityId, {
    eventType: "activity_feed_event", data: event, timestamp: new Date().toISOString(),
  });
  res.status(201).json(event);
});

export default router;
