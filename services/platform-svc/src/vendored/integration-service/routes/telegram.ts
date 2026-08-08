import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import pino from "pino";
import { db } from "../db.js";
import { integrationConnectorsTable } from "../schema/index.js";
import { decryptCredentials } from "../crypto.js";
import {
  verifyTelegramBot,
  sendTelegramMessage,
  sendTelegramOtp,
  setTelegramWebhook,
  type TelegramCredentials,
} from "../connectors/telegram.js";

export const telegramRouter = Router();
const logger = pino({ base: { service: "integration-service/telegram" } });

async function resolveCreds(tenantId: string, connectorId: string): Promise<TelegramCredentials> {
  const [connector] = await db
    .select()
    .from(integrationConnectorsTable)
    .where(
      and(
        eq(integrationConnectorsTable.id, connectorId),
        eq(integrationConnectorsTable.tenantId, tenantId),
        eq(integrationConnectorsTable.connectorType, "telegram"),
      ),
    );
  if (!connector) throw Object.assign(new Error("Connector not found"), { status: 404 });
  if (!connector.credentials) throw Object.assign(new Error("No credentials stored"), { status: 400 });
  return decryptCredentials(connector.credentials) as TelegramCredentials;
}

const tid = (req: Parameters<Parameters<typeof telegramRouter.get>[1]>[0]): string => {
  const id = req.headers["x-tenant-id"] as string;
  if (!id) throw Object.assign(new Error("Missing x-tenant-id"), { status: 400 });
  return id;
};

telegramRouter.post("/:connectorId/test", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const result = await verifyTelegramBot(creds.botToken);
    return res.json(result);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ ok: false, error: e.message ?? "Connection failed" });
  }
});

telegramRouter.post("/:connectorId/send", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const parsed = z.object({ chatId: z.string(), text: z.string(), parseMode: z.enum(["HTML", "MarkdownV2"]).optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const result = await sendTelegramMessage(creds.botToken, parsed.data.chatId, parsed.data.text, parsed.data.parseMode);
    return res.json(result);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Failed to send" });
  }
});

telegramRouter.post("/:connectorId/send-otp", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const parsed = z.object({ chatId: z.string(), otpCode: z.string().min(4).max(8) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const result = await sendTelegramOtp(creds.botToken, parsed.data.chatId, parsed.data.otpCode);
    return res.json(result);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Failed to send OTP" });
  }
});

telegramRouter.post("/:connectorId/webhook", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const parsed = z.object({ webhookUrl: z.string().url() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const ok = await setTelegramWebhook(creds.botToken, parsed.data.webhookUrl);
    return res.json({ ok });
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ ok: false, error: e.message ?? "Failed to set webhook" });
  }
});