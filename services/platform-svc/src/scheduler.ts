import { Queue, Worker, QueueEvents, Job } from "bullmq";
import { eq } from "drizzle-orm";
import { redis } from "./redis.js";
import { logger } from "./logger.js";
import { serviceCall } from "./serviceCall.js";
import { db, pool } from "./db.js";
import { scheduledJobsTable, jobExecutionsTable } from "./schema/index.js";
import { dynamicJobWorker } from "./workers/dynamicJobWorker.js";
import { depreciationWorker } from "./workers/depreciation.js";
import { contractRenewalWorker } from "./workers/contractRenewal.js";
import { invoiceOverdueWorker } from "./workers/invoiceOverdue.js";
import { leadScoreRecomputeWorker } from "./workers/leadScoreRecompute.js";
import { reportDeliveryWorker } from "./workers/reportDelivery.js";
import { mrpDemandRefreshWorker } from "./workers/mrpDemandRefresh.js";
import { leaveAccrualWorker } from "./workers/leaveAccrual.js";
import { recurringEntriesWorker } from "./workers/recurringEntries.js";
import { activityDueWorker } from "./workers/activityDue.js";
import { accountHealthRecomputeWorker } from "./workers/accountHealthRecompute.js";
import { maintenanceScheduleWorker } from "./workers/maintenanceSchedule.js";
import { approvalEscalationWorker } from "./workers/approvalEscalation.js";
import { aiRecommendationRefreshWorker } from "./workers/aiRecommendationRefresh.js";
import { dailyDigestWorker } from "./workers/dailyDigest.js";
import { cashFlowForecastWorker } from "./workers/cashFlowForecast.js";
import { anomalyDetectionWorker } from "./workers/anomalyDetection.js";
import { churnRiskScoringWorker } from "./workers/churnRiskScoring.js";
import { inventoryOptimizationWorker } from "./workers/inventoryOptimization.js";
import { salesPerformanceAnalysisWorker } from "./workers/salesPerformanceAnalysis.js";
import { exchangeRateRefreshWorker } from "./workers/exchangeRateRefresh.js";
import { monthlyRevenueViewWorker } from "./workers/monthlyRevenueView.js";
import { invoiceAgingViewWorker } from "./workers/invoiceAgingView.js";
import { pipelineValueViewWorker } from "./workers/pipelineValueView.js";
import { stockValuationViewWorker } from "./workers/stockValuationView.js";
import { campaignExecutionWorker } from "./workers/campaignExecution.js";
import { billingScheduleWorker } from "./workers/billingSchedule.js";
import { notificationArchiveWorker } from "./workers/notificationArchive.js";
import { abTestWinnerPickerWorker } from "./workers/abTestWinnerPicker.js";
import { quoteExpiryWorker } from "./workers/quoteExpiry.js";
import { importWorker } from "./workers/importWorker.js";
import { warehouseRefreshWorker } from "./workers/warehouseRefresh.js";
import { RecycleBinService } from "@Opseron/shared/lifecycle/RecycleBinService.js";

// Retry config: 3 attempts with exponential backoff (1min, 5min, 15min)
const DEFAULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: {
    type: "custom" as const,
  },
};

// Custom backoff delays: attempt 1→1min, 2→5min, 3→15min
function getBackoffDelay(attemptsMade: number): number {
  const delays = [60_000, 300_000, 900_000];
  return delays[Math.min(attemptsMade, delays.length - 1)] ?? 900_000;
}

type WorkerFn = (job: Job) => Promise<void>;

async function recycleBinPurgeWorker(_job: Job): Promise<void> {
  const purged = await new RecycleBinService(pool).autoPurge();
  logger.info({ purged }, "Recycle bin auto-purge completed");
}

interface JobDefinition {
  name: string;
  cron: string;
  worker: WorkerFn;
}

