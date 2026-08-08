import { initTracing } from '@Opseron/shared/tracing.js';
initTracing('platform-svc');

import { createServiceApp, startService } from '@Opseron/shared/createService.js';
import { requestMetricsMiddleware } from '@Opseron/shared/observability.js';
import { initScheduler } from '@Opseron/shared/import/index.js';
import type { FieldMapping, ScheduledExport } from '@Opseron/shared/import/types.js';
import { Queue } from 'bullmq';
import { and, eq, isNotNull } from 'drizzle-orm';

import knowledgeRoutes from './routes/knowledge/index.js';
import fileRoutes from './routes/files/index.js';
import reportsRoutes from './routes/reports/index.js';
import dashboardsRouter from './routes/reports/dashboards.js';
import kpiEngineRouter from './routes/reports/kpiEngine.js';
import warehouseRouter from './routes/reports/warehouse.js';
import analyticsRouter from './routes/reports/analytics.js';
import aiInsightsRouter from './routes/reports/aiInsights.js';
import execRouter from './routes/reports/exec.js';
import reportExtensionsRouter from './routes/reports/reportExtensions.js';
import biSecurityRouter from './routes/reports/biSecurity.js';
import kpiStreamRouter from './routes/reports/kpiStream.js';
import { warehouseInternalRouter } from './routes/reports/warehouse.js';
import developerRoutes from './routes/developer/index.js';
import integrationRoutes from './routes/integrations/index.js';
import complianceRoutes from './routes/compliance/index.js';
import configRoutes from './routes/config/index.js';
import copilotRoutes from './routes/copilot/index.js';
import jobRoutes from './routes/jobs/index.js';
import tenantRoutes from './routes/tenants/index.js';
import { lifecycleRouter } from './routes/lifecycle/index.js';
import { relationshipRouter } from './routes/relationships.js';
import { dynamicObjectsRouter } from './routes/dynamic-objects/index.js';
import importRoutes from './routes/import/index.js';
import { redis } from './redis.js';
import { logger } from './logger.js';
import { db } from './db.js';
import { platformImportJobsTable } from './schema/index.js';
import { startFieldUpdateConsumer } from './consumers/fieldUpdateConsumer.js';
import { seedRelationshipDefinitionsForAllTenants } from './engine/relationshipDefinitionSeed.js';

const app = createServiceApp('platform-svc');
app.use(requestMetricsMiddleware('platform-svc'));

app.use('/api/knowledge', knowledgeRoutes);
app.use('/api/files', fileRoutes);
// BI routers define full /reports/* paths — mount at /api root so they resolve
// to /api/reports/* (previously double-mounted under /api/reports → /api/reports/reports/* → 404).
app.use('/api', dashboardsRouter);
app.use('/api', kpiEngineRouter);
app.use('/api', warehouseRouter);
app.use('/api', analyticsRouter);
app.use('/api', aiInsightsRouter);
app.use('/api', execRouter);
app.use('/api', reportExtensionsRouter);
app.use('/api', biSecurityRouter);
app.use('/api', kpiStreamRouter);
app.use('/api/reports', reportsRoutes);
app.use('/api/reports/internal', warehouseInternalRouter);
app.use('/api/developer', developerRoutes);
app.use('/api/integrations', integrationRoutes);
app.use('/api/compliance', complianceRoutes);
app.use('/api/config', configRoutes);
app.use('/api/copilot', copilotRoutes);
app.use('/api/jobs', jobRoutes);
app.use('/api/tenants', tenantRoutes);
app.use('/api/relationships', relationshipRouter);
app.use('/api/dynamic-objects', dynamicObjectsRouter);
app.use('/api/import', importRoutes);
app.use('/api/lifecycle', lifecycleRouter);

// Start job scheduler for BullMQ workers
import { startScheduler } from './scheduler.js';
startScheduler().catch(err => console.error('Failed to start job scheduler:', err));

// ── Scheduled import wiring (guarded) ─────────────────────────────────────────
// Scheduled imports register as BullMQ repeatable jobs on the import-jobs queue
// (the queue consumed by the import worker started in scheduler.ts). Existing
// scheduled rows are re-registered on restart so cron schedules survive.
const SCHEDULED_IMPORT_QUEUE = 'import-jobs';
let scheduledImportQueue: Queue | null = null;

