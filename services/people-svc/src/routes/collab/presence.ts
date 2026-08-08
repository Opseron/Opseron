import { Router, Request, Response } from "express";
import { z } from "zod";
import { getPresence, setPresence, PresenceUser } from "../../redis.js";
import { broadcastToEntity } from "../../sse.js";

const router = Router();

const presenceBodySchema = z.object({
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  userId: z.string().min(1),
  userName: z.string().min(1),
  userColor: z.string().min(1),
  action: z.enum(["join", "leave", "heartbeat"]),
});

router.post("/presence", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id header required" }); return; }
  const parsed = presenceBodySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() }); return; }
  const { entityType, entityId, userId, userName, userColor, action } = parsed.data;
  const now = new Date().toISOString();
  let users = await getPresence(tenantId, entityType, entityId);
  if (action === "leave") {
    users = users.filter((u) => u.userId !== userId);
  } else {
    const existing = users.find((u) => u.userId === userId);
    if (existing) { existing.lastSeen = now; existing.userName = userName; existing.userColor = userColor; }
    else { users.push({ userId, userName, userColor, joinedAt: now, lastSeen: now }); }
  }
  await setPresence(tenantId, entityType, entityId, users);
  broadcastToEntity(tenantId, entityType, entityId, { entityType, entityId, users, timestamp: now }, "presence");
  res.json({ users });
});

router.get("/presence/:entityType/:entityId", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) { res.status(400).json({ error: "x-tenant-id header required" }); return; }
  const { entityType, entityId } = req.params as { entityType: string; entityId: string };
  const users: PresenceUser[] = await getPresence(tenantId, entityType, entityId);
  res.json({ users });
});

export default router;
