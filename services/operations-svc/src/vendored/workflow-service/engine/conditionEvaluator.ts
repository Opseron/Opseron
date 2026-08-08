/**
 * Condition evaluator for the Workflow Engine.
 *
 * Supports operators: equals, not_equals, greater_than, less_than, contains, is_empty
 * Supports compound conditions with AND / OR logical operators.
 *
 * Requirements: 27.1, 27.2, 27.3, 27.4, 27.5
 */

export type ConditionOperator =
  | "equals"
  | "not_equals"
  | "greater_than"
  | "less_than"
  | "contains"
  | "is_empty"
  // Legacy aliases used by triggerRegistry filters
  | "eq"
  | "neq"
  | "gt"
  | "lt";

export type LogicalOperator = "AND" | "OR";

export interface Condition {
  field: string;
  operator: ConditionOperator;
  value?: unknown;
  /** Logical operator connecting this condition to the previous one. Ignored for the first condition. */
  logicalOp?: LogicalOperator;
}

export interface ConditionEvaluationResult {
  passed: boolean;
  /** Index of the first failing condition, or -1 if all passed */
  firstFailingIndex: number;
}

/**
 * Evaluate a single condition against a payload.
 */
function evaluateSingle(condition: Condition, payload: Record<string, unknown>): boolean {
  const actual = payload[condition.field];

  switch (condition.operator) {
    case "equals":
    case "eq":
      return actual === condition.value;

    case "not_equals":
    case "neq":
      return actual !== condition.value;

    case "greater_than":
    case "gt":
      if (typeof actual === "number" && typeof condition.value === "number") {
        return actual > condition.value;
      }
      if (typeof actual === "string" && typeof condition.value === "string") {
        return actual > condition.value;
      }
      return false;

    case "less_than":
    case "lt":
      if (typeof actual === "number" && typeof condition.value === "number") {
        return actual < condition.value;
      }
      if (typeof actual === "string" && typeof condition.value === "string") {
        return actual < condition.value;
      }
      return false;

    case "contains":
      if (typeof actual === "string" && typeof condition.value === "string") {
        return actual.includes(condition.value);
      }
      if (Array.isArray(actual)) {
        return actual.includes(condition.value);
      }
      return false;

    case "is_empty":
      if (actual === null || actual === undefined) return true;
      if (typeof actual === "string") return actual.trim().length === 0;
      if (Array.isArray(actual)) return actual.length === 0;
      return false;

    default:
      // Unknown operator — treat as passing to avoid blocking workflows
      return true;
  }
}

/**
 * Evaluate a list of conditions against a payload using AND/OR logic.
 *
 * - An empty condition list is treated as passing (no conditions = always proceed).
 * - The first condition's `logicalOp` is ignored.
 * - Subsequent conditions use their `logicalOp` (defaults to "AND") to combine
 *   with the running result.
 *
 * Returns a result object indicating whether all conditions passed and, if not,
 * the index of the first failing condition.
 */
export function evaluateConditions(
  conditions: Condition[],
  payload: Record<string, unknown>
): ConditionEvaluationResult {
  if (!conditions || conditions.length === 0) {
    return { passed: true, firstFailingIndex: -1 };
  }

  let result = evaluateSingle(conditions[0]!, payload);
  let firstFailingIndex = result ? -1 : 0;

  for (let i = 1; i < conditions.length; i++) {
    const cond = conditions[i]!;
    const match = evaluateSingle(cond, payload);
    const logicalOp: LogicalOperator = cond.logicalOp ?? "AND";

    if (logicalOp === "OR") {
      result = result || match;
    } else {
      result = result && match;
    }

    if (!result && firstFailingIndex === -1) {
      firstFailingIndex = i;
    }
  }

  return { passed: result, firstFailingIndex };
}
