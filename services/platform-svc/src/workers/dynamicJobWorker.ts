/**
 * Dynamic job worker — REQ-BE-10 / task 35.3
 *
 * Handles execution of jobs registered via POST /jobs/schedule.
 * Each dynamic job stores a callbackUrl; this worker calls that URL
 * and records the result in job_executions.
 */

import { Job } from "bullmq";
import { eq } from "drizzle-orm";
import { db } from "../db.js";
import { scheduledJobsTable, jobExecutionsTable } from "../schema/index.js";
import { serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

export interface DynamicJobData {
  /** job-service scheduled_jobs.id */
  scheduledJobId: string;
  /** HTTP endpoint to call */
  callbackUrl: string;
  /** HTTP method */
  callbackMethod: "GET" | "POST" | "PUT" | "PATCH";
  /** Static payload to send */
  callbackPayload?: Record<string, unknown>;
}

export async function dynamicJobWorker(job: Job<DynamicJobData>): Promise<void> {
  const { scheduledJobId, callbackUrl, callbackMethod, callbackPayload } = job.data;

  const startedAt = Date.now();

  // Insert execution record
  const [execution] = await db
    .insert(jobExecutionsTable)
    .values({
      jobName: job.name,
      jobType: "dynamic",
      bullmqJobId: job.id ?? null,
      status: "running",
      attempt: job.attemptsMade + 1,
    })
    .returning();

  try {
    await serviceCall(callbackUrl, callbackMethod, callbackPayload ?? {});

    const durationMs = Date.now() - startedAt;

    // Update execution record
    if (execution) {
      await db
        .update(jobExecutionsTable)
        .set({ status: "success", completedAt: new Date(), durationMs })
        .where(eq(jobExecutionsTable.id, execution.id));
    }

    // Update last run info on the scheduled job
    await db
      .update(scheduledJobsTable)
      .set({ lastRunAt: new Date(), lastRunStatus: "success", updatedAt: new Date() })
      .where(eq(scheduledJobsTable.id, scheduledJobId));

    logger.info(
      { jobName: job.name, scheduledJobId, durationMs },
      "Dynamic job completed successfully",
    );
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const errorMessage = err instanceof Error ? err.message : String(err);

    if (execution) {
      await db
        .update(jobExecutionsTable)
        .set({ status: "failed", completedAt: new Date(), durationMs, errorMessage })
        .where(eq(jobExecutionsTable.id, execution.id));
    }

    await db
      .update(scheduledJobsTable)
      .set({ lastRunAt: new Date(), lastRunStatus: "failed", updatedAt: new Date() })
      .where(eq(scheduledJobsTable.id, scheduledJobId));

    logger.error({ jobName: job.name, scheduledJobId, err }, "Dynamic job failed");

    // Re-throw so BullMQ can apply retry/backoff logic
    throw err;
  }
}
