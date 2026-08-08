/**
 * MRP Calculation Queue — MIGRATED TO JOB-SERVICE (task 36.1)
 *
 * The local BullMQ queue that previously handled MRP calculation jobs triggered
 * by Kafka `order.confirmed` events has been removed. Job scheduling is now
 * centralised in job-service (REQ-BE-10).
 *
 * Migration summary:
 * - ordersConsumer.ts now calls POST /mrp-runs directly (HTTP) instead of
 *   enqueuing a BullMQ job locally.
 * - Periodic MRP demand refresh is handled by job-service's `mrp-demand-refresh`
 *   built-in job (cron: every 6 hours), which calls POST /internal/mrp/refresh-demand.
 *
 * This file is kept as a placeholder to document the migration. It exports nothing.
 */
