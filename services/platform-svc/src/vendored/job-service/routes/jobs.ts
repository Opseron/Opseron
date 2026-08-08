/**
 * Job-service REST API — REQ-BE-10 / task 35.1
 *
 * POST   /jobs/schedule   — register a new scheduled job
 * GET    /jobs            — list all scheduled jobs with last/next run info
 * GET    /jobs/:id        — get a single job by ID
 * DELETE /jobs/:id        — delete (unschedule) a job
 * POST   /jobs/:id/run    — trigger an immediate one-off run
 */

import { Router } from "express";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { Queue } from "bullmq";
import { db } from "../db.js";
import { scheduledJobsTable, jobExecutionsTable } from "../schema/index.js";
import { redis } from "../redis.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";
import { logger } from "../logger.js";
import { serviceCall } from "../serviceCall.js";

const JOB_ID_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function looksLikeJobUuid(param: string): boolean {
  return JOB_ID_UUID_RE.test(param);
}

export const jobsRouter = Router();

// ── Validation schemas ────────────────────────────────────────────────────────

const scheduleJobSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[a-z0-9][a-z0-9-_]*$/, "name must be lowercase alphanumeric with hyphens/underscores"),
  description: z.string().max(512).optional(),
  cronExpression: z
    .string()
    .min(9)
    .regex(
      /^(\*|[0-9,\-*/]+)\s+(\*|[0-9,\-*/]+)\s+(\*|[0-9,\-*/]+)\s+(\*|[0-9,\-*/]+)\s+(\*|[0-9,\-*/]+)$/,
      "cronExpression must be a valid 5-field cron expression",
    ),
  callbackUrl: z.string().url("callbackUrl must be a valid URL"),
  callbackMethod: z.enum(["GET", "POST", "PUT", "PATCH"]).optional().default("POST"),
  callbackPayload: z.record(z.unknown()).optional(),
  maxAttempts: z.number().int().min(1).max(10).optional().default(3),
  isEnabled: z.boolean().optional().default(true),
});

// ── POST /jobs/schedule ───────────────────────────────────────────────────────
// Register a new dynamic scheduled job. Creates a BullMQ repeatable job and
// persists the definition to the scheduled_jobs table.
jobsRouter.post("/schedule", async (req, res) => {
  const parsed = scheduleJobSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Invalid request body", {
      issues: parsed.error.flatten(),
    });
    return;
  }

  const {
    name,
    description,
    cronExpression,
    callbackUrl,
    callbackMethod,
    callbackPayload,
    maxAttempts,
    isEnabled,
  } = parsed.data;

  // Check for name collision
  const [existing] = await db
    .select({ id: scheduledJobsTable.id })
    .from(scheduledJobsTable)
    .where(eq(scheduledJobsTable.name, name));

  if (existing) {
    errorResponse(res, 409, "JOB_NAME_CONFLICT", `A job named '${name}' already exists`);
    return;
  }

  try {
    // Persist to DB first so we have an ID
    const [job] = await db
      .insert(scheduledJobsTable)
      .values({
        name,
        description,
        cronExpression,
        callbackUrl,
        callbackMethod,
        callbackPayload: callbackPayload ?? null,
        maxAttempts,
        isEnabled,
        jobType: "dynamic",
      })
      .returning();

    if (!job) {
      errorResponse(res, 500, "INTERNAL_ERROR", "Failed to persist job definition");
      return;
    }

    // Register with BullMQ if enabled
    if (isEnabled) {
      await registerBullMQJob(name, cronExpression, maxAttempts);
    }

    logger.info({ jobId: job.id, name, cronExpression }, "Dynamic job scheduled");
    res.status(201).json(job);
  } catch (err) {
    logger.error({ err, name }, "Failed to schedule job");
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to schedule job", { err: String(err) });
  }
});

// ── GET /jobs/stats ───────────────────────────────────────────────────────────
// Lightweight aggregates for admin dashboards (`/api/jobs/stats` via gateway).
jobsRouter.get("/stats", async (_req, res) => {
  try {
    const jobs = await db.select().from(scheduledJobsTable);
    const total = jobs.length;
    const scheduled = jobs.filter((j) => j.isEnabled).length;
    const running = jobs.filter((j) => j.lastRunStatus === "running").length;
    const failed = jobs.filter((j) => j.lastRunStatus === "failed").length;
    res.json({ total, count: total, scheduled, running, failed });
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to load job stats", { err: String(err) });
  }
});

