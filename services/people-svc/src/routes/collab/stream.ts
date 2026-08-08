import { Router, Request, Response } from "express";
import { randomUUID } from "crypto";
import { addClient, removeClient } from "../../sse.js";
import { getPresence } from "../../redis.js";

const router = Router();

router.get("/stream", async (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  const { entityType, entityId } = req.query as Record<string, string>;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  res.write(`event: connected\ndata: ${JSON.stringify({ timestamp: new Date().toISOString() })}\n\n`);

  if (tenantId && entityType && entityId) {
    const users = await getPresence(tenantId, entityType, entityId);
    if (users.length > 0) {
      res.write(`event: presence\ndata: ${JSON.stringify({ entityType, entityId, users, timestamp: new Date().toISOString() })}\n\n`);
    }
  }

  const clientId = randomUUID();
  addClient(clientId, { res, userId, tenantId, entityType, entityId });

  const pingInterval = setInterval(() => {
    try { res.write(`event: ping\ndata: {}\n\n`); } catch { clearInterval(pingInterval); }
  }, 30_000);

  req.on("close", () => { clearInterval(pingInterval); removeClient(clientId); });
});

export default router;
