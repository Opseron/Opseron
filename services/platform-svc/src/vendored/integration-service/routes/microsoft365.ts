/**
 * Microsoft 365 routes — Azure AD, Outlook, Teams
 * All routes require x-tenant-id header.
 * Credentials are fetched from the connector record (decrypted at runtime).
 */
import { Router } from "express";
import { eq, and } from "drizzle-orm";
import pino from "pino";
import { db } from "../db.js";
import { integrationConnectorsTable } from "../schema/index.js";
import { decryptCredentials } from "../crypto.js";
import {
  getAccessToken,
  listUsers,
  listGroups,
  listGroupMembers,
  listTeams,
  listTeamChannels,
  listUserMessages,
  sendMail,
  getOrganization,
  type M365Credentials,
} from "../connectors/microsoft365.js";

export const microsoft365Router = Router();
const logger = pino({ base: { service: "integration-service/m365" } });

// ─── Helper: resolve connector + token ───────────────────────────────────────

async function resolveToken(tenantId: string, connectorId: string): Promise<string> {
  const [connector] = await db
    .select()
    .from(integrationConnectorsTable)
    .where(
      and(
        eq(integrationConnectorsTable.id, connectorId),
        eq(integrationConnectorsTable.tenantId, tenantId),
        eq(integrationConnectorsTable.connectorType, "microsoft_365"),
      ),
    );

  if (!connector) throw Object.assign(new Error("Connector not found"), { status: 404 });
  if (!connector.credentials) throw Object.assign(new Error("No credentials stored"), { status: 400 });

  const creds = decryptCredentials(connector.credentials) as M365Credentials;
  return getAccessToken(creds);
}

function tenantId(req: Parameters<Parameters<typeof microsoft365Router.get>[1]>[0]): string {
  const id = req.headers["x-tenant-id"] as string;
  if (!id) throw Object.assign(new Error("Missing x-tenant-id"), { status: 400 });
  return id;
}

// ─── Organisation ─────────────────────────────────────────────────────────────

microsoft365Router.get("/:connectorId/organization", async (req, res) => {
  try {
    const token = await resolveToken(tenantId(req), req.params.connectorId!);
    const org = await getOrganization(token);
    return res.json(org);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Internal error" });
  }
});

// ─── Users ────────────────────────────────────────────────────────────────────

microsoft365Router.get("/:connectorId/users", async (req, res) => {
  try {
    const token = await resolveToken(tenantId(req), req.params.connectorId!);
    const users = await listUsers(token);
    return res.json(users);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Internal error" });
  }
});

// ─── Groups ───────────────────────────────────────────────────────────────────

microsoft365Router.get("/:connectorId/groups", async (req, res) => {
  try {
    const token = await resolveToken(tenantId(req), req.params.connectorId!);
    const groups = await listGroups(token);
    return res.json(groups);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Internal error" });
  }
});

microsoft365Router.get("/:connectorId/groups/:groupId/members", async (req, res) => {
  try {
    const token = await resolveToken(tenantId(req), req.params.connectorId!);
    const members = await listGroupMembers(token, req.params.groupId!);
    return res.json(members);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Internal error" });
  }
});

// ─── Teams ────────────────────────────────────────────────────────────────────

microsoft365Router.get("/:connectorId/teams", async (req, res) => {
  try {
    const token = await resolveToken(tenantId(req), req.params.connectorId!);
    const teams = await listTeams(token);
    return res.json(teams);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Internal error" });
  }
});

microsoft365Router.get("/:connectorId/teams/:teamId/channels", async (req, res) => {
  try {
    const token = await resolveToken(tenantId(req), req.params.connectorId!);
    const channels = await listTeamChannels(token, req.params.teamId!);
    return res.json(channels);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Internal error" });
  }
});

// ─── Outlook ──────────────────────────────────────────────────────────────────

microsoft365Router.get("/:connectorId/users/:userId/messages", async (req, res) => {
  try {
    const token = await resolveToken(tenantId(req), req.params.connectorId!);
    const filter = req.query["filter"] as string | undefined;
    const top = req.query["top"] ? Number(req.query["top"]) : 50;
    const messages = await listUserMessages(token, req.params.userId!, filter, top);
    return res.json(messages);
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Internal error" });
  }
});

microsoft365Router.post("/:connectorId/users/:userId/sendMail", async (req, res) => {
  try {
    const token = await resolveToken(tenantId(req), req.params.connectorId!);
    await sendMail(token, req.params.userId!, req.body);
    return res.status(204).end();
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ error: e.message ?? "Internal error" });
  }
});

// ─── Connection test ──────────────────────────────────────────────────────────

microsoft365Router.post("/:connectorId/test", async (req, res) => {
  try {
    const token = await resolveToken(tenantId(req), req.params.connectorId!);
    const org = await getOrganization(token);
    return res.json({ ok: true, organization: org?.displayName ?? "Connected" });
  } catch (err: unknown) {
    logger.error(err);
    const e = err as { status?: number; message?: string };
    return res.status(e.status ?? 500).json({ ok: false, error: e.message ?? "Connection failed" });
  }
});
