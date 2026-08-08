import { Kafka, type Consumer, type EachMessagePayload } from 'kafkajs';
import { eq } from 'drizzle-orm';
import { db } from '../db.js';
import { notificationsTable, kafkaDlqTable } from '../schema/notifications/index.js';
import { hrEmployeesTable } from '../schema/hr/index.js';
import { broadcastToUser } from '../sse.js';
import { withDlqFallback } from '@Opseron/shared/kafkaDlqHelper.js';
import { isAlreadyProcessed, markProcessed } from '@Opseron/shared/kafkaIdempotency.js';
import { loadUserPreferences, isChannelEnabled } from '../preferenceHelpers.js';

const DOMAIN_TOPICS = [
  'leads', 'opportunities', 'quotes', 'orders', 'invoices',
  'payments', 'inventory', 'work-orders', 'tickets', 'contracts',
  'campaigns', 'hr-events', 'finance-events', 'service-events',
  'workflow.health', 'project-events',
];

const GROUP_ID = 'people-svc-notification-consumer';

let consumer: Consumer | null = null;

export async function startNotificationKafkaConsumer(): Promise<void> {
  const brokers = (process.env['KAFKA_BROKERS'] ?? 'localhost:9092').split(',');
  const kafka = new Kafka({ clientId: 'people-svc-notification', brokers });
  consumer = kafka.consumer({ groupId: GROUP_ID });
  await consumer.connect();
  for (const topic of DOMAIN_TOPICS) { await consumer.subscribe({ topic, fromBeginning: false }); }
  await consumer.run({ eachMessage: async (payload: EachMessagePayload) => { await handleKafkaMessage(payload); } });
  console.log('[people-svc kafka] Notification consumer started');
}

export async function stopNotificationKafkaConsumer(): Promise<void> {
  if (consumer) { await consumer.disconnect(); consumer = null; }
}

async function handleKafkaMessage({ topic, message }: EachMessagePayload): Promise<void> {
  const eventId = message.headers?.['eventId']?.toString();
  const tenantId = message.headers?.['tenantId']?.toString();
  const rawValue = message.value?.toString();
  if (!rawValue || !tenantId) return;
  let payload: Record<string, unknown>;
  try { payload = JSON.parse(rawValue) as Record<string, unknown>; } catch { return; }
  // Idempotency pre-check — skip if already processed. The mark is written only
  // AFTER the handler succeeds so a failed event can be re-executed via DLQ replay.
  if (eventId) {
    const consumerId = `${GROUP_ID}:${topic}`;
    if (await isAlreadyProcessed(db, eventId, consumerId)) return;
  }
  await withDlqFallback(
    async (p: Record<string, unknown>) => {
      await dispatchNotification(tenantId, topic, (p['eventType'] as string | undefined) ?? topic, p);
      if (eventId) {
        await markProcessed(db, eventId, `${GROUP_ID}:${topic}`);
      }
    },
    async (entry) => { await db.insert(kafkaDlqTable).values({ tenantId: entry.tenantId, topic: entry.topic, eventId: entry.eventId, payload: entry.payload, errorMessage: entry.errorMessage, retryCount: entry.retryCount }); },
    topic, eventId ?? `${topic}-${Date.now()}`, tenantId, payload,
  );
}

interface NotifData {
  userId: string; type: string; title: string; message: string;
  resourceType?: string; resourceId?: string; routingUrl?: string;
}

type EventHandler = (payload: Record<string, unknown>) => NotifData | null | Promise<NotifData | null>;

