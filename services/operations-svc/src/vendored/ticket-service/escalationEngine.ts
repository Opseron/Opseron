/**
 * Auto-escalation engine (P3.6.6 gap 3) — extracted from background.ts in
 * wave-2 so the rule-matching and action-parsing logic is pure and unit-testable
 * without a database, and so the ledger insert + ticket update + revision are
 * committed atomically (re-audit bug 5).
 *
 * Idempotency: `applyEscalationRuleOnTx` inserts the `(rule_id, ticket_id)`
 * ledger row inside the same transaction as the ticket update. If the insert
 * conflicts (rule already applied) the whole transaction short-circuits with
 * `false` and no action is taken — a mid-failure can never leave a "done"
 * marker behind an unapplied action.
 */
import { eq, and, notInArray } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { emitAuditEvent, emitWorkflowEvent, publishPlatformEvent } from "@Opseron/shared/createService.js";
import { db, pool } from "./db.js";
import * as schema from "./schema/index.js";
import { ticketsTable, ticketEscalationRulesTable, ticketEscalationsTable, ticketRevisionsTable } from "./schema/index.js";

// Pure, DB-free rule logic re-exported for engine consumers + unit tests.
export {
  SYSTEM_USER_ID,
  ticketAgeHours,
  ruleMatchesTicket,
  parseEscalationActions,
  VALID_PRIORITIES,
} from "./escalationRules.js";
export type {
  EscalationCondition,
  EscalationAction,
  ParsedEscalationActions,
  TicketEscalationInput,
} from "./escalationRules.js";
import { ruleMatchesTicket, parseEscalationActions, SYSTEM_USER_ID } from "./escalationRules.js";

const NOTIFY_URL = (): string => process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";

/** Fire-and-forget notification emit (never throws). */
function notify(
  tenantId: string,
  userId: string,
  type: string,
  title: string,
  body: string,
  entityId: string,
): Promise<void> {
  return fetch(`${NOTIFY_URL()}/api/notifications/emit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-tenant-id": tenantId, "x-user-id": "system" },
    body: JSON.stringify({ userId, type, title, body, entityType: "ticket", entityId }),
  }).then(() => undefined).catch(() => undefined);
}

/**
 * Apply a single escalation rule inside the caller's transaction. Returns true
 * when the rule was newly applied, false when the ledger already contains the
 * (rule_id, ticket_id) pair (idempotent skip).
 */
export async function applyEscalationRuleOnTx(
  tx: NodePgDatabase<typeof schema>,
  rule: typeof ticketEscalationRulesTable.$inferSelect,
  ticket: typeof ticketsTable.$inferSelect,
): Promise<boolean> {
  const inserted = await tx.insert(ticketEscalationsTable).values({
    tenantId: ticket.tenantId,
    ruleId: rule.id,
    ticketId: ticket.id,
  }).onConflictDoNothing().returning({ id: ticketEscalationsTable.id });
  if (inserted.length === 0) return false;

  const { newPriority, reassignedTo, escalatedToId } = parseEscalationActions(rule.actions);
  const updates: Record<string, unknown> = { escalatedAt: new Date(), updatedAt: new Date() };
  if (newPriority) updates["priority"] = newPriority;
  if (reassignedTo) updates["assignedToId"] = reassignedTo;
  if (escalatedToId) updates["escalatedToId"] = escalatedToId;

  await tx.update(ticketsTable).set(updates).where(eq(ticketsTable.id, ticket.id));

  await tx.insert(ticketRevisionsTable).values({
    tenantId: ticket.tenantId,
    ticketId: ticket.id,
    status: ticket.status,
    priority: (newPriority ?? ticket.priority) as typeof ticketsTable.$inferSelect["priority"],
    assigneeId: reassignedTo ?? ticket.assignedToId ?? null,
    changedBy: SYSTEM_USER_ID,
    reason: `auto-escalated by rule "${rule.name}"`,
  });
  return true;
}

/**
 * Apply a single escalation rule atomically (ledger + ticket update + revision
 * in one transaction) and emit notifications/audit/workflow events when applied.
 */
export async function applyEscalationRule(
  rule: typeof ticketEscalationRulesTable.$inferSelect,
  ticket: typeof ticketsTable.$inferSelect,
): Promise<void> {
  const client = await pool.connect();
  let applied: boolean;
  try {
    await client.query("BEGIN");
    const tx = drizzle(client, { schema });
    applied = await applyEscalationRuleOnTx(tx, rule, ticket);
    await client.query("COMMIT");
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch { /* original error wins */ }
    throw err;
  } finally {
    client.release();
  }
  if (!applied) return;

  const { newPriority, escalatedToId } = parseEscalationActions(rule.actions);
  if (escalatedToId) {
    void notify(
      ticket.tenantId,
      escalatedToId,
      "ticket_escalated",
      `Ticket ${ticket.ticketNumber} escalated`,
      `"${ticket.title}" was auto-escalated by rule "${rule.name}".`,
      ticket.id,
    );
  }

  void emitAuditEvent(ticket.tenantId, SYSTEM_USER_ID, "ESCALATE", "ticket", ticket.id, "operations-svc", "success", {
    ruleId: rule.id,
    ruleName: rule.name,
    ticketNumber: ticket.ticketNumber,
    priority: newPriority ?? ticket.priority,
  });
  void emitWorkflowEvent(ticket.tenantId, "ticket_escalated", {
    ticketId: ticket.id,
    ruleId: rule.id,
    ticketNumber: ticket.ticketNumber,
  }).catch(() => {});
  void publishPlatformEvent(ticket.tenantId, "ticket.escalated", "ticket", ticket.id, {
    ruleId: rule.id,
    ticketNumber: ticket.ticketNumber,
    priority: newPriority ?? ticket.priority,
  }, "operations-svc").catch(() => {});
}

/** Evaluate all active escalation rules against one open ticket. */
export async function evaluateEscalationForTicket(ticket: typeof ticketsTable.$inferSelect): Promise<void> {
  const rules = await db.query.ticketEscalationRulesTable.findMany({
    where: and(
      eq(ticketEscalationRulesTable.tenantId, ticket.tenantId),
      eq(ticketEscalationRulesTable.isActive, true),
    ),
  });
  for (const rule of rules) {
    if (ruleMatchesTicket(ticket, rule.conditions)) {
      await applyEscalationRule(rule, ticket);
    }
  }
}

/** Periodic auto-escalation engine: evaluate rules vs all open tickets. */
export async function evaluateAllEscalationRules(): Promise<void> {
  const openTickets = await db.query.ticketsTable.findMany({
    where: notInArray(ticketsTable.status, ["resolved", "closed"]),
  });
  for (const ticket of openTickets) {
    await evaluateEscalationForTicket(ticket);
  }
}
