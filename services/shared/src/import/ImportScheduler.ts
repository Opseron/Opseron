import type { ScheduledExportOptions, ScheduledExport } from './types.js';

export interface SchedulerDependencies {
  registerCronJob: (name: string, cron: string, data: Record<string, unknown>) => Promise<void>;
  removeCronJob: (name: string) => Promise<void>;
  listJobs: (tenantId: string) => Promise<ScheduledExport[]>;
}

let deps: SchedulerDependencies | null = null;

export function initScheduler(dependencies: SchedulerDependencies): void {
  deps = dependencies;
}

function getDeps(): SchedulerDependencies {
  if (!deps) throw new Error('ImportScheduler not initialized. Call initScheduler first.');
  return deps;
}

export async function scheduleExport(options: ScheduledExportOptions): Promise<void> {
  const sd = getDeps();
  const jobName = `export-${options.entityType}-${options.id ?? Date.now()}`;
  await sd.registerCronJob(jobName, options.cron, {
    exportId: options.id,
    tenantId: options.tenantId,
    userId: options.userId,
    entityType: options.entityType,
    format: options.format,
    filters: options.filters ?? {},
    fieldMappings: options.fieldMappings ?? [],
    recipients: options.recipients ?? [],
  });
}

export async function cancelScheduledExport(exportId: string, entityType: string): Promise<void> {
  const sd = getDeps();
  const jobName = `export-${entityType}-${exportId}`;
  await sd.removeCronJob(jobName);
}

export async function getScheduledExports(tenantId: string): Promise<ScheduledExport[]> {
  const sd = getDeps();
  const all = await sd.listJobs(tenantId);
  return all.filter(j => j.entityType !== undefined);
}
