import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import pino from "pino";
import { db } from "../db.js";
import { integrationConnectorsTable } from "../schema/index.js";
import { decryptCredentials } from "../crypto.js";
import {
  verifyGmailCredentials,
  listGmailMessages,
  sendGmail,
  type GmailCredentials,
} from "../connectors/gmail.js";

export const gmailRouter = Router();
const logger = pino({ base: { service: "integration-service/gmail" } });

async function resolveCreds(tenantId: string, connectorId: string): Promise<GmailCredentials> {
  const [connector] = await db
    .select()
    .from(integrationConnectorsTable)
    .where(
      and(
        eq(integrationConnectorsTable.id, connectorId),
        eq(integrationConnectorsTable.tenantId, tenantId),
        eq(integrationConnectorsTable.connectorType, "gmail"),
      ),
    );
  if (!connector) throw Object.assign(new Error("Connector not found"), { status: 404 });
  if (!connector.credentials) throw Object.assign(new Error("No credentials stored"), { status: 400 });
  return decryptCredentials(connector.credentials) as GmailCredentials;
}

const tid = (req: Parameters<Parameters<typeof gmailRouter.get>[1]>[0]): string => {
  const id = req.headers["x-tenant-id"] as string;
  if (!id) throw Object.assign(new Error("Missing x-tenant-id"), { status: 400 });
  return id;
};

gmailRouter.post("/:connectorId/test", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const result = await verifyGmailCredentials(creds.accessToken);
    return res.json(result);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ ok: false, error: e.message ?? "Connection failed" });
  }
});

gmailRouter.get("/:connectorId/messages", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const maxResults = Math.min(parseInt(String(req.query["maxResults"] ?? "20"), 10), 50);
    const query = req.query["q"] as string | undefined;
    const messages = await listGmailMessages(creds.accessToken, maxResults, query);
    return res.json(messages);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Failed to list messages" });
  }
});

gmailRouter.post("/:connectorId/send", async (req, res) => {
  try {
    const creds = await resolveCreds(tid(req), req.params.connectorId as string);
    const parsed = z.object({ to: z.string().email(), subject: z.string(), body: z.string() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const result = await sendGmail(creds.accessToken, parsed.data.to, parsed.data.subject, parsed.data.body);
    return res.json(result);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Failed to send" });
  }
});