import { Worker, Job } from 'bullmq';
import type { Redis } from 'ioredis';
import type { ImportJobPayload, ImportJobRecord } from './types.js';

export interface WorkerDependencies {
  redis: Redis;
  queueName: string;
  concurrency?: number;
  onProgress?: (jobId: string, progress: number) => Promise<void>;
  onComplete?: (jobId: string, result: ImportJobRecord) => Promise<void>;
  onFailed?: (jobId: string, error: Error) => Promise<void>;
  executeImportFn: (payload: ImportJobPayload, job: Job) => Promise<ImportJobRecord>;
}

export function createImportWorker(deps: WorkerDependencies): Worker {
  const worker = new Worker(
    deps.queueName,
    async (job: Job<ImportJobPayload>) => {
      const result = await deps.executeImportFn(job.data, job);

      if (deps.onComplete) {
        await deps.onComplete(job.id ?? '', result).catch(() => {});
      }

      return result;
    },
    {
      connection: deps.redis,
      concurrency: deps.concurrency ?? 2,
      settings: {
        backoffStrategy: (attemptsMade: number) => {
          const delays = [60_000, 300_000, 900_000];
          return delays[Math.min(attemptsMade, delays.length - 1)] ?? 900_000;
        },
      },
    },
  );

  worker.on('failed', async (job: Job<ImportJobPayload> | undefined, error: Error) => {
    if (!job) return;
    if (deps.onFailed) {
      await deps.onFailed(job.id ?? '', error).catch(() => {});
    }
  });

  return worker;
}

export async function recordImportExecution(
  recordDb: {
    insert: (record: ImportJobRecord) => Promise<ImportJobRecord>;
    update: (id: string, updates: Partial<ImportJobRecord>) => Promise<void>;
  },
  job: Job<ImportJobPayload>,
  result: ImportJobRecord | null,
  error?: Error,
): Promise<void> {
  const payload = job.data;

  if (result) {
    await recordDb.update(payload.importJobId, {
      status: 'completed',
      progress: 100,
      totalRows: result.totalRows,
      imported: result.imported,
      skipped: result.skipped,
      errorCount: result.errors.length,
      errors: result.errors,
      completedAt: new Date().toISOString(),
    });
  } else if (error) {
    await recordDb.update(payload.importJobId, {
      status: 'failed',
      completedAt: new Date().toISOString(),
      errors: [{ row: 0, field: '_error', message: error.message }],
    });
  }
}