const EVENT_HANDLERS: Record<string, EventHandler> = {
  'quote.accepted': (p) => ({ userId: String(p['ownerId'] ?? p['userId'] ?? ''), type: 'quote_approved', title: 'Quote Accepted', message: `Quote ${p['quoteNumber'] ?? p['id']} has been accepted.`, resourceType: 'quote', resourceId: p['id'] as string | undefined }),
  'order.confirmed': (p) => ({ userId: String(p['ownerId'] ?? p['userId'] ?? ''), type: 'system_alert', title: 'Order Confirmed', message: `Order ${p['id']} has been confirmed and MRP calculation is queued.`, resourceType: 'order', resourceId: p['id'] as string | undefined }),
  'invoice.paid': (p) => ({ userId: String(p['ownerId'] ?? p['userId'] ?? ''), type: 'invoice_approved', title: 'Invoice Paid', message: `Invoice ${p['id']} has been marked as paid.`, resourceType: 'invoice', resourceId: p['id'] as string | undefined }),
  'payment.succeeded': (p) => ({ userId: String(p['ownerId'] ?? p['userId'] ?? ''), type: 'invoice_approved', title: 'Payment Received', message: `Payment of ${p['amount']} ${p['currency'] ?? ''} received for invoice ${p['invoiceId']}.`, resourceType: 'invoice', resourceId: p['invoiceId'] as string | undefined }),
  'payment.failed': (p) => ({ userId: String(p['ownerId'] ?? p['userId'] ?? ''), type: 'system_alert', title: 'Payment Failed', message: `Payment failed for invoice ${p['invoiceId']}.`, resourceType: 'invoice', resourceId: p['invoiceId'] as string | undefined }),
  'stock.low': (p) => ({ userId: String(p['ownerId'] ?? p['userId'] ?? ''), type: 'system_alert', title: 'Low Stock Alert', message: `Item ${p['itemId']} is below reorder point (qty: ${p['quantity']}).`, resourceType: 'inventory', resourceId: p['itemId'] as string | undefined }),
  'lead.score_threshold_crossed': (p) => ({ userId: String(p['ownerId'] ?? p['assignedTo'] ?? ''), type: 'lead_score_threshold', title: 'Lead Qualified', message: `Lead ${p['id']} has crossed the qualification score threshold.`, resourceType: 'lead', resourceId: p['id'] as string | undefined }),
  'contract.expiring': (p) => ({ userId: String(p['accountOwnerId'] ?? p['userId'] ?? ''), type: 'contract_expiring', title: 'Contract Expiring Soon', message: `Contract ${p['id']} expires on ${p['expiryDate']}.`, resourceType: 'contract', resourceId: p['id'] as string | undefined }),
  'payroll.finalized': (p) => ({ userId: String(p['financeManagerId'] ?? p['userId'] ?? ''), type: 'payroll_paid', title: 'Payroll Finalized', message: `Payroll run finalized. Gross pay: ${p['grossPay']}.`, resourceType: 'payroll' }),
  'job_failed': (p) => ({ userId: String(p['adminUserId'] ?? p['userId'] ?? ''), type: 'job_failed', title: 'Background Job Failed', message: `Job failed on topic ${p['topic']}: ${p['error']}. Event routed to DLQ: ${p['dlqTopic']}.`, resourceType: 'job' }),
  'workflow.health': (p) => ({ userId: String(p['ownerUserId'] ?? p['userId'] ?? ''), type: 'system_alert', title: 'Workflow Health Alert', message: `workflows.healthAlert:${String(p['workflowName'] ?? 'Workflow')}:${String(p['successRate'] ?? 0)}`, resourceType: 'workflow', resourceId: p['workflowId'] as string | undefined, routingUrl: `/workflows/${String(p['workflowId'] ?? '')}` }),
  'work_order.updated': (p) => ({ userId: String(p['changedBy'] ?? p['ownerId'] ?? ''), type: 'work_order_updated', title: 'Work Order Updated', message: `Work order ${p['workOrderId']} transitioned from ${p['fromStatus']} to ${p['toStatus']}.`, resourceType: 'work-order', resourceId: p['workOrderId'] as string | undefined }),
  'production.completed': (p) => ({ userId: String(p['changedBy'] ?? p['ownerId'] ?? ''), type: 'production_completed', title: 'Production Completed', message: `Work order ${p['workOrderId']} completed with ${p['actualQuantity']} units produced.`, resourceType: 'work-order', resourceId: p['workOrderId'] as string | undefined }),
  'purchase_order.approved': (p) => ({ userId: String(p['approvedBy'] ?? p['ownerId'] ?? ''), type: 'po_approved', title: 'Purchase Order Approved', message: `Purchase order ${p['purchaseOrderId']} was approved (${p['totalAmount']} ${p['currency'] ?? ''}).`, resourceType: 'purchase-order', resourceId: p['purchaseOrderId'] as string | undefined }),
  'goods_receipt.recorded': (p) => ({ userId: String(p['receivedBy'] ?? p['ownerId'] ?? ''), type: 'goods_received', title: 'Goods Received', message: `Goods receipt recorded for purchase order ${p['purchaseOrderId']}.`, resourceType: 'goods-receipt', resourceId: p['goodsReceiptId'] as string | undefined }),
  'goods_receipt.created': (p) => ({ userId: String(p['receivedBy'] ?? p['ownerId'] ?? ''), type: 'goods_received', title: 'Goods Received', message: `Goods receipt created for purchase order ${p['purchaseOrderId']}.`, resourceType: 'goods-receipt', resourceId: p['goodsReceiptId'] as string | undefined }),
  'employee.hired': async (p) => {
    const [emp] = await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.id, String(p['employeeId'] ?? '')));
    const userId = emp?.userId ?? String(p['userId'] ?? '');
    if (!userId) return null;
    return {
      userId,
      type: 'employee_hired',
      title: 'Welcome aboard!',
      message: `Your employee record (${p['employeeNumber'] ?? ''}) is now active${p['jobTitle'] ? ` — role: ${p['jobTitle']}` : ''}.`,
      resourceType: 'employee',
      resourceId: p['employeeId'] as string | undefined,
      routingUrl: `/hr/employees/${String(p['employeeId'] ?? '')}`,
    };
  },
  'employee.transferred': async (p) => {
    const [emp] = await db.select().from(hrEmployeesTable).where(eq(hrEmployeesTable.id, String(p['employeeId'] ?? '')));
    const userId = emp?.userId ?? String(p['transferredBy'] ?? '');
    if (!userId) return null;
    return {
      userId,
      type: 'employee_transferred',
      title: 'Branch Transfer',
      message: `Your employee record was transferred to a new branch (effective ${p['effectiveDate'] ?? 'today'}).`,
      resourceType: 'employee',
      resourceId: p['employeeId'] as string | undefined,
      routingUrl: `/hr/employees/${String(p['employeeId'] ?? '')}`,
    };
  },
  'project.status_changed': (p) => {
    const inner = (p['payload'] && typeof p['payload'] === 'object' && !Array.isArray(p['payload']))
      ? (p['payload'] as Record<string, unknown>)
      : p;
    return {
      userId: String(inner['managerId'] ?? p['ownerId'] ?? p['userId'] ?? ''),
      type: 'project_updated',
      title: 'Project Status Changed',
      message: `Project ${inner['projectId'] ?? p['projectId']} changed from ${inner['previousStatus'] ?? p['previousStatus']} to ${inner['newStatus'] ?? p['newStatus']}.`,
      resourceType: 'project',
      resourceId: String(inner['projectId'] ?? p['projectId'] ?? '') || undefined,
      routingUrl: `/projects/${String(inner['projectId'] ?? p['projectId'] ?? '')}`,
    };
  },
};

export async function dispatchNotification(tenantId: string, topic: string, eventType: string, payload: Record<string, unknown>): Promise<void> {
  const handler = EVENT_HANDLERS[eventType] ?? EVENT_HANDLERS[topic];
  if (!handler) return;
  const notifData = await handler(payload);
  if (!notifData) return;
  const { userId, type, title, message, resourceType, resourceId, routingUrl } = notifData;
  if (!userId) return;
  const prefs = await loadUserPreferences(userId);
  const inAppEnabled = isChannelEnabled(prefs, type, "in_app");
  if (!inAppEnabled) return;
  const [notification] = await db.insert(notificationsTable).values({ tenantId, userId, type, title, message, resourceType, resourceId, routingUrl }).returning();
  if (notification) { broadcastToUser(userId, tenantId, { eventType: 'notification', data: notification, timestamp: new Date().toISOString() }); }
}
