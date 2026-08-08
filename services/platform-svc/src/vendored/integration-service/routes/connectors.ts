import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import pino from "pino";
import { db } from "../db.js";
import {
  integrationConnectorsTable,
  integrationPipelineRunsTable,
  integrationPipelineErrorsTable,
} from "../schema/index.js";
import { encryptCredentials, decryptCredentials } from "../crypto.js";

export const connectorsRouter = Router();

const logger = pino({ base: { service: "integration-service" } });

const createConnectorSchema = z.object({
  connectorType: z.enum(["slack", "stripe", "xero", "custom_rest", "microsoft_365", "outlook", "teams", "salesforce", "discord", "telegram", "whatsapp", "gmail"]),
  name: z.string().min(1),
  credentials: z.record(z.unknown()).optional(),
  config: z.record(z.unknown()).optional(),
  isActive: z.boolean().optional(),
});

// ─── GET /connectors ─────────────────────────────────────────────────────────

connectorsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  try {
    const rows = await db
      .select({
        id: integrationConnectorsTable.id,
        tenantId: integrationConnectorsTable.tenantId,
        connectorType: integrationConnectorsTable.connectorType,
        name: integrationConnectorsTable.name,
        config: integrationConnectorsTable.config,
        isActive: integrationConnectorsTable.isActive,
        lastSyncedAt: integrationConnectorsTable.lastSyncedAt,
        createdAt: integrationConnectorsTable.createdAt,
        updatedAt: integrationConnectorsTable.updatedAt,
        // credentials intentionally omitted — never returned raw
      })
      .from(integrationConnectorsTable)
      .where(eq(integrationConnectorsTable.tenantId, tenantId));

    return res.json(rows);
  } catch (err) {
    logger.error({ err, tenantId }, "Failed to fetch connectors");
    return res.status(500).json({ error: "Internal server error" });
  }
});

// ─── POST /connectors ────────────────────────────────────────────────────────

connectorsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = createConnectorSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { credentials, config, ...rest } = parsed.data;

  let encryptedCredentials: string | undefined;
  if (credentials && Object.keys(credentials).length > 0) {
    encryptedCredentials = encryptCredentials(credentials);
  }

  const [connector] = await db
    .insert(integrationConnectorsTable)
    .values({ ...rest, tenantId, config: config ?? {}, credentials: encryptedCredentials })
    .returning({
      id: integrationConnectorsTable.id,
      connectorType: integrationConnectorsTable.connectorType,
      name: integrationConnectorsTable.name,
      config: integrationConnectorsTable.config,
      isActive: integrationConnectorsTable.isActive,
      createdAt: integrationConnectorsTable.createdAt,
    });

  return res.status(201).json(connector);
});

// ─── POST /connectors/:id/sync ───────────────────────────────────────────────

connectorsRouter.post("/:id/sync", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [connector] = await db
    .select()
    .from(integrationConnectorsTable)
    .where(and(
      eq(integrationConnectorsTable.id, req.params.id!),
      eq(integrationConnectorsTable.tenantId, tenantId),
    ));

  if (!connector) return res.status(404).json({ error: "NOT_FOUND" });

  let credentials: unknown = null;
  if (connector.credentials) {
    try {
      credentials = decryptCredentials(connector.credentials);
    } catch (err) {
      logger.error({ err, connectorId: connector.id }, "Failed to decrypt credentials");
      return res.status(500).json({ error: "CREDENTIAL_DECRYPT_FAILED" });
    }
  }

  const [run] = await db
    .insert(integrationPipelineRunsTable)
    .values({ tenantId, status: "running", startedAt: new Date() })
    .returning();

  if (!run) return res.status(500).json({ error: "Failed to create pipeline run" });

  const records = await fetchRecordsFromConnector(connector.connectorType, credentials);
  let rowsProcessed = 0;
  let rowsFailed = 0;

  for (const record of records) {
    try {
      await processRecord(record);
      rowsProcessed++;
    } catch (err) {
      rowsFailed++;
      const errorMessage = err instanceof Error ? err.message : String(err);
      await db.insert(integrationPipelineErrorsTable).values({
        tenantId,
        pipelineRunId: run.id,
        recordIdentifier: String(record.id),
        errorMessage,
        errorDetail: err instanceof Error ? { stack: err.stack } : { raw: String(err) },
      });
    }
  }

  const finalStatus = rowsFailed > 0 && rowsProcessed === 0 ? "failed" : "completed";
  const [finishedRun] = await db
    .update(integrationPipelineRunsTable)
    .set({ status: finalStatus, completedAt: new Date(), rowsProcessed, rowsFailed })
    .where(eq(integrationPipelineRunsTable.id, run.id))
    .returning();

  return res.status(200).json({
    runId: finishedRun!.id,
    status: finishedRun!.status,
    rowsProcessed: finishedRun!.rowsProcessed,
    rowsFailed: finishedRun!.rowsFailed,
    startedAt: finishedRun!.startedAt,
    completedAt: finishedRun!.completedAt,
  });
});

// ─── DELETE /connectors/:id ───────────────────────────────────────────────────

connectorsRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const deleted = await db
    .delete(integrationConnectorsTable)
    .where(and(
      eq(integrationConnectorsTable.id, req.params.id!),
      eq(integrationConnectorsTable.tenantId, tenantId),
    ))
    .returning({ id: integrationConnectorsTable.id });

  if (!deleted.length) return res.status(404).json({ error: "NOT_FOUND" });
  return res.status(204).end();
});

interface ExternalRecord { id: string | number; [key: string]: unknown; }
async function fetchRecordsFromConnector(_t: string, _c: unknown): Promise<ExternalRecord[]> { return []; }
async function processRecord(_r: ExternalRecord): Promise<void> {}
