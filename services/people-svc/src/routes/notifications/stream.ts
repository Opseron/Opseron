import { Router, Request, Response } from "express";
import { randomUUID } from "crypto";
import { addClient, removeClient } from "../../sse.js";

const router = Router();

router.get("/stream", (req: Request, res: Response) => {
  const userId = req.headers["x-user-id"] as string;
  const tenantId = req.headers["x-tenant-id"] as string;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  res.write(`event: connected\ndata: ${JSON.stringify({ timestamp: new Date().toISOString() })}\n\n`);

  const clientId = randomUUID();
  addClient(clientId, { res, userId, tenantId });

  const pingInterval = setInterval(() => {
    try { res.write(`event: ping\ndata: {}\n\n`); } catch { clearInterval(pingInterval); }
  }, 30_000);

  req.on("close", () => { clearInterval(pingInterval); removeClient(clientId); });
});

export default router;
