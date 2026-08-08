/**
 * job-service Drizzle schema
 *
 * scheduled_jobs — persistent record of every job registered with the job-service API.
 * job_executions — audit log of every job run (success or failure).
 *
 * REQ-BE-10 / task 35.2
 *
 * Tables defined in lib/db/src/schema/jobs.ts (source of truth).
 */

import { scheduledJobsTable, jobExecutionsTable } from "@workspace/db/schema";

export { scheduledJobsTable, jobExecutionsTable };

export type ScheduledJob = typeof scheduledJobsTable.$inferSelect;
export type NewScheduledJob = typeof scheduledJobsTable.$inferInsert;
export type JobExecution = typeof jobExecutionsTable.$inferSelect;
