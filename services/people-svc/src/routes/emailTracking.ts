import { Router, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db.js";
import { emailMessagesTable, emailTrackingEventsTable } from "../schema/email/index.js";

export const emailTrackingRouter = Router();

function clientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) return forwarded.split(",")[0]!.trim();
  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.length > 0) return realIp;
  return req.socket.remoteAddress ?? "";
}

function clientUserAgent(req: Request): string {
  const ua = req.headers["user-agent"];
  return typeof ua === "string" ? ua.slice(0, 512) : "";
}

async function resolveTenantId(trackingId: string, fallback: string | undefined): Promise<string | null> {
  if (fallback && fallback.length > 0 && fallback !== "undefined" && fallback !== "null") return fallback;
  try {
    const [message] = await db.select({ tenantId: emailMessagesTable.tenantId }).from(emailMessagesTable)
      .where(eq(emailMessagesTable.trackingId, trackingId));
    return message?.tenantId ?? null;
  } catch {
    return null;
  }
}

async function persistEvent(req: Request, trackingId: string, eventType: "open" | "click", url: string | null): Promise<void> {
  const tenantId = await resolveTenantId(trackingId, String(req.query["tenant"] ?? ""));
  try {
    await db.insert(emailTrackingEventsTable).values({
      tenantId,
      trackingId,
      eventType,
      url,
      userAgent: clientUserAgent(req),
      ip: clientIp(req),
      occurredAt: new Date(),
    });
  } catch (err) {
    console.error("[email-tracking] failed to persist", eventType, "event:", err);
  }
}

emailTrackingRouter.get("/open/:trackingId", async (req: Request, res: Response) => {
  const trackingId = String(req.params["trackingId"] ?? "");
  if (trackingId.length > 0) {
    void persistEvent(req, trackingId, "open", null);
  }
  const pixel = Buffer.from("R0lGODlhAQABAPAAAAAAAAAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==", "base64");
  res.setHeader("content-type", "image/gif");
  res.setHeader("cache-control", "no-store");
  res.send(pixel);
});

emailTrackingRouter.get("/click", async (req: Request, res: Response) => {
  const trackingId = String(req.query["id"] ?? "");
  const url = String(req.query["url"] ?? "");
  let safeUrl = "https://app.opseron.com/";
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") safeUrl = parsed.toString();
  } catch { safeUrl = "https://app.opseron.com/"; }
  if (trackingId.length > 0) {
    void persistEvent(req, trackingId, "click", safeUrl);
  }
  res.redirect(302, safeUrl);
});
