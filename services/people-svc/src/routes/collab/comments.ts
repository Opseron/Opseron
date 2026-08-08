import { Router, Request, Response } from "express";
import { eq, and, isNull, desc } from "drizzle-orm";
import { db } from "../../db.js";
import { commentsTable, mentionsTable, activityLogsTable, insertCommentSchema, insertActivitySchema, updateCommentSchema } from "../../schema/collab/index.js";
import { broadcastToEntity } from "../../sse.js";

const router = Router();
const tid = (req: Request) => req.headers["x-tenant-id"] as string;
const uid = (req: Request) => req.headers["x-user-id"] as string;
const pathId = (req: Request) => String(req.params["id"] ?? "");

function extractMentionTokens(content: string): string[] {
  const matches = Array.from(content.matchAll(/@([a-zA-Z0-9._-]+)/g)).map((m) => m[1]!.toLowerCase());
  return Array.from(new Set(matches));
}

type CommentableType = typeof commentsTable.$inferSelect["resourceType"];
const COMMENTABLE_TYPES = new Set<CommentableType>([
  "lead", "opportunity", "presales_request", "project", "ticket", "article",
  "vendor", "rfq", "quotation", "account", "contact", "order", "invoice", "employee",
]);

function parseCommentableType(value: string | undefined): CommentableType | null {
  if (!value) return null;
  return COMMENTABLE_TYPES.has(value as CommentableType) ? (value as CommentableType) : null;
}

async function resolveMentionedUsers(content: string, tenantId: string, requesterUserId: string): Promise<string[]> {
  const mentions = extractMentionTokens(content);
  if (mentions.length === 0) return [];
  const userServiceUrl = process.env["USER_SERVICE_URL"] ?? "http://localhost:3010";
  const found = new Set<string>();
  await Promise.all(mentions.map(async (mention) => {
    try {
      const response = await fetch(`${userServiceUrl}/api/users/search?q=${encodeURIComponent(mention)}&limit=10`, {
        headers: { "x-tenant-id": tenantId, "x-user-id": requesterUserId, },
      });
      if (!response.ok) {
        const fallback = await fetch(`${userServiceUrl}/search?q=${encodeURIComponent(mention)}&limit=10`, {
          headers: { "x-tenant-id": tenantId, "x-user-id": requesterUserId, },
        });
        if (!fallback.ok) return;
        const users = await fallback.json() as Array<{ id?: string }>;
        const matched = users[0]?.id;
        if (matched) found.add(matched);
        return;
      }
      const users = await response.json() as Array<{ id?: string }>;
      const matched = users[0]?.id;
      if (matched) found.add(matched);
    } catch {
      // Mention resolution is best-effort — a failed lookup must not break the comment post.
    }
  }));
  return Array.from(found);
}

router.get("/comments", async (req: Request, res: Response) => {
  const q = req.query as Record<string, string>;
  const resourceType = parseCommentableType(q["resourceType"] ?? q["entityType"]);
  const resourceId = q["resourceId"] ?? q["entityId"];
  if (!resourceType || !resourceId) { res.status(400).json({ error: "resourceType/entityType and resourceId/entityId are required" }); return; }
  const comments = await db.query.commentsTable.findMany({
    where: and(eq(commentsTable.tenantId, tid(req)), eq(commentsTable.resourceType, resourceType), eq(commentsTable.resourceId, resourceId), isNull(commentsTable.deletedAt))
  });
  res.json(comments);
});