// ── GET /jobs ─────────────────────────────────────────────────────────────────
// List all scheduled jobs (builtin + dynamic) with BullMQ queue stats.
jobsRouter.get("/", async (_req, res) => {
  try {
    const jobs = await db
      .select()
      .from(scheduledJobsTable)
      .orderBy(scheduledJobsTable.name);

    // Enrich with live BullMQ queue stats where available
    const enriched = await Promise.all(
      jobs.map(async (job) => {
        try {
          const queue = new Queue(job.name, { connection: redis });
          const [waiting, active, completed, failed, delayed] = await Promise.all([
            queue.getWaitingCount(),
            queue.getActiveCount(),
            queue.getCompletedCount(),
            queue.getFailedCount(),
            queue.getDelayedCount(),
          ]);
          await queue.close();
          return { ...job, queueStats: { waiting, active, completed, failed, delayed } };
        } catch {
          // Redis may be unavailable — return job without live stats
          return { ...job, queueStats: null };
        }
      }),
    );

    res.json({ jobs: enriched, total: enriched.length });
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to list jobs", { err: String(err) });
  }
});

// ── GET /jobs/:id ─────────────────────────────────────────────────────────────
// Get a single job by UUID, including recent execution history.
jobsRouter.get("/:id", async (req, res) => {
  const { id } = req.params as { id: string };

  try {
    const [job] = await db
      .select()
      .from(scheduledJobsTable)
      .where(eq(scheduledJobsTable.id, id));

    if (!job) {
      errorResponse(res, 404, "NOT_FOUND", `Job '${id}' not found`);
      return;
    }

    // Fetch last 20 executions for this job
    const executions = await db
      .select()
      .from(jobExecutionsTable)
      .where(eq(jobExecutionsTable.jobName, job.name))
      .orderBy(jobExecutionsTable.startedAt)
      .limit(20);

    // Live BullMQ stats
    let queueStats = null;
    try {
      const queue = new Queue(job.name, { connection: redis });
      const [waiting, active, completed, failed, delayed] = await Promise.all([
        queue.getWaitingCount(),
        queue.getActiveCount(),
        queue.getCompletedCount(),
        queue.getFailedCount(),
        queue.getDelayedCount(),
      ]);
      await queue.close();
      queueStats = { waiting, active, completed, failed, delayed };
    } catch {
      // Redis unavailable — skip live stats
    }

    res.json({ ...job, executions, queueStats });
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to get job", { err: String(err) });
  }
});

// ── DELETE /jobs/:id ──────────────────────────────────────────────────────────
// Unschedule and delete a job. Only dynamic jobs can be deleted via the API;
// builtin jobs are managed in scheduler.ts.
jobsRouter.delete("/:id", async (req, res) => {
  const { id } = req.params as { id: string };

  try {
    const [job] = await db
      .select()
      .from(scheduledJobsTable)
      .where(eq(scheduledJobsTable.id, id));

    if (!job) {
      errorResponse(res, 404, "NOT_FOUND", `Job '${id}' not found`);
      return;
    }

    if (job.jobType === "builtin") {
      errorResponse(
        res,
        403,
        "BUILTIN_JOB",
        "Built-in jobs cannot be deleted via the API. Disable them instead.",
      );
      return;
    }

    // Remove repeatable job from BullMQ
    try {
      const queue = new Queue(job.name, { connection: redis });
      await queue.removeJobScheduler(`${job.name}-scheduler`);
      await queue.close();
    } catch (bullErr) {
      // Log but don't fail — DB record deletion is the source of truth
      logger.warn({ bullErr, jobName: job.name }, "Failed to remove BullMQ scheduler; continuing with DB delete");
    }

    await db.delete(scheduledJobsTable).where(eq(scheduledJobsTable.id, id));

    logger.info({ jobId: id, name: job.name }, "Job deleted");
    res.status(204).send();
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to delete job", { err: String(err) });
  }
});

