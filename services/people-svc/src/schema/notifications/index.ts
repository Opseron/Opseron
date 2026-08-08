import { z } from "zod";

import {
  notificationsTable, emailQueueTable,
  notificationPreferencesTable, notificationDigestQueueTable,
  notificationDigestSchedulesTable, notificationDigestRunsTable,
  notificationPushSubscriptionsTable,
  notificationChannelEnum,
} from "@workspace/db/schema";

export {
  notificationsTable, emailQueueTable,
  notificationPreferencesTable, notificationDigestQueueTable,
  notificationDigestSchedulesTable, notificationDigestRunsTable,
  notificationPushSubscriptionsTable,
  notificationChannelEnum,
};

export type { NotificationPushSubscription } from "@workspace/db/schema";

export const sendNotificationSchema = z.object({
  tenantId: z.string().uuid(),
  userId: z.string().uuid(),
  type: z.string(),
  title: z.string(),
  message: z.string(),
  resourceType: z.string().optional(),
  resourceId: z.string().uuid().optional(),
  channel: z.enum(["in_app", "email", "both"]).default("in_app"),
  emailTo: z.string().email().optional(),
  emailSubject: z.string().optional(),
});

export const ALL_EVENT_TYPES = [
  "ticket_created", "ticket_updated", "ticket_escalated",
  "deal_won", "deal_lost",
  "project_assigned", "project_updated",
  "comment_added", "mentioned",
  "presales_request_created", "presales_request_assigned",
  "quote_approved", "quote_rejected",
  "system_alert",
  "lead_status_changed", "invoice_approved", "payroll_paid",
  "contract_renewal_due", "password_reset", "invite_user",
  "activity_due", "budget_overrun", "contract_expiring",
  "job_failed", "account_health_critical", "lead_score_qualified",
  "sla_breach", "ticket_assigned", "quote_sent", "nps_survey",
  "lead_assigned", "deal_at_risk", "deal_stage_changed",
  "quote_viewed", "campaign_budget_80pct",
  "quote_expired", "quote_expiring",
  "account_health_declined", "lead_score_threshold",
  "workflow_task_assigned", "invoice_approval_required",
  "applicant_hired", "approval_escalated", "workflow_notification",
  "employee_hired", "employee_transferred", "email_unsubscribe",
  "work_order_updated", "production_completed", "po_approved", "goods_received",
] as const;

export const ALL_CHANNELS = ["in_app", "email", "push"] as const;

export type {
  Notification, NotificationPreference,
  NotificationDigestQueue, NotificationDigestSchedule, NotificationDigestRun,
} from "@workspace/db/schema";

export { kafkaProcessedEventsTable } from './kafkaProcessedEvents.js';
export { kafkaDlqTable } from './kafkaDlq.js';
export type { KafkaDlqEntry } from './kafkaDlq.js';
