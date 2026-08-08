/**
 * MRP-service Kafka consumer for the `hr-events` topic.
 *
 * Requirements:
 *   9.4.1 — On hours.approved: update Work_Center available capacity by adding approved hours
 *   9.6.1 — On leave.approved: reduce Work_Center capacity by leave hours per affected date (floor at 0)
 */

import pino from "pino";
import { KafkaConsumer } from "@Opseron/kafka-client";
import type { KafkaMessage } from "@Opseron/kafka-client";
import { db } from "../db.js";
import { mrpWorkCentersTable, kafkaDlqTable } from "../schema/index.js";
import { eq, and, sql } from "drizzle-orm";
import { withDlqFallback } from "@Opseron/shared/kafkaDlqHelper.js";

const logger = pino({ base: { service: "mrp-service", consumer: "hr-events" } });

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");
const CONSUMER_ID = "mrp-service-hr-events-consumer";

// ── Types ─────────────────────────────────────────────────────────────────────

interface HoursApprovedEntry {
  workDate: string;
  hours: number;
}

interface HoursApprovedEvent {
  eventType: "hours.approved";
  eventId: string;
  tenantId: string;
  employeeId: string;
  workCenterId: string;
  timesheetId: string;
  entries: HoursApprovedEntry[];
  approvedAt: string;
}

interface LeaveApprovedEvent {
  eventType: "leave.approved";
  eventId: string;
  tenantId: string;
  employeeId: string;
  workCenterId: string;
  leaveRequestId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  totalLeaveHours: number;
  approvedAt: string;
}

// ── Idempotency ───────────────────────────────────────────────────────────────

async function isAlreadyProcessed(eventId: string): Promise<boolean> {
  try {
    const result = await db.execute(
      sql`SELECT 1 FROM kafka_processed_events WHERE event_id = ${eventId} AND consumer_id = ${CONSUMER_ID} LIMIT 1`
    );
    return (result as { rows: unknown[] }).rows.length > 0;
  } catch {
    return false;
  }
}

async function markProcessed(eventId: string): Promise<void> {
  try {
    await db.execute(
      sql`INSERT INTO kafka_processed_events (event_id, consumer_id) VALUES (${eventId}, ${CONSUMER_ID}) ON CONFLICT DO NOTHING`
    );
  } catch {
    // ignore
  }
}

// ── Capacity helpers ──────────────────────────────────────────────────────────

/**
 * Adds hours to a work center's available capacity.
 * Uses the mrp_work_center_capacity table (upsert pattern).
 */
async function addCapacity(tenantId: string, workCenterId: string, date: string, hours: number): Promise<void> {
  await db.execute(
    sql`INSERT INTO mrp_work_center_capacity (tenant_id, work_center_id, work_date, available_hours)
     VALUES (${tenantId}::uuid, ${workCenterId}::uuid, ${date}::date, ${hours})
     ON CONFLICT (tenant_id, work_center_id, work_date)
     DO UPDATE SET available_hours = mrp_work_center_capacity.available_hours + EXCLUDED.available_hours,
                   updated_at = now()`
  );
}

/**
 * Reduces a work center's available capacity, flooring at 0.
 * Req 9.6.1: capacity after update SHALL never be less than zero.
 */
async function reduceCapacity(tenantId: string, workCenterId: string, date: string, hours: number): Promise<void> {
  await db.execute(
    sql`INSERT INTO mrp_work_center_capacity (tenant_id, work_center_id, work_date, available_hours)
     VALUES (${tenantId}::uuid, ${workCenterId}::uuid, ${date}::date, 0)
     ON CONFLICT (tenant_id, work_center_id, work_date)
     DO UPDATE SET available_hours = GREATEST(0, mrp_work_center_capacity.available_hours - ${hours}),
                   updated_at = now()`
  );
}

/**
 * Generates all dates in a range [startDate, endDate] inclusive.
 */
function eachDayOfInterval(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const start = new Date(startDate);
  const end = new Date(endDate);
  const current = new Date(start);

  while (current <= end) {
    dates.push(current.toISOString().split("T")[0] as string);
    current.setDate(current.getDate() + 1);
  }

  return dates;
}

// ── Event handlers ────────────────────────────────────────────────────────────

/**
 * Req 9.4.1: Update Work_Center available capacity by adding approved hours.
 */
