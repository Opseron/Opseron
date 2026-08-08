import { Job } from 'bullmq';
import { Buffer } from 'node:buffer';
import { parseFile, executeImport } from '@Opseron/shared/import/index.js';
import type { ImportJobPayload, ImportJobRecord, FieldMapping } from '@Opseron/shared/import/types.js';
import { logger } from '../logger.js';
import {
  upsertJobRecord,
  persistCustomObjectBatch,
  dispatchStandardEntityBatch,
  isCustomObjectTarget,
} from './importPersistence.js';

export async function importWorker(job: Job<ImportJobPayload>): Promise<ImportJobRecord> {
  const payload = job.data;

  const result: ImportJobRecord = {
    id: payload.importJobId,
    tenantId: payload.tenantId,
    userId: payload.userId,
    entityType: payload.entityType,
    fileName: payload.fileName,
    fileFormat: payload.fileFormat,
    status: 'processing',
    progress: 0,
    totalRows: 0,
    imported: 0,
    skipped: 0,
    errorCount: 0,
    errors: [],
    startedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };

  logger.info({ importJobId: payload.importJobId, entityType: payload.entityType, fileName: payload.fileName, tenantId: payload.tenantId }, 'Import job started');

  await upsertJobRecord(payload, { status: 'processing', startedAt: new Date(), progress: 0 });

  try {
    let buffer: Buffer;
    if (payload.fileBuffer) {
      buffer = Buffer.from(payload.fileBuffer, 'base64');
    } else {
      throw new Error('No file data provided for import. File buffer or S3 key required.');
    }

    const rows = await parseFile(buffer, payload.fileFormat);
    result.totalRows = rows.length;

    const importResult = await executeImport(
      rows,
      {
        entityType: payload.entityType,
        tenantId: payload.tenantId,
        userId: payload.userId,
        fieldMappings: payload.fieldMappings as FieldMapping[],
        batchSize: payload.batchSize,
        maxErrors: payload.maxErrors,
      },
      async (batch) => {
        if (isCustomObjectTarget(payload.entityType)) {
          const { inserted, errors } = await persistCustomObjectBatch(payload.tenantId, payload.entityType, payload.userId, batch);
          for (const e of errors) result.errors.push(e);
          return inserted;
        }
        const dispatched = await dispatchStandardEntityBatch(payload.entityType, payload.tenantId, payload.userId, batch);
        for (const e of dispatched.errors) result.errors.push(e);
        return dispatched.imported;
      },
      async (percent: number) => {
        await job.updateProgress(percent);
        await upsertJobRecord(payload, {
          status: 'processing',
          progress: percent,
          imported: result.imported,
          skipped: result.skipped,
          errorCount: result.errors.length,
          errors: result.errors,
        });
      },
    );

    result.imported = importResult.imported;
    result.skipped = importResult.skipped;
    result.errorCount = importResult.errors.length;
    result.errors = importResult.errors;
    result.progress = 100;
    result.status = 'completed';
    result.completedAt = new Date().toISOString();

    await upsertJobRecord(payload, {
      status: 'completed',
      progress: 100,
      totalRows: result.totalRows,
      imported: result.imported,
      skipped: result.skipped,
      errorCount: result.errorCount,
      errors: result.errors,
      completedAt: new Date(),
    });

    logger.info({
      importJobId: payload.importJobId,
      imported: importResult.imported,
      skipped: importResult.skipped,
      errors: importResult.errors.length,
      durationMs: importResult.durationMs,
    }, 'Import job completed');

    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    result.status = 'failed';
    result.completedAt = new Date().toISOString();
    result.errorCount = 1;
    result.errors = [{ row: 0, field: '_error', message }];

    await upsertJobRecord(payload, { status: 'failed', errors: result.errors, errorCount: 1, completedAt: new Date() });

    logger.error({ err, importJobId: payload.importJobId }, 'Import job failed');
    throw err;
  }
}
