import type { LeadAssignmentRule } from "../../schema/index.js";

/* ── Condition evaluation (pure, shared by assignment-rules router + POST /) ── */

export interface LeadAssignmentCondition {
  field: string;
  operator: "eq" | "neq" | "contains" | "gt" | "lt" | "in";
  value: unknown;
}

const OPERATOR_ALIASES: Record<string, LeadAssignmentCondition["operator"]> = {
  equals: "eq",
  not_equals: "neq",
  greater_than: "gt",
  less_than: "lt",
};

function normalizeOperator(operator: unknown): LeadAssignmentCondition["operator"] {
  const s = String(operator ?? "").toLowerCase();
  return (OPERATOR_ALIASES[s] ?? s) as LeadAssignmentCondition["operator"];
}

export function evaluateCondition(condition: LeadAssignmentCondition, lead: Record<string, unknown>): boolean {
  const leadValue = lead[condition.field];
  const condValue = condition.value;

  switch (condition.operator) {
    case "eq":
      return String(leadValue ?? "").toLowerCase() === String(condValue ?? "").toLowerCase();
    case "neq":
      return String(leadValue ?? "").toLowerCase() !== String(condValue ?? "").toLowerCase();
    case "contains":
      return String(leadValue ?? "").toLowerCase().includes(String(condValue ?? "").toLowerCase());
    case "gt":
      return Number(leadValue) > Number(condValue);
    case "lt":
      return Number(leadValue) < Number(condValue);
    case "in":
      if (Array.isArray(condValue)) {
        return condValue.map(v => String(v).toLowerCase()).includes(String(leadValue ?? "").toLowerCase());
      }
      return false;
    default:
      return false;
  }
}

/**
 * Coerce persisted `conditions` into a flat condition array.
 *
 * Legacy/demo rules may store conditions as a JSONB object rather than an
 * array. Accepted shapes:
 *   - `[{ field, operator, value }, ...]`          (canonical)
 *   - `{ field, operator, value }`                 (single condition object)
 *   - `{ fieldName: value, ... }`                  (map shorthand → eq)
 *   - `[{...}, {fieldName: value}, ...]`           (mixed array)
 */
export function normalizeConditions(conditions: unknown): LeadAssignmentCondition[] {
  if (!Array.isArray(conditions)) {
    if (conditions && typeof conditions === "object") {
      const obj = conditions as Record<string, unknown>;
      if (typeof obj.field === "string") {
        return [{ ...(obj as unknown as LeadAssignmentCondition), operator: normalizeOperator(obj.operator) }];
      }
      return Object.entries(obj).map(([field, value]) => ({ field, operator: "eq" as const, value }));
    }
    return [];
  }
  const out: LeadAssignmentCondition[] = [];
  for (const entry of conditions) {
    if (Array.isArray(entry)) {
      out.push(...normalizeConditions(entry));
    } else if (entry && typeof entry === "object") {
      const obj = entry as Record<string, unknown>;
      if (typeof obj.field === "string") {
        out.push({ ...(obj as unknown as LeadAssignmentCondition), operator: normalizeOperator(obj.operator) });
      } else {
        out.push(...Object.entries(obj).map(([field, value]) => ({ field, operator: "eq" as const, value })));
      }
    }
  }
  return out;
}

export function ruleMatchesLead(conditions: unknown, lead: Record<string, unknown>): boolean {
  const normalized = normalizeConditions(conditions);
  if (normalized.length === 0) return true; // no conditions = matches all
  return normalized.every(c => evaluateCondition(c, lead));
}

/**
 * Fair round-robin picker.
 *
 * ownerCounts: open-lead count per owner (lower = more available).
 * Skips the most recently assigned rep (rule.lastAssignee) when there is more
 * than one equally-available candidate, then ties are broken deterministically
 * by owner id (stable ordering). Falls back to the caller's default when the
 * pool is empty.
 */
export function pickRoundRobinAssignee(
  rule: Pick<LeadAssignmentRule, "lastAssignee">,
  ownerCounts: Record<string, number>,
  fallbackAssignee: string | null
): string | null {
  const entries = Object.entries(ownerCounts);
  if (entries.length === 0) return fallbackAssignee;

  const minCount = Math.min(...entries.map(([, count]) => count));
  const candidates = entries.filter(([, count]) => count === minCount);

  if (candidates.length === 1) return candidates[0]![0];

  const nonLast = candidates.filter(([ownerId]) => ownerId !== rule.lastAssignee);
  const pool = nonLast.length > 0 ? nonLast : candidates;
  pool.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return pool[0]![0];
}

export interface AssignmentEvaluation {
  matched: boolean;
  rule: {
    id: string;
    name: string;
    priority: number | null;
    method: string | null;
    assignTo: string | null;
  } | null;
  assigneeId: string | null;
}

/**
 * Evaluate tenant assignment rules against a lead (lowest priority number
 * wins; `specific` rules assign `assignTo`, `round_robin` rules pick the
 * least-loaded owner skipping the last assigned rep).
 */
export function evaluateAssignment(
  rules: Array<Pick<LeadAssignmentRule, "id" | "name" | "priority" | "method" | "assignTo" | "conditions" | "lastAssignee">>,
  lead: Record<string, unknown>,
  ownerCounts: Record<string, number>,
  fallbackAssignee: string | null
): AssignmentEvaluation {
  for (const rule of rules) {
    if (!ruleMatchesLead(rule.conditions, lead)) continue;
    if (rule.method === "specific") {
      return {
        matched: true,
        rule: { id: rule.id, name: rule.name, priority: rule.priority, method: rule.method, assignTo: rule.assignTo },
        assigneeId: rule.assignTo,
      };
    }
    const assigneeId = pickRoundRobinAssignee(rule, ownerCounts, fallbackAssignee);
    return {
      matched: true,
      rule: { id: rule.id, name: rule.name, priority: rule.priority, method: rule.method, assignTo: rule.assignTo },
      assigneeId,
    };
  }
  return { matched: false, rule: null, assigneeId: null };
}
