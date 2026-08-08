import { Router } from "express";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

export const eventsRouter = Router();

const AUTH_SERVICE_URL = process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";

// GET /events — proxies to Auth_Service internal events endpoint
// Supports query params: eventType, aggregateType, aggregateId, limit, cursor, sort
eventsRouter.get("/events", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const params = new URLSearchParams(req.query as Record<string, string>);

  const url = `${AUTH_SERVICE_URL}/internal/events?${params.toString()}`;

  try {
    const response = await fetch(url, {
      headers: {
        "x-tenant-id": tenantId,
        "Content-Type": "application/json",
        ...internalAuthHeaders(),
      },
    });
    const data = await response.json();
    return res.status(response.status).json(data);
  } catch (err) {
    console.error("[developer-service] Failed to fetch events from auth-service:", err);
    return res.status(502).json({ error: "Failed to fetch events" });
  }
});