// ── POST /jobs/:id/run ────────────────────────────────────────────────────────
// Trigger an immediate one-off run of a job, bypassing its cron schedule.
// For dynamic jobs: calls the callbackUrl directly.
// For builtin jobs: adds a one-off job to the BullMQ queue.
jobsRouter.post("/:id/run", async (req, res) => {
  const { id: param } = req.params as { id: string };

  try {
    // Admin UI (/api/admin/jobs) identifies queues by BullMQ name; REST hooks use UUID.
    let job =
      looksLikeJobUuid(param)
        ? (await db
            .select()
            .from(scheduledJobsTable)
            .where(eq(scheduledJobsTable.id, param)))[0]
        : undefined;
    if (!job) {
      job = (
        await db.select().from(scheduledJobsTable).where(eq(scheduledJobsTable.name, param))
      )[0];
    }

    if (!job) {
      errorResponse(res, 404, "NOT_FOUND", `Job '${param}' not found`);
      return;
    }

    if (!job.isEnabled) {
      errorResponse(res, 409, "JOB_DISABLED", "Cannot run a disabled job. Enable it first.");
      return;
    }

    // Record execution start
    const [execution] = await db
      .insert(jobExecutionsTable)
      .values({
        jobName: job.name,
        jobType: job.jobType ?? "builtin",
        status: "running",
        attempt: 1,
      })
      .returning();

    const startedAt = Date.now();

    if (job.jobType === "dynamic" && job.callbackUrl) {
      // Fire-and-forget for dynamic jobs — respond immediately, run async
      res.status(202).json({
        message: "Job run triggered",
        executionId: execution?.id,
        jobName: job.name,
      });

      // Run the callback asynchronously
      void (async () => {
        try {
          const payload =
            (job.callbackPayload as Record<string, unknown> | null) ?? {};
          await serviceCall(
            job.callbackUrl!,
            job.callbackMethod as "GET" | "POST" | "PUT" | "PATCH",
            payload,
          );

          const durationMs = Date.now() - startedAt;
          if (execution) {
            await db
              .update(jobExecutionsTable)
              .set({ status: "success", completedAt: new Date(), durationMs })
              .where(eq(jobExecutionsTable.id, execution.id));
          }

          // Update last run info on the job record
          await db
            .update(scheduledJobsTable)
            .set({ lastRunAt: new Date(), lastRunStatus: "success", updatedAt: new Date() })
            .where(eq(scheduledJobsTable.id, job.id));

          logger.info({ jobId: job.id, name: job.name, durationMs }, "Manual job run succeeded");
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
            .where(eq(scheduledJobsTable.id, job.id));

          logger.error({ jobId: job.id, name: job.name, err }, "Manual job run failed");
        }
      })();
    } else {
      // Builtin job: enqueue a one-off BullMQ job
      try {
        const queue = new Queue(job.name, { connection: redis });
        const bullJob = await queue.add(
          job.name,
          { triggeredManually: true },
          { attempts: job.maxAttempts, removeOnComplete: { count: 100 } },
        );
        await queue.close();

        if (execution) {
          await db
            .update(jobExecutionsTable)
            .set({ bullmqJobId: bullJob.id ?? null })
            .where(eq(jobExecutionsTable.id, execution.id));
        }

        res.status(202).json({
          message: "Job run enqueued",
          executionId: execution?.id,
          bullmqJobId: bullJob.id,
          jobName: job.name,
        });
      } catch (bullErr) {
        if (execution) {
          await db
            .update(jobExecutionsTable)
            .set({
              status: "failed",
              completedAt: new Date(),
              errorMessage: bullErr instanceof Error ? bullErr.message : String(bullErr),
            })
            .where(eq(jobExecutionsTable.id, execution.id));
        }
        errorResponse(res, 500, "QUEUE_ERROR", "Failed to enqueue job", {
          err: String(bullErr),
        });
      }
    }
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to trigger job run", { err: String(err) });
  }
});

// ── Internal helper ───────────────────────────────────────────────────────────

/**
 * Register (or re-register) a repeatable cron job in BullMQ.
 * Called when a dynamic job is created or re-enabled.
 */
export async function registerBullMQJob(
  name: string,
  cronExpression: string,
  maxAttempts = 3,
): Promise<void> {
  const queue = new Queue(name, {
    connection: redis,
    defaultJobOptions: {
      attempts: maxAttempts,
      backoff: { type: "custom" as const },
      removeOnComplete: { count: 100 },
      removeOnFail: false,
    },
  });

  await queue.upsertJobScheduler(
    `${name}-scheduler`,
    { pattern: cronExpression, tz: "UTC" },
    { name, data: {}, opts: { attempts: maxAttempts } },
  );

  await queue.close();
}
