/**
 * Salesforce routes — Accounts, Contacts, Opportunities, Cases, Tasks, Users
 * All routes require x-tenant-id header.
 */
import { Router } from "express";
import { eq, and } from "drizzle-orm";
import pino from "pino";
import { db } from "../db.js";
import { integrationConnectorsTable } from "../schema/index.js";
import { decryptCredentials } from "../crypto.js";
import {
  getSFAccessToken,
  listAccounts,
  listContacts,
  listOpportunities,
  listCases,
  listTasks,
  listSFUsers,
  type SalesforceCredentials,
} from "../connectors/salesforce.js";

export const salesforceRouter = Router();
const logger = pino({ base: { service: "integration-service/salesforce" } });

// ─── Helper ───────────────────────────────────────────────────────────────────

async function resolveAuth(
  tenantId: string,
  connectorId: string,
): Promise<{ token: string; instanceUrl: string }> {
  const [connector] = await db
    .select()
    .from(integrationConnectorsTable)
    .where(
      and(
        eq(integrationConnectorsTable.id, connectorId),
        eq(integrationConnectorsTable.tenantId, tenantId),
        eq(integrationConnectorsTable.connectorType, "salesforce"),
      ),
    );

  if (!connector) throw Object.assign(new Error("Connector not found"), { status: 404 });
  if (!connector.credentials) throw Object.assign(new Error("No credentials stored"), { status: 400 });

  const creds = decryptCredentials(connector.credentials) as SalesforceCredentials;
  return getSFAccessToken(creds);
}

function tid(req: Parameters<Parameters<typeof salesforceRouter.get>[1]>[0]): string {
  const id = req.headers["x-tenant-id"] as string;
  if (!id) throw Object.assign(new Error("Missing x-tenant-id"), { status: 400 });
  return id;
}

function handle(fn: () => Promise<unknown>, res: Parameters<Parameters<typeof salesforceRouter.get>[1]>[1]) {
  return fn()
    .then(data => res.json(data))
    .catch((err: unknown) => {
      logger.error(err);
      const e = err as { status?: number; message?: string };
      res.status(e.status ?? 500).json({ error: e.message ?? "Internal error" });
    });
}

// ─── Routes ───────────────────────────────────────────────────────────────────

salesforceRouter.get("/:connectorId/accounts", (req, res) =>
  handle(async () => {
    const { token, instanceUrl } = await resolveAuth(tid(req), req.params.connectorId!);
    return listAccounts(instanceUrl, token);
  }, res),
);

salesforceRouter.get("/:connectorId/contacts", (req, res) =>
  handle(async () => {
    const { token, instanceUrl } = await resolveAuth(tid(req), req.params.connectorId!);
    return listContacts(instanceUrl, token);
  }, res),
);

salesforceRouter.get("/:connectorId/opportunities", (req, res) =>
  handle(async () => {
    const { token, instanceUrl } = await resolveAuth(tid(req), req.params.connectorId!);
    return listOpportunities(instanceUrl, token);
  }, res),
);

salesforceRouter.get("/:connectorId/cases", (req, res) =>
  handle(async () => {
    const { token, instanceUrl } = await resolveAuth(tid(req), req.params.connectorId!);
    return listCases(instanceUrl, token);
  }, res),
);

salesforceRouter.get("/:connectorId/tasks", (req, res) =>
  handle(async () => {
    const { token, instanceUrl } = await resolveAuth(tid(req), req.params.connectorId!);
    return listTasks(instanceUrl, token);
  }, res),
);

salesforceRouter.get("/:connectorId/users", (req, res) =>
  handle(async () => {
    const { token, instanceUrl } = await resolveAuth(tid(req), req.params.connectorId!);
    return listSFUsers(instanceUrl, token);
  }, res),
);

// ─── Connection test ──────────────────────────────────────────────────────────

salesforceRouter.post("/:connectorId/test", (req, res) =>
  handle(async () => {
    const { token, instanceUrl } = await resolveAuth(tid(req), req.params.connectorId!);
    // Fetch org info as a connectivity check
    const sfRes = await fetch(`${instanceUrl}/services/data/v59.0/`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!sfRes.ok) throw new Error(`Salesforce responded with ${sfRes.status}`);
    return { ok: true, instanceUrl };
  }, res),
);
