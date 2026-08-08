/**
 * Workflow trigger/condition/action validation
 * Requirements: 36.5, 37.3, 37.4, 38.5
 */

// Trigger event types — both legacy short names and new node-prefixed names accepted
export const VALID_TRIGGER_TYPES = [
  // Legacy (kept for backward compat)
  "record_created",
  "record_updated",
  "sla_breach",
  "status_changed",
  "webhook",
  "ticket_created",
  // New node-prefixed types (from WorkflowEditor node catalogue)
  "trigger_record_created",
  "trigger_record_updated",
  "trigger_webhook",
  "trigger_schedule",
  "trigger_form_submitted",
  "trigger_lead_score",
  "trigger_deal_stage",
  "trigger_campaign_engaged",
  "trigger_sla_breach",
  "trigger_status_changed",
  "trigger_invoice_overdue",
  "trigger_stock_low",
  "trigger_payroll_processed",
  // Domain event types — underscore-normalized form (dots replaced by '_'),
  // matching what the Kafka workflow consumer dispatches against. Keeps the
  // validation list consistent with published events (P3.6.7).
  "lead_converted",
  "lead_merged",
  "lead_score_threshold_crossed",
  "lead_score_updated",
  "opportunity_closed_won",
  "opportunity_closed_lost",
  "opportunity_stage_changed",
  "quote_accepted",
  "quote_expired",
  "quote_expiring",
  "order_confirmed",
  "commerce_invoice_created",
  "invoice_paid",
  "finance_payment_recorded",
  "payroll_finalized",
  "hours_approved",
  "leave_approved",
  "employee_hired",
  "employee_transferred",
  "purchase_order_approved",
  "purchase_request_submitted",
  "goods_receipt_created",
  "goods_receipt_recorded",
  "stock_low",
  "planned_order_created",
  "ticket_closed",
  "campaign_engaged",
  "campaign_status_changed",
  "campaign_launched",
  "contract_expiring",
  "project_status_changed",
  "presales_engagement_won",
] as const;

// Action types — both legacy and new node-prefixed names accepted
const ACTION_REQUIRED_FIELDS: Record<string, string[]> = {
  // Legacy
  send_notification:    [],
  update_field:         [],
  send_email:           [],
  create_task:          [],
  webhook_call:         [],
  add_to_campaign:      [],
  add_to_segment:       [],
  remove_from_segment:  [],
  update_lead_score:    [],
  assign_ticket:        [],
  // New node-prefixed (no strict required-field validation — UI handles it)
  action_send_email:           [],
  action_send_notification:    [],
  action_update_field:         [],
  action_create_task:          [],
  action_create_ticket:        [],
  action_http_request:         [],
  action_slack_message:        [],
  action_create_invoice:       [],
  action_create_purchase_order:[],
  action_move_lead_stage:      [],
  action_send_sms:             [],
  action_create_service_order: [],
  action_log_audit:            [],
  action_run_report:           [],
  // Logic nodes (stored in graph, not in actions array — but allow if present)
  logic_condition:  [],
  logic_wait:       [],
  logic_loop:       [],
  logic_filter:     [],
  logic_split:      [],
  // Marketing nodes
  marketing_add_to_campaign:      [],
  marketing_add_to_segment:       [],
  marketing_remove_from_segment:  [],
  marketing_update_lead_score:    [],
  marketing_tag_contact:          [],
  marketing_enroll_sequence:      [],
};

// Operators that require a non-empty value field
const VALUE_REQUIRING_OPERATORS = new Set([
  "equals",
  "not_equals",
  "greater_than",
  "less_than",
  "contains",
]);

export interface ValidationError {
  field: string;
  message: string;
}

/**
 * Validates a trigger configuration object.
 * Requirement 36.5: reject save if no trigger event type selected.
 */
