/**
 * Background runtimes absorbed from decommissioned legacy services
 * (project-service, ticket-service, workflow-service, mrp-service) per ADR-001.
 * Freeze owner: operations-svc. Started once from server.ts.
 */
import pino from 'pino';
import { eq } from 'drizzle-orm';
import { startWorkflowKafkaConsumer } from './vendored/workflow-service/kafka/workflowKafkaConsumer.js';
import { checkContractExpiry } from './vendored/workflow-service/jobs/contractExpiryCheck.js';
import { startHrEventsConsumer } from './vendored/mrp-service/consumers/hrEventsConsumer.js';
import { startOrdersConsumer } from './vendored/mrp-service/consumers/ordersConsumer.js';
import { startInventoryConsumer } from './vendored/mrp-service/consumers/inventoryConsumer.js';
import { startProcurementConsumer } from './vendored/mrp-service/consumers/procurementConsumer.js';
import { emitAuditEvent, emitWorkflowEvent, publishPlatformEvent } from '@Opseron/shared/createService.js';
import { db } from './vendored/ticket-service/db.js';
import { ticketsTable, ticketRevisionsTable } from './vendored/ticket-service/schema/index.js';
import {
  SYSTEM_USER_ID,
  evaluateEscalationForTicket,
  evaluateAllEscalationRules,
} from './vendored/ticket-service/escalationEngine.js';

const logger = pino({ base: { service: 'operations-svc' } });

const CONFIG_SERVICE_URL = (): string => process.env['CONFIG_SERVICE_URL'] ?? 'http://localhost:3026';

/**
 * Periodic auto-close scheduler (P3.6.6 gap 4): close `resolved` tickets older than
 * `autoCloseAfterDays` (per-tenant setting, default 7; <= 0 disables). Appends a
 * revision, writes audit + workflow, and publishes ticket.closed.
 */
async function autoCloseResolvedTickets(): Promise<void> {
  const resolved = await db.query.ticketsTable.findMany({ where: eq(ticketsTable.status, 'resolved') });
  if (resolved.length === 0) return;

  const tenantIds = [...new Set(resolved.map(t => t.tenantId))];
  const settings = new Map<string, number>();
  await Promise.all(tenantIds.map(async (tenantId) => {
    let days = 7;
    try {
      const r = await fetch(`${CONFIG_SERVICE_URL()}/settings/tickets`, {
        headers: { 'x-tenant-id': tenantId },
        signal: AbortSignal.timeout(5000),
      });
      if (r.ok) {
        const body = await r.json() as { value?: Record<string, unknown> };
        const v = Number(body.value?.autoCloseAfterDays ?? 7);
        if (Number.isFinite(v)) days = v;
      }
    } catch { /* default 7 */ }
    settings.set(tenantId, days);
  }));

  for (const ticket of resolved) {
    const days = settings.get(ticket.tenantId) ?? 7;
    if (!Number.isFinite(days) || days <= 0) continue;

    const anchor = ticket.resolvedAt ? new Date(ticket.resolvedAt) : new Date(ticket.updatedAt ?? ticket.createdAt);
    if (Date.now() - anchor.getTime() < days * 24 * 3_600_000) continue;

    const closedAt = new Date();
    await db.update(ticketsTable).set({ status: 'closed', closedAt, updatedAt: closedAt }).where(eq(ticketsTable.id, ticket.id));
    await db.insert(ticketRevisionsTable).values({
      tenantId: ticket.tenantId,
      ticketId: ticket.id,
      status: 'closed',
      changedBy: SYSTEM_USER_ID,
      reason: `auto-closed after ${days} day(s)`,
    });

    void emitAuditEvent(ticket.tenantId, SYSTEM_USER_ID, 'STATUS_CHANGE', 'ticket', ticket.id, 'operations-svc', 'success', {
      fromStatus: 'resolved',
      toStatus: 'closed',
      reason: 'auto-close',
    });
    void emitWorkflowEvent(ticket.tenantId, 'ticket_closed', {
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      title: ticket.title,
      priority: ticket.priority,
      closedAt: closedAt.toISOString(),
    }).catch(() => {});
    void publishPlatformEvent(ticket.tenantId, 'ticket.closed', 'ticket', ticket.id, {
      ticketNumber: ticket.ticketNumber,
      title: ticket.title,
      priority: ticket.priority,
      closedAt: closedAt.toISOString(),
    }, 'operations-svc').catch(() => {});
  }
}