const JOB_DEFINITIONS: JobDefinition[] = [
  {
    name: "depreciation-monthly",
    cron: "0 2 1 * *", // 1st of each month at 02:00 UTC
    worker: depreciationWorker,
  },
  {
    name: "contract-renewal-check",
    cron: "0 6 * * *", // daily at 06:00 UTC
    worker: contractRenewalWorker,
  },
  {
    name: "invoice-overdue-check",
    cron: "0 7 * * *", // daily at 07:00 UTC
    worker: invoiceOverdueWorker,
  },
  {
    name: "lead-score-recompute",
    cron: "0 */4 * * *", // every 4 hours
    worker: leadScoreRecomputeWorker,
  },
  {
    name: "report-scheduled-delivery",
    cron: "*/15 * * * *", // every 15 minutes
    worker: reportDeliveryWorker,
  },
  {
    name: "mrp-demand-refresh",
    cron: "0 */6 * * *", // every 6 hours
    worker: mrpDemandRefreshWorker,
  },
  {
    name: "leave-accrual",
    cron: "0 3 1 * *", // 1st of each month at 03:00 UTC
    worker: leaveAccrualWorker,
  },
  {
    name: "recurring-entries",
    cron: "0 4 * * *", // daily at 04:00 UTC
    worker: recurringEntriesWorker,
  },
  {
    name: "activity-due-check",
    cron: "*/15 * * * *", // every 15 minutes
    worker: activityDueWorker,
  },
  {
    name: "account-health-recompute",
    cron: "0 5 * * *", // daily at 05:00 UTC
    worker: accountHealthRecomputeWorker,
  },
  {
    name: "maintenance-schedule-check",
    cron: "0 */6 * * *", // every 6 hours
    worker: maintenanceScheduleWorker,
  },
  {
    name: "approval-escalation-check",
    cron: "*/30 * * * *", // every 30 minutes
    worker: approvalEscalationWorker,
  },
  {
    name: "ai-recommendation-refresh",
    cron: "0 8 * * *", // daily at 08:00 UTC
    worker: aiRecommendationRefreshWorker,
  },
  {
    name: "daily-notification-digest",
    cron: "0 7 * * *", // daily at 07:00 UTC — send yesterday's digest
    worker: dailyDigestWorker,
  },
  {
    name: "notification-archive-daily",
    cron: "0 2 * * *", // daily at 02:00 UTC
    worker: notificationArchiveWorker,
  },
  {
    name: "cash-flow-forecast",
    cron: "0 6 * * 1", // every Monday at 06:00 UTC
    worker: cashFlowForecastWorker,
  },
  {
    name: "anomaly-detection",
    cron: "0 2 * * *", // daily at 02:00 UTC
    worker: anomalyDetectionWorker,
  },
  {
    name: "churn-risk-scoring",
    cron: "0 3 * * *", // daily at 03:00 UTC
    worker: churnRiskScoringWorker,
  },
  {
    name: "inventory-optimization",
    cron: "0 4 * * 0", // every Sunday at 04:00 UTC
    worker: inventoryOptimizationWorker,
  },
  {
    name: "sales-performance-analysis",
    cron: "0 18 * * 5", // every Friday at 18:00 UTC
    worker: salesPerformanceAnalysisWorker,
  },
  {
    name: "exchange-rate-refresh",
    cron: "0 * * * *", // hourly at minute 0
    worker: exchangeRateRefreshWorker,
  },
  {
    name: "monthly-revenue-view-refresh",
    cron: "0 2 * * *", // daily at 02:00 UTC
    worker: monthlyRevenueViewWorker,
  },
  {
    name: "invoice-aging-view-refresh",
    cron: "0 * * * *", // hourly
    worker: invoiceAgingViewWorker,
  },
  {
    name: "pipeline-value-view-refresh",
    cron: "*/15 * * * *", // every 15 minutes
    worker: pipelineValueViewWorker,
  },
  {
    name: "stock-valuation-view-refresh",
    cron: "0 3 * * *", // daily at 03:00 UTC
    worker: stockValuationViewWorker,
  },
  {
    name: "campaign-execution",
    cron: "*/2 * * * *", // every 2 minutes — drain pending send queue
    worker: campaignExecutionWorker,
  },
  {
    name: "ab-test-winner-picker",
    cron: "*/15 * * * *", // every 15 minutes
    worker: abTestWinnerPickerWorker,
  },
  {
    name: "billing-schedule-process",
    cron: "0 * * * *", // hourly — process due billing schedules and auto-generate invoices
    worker: billingScheduleWorker,
  },
  {
    name: "recycle-bin-purge",
    cron: "30 3 * * *", // daily at 03:30 UTC — purge expired recycle-bin snapshots (30-day expiry)
    worker: recycleBinPurgeWorker,
  },
  {
    name: "quote-expiry-check",
    cron: "30 */4 * * *", // every 4 hours at :30 — expire quotes past their validity date
    worker: quoteExpiryWorker,
  },
  {
    name: "warehouse-refresh",
    cron: "30 1 * * *", // daily at 01:30 UTC — materialize BI warehouse snapshots
    worker: warehouseRefreshWorker,
  },
];

