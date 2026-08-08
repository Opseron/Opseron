/**
 * Pure, DB-free escalation rule logic (P3.6.6 gap 3) — separated from
 * escalationEngine.ts so it can be unit-tested without a database or any
 * service dependencies. escalationEngine.ts re-exports these.
 */

export const SYSTEM_USER_ID = "00000000-0000-0000-0000-000000000000";

export const VALID_PRIORITIES = ["low", "medium", "high", "critical"] as const;

export interface EscalationCondition {
  field: string;
  operator: string;
  value: unknown;
}

export interface EscalationAction {
  type: string;
  priority?: string;
  assignedToId?: string;
  userId?: string;
}

export interface TicketEscalationInput {
  createdAt: Date;
  priority: string;
  slaBreached?: boolean | null;
}

export interface ParsedEscalationActions {
  newPriority?: string;
  reassignedTo?: string | null;
  escalatedToId?: string | null;
}

export function ticketAgeHours(createdAt: Date): number {
  return (Date.now() - new Date(createdAt).getTime()) / 3_600_000;
}

/**
 * Evaluate an escalation rule's conditions against a single ticket.
 * Pure function — unit tested without a DB.
 */
export function ruleMatchesTicket(
  ticket: TicketEscalationInput,
  rawConditions: unknown,
): boolean {
  const conditions = Array.isArray(rawConditions) ? (rawConditions as EscalationCondition[]) : [];
  if (conditions.length === 0) return false;
  for (const c of conditions) {
    const target = String(c.value ?? "");
    if (c.field === "age_hours") {
      const age = ticketAgeHours(ticket.createdAt);
      const tv = Number(target);
      if (Number.isNaN(tv)) return false;
      if (c.operator === "gt") { if (!(age > tv)) return false; }
      else if (c.operator === "lt") { if (!(age < tv)) return false; }
      // wave-2: strict float equality was effectively never true. Match within
      // one minute (≈0.0167 hours) so `age_hours eq N` is actually reachable.
      else if (c.operator === "eq") { if (!(Math.abs(age - tv) <= 1 / 60)) return false; }
      else return false;
    } else if (c.field === "priority") {
      if (c.operator !== "eq" || ticket.priority !== target) return false;
    } else if (c.field === "sla_breached") {
      const want = target === "true" || target === "1";
      if (Boolean(ticket.slaBreached) !== want) return false;
    } else {
      return false;
    }
  }
  return true;
}

/** Resolve a rule's actions into concrete ticket updates. Pure function. */
export function parseEscalationActions(
  rawActions: unknown,
): ParsedEscalationActions {
  const actions = Array.isArray(rawActions) ? (rawActions as EscalationAction[]) : [];
  let newPriority: string | undefined;
  let reassignedTo: string | null = null;
  let escalatedToId: string | null = null;
  for (const a of actions) {
    if (a.type === "change_priority" && a.priority && (VALID_PRIORITIES as readonly string[]).includes(a.priority)) {
      newPriority = a.priority;
    } else if (a.type === "reassign" && a.assignedToId) {
      reassignedTo = a.assignedToId;
      escalatedToId = a.assignedToId;
    } else if (a.type === "notify" && a.userId) {
      escalatedToId = escalatedToId ?? a.userId;
    }
  }
  return { newPriority, reassignedTo, escalatedToId };
}
