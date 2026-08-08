import { pgTable, uuid, text, boolean, integer, timestamp, jsonb } from "drizzle-orm/pg-core";

export const scheduledJobsTable = pgTable("scheduled_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  description: text("description"),
  cronExpression: text("cron_expression").notNull(),
  isEnabled: boolean("is_enabled").notNull().default(true),
  jobType: text("job_type").notNull().default("dynamic"),
  callbackUrl: text("callback_url"),
  callbackMethod: text("callback_method").notNull().default("POST"),
  callbackPayload: jsonb("callback_payload"),
  maxAttempts: integer("max_attempts").notNull().default(3),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastRunStatus: text("last_run_status"),
  nextRunAt: timestamp("next_run_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const jobExecutionsTable = pgTable("job_executions", {
  id: uuid("id").primaryKey().defaultRandom(),
  jobName: text("job_name").notNull(),
  jobType: text("job_type").notNull().default("builtin"),
  bullmqJobId: text("bullmq_job_id"),
  status: text("status").notNull().default("running"),
  attempt: integer("attempt").notNull().default(1),
  errorMessage: text("error_message"),
  resultData: jsonb("result_data"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  durationMs: integer("duration_ms"),
});

export type ScheduledJob = typeof scheduledJobsTable.$inferSelect;
export type NewScheduledJob = typeof scheduledJobsTable.$inferInsert;
export type JobExecution = typeof jobExecutionsTable.$inferSelect;