const queues: Queue[] = [];
const workers: Worker[] = [];

async function notifyAdminOnFailure(jobName: string, jobId: string | undefined, err: unknown): Promise<void> {
  const notificationUrl = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";
  try {
    await serviceCall(`${notificationUrl}/api/notifications/internal/notify-admins`, "POST", {
      event: "job_failed",
      payload: {
        jobName,
        jobId,
        error: err instanceof Error ? err.message : String(err),
        failedAt: new Date().toISOString(),
      },
    });
  } catch (notifyErr) {
    logger.warn({ notifyErr }, "Failed to send admin notification for job failure");
  }
}

export async function startScheduler(): Promise<void> {
  // Try to connect to Redis first; if unavailable, skip scheduling gracefully
  try {
    await redis.connect();
  } catch {
    logger.warn("Redis unavailable — job scheduling disabled. Service will still respond to health checks.");
    return;
  }

  // ── Sync builtin job definitions to the scheduled_jobs table ───────────────
  // This ensures the admin UI can display all jobs (builtin + dynamic) in one place.
  try {
    for (const def of JOB_DEFINITIONS) {
      await db
        .insert(scheduledJobsTable)
        .values({
          name: def.name,
          cronExpression: def.cron,
          jobType: "builtin",
          isEnabled: true,
          description: `Built-in job: ${def.name}`,
        })
        .onConflictDoUpdate({
          target: scheduledJobsTable.name,
          set: {
            cronExpression: def.cron,
            jobType: "builtin",
            updatedAt: new Date(),
          },
        });
    }
    logger.info({ count: JOB_DEFINITIONS.length }, "Builtin jobs synced to DB");
  } catch (dbErr) {
    // DB may not be available at startup — log and continue; scheduling still works via Redis
    logger.warn({ dbErr }, "Failed to sync builtin jobs to DB — continuing without DB sync");
  }

  for (const def of JOB_DEFINITIONS) {
    // Create queue
    const queue = new Queue(def.name, {
      connection: redis,
      defaultJobOptions: {
        ...DEFAULT_JOB_OPTIONS,
        removeOnComplete: { count: 50, age: 86400 },
        removeOnFail: { count: 100, age: 604800 },
      },
    });

    // Register repeatable cron job
    await queue.upsertJobScheduler(
      `${def.name}-scheduler`,
      { pattern: def.cron, tz: "UTC" },
      { name: def.name, data: {}, opts: DEFAULT_JOB_OPTIONS },
    );

    // Create worker with custom backoff and execution recording
    const worker = new Worker(
      def.name,
      async (job: Job) => {
        const start = Date.now();
        logger.info({ jobName: def.name, jobId: job.id, attempt: job.attemptsMade + 1 }, "Job started");

        // Record execution start in DB (best-effort)
        let executionId: string | undefined;
        try {
          const [execution] = await db
            .insert(jobExecutionsTable)
            .values({
              jobName: def.name,
              jobType: "builtin",
              bullmqJobId: job.id ?? null,
              status: "running",
              attempt: job.attemptsMade + 1,
            })
            .returning({ id: jobExecutionsTable.id });
          executionId = execution?.id;
        } catch {
          // DB unavailable — continue without recording
        }

        try {
          await def.worker(job);

          const durationMs = Date.now() - start;
          logger.info(
            { jobName: def.name, jobId: job.id, durationMs },
            "Job completed",
          );

          // Record success
          try {
            if (executionId) {
              await db
                .update(jobExecutionsTable)
                .set({ status: "success", completedAt: new Date(), durationMs })
                .where(eq(jobExecutionsTable.id, executionId));
            }
            await db
              .update(scheduledJobsTable)
              .set({ lastRunAt: new Date(), lastRunStatus: "success", updatedAt: new Date() })
              .where(eq(scheduledJobsTable.name, def.name));
          } catch {
            // DB unavailable — skip
          }
        } catch (err) {
          const durationMs = Date.now() - start;
          logger.error(
            { jobName: def.name, jobId: job.id, attempt: job.attemptsMade + 1, err },
            "Job failed",
          );

          // Record failure
          try {
            const errorMessage = err instanceof Error ? err.message : String(err);
            if (executionId) {
              await db
                .update(jobExecutionsTable)
                .set({ status: "failed", completedAt: new Date(), durationMs, errorMessage })
                .where(eq(jobExecutionsTable.id, executionId));
            }
            await db
              .update(scheduledJobsTable)
              .set({ lastRunAt: new Date(), lastRunStatus: "failed", updatedAt: new Date() })
              .where(eq(scheduledJobsTable.name, def.name));
          } catch {
            // DB unavailable — skip
          }

          throw err;
        }
      },
      {
        connection: redis,
        concurrency: 1,
        settings: {
          backoffStrategy: (attemptsMade) => getBackoffDelay(attemptsMade),
        },
      },
    );

    // Dead-letter queue: notify admins when all retries exhausted
    const queueEvents = new QueueEvents(def.name, { connection: redis });
    queueEvents.on("failed", async ({ jobId, failedReason }) => {
      // Only notify after all attempts are exhausted
      try {
        const job = await queue.getJob(jobId);
        if (job && job.attemptsMade >= (job.opts.attempts ?? 3)) {
          logger.error(
            { jobName: def.name, jobId, failedReason },
            "Job moved to dead-letter queue after all retries",
          );
          await notifyAdminOnFailure(def.name, jobId, failedReason);
        }
      } catch (err) {
        logger.warn({ err }, "Error checking job retry count");
      }
    });

    queues.push(queue);
    workers.push(worker);

    logger.info({ jobName: def.name, cron: def.cron }, "Job scheduled");
  }

  logger.info({ jobCount: JOB_DEFINITIONS.length }, "All builtin jobs scheduled");

  // ── Start workers for dynamic jobs already registered in the DB ─────────────
  // On restart, re-attach BullMQ workers for any dynamic jobs that were previously
  // registered via POST /jobs/schedule so their cron schedules survive restarts.
  try {
    const dynamicJobs = await db
      .select()
      .from(scheduledJobsTable)
      .where(eq(scheduledJobsTable.jobType, "dynamic"));

    for (const dynJob of dynamicJobs) {
      if (!dynJob.isEnabled || !dynJob.callbackUrl) continue;

      // Re-register the repeatable cron schedule in BullMQ (idempotent upsert)
      const queue = new Queue(dynJob.name, {
        connection: redis,
        defaultJobOptions: {
          attempts: dynJob.maxAttempts,
          backoff: { type: "custom" as const },
          removeOnComplete: { count: 50, age: 86400 },
          removeOnFail: { count: 100, age: 604800 },
        },
      });

      await queue.upsertJobScheduler(
        `${dynJob.name}-scheduler`,
        { pattern: dynJob.cronExpression, tz: "UTC" },
        {
          name: dynJob.name,
          data: {
            scheduledJobId: dynJob.id,
            callbackUrl: dynJob.callbackUrl,
            callbackMethod: dynJob.callbackMethod,
            callbackPayload: dynJob.callbackPayload ?? {},
          },
          opts: { attempts: dynJob.maxAttempts },
        },
      );

      // Attach a worker for this dynamic job queue
      const worker = new Worker(
        dynJob.name,
        dynamicJobWorker,
        {
          connection: redis,
          concurrency: 1,
          settings: {
            backoffStrategy: (attemptsMade) => getBackoffDelay(attemptsMade),
          },
        },
      );

      queues.push(queue);
      workers.push(worker);

      logger.info(
        { jobName: dynJob.name, cron: dynJob.cronExpression },
        "Dynamic job worker re-attached on startup",
      );
    }

    if (dynamicJobs.length > 0) {
      logger.info({ count: dynamicJobs.length }, "Dynamic job workers started");
    }
  } catch (dbErr) {
    logger.warn({ dbErr }, "Failed to load dynamic jobs from DB — only builtin jobs are active");
  }

  // ── Import Job Worker ─────────────────────────────────────────────────────────
  const IMPORT_QUEUE_NAME = "import-jobs";
  const importWorkerInstance = new Worker(
    IMPORT_QUEUE_NAME,
    importWorker,
    {
      connection: redis,
      concurrency: 2,
      settings: {
        backoffStrategy: (attemptsMade) => getBackoffDelay(attemptsMade),
      },
    },
  );

  importWorkerInstance.on("completed", async (job) => {
    logger.info({ importJobId: job.id, entityType: job.data?.entityType }, "Import job completed");
  });

  importWorkerInstance.on("failed", async (job, err) => {
    logger.error({ importJobId: job?.id, err }, "Import job failed");
  });

  workers.push(importWorkerInstance);
  logger.info("Import worker started");
}

export async function stopScheduler(): Promise<void> {
  await Promise.all(workers.map((w) => w.close()));
  await Promise.all(queues.map((q) => q.close()));
  logger.info("Scheduler stopped");
}

export function getQueues(): Queue[] {
  return queues;
}