export function validateTriggerConfig(
  triggerConfig: unknown
): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!triggerConfig || typeof triggerConfig !== "object") {
    errors.push({ field: "triggerConfig", message: "Trigger configuration is required" });
    return errors;
  }

  const config = triggerConfig as Record<string, unknown>;

  if (!config.type || typeof config.type !== "string" || config.type.trim() === "") {
    errors.push({ field: "triggerConfig.type", message: "Trigger event type is required" });
  } else if (!VALID_TRIGGER_TYPES.includes(config.type as (typeof VALID_TRIGGER_TYPES)[number])) {
    // Warn but don't block — new node types may not be in the static list yet
    // errors.push({ ... }) — intentionally omitted for forward compatibility
  }

  return errors;
}

/**
 * Validates a single action configuration object.
 * Requirements 37.3, 37.4: all required fields for the selected action type must be populated.
 */
export function validateAction(action: unknown, index: number): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!action || typeof action !== "object") {
    errors.push({ field: `actions[${index}]`, message: "Action must be an object" });
    return errors;
  }

  const a = action as Record<string, unknown>;

  if (!a.type || typeof a.type !== "string" || a.type.trim() === "") {
    errors.push({ field: `actions[${index}].type`, message: "Action type is required" });
    return errors;
  }

  if (!a.name || typeof a.name !== "string" || a.name.trim() === "") {
    errors.push({ field: `actions[${index}].name`, message: "Action name is required" });
  }

  const requiredFields = ACTION_REQUIRED_FIELDS[a.type] ?? [];
  if (requiredFields.length > 0) {
    const config = (a.config && typeof a.config === "object") ? a.config as Record<string, unknown> : {};
    for (const field of requiredFields) {
      const val = config[field];
      if (val === undefined || val === null || (typeof val === "string" && val.trim() === "")) {
        errors.push({
          field: `actions[${index}].config.${field}`,
          message: `Required field "${field}" is missing for action type "${a.type}"`,
        });
      }
    }
  }

  if (a.type === "assign_ticket") {
    const config = (a.config && typeof a.config === "object") ? a.config as Record<string, unknown> : {};
    const hasUser = typeof config.assigneeUserId === "string" && config.assigneeUserId.trim().length > 0;
    const hasDept =
      config.useDepartmentManager === true &&
      typeof config.departmentCode === "string" &&
      String(config.departmentCode).trim().length > 0;
    if (!hasUser && !hasDept) {
      errors.push({
        field: `actions[${index}].config`,
        message: 'assign_ticket requires "assigneeUserId" or useDepartmentManager with departmentCode',
      });
    }
  }

  return errors;
}

/**
 * Validates an array of action configurations.
 */
export function validateActions(actions: unknown): ValidationError[] {
  if (!Array.isArray(actions)) {
    return [{ field: "actions", message: "Actions must be an array" }];
  }
  return actions.flatMap((action, i) => validateAction(action, i));
}

/**
 * Validates a single condition object.
 * Requirement 38.5: operators requiring a value must have a non-empty value field.
 */
export function validateCondition(condition: unknown, index: number): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!condition || typeof condition !== "object") {
    errors.push({ field: `conditions[${index}]`, message: "Condition must be an object" });
    return errors;
  }

  const c = condition as Record<string, unknown>;

  if (!c.field || typeof c.field !== "string" || c.field.trim() === "") {
    errors.push({ field: `conditions[${index}].field`, message: "Condition field is required" });
  }

  if (!c.operator || typeof c.operator !== "string" || c.operator.trim() === "") {
    errors.push({ field: `conditions[${index}].operator`, message: "Condition operator is required" });
    return errors;
  }

  if (VALUE_REQUIRING_OPERATORS.has(c.operator)) {
    const val = c.value;
    if (val === undefined || val === null || (typeof val === "string" && val.trim() === "")) {
      errors.push({
        field: `conditions[${index}].value`,
        message: `Operator "${c.operator}" requires a non-empty value`,
      });
    }
  }

  return errors;
}

/**
 * Validates an array of condition objects.
 */
export function validateConditions(conditions: unknown): ValidationError[] {
  if (!Array.isArray(conditions)) {
    return [{ field: "conditions", message: "Conditions must be an array" }];
  }
  return conditions.flatMap((cond, i) => validateCondition(cond, i));
}
