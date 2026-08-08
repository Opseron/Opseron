import { Router, Request, Response } from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { Queue } from 'bullmq';
import { parseFile, dryRun, suggestFieldMapping, mapFields, scheduleExport, cancelScheduledExport } from '@Opseron/shared/import/index.js';
import type { FieldMapping, ImportJobPayload } from '@Opseron/shared/import/types.js';
import { requirePermission } from '@Opseron/shared/middleware/requirePermission.js';
import { redis } from '../../redis.js';
import { logger } from '../../logger.js';
import { db } from '../../db.js';
import { platformImportJobsTable, configCustomObjectInstancesTable } from '../../schema/index.js';
import {
  upsertJobRecord,
  persistCustomObjectBatch,
  dispatchStandardEntityBatch,
  isCustomObjectTarget,
  getCustomObjectSchema,
  ENTITY_FIELDS,
} from '../../workers/importPersistence.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

const router = Router();
const tid = (req: Request) => req.headers['x-tenant-id'] as string;
const uid = (req: Request) => req.headers['x-user-id'] as string;

const importAdminGuard = requirePermission('config', 'admin');
const importReadGuard = requirePermission('config', 'read');

const IMPORT_QUEUE_NAME = 'import-jobs';
let importQueue: Queue | null = null;

function getImportQueue(): Queue {
  if (!importQueue) {
    importQueue = new Queue(IMPORT_QUEUE_NAME, {
      connection: redis,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'custom' },
        removeOnComplete: { count: 50, age: 86400 },
        removeOnFail: { count: 100, age: 604800 },
      },
    });
  }
  return importQueue;
}

const STANDARD_ENTITY_TYPES = Object.keys(ENTITY_FIELDS);

async function isValidEntityType(tenantId: string, type: string): Promise<boolean> {
  if (STANDARD_ENTITY_TYPES.includes(type)) return true;
  const schema = await getCustomObjectSchema(tenantId, type);
  return schema !== null;
}

function detectFormat(filename: string): 'csv' | 'xlsx' {
  const ext = filename.toLowerCase().split('.').pop();
  if (ext === 'xlsx' || ext === 'xls') return 'xlsx';
  return 'csv';
}

function parseFieldMappings(raw: unknown): FieldMapping[] | null {
  if (!raw) return [];
  try {
    return (typeof raw === 'string' ? JSON.parse(raw) : raw) as FieldMapping[];
  } catch {
    return null;
  }
}

async function resolveTargetFields(tenantId: string, entityType: string): Promise<Array<{ name: string; aliases: string[] }>> {
  if (isCustomObjectTarget(entityType)) {
    const schema = await getCustomObjectSchema(tenantId, entityType);
    const fields = ((schema?.fieldsSchema as { fields?: Array<{ fieldName: string; label?: string }> })?.fields ?? []) as Array<{ fieldName: string; label?: string }>;
    return fields.map(f => ({ name: f.fieldName, aliases: [f.label ?? f.fieldName] }));
  }
  return ENTITY_FIELDS[entityType] ?? [];
}

// ── POST /:entityType/upload — parse + preview + auto-suggest mapping ─────────

