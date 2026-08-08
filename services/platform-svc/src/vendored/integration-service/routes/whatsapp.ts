import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import pino from "pino";
import { db } from "../db.js";
import { integrationConnectorsTable } from "../schema/index.js";
import { decryptCredentials } from "../crypto.js";
import {
  verifyWhatsAppCredentials,
  sendWhatsAppMessage,
  sendWhatsAppOtp,
  type WhatsAppCredentials,
} from "../connectors/whatsapp.js";

export const whatsappRouter = Router();
const logger = pino({ base: { service: "integration-service/whatsapp" } });

async function resolveCreds(tenantId: string, connectorId: string): Promise<WhatsAppCredentials> {
  const [connector] = await db
    .select()
    .from(integrationConnectorsTable)
    .where(
      and(
        eq(integrationConnectorsTable.id, connectorId),
        eq(integrationConnectorsTable.tenantId, tenantId),
        eq(integrationConnectorsTable.connectorType, "whatsapp"),
      ),
    );
  if (!connector) throw Object.assign(new Error("Connector not found"), { status: 404 });
  if (!connector.credentials) throw Object.assign(new Error("No credentials stored"), { status: 400 });
  return decryptCredentials(connector.credentials) as WhatsAppCredentials;
}

const tid = (req: Parameters<Parameters<typeof whatsappRouter.get>[1]>[0]): string => {
  const id = req.headers["x-tenant-id"] as string;
  if (!id) throw Object.assign(new Error("Missing x-tenant-id"), { status: 400 });
  return id;
};

whatsappRouter.post("/:connectorId/test", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const result = await verifyWhatsAppCredentials(creds.phoneNumberId, creds.accessToken);
    return res.json(result);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ ok: false, error: e.message ?? "Connection failed" });
  }
});

whatsappRouter.post("/:connectorId/send", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const parsed = z.object({ to: z.string(), text: z.string() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const result = await sendWhatsAppMessage(creds.phoneNumberId, creds.accessToken, parsed.data.to, parsed.data.text);
    return res.json(result);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Failed to send" });
  }
});

whatsappRouter.post("/:connectorId/send-otp", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const parsed = z.object({ to: z.string(), otpCode: z.string().min(4).max(8) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const result = await sendWhatsAppOtp(creds.phoneNumberId, creds.accessToken, parsed.data.to, parsed.data.otpCode);
    return res.json(result);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Failed to send OTP" });
  }
});