import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import pino from "pino";
import { db } from "../db.js";
import { integrationConnectorsTable } from "../schema/index.js";
import { decryptCredentials } from "../crypto.js";
import {
  verifyDiscordBot,
  listGuildChannels,
  listGuildRoles,
  assignDiscordRole,
  sendDiscordMessage,
  createDiscordChannel,
  type DiscordCredentials,
} from "../connectors/discord.js";

export const discordRouter = Router();
const logger = pino({ base: { service: "integration-service/discord" } });

async function resolveCreds(tenantId: string, connectorId: string): Promise<DiscordCredentials> {
  const [connector] = await db
    .select()
    .from(integrationConnectorsTable)
    .where(
      and(
        eq(integrationConnectorsTable.id, connectorId),
        eq(integrationConnectorsTable.tenantId, tenantId),
        eq(integrationConnectorsTable.connectorType, "discord"),
      ),
    );
  if (!connector) throw Object.assign(new Error("Connector not found"), { status: 404 });
  if (!connector.credentials) throw Object.assign(new Error("No credentials stored"), { status: 400 });
  return decryptCredentials(connector.credentials) as DiscordCredentials;
}

const tid = (req: Parameters<Parameters<typeof discordRouter.get>[1]>[0]): string => {
  const id = req.headers["x-tenant-id"] as string;
  if (!id) throw Object.assign(new Error("Missing x-tenant-id"), { status: 400 });
  return id;
};

discordRouter.post("/:connectorId/test", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const result = await verifyDiscordBot(creds.botToken);
    return res.json(result);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ ok: false, error: e.message ?? "Connection failed" });
  }
});

discordRouter.get("/:connectorId/guilds", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const result = await verifyDiscordBot(creds.botToken);
    return res.json({ guilds: result.guilds ?? [] });
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Internal error" });
  }
});

discordRouter.get("/:connectorId/guilds/:guildId/channels", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const channels = await listGuildChannels(creds.botToken, req.params.guildId as string);
    return res.json(channels);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Internal error" });
  }
});

discordRouter.get("/:connectorId/guilds/:guildId/roles", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const roles = await listGuildRoles(creds.botToken, req.params.guildId as string);
    return res.json(roles);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Internal error" });
  }
});

discordRouter.post("/:connectorId/guilds/:guildId/roles/:roleId/assign", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const { userId } = req.body as { userId: string };
    if (!userId) return res.status(400).json({ error: "userId required" });
    await assignDiscordRole(creds.botToken, req.params.guildId as string, userId, req.params.roleId as string);
    return res.json({ success: true });
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Failed to assign role" });
  }
});

discordRouter.post("/:connectorId/send", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const parsed = z.object({ channelId: z.string(), content: z.string() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const result = await sendDiscordMessage(creds.botToken, parsed.data.channelId, parsed.data.content);
    return res.json(result);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Failed to send" });
  }
});

discordRouter.post("/:connectorId/channels", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const parsed = z.object({ guildId: z.string(), name: z.string(), type: z.number().optional(), parentId: z.string().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const channel = await createDiscordChannel(creds.botToken, parsed.data.guildId, parsed.data.name, parsed.data.type, parsed.data.parentId);
    return res.json(channel);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Failed to create channel" });
  }
});