router.post('/:entityType/upload', importAdminGuard, upload.single('file'), async (req: Request, res: Response) => {
  try {
    const entityType = req.params['entityType'] as string;
    const tenantId = tid(req);
    if (!tenantId || !(await isValidEntityType(tenantId, entityType))) {
      res.status(400).json({ error: `Unknown entity type: ${entityType}` });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded' });
      return;
    }

    const format = detectFormat(req.file.originalname);
    const rows = await parseFile(req.file.buffer, format);

    if (rows.length === 0) {
      res.status(400).json({ error: 'File is empty or has no data rows' });
      return;
    }

    const headers = Object.keys(rows[0]!);
    const preview = rows.slice(0, 20);
    const targetFields = await resolveTargetFields(tenantId, entityType);
    const suggestedMappings = suggestFieldMapping(headers, targetFields);

    res.json({
      fileName: req.file.originalname,
      fileFormat: format,
      entityType,
      totalRows: rows.length,
      headers,
      preview,
      targetFields,
      suggestedMappings,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error({ err }, 'Import upload failed');
    res.status(500).json({ error: 'File parsing failed', details: message });
  }
});

// ── POST /:entityType/suggest-mappings — explicit header→field suggestions ────

router.post('/:entityType/suggest-mappings', importAdminGuard, async (req: Request, res: Response) => {
  try {
    const entityType = req.params['entityType'] as string;
    const tenantId = tid(req);
    if (!tenantId || !(await isValidEntityType(tenantId, entityType))) {
      res.status(400).json({ error: `Unknown entity type: ${entityType}` });
      return;
    }
    const { headers } = req.body as { headers?: string[] };

    if (!headers || !Array.isArray(headers) || headers.length === 0) {
      res.status(400).json({ error: 'headers array is required' });
      return;
    }

    const targetFields = await resolveTargetFields(tenantId, entityType);
    const suggestions = suggestFieldMapping(headers, targetFields);
    res.json({ mappings: suggestions });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Mapping suggestion failed', details: message });
  }
});

// ── POST /:entityType/dry-run — schema validation + duplicate detection ───────

router.post('/:entityType/dry-run', importAdminGuard, upload.single('file'), async (req: Request, res: Response) => {
  try {
    const entityType = req.params['entityType'] as string;
    const tenantId = tid(req);
    if (!tenantId || !(await isValidEntityType(tenantId, entityType))) {
      res.status(400).json({ error: `Unknown entity type: ${entityType}` });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded' });
      return;
    }

    const fieldMappings = parseFieldMappings(req.body['fieldMappings']);
    if (fieldMappings === null) {
      res.status(400).json({ error: 'Invalid fieldMappings JSON' });
      return;
    }

    const format = detectFormat(req.file.originalname);
    const rows = await parseFile(req.file.buffer, format);
    const options = { entityType, tenantId, userId: uid(req), fieldMappings };

    // Schema-based row validation for custom objects
    const validationErrors: Array<{ row: number; field: string; message: string; value?: unknown }> = [];
    if (isCustomObjectTarget(entityType)) {
      const schema = await getCustomObjectSchema(tenantId, entityType);
      const fields = ((schema?.fieldsSchema as { fields?: Array<{ fieldName: string; dataType?: string; isRequired?: boolean; isDeleted?: boolean }> })?.fields ?? []) as Array<{ fieldName: string; dataType?: string; isRequired?: boolean; isDeleted?: boolean }>;
      const fieldMap = new Map(fieldMappings.map(m => [m.sourceField, m.targetField]));
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i]!;
        const record: Record<string, unknown> = {};
        for (const [src, target] of fieldMap) {
          if (row[src] !== undefined && row[src] !== null) record[target] = row[src];
        }
        for (const field of fields) {
          if (field.isDeleted) continue;
          const val = record[field.fieldName];
          if (field.isRequired && (val === undefined || val === null || val === '')) {
            validationErrors.push({ row: i + 1, field: field.fieldName, message: `Field '${field.fieldName}' is required` });
          }
        }
      }
    }

    // Duplicate detection against existing custom-object instances
    let duplicateCount = 0;
    const duplicates: Array<{ row: number; matchedField: string; matchedValue: string; existingId: string }> = [];
    if (isCustomObjectTarget(entityType) && fieldMappings.length > 0) {
      const fieldMap = new Map(fieldMappings.map(m => [m.sourceField, m.targetField]));
      for (let i = 0; i < rows.length; i++) {
        for (const fm of fieldMappings) {
          const target = fieldMap.get(fm.sourceField);
          if (!target) continue;
          const value = rows[i]![fm.sourceField];
          if (value === undefined || value === null || value === '') continue;
          const [existing] = await db
            .select({ id: configCustomObjectInstancesTable.id })
            .from(configCustomObjectInstancesTable)
            .where(
              and(
                eq(configCustomObjectInstancesTable.tenantId, tenantId),
                eq(configCustomObjectInstancesTable.objectName, entityType),
                sql`${configCustomObjectInstancesTable.data}->>${target} = ${String(value)}`,
              ),
            )
            .limit(1);
          if (existing) {
            duplicateCount++;
            duplicates.push({ row: i + 1, matchedField: target, matchedValue: String(value), existingId: existing.id });
          }
        }
      }
    }

    const result = dryRun(rows, options);

    res.json({
      entityType,
      totalRows: rows.length,
      validCount: Math.max(result.validCount - validationErrors.length, 0),
      errorCount: result.errorCount + validationErrors.length,
      duplicateCount,
      validationErrors,
      preview: result.preview,
      errors: result.errors,
      duplicates,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error({ err }, 'Dry run failed');
    res.status(500).json({ error: 'Dry run failed', details: message });
  }
});

// ── POST /:entityType/execute — persist (sync or background) ──────────────────

router.post('/:entityType/execute', importAdminGuard, upload.single('file'), async (req: Request, res: Response) => {
  let payload: ImportJobPayload | undefined;
  try {
    const entityType = req.params['entityType'] as string;
    const tenantId = tid(req);
    if (!tenantId || !(await isValidEntityType(tenantId, entityType))) {
      res.status(400).json({ error: `Unknown entity type: ${entityType}` });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded' });
      return;
    }

    const background = req.query['background'] === 'true';
    const fieldMappings = parseFieldMappings(req.body['fieldMappings']);
    if (fieldMappings === null) {
      res.status(400).json({ error: 'Invalid fieldMappings JSON' });
      return;
    }

    const format = detectFormat(req.file.originalname);
    const importJobId = randomUUID();
    payload = {
      importJobId,
      tenantId,
      userId: uid(req),
      entityType,
      fileName: req.file.originalname,
      fileFormat: format,
      fieldMappings,
      batchSize: Number(req.body['batchSize'] ?? 500),
      maxErrors: Number(req.body['maxErrors'] ?? 100),
    };

    if (background) {
      const queue = getImportQueue();
      await queue.add(`${entityType}-import`, {
        ...payload,
        fileBuffer: req.file.buffer.toString('base64'),
      });

      res.status(202).json({
        importJobId,
        status: 'queued',
        message: 'Import queued for background processing',
      });
      return;
    }

    // Sync path — actually persist
    const rows = await parseFile(req.file.buffer, format);
    // Apply the same field mapping transformation as the background path
    // (importWorker.ts → executeImport → mapFields).
    const mappedRows = mapFields(rows, payload.fieldMappings);
    let imported = 0;
    let skipped = 0;
    const errors: Array<{ row: number; field: string; message: string }> = [];
    const batchSize = payload.batchSize;
    const batchCount = Math.ceil(mappedRows.length / batchSize);
    const maxErrors = payload.maxErrors || 100;
    let failures = 0;
    let aborted = false;
    let abortMessage = '';

    for (let b = 0; b < batchCount; b++) {
      const batch = mappedRows.slice(b * batchSize, (b + 1) * batchSize);
      try {
        if (isCustomObjectTarget(entityType)) {
          const { inserted, errors: batchErrors } = await persistCustomObjectBatch(tenantId, entityType, payload.userId, batch);
          imported += inserted;
          const failedInBatch = batch.length - inserted;
          skipped += failedInBatch;
          errors.push(...batchErrors);
          failures += failedInBatch;
        } else {
          const dispatched = await dispatchStandardEntityBatch(entityType, tenantId, payload.userId, batch);
          imported += dispatched.imported;
          skipped += dispatched.skipped;
          errors.push(...dispatched.errors);
          failures += dispatched.skipped;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        errors.push({ row: b * batchSize + 1, field: '_batch', message: `Batch ${b + 1} failed: ${message}` });
        skipped += batch.length;
        failures += batch.length;
      }

      if (failures > maxErrors) {
        aborted = true;
        abortMessage = `Import aborted: ${failures} failed rows exceed maxErrors (${maxErrors}) after ${Math.min((b + 1) * batchSize, mappedRows.length)} rows processed`;
        break;
      }
    }

    if (aborted) {
      await upsertJobRecord(payload, {
        status: 'failed',
        progress: 100,
        totalRows: mappedRows.length,
        errorCount: 1,
        errors: [{ row: 0, field: '_error', message: abortMessage }],
        startedAt: new Date(),
        completedAt: new Date(),
      });
      logger.warn({ importJobId: payload.importJobId, failures, maxErrors }, abortMessage);
      res.status(500).json({ error: 'Import failed', details: abortMessage });
      return;
    }

    await upsertJobRecord(payload, {
      status: 'completed',
      progress: 100,
      totalRows: mappedRows.length,
      imported,
      skipped,
      errorCount: errors.length,
      errors,
      startedAt: new Date(),
      completedAt: new Date(),
    });

    res.json({
      importJobId,
      status: 'completed',
      totalRows: mappedRows.length,
      imported,
      skipped,
      errorCount: errors.length,
      errors: errors.slice(0, 50),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error({ err }, 'Import execution failed');

    // Persist a failed job record so GET /jobs/:id returns the failure instead of 404
    if (payload) {
      await upsertJobRecord(payload, {
        status: 'failed',
        progress: 100,
        errorCount: 1,
        errors: [{ row: 0, field: '_batch', message: `Import failed: ${message}` }],
        startedAt: new Date(),
        completedAt: new Date(),
      });
    }

    res.status(500).json({ error: 'Import failed', details: message });
  }
});

// ── POST /:entityType/schedule — persist scheduled import ─────────────────────

router.post('/:entityType/schedule', importAdminGuard, async (req: Request, res: Response) => {
  try {
    const entityType = req.params['entityType'] as string;
    const tenantId = tid(req);
    if (!tenantId || !(await isValidEntityType(tenantId, entityType))) {
      res.status(400).json({ error: `Unknown entity type: ${entityType}` });
      return;
    }

    const { cron, fieldMappings } = req.body as { cron?: string; fieldMappings?: FieldMapping[] };

    if (!cron) {
      res.status(400).json({ error: 'cron expression is required' });
      return;
    }

    const importJobId = randomUUID();
    const payload = {
      importJobId,
      tenantId,
      userId: uid(req),
      entityType,
      fileName: `scheduled-${entityType}.csv`,
      fileFormat: 'csv' as const,
      fieldMappings: fieldMappings ?? [],
      batchSize: 500,
      maxErrors: 100,
    };

    await upsertJobRecord(payload, {
      status: 'scheduled',
      scheduledCron: cron,
      errors: [],
    });

    // Wire the cron into BullMQ via the shared ImportScheduler. When
    // IMPORT_SCHEDULER_ENABLED is off, the row is still stored (audit trail) but
    // no cron is registered — respond honestly so the caller knows it's a no-op.
    if (process.env['IMPORT_SCHEDULER_ENABLED'] !== 'true') {
      res.status(501).json({
        error: 'NOT_IMPLEMENTED',
        message: 'Scheduled imports are stored but not executed: set IMPORT_SCHEDULER_ENABLED=true on platform-svc to activate cron scheduling.',
      });
      return;
    }

    let schedulerActive = false;
    try {
      await scheduleExport({
        id: importJobId,
        tenantId,
        userId: uid(req),
        entityType,
        format: 'csv',
        cron,
        fieldMappings: fieldMappings ?? [],
      });
      schedulerActive = true;
    } catch (err) {
      logger.warn({ err, importJobId }, 'Failed to register scheduled import cron job');
    }

    res.status(201).json({
      id: importJobId,
      entityType,
      cron,
      fieldMappings: fieldMappings ?? [],
      isActive: true,
      schedulerActive,
      message: schedulerActive ? 'Scheduled import registered' : 'Scheduled import stored but cron registration failed',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Schedule failed', details: message });
  }
});

// ── DELETE /scheduled/:id — cancel a scheduled import ────────────────────────

router.delete('/scheduled/:id', importAdminGuard, async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const exportId = req.params['id'] as string;
    const entityType = req.query['entityType'] as string | undefined;

    if (!entityType) {
      res.status(400).json({ error: 'entityType query parameter is required' });
      return;
    }

    const [row] = await db
      .select()
      .from(platformImportJobsTable)
      .where(and(eq(platformImportJobsTable.id, exportId), eq(platformImportJobsTable.tenantId, tenantId)))
      .limit(1);

    if (!row || row.status !== 'scheduled') {
      res.status(404).json({ error: 'Scheduled import not found' });
      return;
    }

    if (process.env['IMPORT_SCHEDULER_ENABLED'] === 'true') {
      await cancelScheduledExport(exportId, entityType);
    }

    await db
      .update(platformImportJobsTable)
      .set({ status: 'cancelled' })
      .where(eq(platformImportJobsTable.id, exportId));

    res.status(204).send();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error({ err }, 'Failed to cancel scheduled import');
    res.status(500).json({ error: 'Failed to cancel scheduled import', details: message });
  }
});

// ── GET /:entityType/template — CSV header row for the target entity ─────────

router.get('/:entityType/template', importReadGuard, async (req: Request, res: Response) => {
  try {
    const entityType = req.params['entityType'] as string;
    const tenantId = tid(req);
    if (!tenantId || !(await isValidEntityType(tenantId, entityType))) {
      res.status(400).json({ error: `Unknown entity type: ${entityType}` });
      return;
    }

    const targetFields = await resolveTargetFields(tenantId, entityType);
    const header = targetFields.map(f => f.name).join(',');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${entityType}-template.csv"`);
    res.send(`${header}\n`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error({ err }, 'Template generation failed');
    res.status(500).json({ error: 'Template generation failed', details: message });
  }
});

// ── GET /jobs — DB-backed job list ────────────────────────────────────────────

router.get('/jobs', importReadGuard, async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const rows = await db
      .select()
      .from(platformImportJobsTable)
      .where(eq(platformImportJobsTable.tenantId, tenantId))
      .orderBy(desc(platformImportJobsTable.createdAt))
      .limit(100);

    res.json({ jobs: rows });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to list jobs', details: message });
  }
});

// ── GET /jobs/:id — job detail from DB ────────────────────────────────────────

router.get('/jobs/:id', importReadGuard, async (req: Request, res: Response) => {
  try {
    const tenantId = tid(req);
    const [row] = await db
      .select()
      .from(platformImportJobsTable)
      .where(and(eq(platformImportJobsTable.id, req.params['id'] as string), eq(platformImportJobsTable.tenantId, tenantId)))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }

    res.json(row);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    res.status(500).json({ error: 'Failed to get job', details: message });
  }
});

export default router;