export function startBackgroundRuntimes(): void {
  // ── Kafka consumers (previously started by workflow-service + mrp-service) ──
  if (process.env['KAFKA_BROKERS']) {
    startWorkflowKafkaConsumer().catch(err => {
      logger.warn({ err }, 'Workflow Kafka consumer failed to start — falling back to HTTP-only trigger dispatch');
    });
    startHrEventsConsumer();
    startOrdersConsumer();
    startInventoryConsumer();
    startProcurementConsumer();
  } else {
    logger.warn('KAFKA_BROKERS not set — Kafka consumers not started');
  }

  // ── Contract expiry check (previously workflow-service Task 2.7.1) ─────────
  // Run daily, also once on startup after 5s.
  const ONE_DAY = 24 * 60 * 60 * 1000;
  setInterval(() => {
    checkContractExpiry().catch(err => logger.warn({ err }, 'Contract expiry check error'));
  }, ONE_DAY);
  setTimeout(() => {
    checkContractExpiry().catch(err => logger.warn({ err }, 'Contract expiry check startup error'));
  }, 5000);

  // ── Ticket SLA check (previously ticket-service, runs every 5 minutes) ─────
  setInterval(async () => {
    try {
      const now = new Date();
      const thirtyMinFromNow = new Date(now.getTime() + 30 * 60 * 1000);
      const notifUrl = process.env['NOTIFICATION_SERVICE_URL'] ?? 'http://localhost:3011';

      const allTickets = await db.query.ticketsTable.findMany();

      for (const ticket of allTickets) {
        if (!ticket.slaDeadline || ['resolved', 'closed'].includes(ticket.status)) continue;

        const deadline = new Date(ticket.slaDeadline);

        // SLA breach check
        if (!ticket.slaBreached && deadline < now) {
          await db.update(ticketsTable).set({ slaBreached: true }).where(eq(ticketsTable.id, ticket.id));
          fetch(`${notifUrl}/api/notifications/emit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-tenant-id': ticket.tenantId, 'x-user-id': 'system' },
            body: JSON.stringify({
              userId: ticket.assignedToId ?? ticket.tenantId,
              type: 'sla_breach',
              title: 'SLA Breach Alert',
              body: `Ticket ${ticket.ticketNumber} — "${ticket.title}" has breached its SLA deadline.`,
              entityType: 'ticket',
              entityId: ticket.id,
            }),
          }).catch(() => {});
          // P3.6.6 gap 5: once a ticket breaches SLA, immediately evaluate any
          // `sla_breached` escalation rules (reassign / change_priority / notify).
          await evaluateEscalationForTicket(ticket);
        }

        // SLA warning check (within 30 min of deadline, not yet breached)
        if (!ticket.slaBreached && deadline > now && deadline <= thirtyMinFromNow) {
          fetch(`${notifUrl}/api/notifications/emit`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-tenant-id': ticket.tenantId, 'x-user-id': 'system' },
            body: JSON.stringify({
              userId: ticket.assignedToId ?? ticket.tenantId,
              type: 'sla_warning',
              title: 'SLA Warning',
              body: `Ticket ${ticket.ticketNumber} — "${ticket.title}" SLA deadline is within 30 minutes.`,
              entityType: 'ticket',
              entityId: ticket.id,
            }),
          }).catch(() => {});
        }
      }
    } catch (err) {
      logger.warn({ err }, '[ticket-sla] Background SLA check failed');
    }

    // ── P3.6.6 gap 3: auto-escalation engine ────────────────────────────────
    // wave-2 (re-audit bug 6): escalation and auto-close no longer share a try
    // block — a failing escalation cycle must never skip that cycle's auto-close.
    try {
      await evaluateAllEscalationRules();
    } catch (err) {
      logger.warn({ err }, '[ticket-lifecycle] Background auto-escalation failed');
    }

    // ── P3.6.6 gap 4: auto-close scheduler ──────────────────────────────────
    try {
      await autoCloseResolvedTickets();
    } catch (err) {
      logger.warn({ err }, '[ticket-lifecycle] Background auto-close failed');
    }
  }, 5 * 60 * 1000);
}