router.post("/comments", async (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown>;
  const normalized = {
    ...body,
    resourceType: body["resourceType"] ?? body["entityType"],
    resourceId: body["resourceId"] ?? body["entityId"],
    parentCommentId: body["parentCommentId"] ?? body["parentId"],
    tenantId: tid(req),
    authorId: uid(req),
  };
  const parsed = insertCommentSchema.safeParse(normalized);
  if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
  const [comment] = await db.insert(commentsTable).values(parsed.data).returning();
  const mentionOriginSavedAt = new Date().toISOString();

  const mentionedUserIds = await resolveMentionedUsers(parsed.data.content, tid(req), uid(req));
  for (const mentionedUserId of mentionedUserIds) {
    await db.insert(mentionsTable).values({ commentId: comment.id, mentionedUserId, tenantId: tid(req) });
  }

  if (mentionedUserIds.length > 0) {
    const notifUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";
    const entityLabel = parsed.data.resourceType ?? "entity";
    await Promise.allSettled(mentionedUserIds.map(async (mentionedUserId) => {
      await fetch(`${notifUrl}/api/notifications/emit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-tenant-id": tid(req), "x-user-id": uid(req), },
        body: JSON.stringify({
          tenantId: tid(req), userId: mentionedUserId, mentions: [mentionedUserId],
          type: "mentioned", title: "You were mentioned in a comment",
          body: `You were mentioned in a comment on a ${entityLabel}.`,
          entityType: parsed.data.resourceType, entityId: parsed.data.resourceId,
          mentionOriginSavedAt, channel: "both",
        }),
      });
    }));
  }

  broadcastToEntity(tid(req), parsed.data.resourceType, parsed.data.resourceId, {
    eventType: "comment", entityType: parsed.data.resourceType, entityId: parsed.data.resourceId,
    data: comment, timestamp: new Date().toISOString(),
  });

  res.status(201).json(comment);
});

router.patch("/comments/:id", async (req: Request, res: Response) => {
  const parsed = updateCommentSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
  const [updated] = await db.update(commentsTable).set({ content: parsed.data.content, updatedAt: new Date() }).where(and(eq(commentsTable.id, pathId(req)), eq(commentsTable.authorId, uid(req)))).returning();
  if (!updated) { res.status(404).json({ error: "Comment not found or not authorized" }); return; }
  res.json(updated);
});

router.put("/comments/:id", async (req: Request, res: Response) => {
  const parsed = updateCommentSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
  const [updated] = await db.update(commentsTable).set({ content: parsed.data.content, updatedAt: new Date() }).where(and(eq(commentsTable.id, pathId(req)), eq(commentsTable.authorId, uid(req)))).returning();
  if (!updated) { res.status(404).json({ error: "Comment not found or unauthorized" }); return; }
  res.json(updated);
});

router.delete("/comments/:id", async (req: Request, res: Response) => {
  await db.update(commentsTable).set({ deletedAt: new Date() }).where(and(eq(commentsTable.id, pathId(req)), eq(commentsTable.authorId, uid(req))));
  res.status(204).send();
});

router.get("/activity", async (req: Request, res: Response) => {
  const q = req.query as Record<string, string>;
  const resourceType = parseCommentableType(q["resourceType"]);
  const resourceId = q["resourceId"];
  if (!resourceType || !resourceId) { res.status(400).json({ error: "resourceType and resourceId are required" }); return; }
  const logs = await db.query.activityLogsTable.findMany({
    where: and(eq(activityLogsTable.tenantId, tid(req)), eq(activityLogsTable.resourceType, resourceType), eq(activityLogsTable.resourceId, resourceId))
  });
  res.json(logs);
});

router.post("/activity", async (req: Request, res: Response) => {
  const parsed = insertActivitySchema.safeParse({ ...req.body, tenantId: tid(req), userId: uid(req) });
  if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
  const [log] = await db.insert(activityLogsTable).values(parsed.data).returning();
  broadcastToEntity(tid(req), parsed.data.resourceType, parsed.data.resourceId, {
    eventType: "activity", entityType: parsed.data.resourceType, entityId: parsed.data.resourceId,
    data: log, timestamp: new Date().toISOString(),
  });
  res.status(201).json(log);
});

router.get("/activity/global", async (req: Request, res: Response) => {
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "50"), 10), 200);
  const logs = await db.query.activityLogsTable.findMany({
    where: eq(activityLogsTable.tenantId, tid(req)),
    orderBy: [desc(activityLogsTable.createdAt)], limit,
  });
  res.json(logs);
});

router.get("/mentions", async (req: Request, res: Response) => {
  const { read } = req.query as Record<string, string>;
  const mentions = await db.query.mentionsTable.findMany({
    where: and(eq(mentionsTable.mentionedUserId, uid(req)), eq(mentionsTable.tenantId, tid(req))),
  });
  if (read === "false") {
    res.json(mentions.filter((m: typeof mentions[0] & { readAt?: Date | null }) => !m.readAt));
  } else {
    res.json(mentions);
  }
});

router.patch("/mentions/read-all", async (req: Request, res: Response) => {
  await db.update(mentionsTable).set({ readAt: new Date() }).where(and(eq(mentionsTable.mentionedUserId, uid(req)), eq(mentionsTable.tenantId, tid(req))));
  res.json({ message: "All mentions marked as read" });
});

router.patch("/mentions/:id", async (req: Request, res: Response) => {
  const { read } = req.body as { read: boolean };
  const now = new Date();
  const [updated] = await db.update(mentionsTable).set({ readAt: read ? now : null }).where(and(eq(mentionsTable.id, pathId(req)), eq(mentionsTable.mentionedUserId, uid(req)))).returning();
  if (!updated) { res.status(404).json({ error: "Mention not found" }); return; }
  res.json(updated);
});

export default router;