async function handleHoursApproved(event: HoursApprovedEvent): Promise<void> {
  const { tenantId, workCenterId, entries } = event;

  logger.info({ workCenterId, tenantId, entryCount: entries.length }, "Processing hours.approved");

  // Verify work center exists
  const [workCenter] = await db
    .select({ id: mrpWorkCentersTable.id })
    .from(mrpWorkCentersTable)
    .where(
      and(
        eq(mrpWorkCentersTable.id, workCenterId),
        eq(mrpWorkCentersTable.tenantId, tenantId),
      )
    )
    .limit(1);

  if (!workCenter) {
    logger.warn({ workCenterId, tenantId }, "Work center not found for hours.approved event");
    return;
  }

  for (const entry of entries) {
    const dateStr = entry.workDate.split("T")[0] as string;
    await addCapacity(tenantId, workCenterId, dateStr, entry.hours);
    logger.debug({ workCenterId, date: dateStr, hours: entry.hours }, "Added capacity");
  }
}

/**
 * Req 9.6.1: Reduce Work_Center capacity by leave hours per affected date (floor at 0).
 */
async function handleLeaveApproved(event: LeaveApprovedEvent): Promise<void> {
  const { tenantId, workCenterId, startDate, endDate, totalLeaveHours } = event;

  logger.info({ workCenterId, tenantId, startDate, endDate, totalLeaveHours }, "Processing leave.approved");

  // Verify work center exists
  const [workCenter] = await db
    .select({ id: mrpWorkCentersTable.id })
    .from(mrpWorkCentersTable)
    .where(
      and(
        eq(mrpWorkCentersTable.id, workCenterId),
        eq(mrpWorkCentersTable.tenantId, tenantId),
      )
    )
    .limit(1);

  if (!workCenter) {
    logger.warn({ workCenterId, tenantId }, "Work center not found for leave.approved event");
    return;
  }

  const dates = eachDayOfInterval(startDate, endDate);
  const hoursPerDay = dates.length > 0 ? totalLeaveHours / dates.length : 0;

  for (const date of dates) {
    await reduceCapacity(tenantId, workCenterId, date, hoursPerDay);
    logger.debug({ workCenterId, date, hoursPerDay }, "Reduced capacity (floor 0)");
  }
}

// ── Message handler ───────────────────────────────────────────────────────────

async function handleHrEventMessage(msg: KafkaMessage<unknown>): Promise<void> {
  const event = msg.payload as { eventType?: string; eventId?: string };

  if (event.eventType !== "hours.approved" && event.eventType !== "leave.approved") {
    logger.debug({ eventType: event.eventType }, "Non-capacity hr event — skipping");
    return;
  }

  const eventId = msg.eventId ?? event.eventId ?? `${event.eventType}-${Date.now()}`;
  const tenantId = (event as HoursApprovedEvent | LeaveApprovedEvent).tenantId ?? "system";

  if (await isAlreadyProcessed(eventId)) {
    logger.info({ eventId }, `${event.eventType}: already processed, skipping`);
    return;
  }

  await withDlqFallback(
    async (evt: HoursApprovedEvent | LeaveApprovedEvent) => {
      if (evt.eventType === "hours.approved") {
        await handleHoursApproved(evt as HoursApprovedEvent);
      } else if (evt.eventType === "leave.approved") {
        await handleLeaveApproved(evt as LeaveApprovedEvent);
      }
      await markProcessed(eventId);
    },
    async (entry) => {
      await db.insert(kafkaDlqTable).values({
        tenantId: entry.tenantId,
        topic: entry.topic,
        eventId: entry.eventId,
        payload: entry.payload,
        errorMessage: entry.errorMessage,
        retryCount: entry.retryCount,
      });
    },
    "hr-events",
    eventId,
    tenantId,
    event as HoursApprovedEvent | LeaveApprovedEvent,
  );
}

// ── Start consumer ────────────────────────────────────────────────────────────

export function startHrEventsConsumer(): void {
  const consumer = new KafkaConsumer(
    { clientId: "mrp-service-hr", brokers: KAFKA_BROKERS },
  );

  consumer
    .subscribe(["hr-events"], "mrp-service-hr-events-group", handleHrEventMessage)
    .then(() => {
      logger.info("MRP-service hr-events consumer started");
    })
    .catch((err) => {
      logger.error({ err }, "Failed to start hr-events consumer");
    });
}