function getScheduledImportQueue(): Queue {
  if (!scheduledImportQueue) {
    scheduledImportQueue = new Queue(SCHEDULED_IMPORT_QUEUE, { connection: redis });
  }
  return scheduledImportQueue;
}

function scheduledImportPayload(data: Record<string, unknown>): Record<string, unknown> {
  const entityType = String(data.entityType ?? 'import');
  return {
    importJobId: String(data.exportId ?? ''),
    tenantId: String(data.tenantId ?? ''),
    userId: String(data.userId ?? ''),
    entityType,
    fileName: `scheduled-${entityType}.csv`,
    fileFormat: data.format === 'xlsx' ? 'xlsx' : 'csv',
    fieldMappings: (data.fieldMappings ?? []) as FieldMapping[],
    batchSize: Number(data.batchSize ?? 500),
    maxErrors: Number(data.maxErrors ?? 100),
  };
}

async function registerScheduledImportJob(name: string, cron: string, data: Record<string, unknown>): Promise<void> {
  const payload = scheduledImportPayload(data);
  await getScheduledImportQueue().upsertJobScheduler(
    `${name}-scheduler`,
    { pattern: cron, tz: 'UTC' },
    { name: `${payload.entityType}-import`, data: payload },
  );
}

async function removeScheduledImportJob(name: string): Promise<void> {
  await getScheduledImportQueue().removeJobScheduler(`${name}-scheduler`);
}

async function listScheduledImports(tenantId: string): Promise<ScheduledExport[]> {
  const rows = await db
    .select()
    .from(platformImportJobsTable)
    .where(and(eq(platformImportJobsTable.tenantId, tenantId), eq(platformImportJobsTable.status, 'scheduled')));
  return rows.map(row => ({
    id: row.id,
    tenantId: row.tenantId,
    userId: row.userId ?? '',
    entityType: row.entityType,
    format: (row.fileFormat ?? 'csv') as 'csv' | 'xlsx',
    cron: row.scheduledCron ?? '',
    filters: {},
    fieldMappings: (row.fieldMappings as FieldMapping[]) ?? [],
    recipients: [],
    nextRunAt: null,
    lastRunAt: null,
    isActive: true,
    createdAt: row.createdAt.toISOString(),
  }));
}

async function startImportScheduler(): Promise<void> {
  initScheduler({
    registerCronJob: registerScheduledImportJob,
    removeCronJob: removeScheduledImportJob,
    listJobs: listScheduledImports,
  });

  const scheduled = await db
    .select()
    .from(platformImportJobsTable)
    .where(and(eq(platformImportJobsTable.status, 'scheduled'), isNotNull(platformImportJobsTable.scheduledCron)));

  for (const row of scheduled) {
    try {
      await registerScheduledImportJob(`export-${row.entityType}-${row.id}`, row.scheduledCron!, {
        exportId: row.id,
        tenantId: row.tenantId,
        userId: row.userId ?? '',
        entityType: row.entityType,
        format: row.fileFormat ?? 'csv',
        fieldMappings: (row.fieldMappings ?? []) as FieldMapping[],
      });
    } catch (err) {
      logger.warn({ err, importJobId: row.id }, 'Failed to re-register scheduled import on startup');
    }
  }
  logger.info({ count: scheduled.length }, 'Import scheduler initialized');
}

if (process.env['IMPORT_SCHEDULER_ENABLED'] === 'true') {
  startImportScheduler().catch(err => console.error('Failed to start import scheduler:', err));
}

// Start Kafka consumer for formula recalculation (non-blocking, guarded)
if (process.env['KAFKA_BROKERS']) {
  startFieldUpdateConsumer();
}

// Seed default relationship definitions for all provisioned tenants (idempotent).
seedRelationshipDefinitionsForAllTenants()
  .then(({ tenants: tenantCount, seeded }) => {
    logger.info({ tenantCount, seeded }, 'Relationship definitions seeded');
  })
  .catch(err => logger.warn({ err }, 'Failed to seed relationship definitions'));

startService(app, 'platform-svc', 3009);
