/**
 * AI Workflow Creation via Copilot — Task 3
 *
 * Implements create_workflow, update_workflow, list_workflows, trigger_workflow
 * actions and proactive workflow suggestion logic.
 *
 * Requirements: R3.1–R3.8
 */

import pino from "pino";
import type { CopilotContext } from "./records.js";

const logger = pino({ base: { service: "copilot-service", module: "workflow-actions" } });

const WORKFLOW_SERVICE_URL =
  process.env["WORKFLOW_SERVICE_URL"] ?? "http://localhost:3007";

function workflowBaseUrl(): string {
  return WORKFLOW_SERVICE_URL.replace(/\/$/, "");
}

// ── Valid values (mirrors workflow-service/src/engine/workflowValidation.ts) ──

export const VALID_TRIGGER_TYPES = [
  // Legacy
  "record_created", "record_updated", "status_changed", "sla_breach", "webhook", "ticket_created",
  // New node-prefixed
  "trigger_record_created", "trigger_record_updated", "trigger_webhook",
  "trigger_schedule", "trigger_form_submitted", "trigger_lead_score",
  "trigger_deal_stage", "trigger_campaign_engaged",
] as const;

export type TriggerType = (typeof VALID_TRIGGER_TYPES)[number];

export const VALID_ACTION_TYPES = [
  // Legacy
  "send_notification", "update_field", "send_email", "create_task",
  "webhook_call", "add_to_campaign", "add_to_segment", "remove_from_segment",
  "update_lead_score", "assign_ticket",
  // New node-prefixed
  "action_send_email", "action_send_notification", "action_update_field",
  "action_create_task", "action_create_ticket", "action_http_request",
  "action_slack_message", "action_create_invoice", "action_create_purchase_order",
  "action_move_lead_stage", "action_send_sms", "action_create_service_order",
  "action_log_audit", "action_run_report",
  // Marketing
  "marketing_add_to_campaign", "marketing_add_to_segment", "marketing_remove_from_segment",
  "marketing_update_lead_score", "marketing_tag_contact", "marketing_enroll_sequence",
  // Logic
  "logic_condition", "logic_wait", "logic_filter", "logic_split", "logic_loop",
] as const;

export type ActionType = (typeof VALID_ACTION_TYPES)[number];

export const VALID_CONDITION_OPERATORS = [
  "equals",
  "not_equals",
  "greater_than",
  "less_than",
  "contains",
  "is_empty",
  "is_not_empty",
] as const;

export type ConditionOperator = (typeof VALID_CONDITION_OPERATORS)[number];

// ── Types ─────────────────────────────────────────────────────────────────────

export interface TriggerConfig {
  type: TriggerType;
  entityType?: string;
  filters?: Record<string, unknown>;
}

export interface WorkflowCondition {
  field: string;
  operator: ConditionOperator;
  value?: string | number | boolean;
}

export interface WorkflowAction {
  type: ActionType;
  name: string;
  config: Record<string, unknown>;
}

export interface WorkflowDraft {
  name: string;
  triggerConfig: TriggerConfig;
  conditions: WorkflowCondition[];
  actions: WorkflowAction[];
}

export interface Workflow extends WorkflowDraft {
  id: string;
  tenantId: string;
  status: "draft" | "active" | "paused";
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowSummary {
  id: string;
  name: string;
  status: "draft" | "active" | "paused";
  triggerType?: string;
  actionCount: number;
  updatedAt: string;
}

export interface ExecutionResult {
  runId: string;
  workflowId: string;
  status: string;
  message: string;
}

export type WorkflowActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { type: string; message: string } };

// ── Helpers ───────────────────────────────────────────────────────────────────

async function safeFetch(
  url: string,
  options: RequestInit,
): Promise<{ ok: boolean; status: number; body: unknown }> {
  try {
    const res = await fetch(url, { ...options, signal: AbortSignal.timeout(8000) });
    let body: unknown = null;
    try { body = await res.json(); } catch { /* ignore */ }
    return { ok: res.ok, status: res.status, body };
  } catch (err) {
    logger.error({ err, url }, "HTTP request failed");
    return { ok: false, status: 0, body: null };
  }
}

function makeHeaders(ctx: CopilotContext): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "x-tenant-id": ctx.tenantId,
    "x-user-id": ctx.userId,
  };
}

// ── 3.2.1: NLP intent parsing ─────────────────────────────────────────────────

/** Maps a parsed trigger to the new node-prefixed type */
function resolveTriggerNodeType(text: string): string {
  if (/\b(form\s+submit|form\s+filled?|form\s+submitted?)\b/.test(text)) return "trigger_form_submitted";
  if (/\b(lead\s+score|score\s+threshold|score\s+crosses?)\b/.test(text)) return "trigger_lead_score";
  if (/\b(deal\s+stage|stage\s+changes?|opportunity\s+moves?|pipeline\s+stage)\b/.test(text)) return "trigger_deal_stage";
  if (/\b(campaign\s+engaged?|email\s+opened?|link\s+clicked?|campaign\s+click)\b/.test(text)) return "trigger_campaign_engaged";
  if (/\b(schedule|cron|every\s+day|every\s+week|daily|weekly|monthly)\b/.test(text)) return "trigger_schedule";
  if (/\b(webhook|http\s+call|external\s+event|incoming\s+request)\b/.test(text)) return "trigger_webhook";
  if (/\b(updated?|changed?|modified|edited|field\s+changes?)\b/.test(text)) return "trigger_record_updated";
  return "trigger_record_created";
}

/** Maps a parsed action keyword to the new node-prefixed type */
function _resolveActionNodeType(keyword: string): string {
  const k = keyword.toLowerCase();
  if (k.includes("email") || k.includes("mail")) return "action_send_email";
  if (k.includes("sms") || k.includes("text message")) return "action_send_sms";
  if (k.includes("slack")) return "action_slack_message";
  if (k.includes("notify") || k.includes("notification") || k.includes("alert")) return "action_send_notification";
  if (k.includes("task")) return "action_create_task";
  if (k.includes("ticket")) return "action_create_ticket";
  if (k.includes("invoice")) return "action_create_invoice";
  if (k.includes("purchase order") || k.includes("po ")) return "action_create_purchase_order";
  if (k.includes("lead stage") || k.includes("move lead") || k.includes("advance lead")) return "action_move_lead_stage";
  if (k.includes("service order")) return "action_create_service_order";
  if (k.includes("webhook") || k.includes("http") || k.includes("api call")) return "action_http_request";
  if (k.includes("update field") || k.includes("set field") || k.includes("update status")) return "action_update_field";
  if (k.includes("campaign")) return "marketing_add_to_campaign";
  if (k.includes("segment")) return "marketing_add_to_segment";
  if (k.includes("lead score") || k.includes("score points")) return "marketing_update_lead_score";
  if (k.includes("tag")) return "marketing_tag_contact";
  if (k.includes("sequence") || k.includes("nurture")) return "marketing_enroll_sequence";
  if (k.includes("report")) return "action_run_report";
  if (k.includes("audit") || k.includes("log")) return "action_log_audit";
  return "action_send_notification";
}

/** Build a minimal graph (nodes + edges) for the visual editor */
function buildGraph(
  triggerNodeType: string,
  triggerLabel: string,
  triggerConfig: Record<string, unknown>,
  actionNodes: Array<{ nodeType: string; label: string; config: Record<string, unknown> }>,
  hasCondition?: { field: string; operator: string; value: unknown },
): { nodes: unknown[]; edges: unknown[] } {
  const nodes: unknown[] = [];
  const edges: unknown[] = [];
  let xPos = 100;
  const yCenter = 200;

  // Trigger node
  const triggerId = "n-trigger";
  nodes.push({
    id: triggerId, type: "workflowNode",
    position: { x: xPos, y: yCenter },
    data: { nodeType: triggerNodeType, label: triggerLabel, config: triggerConfig, status: "idle" },
  });
  xPos += 320;

  let lastId = triggerId;
  let lastHandle = "out";

  // Optional condition node
  if (hasCondition) {
    const condId = "n-condition";
    nodes.push({
      id: condId, type: "workflowNode",
      position: { x: xPos, y: yCenter },
      data: {
        nodeType: "logic_condition", label: "Condition",
        config: { field: hasCondition.field, operator: hasCondition.operator, value: hasCondition.value },
        status: "idle",
      },
    });
    edges.push({ id: `e-${lastId}-${condId}`, source: lastId, sourceHandle: lastHandle, target: condId, targetHandle: "in", type: "workflow" });
    lastId = condId;
    lastHandle = "true";
    xPos += 320;
  }

  // Action nodes
  actionNodes.forEach((a, i) => {
    const nodeId = `n-action-${i}`;
    const yOffset = actionNodes.length > 1 ? (i - (actionNodes.length - 1) / 2) * 120 : 0;
    nodes.push({
      id: nodeId, type: "workflowNode",
      position: { x: xPos, y: yCenter + yOffset },
      data: { nodeType: a.nodeType, label: a.label, config: a.config, status: "idle" },
    });
    edges.push({ id: `e-${lastId}-${nodeId}-${i}`, source: lastId, sourceHandle: lastHandle, target: nodeId, targetHandle: "in", type: "workflow" });
    lastHandle = "out";
    lastId = nodeId;
  });

  return { nodes, edges };
}

/**
 * Parses a natural language workflow intent into a structured WorkflowDraft
 * using the new node-prefixed type system.
 */
export function parseWorkflowIntent(intent: string): WorkflowDraft {
  const text = intent.toLowerCase();

  // ── Trigger ────────────────────────────────────────────────────────────────
  const triggerNodeType = resolveTriggerNodeType(text);

  const entityMap: Record<string, string> = {
    lead: "lead", opportunity: "opportunity", deal: "opportunity",
    ticket: "ticket", task: "task", invoice: "invoice",
    order: "order", account: "account", contact: "contact",
    contract: "contract", quote: "quote", quotation: "quote",
  };
  let entityType: string | undefined;
  for (const [kw, entity] of Object.entries(entityMap)) {
    if (text.includes(kw)) { entityType = entity; break; }
  }

  // Build trigger config
  const triggerConfig: TriggerConfig = {
    type: triggerNodeType as TriggerType,
    ...(entityType && { entityType }),
  };

  // ── Conditions ─────────────────────────────────────────────────────────────
  const conditions: WorkflowCondition[] = [];
  const condPattern = /\bif\s+(\w+)\s+(?:is\s+)?(?:equals?\s+(?:to\s+)?)?["']?([^"',\s]+)["']?/gi;
  let m: RegExpExecArray | null;
  while ((m = condPattern.exec(intent)) !== null) {
    const field = m[1]?.toLowerCase() ?? "";
    const value = m[2] ?? "";
    if (field && value && !["a", "the", "an"].includes(field)) {
      conditions.push({ field, operator: "equals", value });
    }
  }
  const cmpMatch = intent.match(/\b(\w+)\s*(>|>=|<|<=)\s*([\d.]+)/);
  if (cmpMatch) {
    const [, field, op, value] = cmpMatch;
    if (field && value) {
      conditions.push({ field: field.toLowerCase(), operator: (op === ">" || op === ">=") ? "greater_than" : "less_than", value: parseFloat(value) });
    }
  }

  // ── Actions ────────────────────────────────────────────────────────────────
  const actionDefs: Array<{ nodeType: string; label: string; config: Record<string, unknown> }> = [];

  if (/\b(notify|notification|alert)\b/.test(text)) {
    const recipientMatch = intent.match(/notify\s+(?:the\s+)?(\w+(?:\s+\w+)?)/i);
    const recipient = recipientMatch?.[1] ?? "owner";
    actionDefs.push({
      nodeType: "action_send_notification",
      label: "Send Notification",
      config: { recipients: `{{record.${recipient.toLowerCase().replace(/\s+/g, ".")}Id}}`, message: `Workflow triggered: ${entityType ?? "record"} event` },
    });
  }

  if (/\b(send\s+(?:an?\s+)?email|email\s+the|mail)\b/.test(text)) {
    actionDefs.push({
      nodeType: "action_send_email",
      label: "Send Email",
      config: { to: "{{record.email}}", subject: `Update on your ${entityType ?? "record"}`, body: "Please review the latest update." },
    });
  }

  if (/\b(send\s+(?:an?\s+)?sms|text\s+message)\b/.test(text)) {
    actionDefs.push({
      nodeType: "action_send_sms",
      label: "Send SMS",
      config: { to: "{{record.phone}}", message: `Update on your ${entityType ?? "record"}` },
    });
  }

  if (/\b(create\s+(?:a\s+)?task|assign\s+task|add\s+task)\b/.test(text)) {
    actionDefs.push({
      nodeType: "action_create_task",
      label: "Create Task",
      config: { title: `Follow up on ${entityType ?? "record"}`, ownerId: "{{record.ownerId}}", priority: "medium" },
    });
  }

  if (/\b(create\s+(?:a\s+)?ticket|open\s+(?:a\s+)?ticket)\b/.test(text)) {
    actionDefs.push({
      nodeType: "action_create_ticket",
      label: "Create Ticket",
      config: { title: `Issue with ${entityType ?? "record"}`, priority: "medium" },
    });
  }

  if (/\b(update\s+(?:the\s+)?(?:field|status|stage|value))\b/.test(text)) {
    const fieldMatch = intent.match(/update\s+(?:the\s+)?(\w+)\s+(?:to|field)/i);
    const valueMatch = intent.match(/(?:\bto\b|=)\s+["']?([^"',\s]+)["']?/i);
    actionDefs.push({
      nodeType: "action_update_field",
      label: "Update Field",
      config: { resourceType: entityType ?? "record", resourceId: "{{record.id}}", field: fieldMatch?.[1]?.toLowerCase() ?? "status", value: valueMatch?.[1] ?? "updated" },
    });
  }

  if (/\b(move\s+(?:lead\s+)?stage|advance\s+(?:the\s+)?lead)\b/.test(text)) {
    const stageMatch = intent.match(/(?:to|stage)\s+["']?(\w+)["']?/i);
    actionDefs.push({
      nodeType: "action_move_lead_stage",
      label: "Move Lead Stage",
      config: { leadId: "{{record.id}}", stage: stageMatch?.[1]?.toLowerCase() ?? "qualified" },
    });
  }

  if (/\b(webhook|call\s+(?:an?\s+)?(?:api|endpoint|url))\b/.test(text)) {
    const urlMatch = intent.match(/https?:\/\/[^\s"']+/);
    actionDefs.push({
      nodeType: "action_http_request",
      label: "HTTP Request",
      config: { url: urlMatch?.[0] ?? "https://example.com/webhook", method: "POST", payload: { event: "{{trigger.type}}", record: "{{record}}" } },
    });
  }

  if (/\b(add\s+to\s+campaign|enroll\s+in\s+campaign)\b/.test(text)) {
    actionDefs.push({
      nodeType: "marketing_add_to_campaign",
      label: "Add to Campaign",
      config: { campaignId: "", memberId: "{{record.id}}", memberType: entityType === "contact" ? "contact" : "lead" },
    });
  }

  if (/\b(add\s+to\s+segment)\b/.test(text)) {
    actionDefs.push({
      nodeType: "marketing_add_to_segment",
      label: "Add to Segment",
      config: { segmentId: "", memberId: "{{record.id}}" },
    });
  }

  if (/\b(update\s+(?:lead\s+)?score|add\s+(?:\d+\s+)?points?)\b/.test(text)) {
    const pointsMatch = intent.match(/(\d+)\s+points?/i);
    actionDefs.push({
      nodeType: "marketing_update_lead_score",
      label: "Update Lead Score",
      config: { leadId: "{{record.id}}", modelId: "default", points: pointsMatch ? parseInt(pointsMatch[1]) : 10, reason: "Workflow triggered" },
    });
  }

  if (/\b(enroll\s+in\s+sequence|add\s+to\s+(?:nurture\s+)?sequence)\b/.test(text)) {
    actionDefs.push({
      nodeType: "marketing_enroll_sequence",
      label: "Enroll in Sequence",
      config: { sequenceId: "", contactId: "{{record.id}}" },
    });
  }

  if (/\b(wait|delay|pause\s+for)\b/.test(text)) {
    const durationMatch = intent.match(/(\d+)\s+(minute|hour|day)s?/i);
    actionDefs.push({
      nodeType: "logic_wait",
      label: "Wait",
      config: { duration: durationMatch ? parseInt(durationMatch[1]) : 1, unit: (durationMatch?.[2]?.toLowerCase() ?? "hour") + "s" },
    });
  }

  // Default if nothing matched
  if (actionDefs.length === 0) {
    actionDefs.push({
      nodeType: "action_send_notification",
      label: "Notify Owner",
      config: { recipients: "{{record.ownerId}}", message: `Automated workflow triggered for ${entityType ?? "record"}` },
    });
  }

  // ── Workflow name ──────────────────────────────────────────────────────────
  const nameMatch = intent.match(/(?:called?|named?)\s+["']?([^"',\n]+?)["']?(?:\s*$|,)/i);
  const triggerLabel = triggerNodeType.replace("trigger_", "").replace(/_/g, " ");
  const actionLabel = actionDefs[0]?.nodeType.replace(/^(action_|marketing_|logic_)/, "").replace(/_/g, " ") ?? "notify";
  const name = nameMatch?.[1]?.trim()
    ?? `${triggerLabel} → ${actionLabel}${entityType ? ` (${entityType})` : ""}`;

  // ── Build graph ────────────────────────────────────────────────────────────
  const firstCondition = conditions[0];
  const graph = buildGraph(
    triggerNodeType,
    triggerLabel.replace(/\b\w/g, c => c.toUpperCase()),
    triggerConfig as unknown as Record<string, unknown>,
    actionDefs,
    firstCondition ? { field: firstCondition.field, operator: firstCondition.operator, value: firstCondition.value } : undefined,
  );

  // Map actionDefs to legacy WorkflowAction format for the actions[] field
  const actions: WorkflowAction[] = actionDefs.map(a => ({
    type: a.nodeType as ActionType,
    name: a.label,
    config: a.config,
  }));

  return { name, triggerConfig, conditions, actions, graph } as WorkflowDraft & { graph: unknown };
}

// ── 3.2.2 + 3.2.3: create_workflow ───────────────────────────────────────────

/**
 * Parses NL intent, builds a valid workflow payload, and calls workflow-service POST.
 * Tasks 3.2.1, 3.2.2, 3.2.3
 */
export async function createWorkflow(
  ctx: CopilotContext,
  intent: string,
): Promise<WorkflowActionResult<{ workflow: Workflow; confirmationMessage: string }>> {
  // 3.2.1 — Parse NL intent
  const draft = parseWorkflowIntent(intent);

  // 3.2.2 — Build valid workflow JSON payload
  const draftWithGraph = draft as WorkflowDraft & { graph?: unknown };
  const payload = {
    name: draft.name,
    status: "draft" as const,
    triggerConfig: draft.triggerConfig,
    conditions: draft.conditions,
    actions: draft.actions,
    ...(draftWithGraph.graph ? { graph: draftWithGraph.graph } : {}),
  };

  // 3.2.3 — Call workflow-service (mounts routes at service root, not /workflows)
  const result = await safeFetch(`${workflowBaseUrl()}/`, {
    method: "POST",
    headers: makeHeaders(ctx),
    body: JSON.stringify(payload),
  });

  if (!result.ok) {
    const errBody = result.body as Record<string, unknown> | null;
    const detail = errBody?.["error"] ?? `HTTP ${result.status}`;
    return {
      ok: false,
      error: {
        type: "api_error",
        message: `Failed to create workflow: ${detail}`,
      },
    };
  }

  const workflow = result.body as Workflow;
  return {
    ok: true,
    data: {
      workflow,
      confirmationMessage: `Workflow created: [${workflow.name}](/workflows/${workflow.id}) (status: draft). Activate it when you're ready.`,
    },
  };
}

// ── 3.3: update_workflow ──────────────────────────────────────────────────────

/**
 * Retrieves the current workflow definition, applies NL changes, and PATCHes it.
 * Tasks 3.3.1, 3.3.2, 3.3.3
 */
export async function updateWorkflow(
  ctx: CopilotContext,
  workflowIdOrName: string,
  changes: string,
): Promise<WorkflowActionResult<{ workflow: Workflow; confirmationMessage: string }>> {
  // 3.3.1 — Retrieve current workflow by ID or name
  let workflowId = workflowIdOrName;

  // If it looks like a name (not a UUID), search by listing
  if (!/^[0-9a-f-]{36}$/i.test(workflowIdOrName)) {
    const listResult = await safeFetch(`${workflowBaseUrl()}/`, {
      headers: makeHeaders(ctx),
    });
    if (!listResult.ok) {
      return { ok: false, error: { type: "api_error", message: "Failed to list workflows." } };
    }
    const workflows = listResult.body as Workflow[];
    const found = workflows.find(
      (w) => w.name.toLowerCase() === workflowIdOrName.toLowerCase(),
    );
    if (!found) {
      return {
        ok: false,
        error: { type: "not_found", message: `No workflow found with name "${workflowIdOrName}".` },
      };
    }
    workflowId = found.id;
  }

  // Fetch current definition
  const getResult = await safeFetch(`${workflowBaseUrl()}/${workflowId}`, {
    headers: makeHeaders(ctx),
  });
  if (!getResult.ok) {
    return { ok: false, error: { type: "not_found", message: `Workflow "${workflowIdOrName}" not found.` } };
  }

  const current = getResult.body as Workflow;

  // 3.3.2 — Apply NL changes to the workflow definition
  const changesText = changes.toLowerCase();
  const patch: Partial<WorkflowDraft & { name?: string; status?: string }> = {};

  // Name change
  const nameMatch = changes.match(/rename\s+(?:it\s+)?(?:to\s+)?["']?([^"',\n]+?)["']?(?:\s*$|,)/i);
  if (nameMatch?.[1]) patch.name = nameMatch[1].trim();

  // Status change
  if (/\b(activate|enable|turn\s+on)\b/.test(changesText)) patch.status = "active";
  if (/\b(pause|disable|turn\s+off|deactivate)\b/.test(changesText)) patch.status = "paused";

  // Trigger change
  for (const triggerType of VALID_TRIGGER_TYPES) {
    if (changesText.includes(triggerType.replace(/_/g, " "))) {
      patch.triggerConfig = { ...current.triggerConfig, type: triggerType };
      break;
    }
  }

  // Add action
  if (/\b(add\s+(?:an?\s+)?action|also\s+(?:notify|email|create\s+task))\b/.test(changesText)) {
    const newDraft = parseWorkflowIntent(changes);
    if (newDraft.actions.length > 0) {
      patch.actions = [...(current.actions ?? []), ...newDraft.actions];
    }
  }

  // Add condition
  if (/\b(add\s+(?:a\s+)?condition|only\s+if|when\s+\w+\s+(?:is|equals?))\b/.test(changesText)) {
    const newDraft = parseWorkflowIntent(changes);
    if (newDraft.conditions.length > 0) {
      patch.conditions = [...(current.conditions ?? []), ...newDraft.conditions];
    }
  }

  if (Object.keys(patch).length === 0) {
    return {
      ok: false,
      error: {
        type: "ambiguous_change",
        message: "I couldn't determine what to change. Try specifying: rename, activate/pause, add action, or add condition.",
      },
    };
  }

  // 3.3.3 — Call workflow-service PATCH /workflows/:id
  const patchResult = await safeFetch(`${workflowBaseUrl()}/${workflowId}`, {
    method: "PATCH",
    headers: makeHeaders(ctx),
    body: JSON.stringify(patch),
  });

  if (!patchResult.ok) {
    const errBody = patchResult.body as Record<string, unknown> | null;
    return {
      ok: false,
      error: { type: "api_error", message: `Failed to update workflow: ${errBody?.["error"] ?? `HTTP ${patchResult.status}`}` },
    };
  }

  const updated = patchResult.body as Workflow;
  return {
    ok: true,
    data: {
      workflow: updated,
      confirmationMessage: `Workflow updated: [${updated.name}](/workflows/${updated.id})`,
    },
  };
}

// ── 3.4: list_workflows ───────────────────────────────────────────────────────

/**
 * Lists workflows for the current tenant/user and returns a formatted summary.
 * Tasks 3.4.1, 3.4.2
 */
export async function listWorkflows(
  ctx: CopilotContext,
): Promise<WorkflowActionResult<{ workflows: WorkflowSummary[]; formattedSummary: string }>> {
  // 3.4.1 — Call workflow-service list endpoint filtered by tenant and user
  const result = await safeFetch(`${workflowBaseUrl()}/`, {
    headers: makeHeaders(ctx),
  });

  if (!result.ok) {
    return { ok: false, error: { type: "api_error", message: "Failed to retrieve workflows." } };
  }

  const raw = result.body as Workflow[];

  // 3.4.2 — Build formatted summary of active and draft workflows
  const summaries: WorkflowSummary[] = raw.map((w) => ({
    id: w.id,
    name: w.name,
    status: w.status,
    triggerType: w.triggerConfig?.type,
    actionCount: w.actions?.length ?? 0,
    updatedAt: w.updatedAt,
  }));

  const active = summaries.filter((w) => w.status === "active");
  const drafts = summaries.filter((w) => w.status === "draft");
  const paused = summaries.filter((w) => w.status === "paused");

  const formatList = (items: WorkflowSummary[]) =>
    items.map((w) => `- [${w.name}](/workflows/${w.id}) — trigger: \`${w.triggerType ?? "none"}\`, ${w.actionCount} action(s)`).join("\n");

  const lines: string[] = [];
  if (active.length) lines.push(`**Active (${active.length})**\n${formatList(active)}`);
  if (drafts.length) lines.push(`**Draft (${drafts.length})**\n${formatList(drafts)}`);
  if (paused.length) lines.push(`**Paused (${paused.length})**\n${formatList(paused)}`);

  const formattedSummary = lines.length
    ? lines.join("\n\n")
    : "No workflows found. Say \"create a workflow\" to get started.";

  return { ok: true, data: { workflows: summaries, formattedSummary } };
}

// ── 3.5: trigger_workflow ─────────────────────────────────────────────────────

/**
 * Manually triggers a workflow by ID with a user-supplied payload.
 * Tasks 3.5.1, 3.5.2
 */
export async function triggerWorkflow(
  ctx: CopilotContext,
  workflowId: string,
  payload: Record<string, unknown>,
): Promise<WorkflowActionResult<ExecutionResult>> {
  // 3.5.1 — Accept workflow ID and user-supplied payload
  // 3.5.2 — Call workflow-service trigger endpoint (POST /workflows/:id/run)
  const result = await safeFetch(`${workflowBaseUrl()}/${workflowId}/run`, {
    method: "POST",
    headers: makeHeaders(ctx),
    body: JSON.stringify(payload),
  });

  if (!result.ok) {
    if (result.status === 404) {
      return { ok: false, error: { type: "not_found", message: `Workflow "${workflowId}" not found.` } };
    }
    return { ok: false, error: { type: "api_error", message: `Failed to trigger workflow: HTTP ${result.status}` } };
  }

  const run = result.body as { id: string; workflowId: string; status: string; outputJson?: Record<string, unknown> };
  return {
    ok: true,
    data: {
      runId: run.id,
      workflowId: run.workflowId,
      status: run.status,
      message: (run.outputJson?.["message"] as string) ?? `Workflow executed successfully (run: ${run.id})`,
    },
  };
}

// ── 3.6: Proactive workflow suggestion ───────────────────────────────────────

export interface EntityContext {
  entityType?: string;
  entityId?: string;
  lastActivityDays?: number;
  isOverdue?: boolean;
  daysOverdue?: number;
  status?: string;
  [key: string]: unknown;
}

export interface WorkflowSuggestion {
  reason: string;
  suggestedName: string;
  suggestedIntent: string;
  offerMessage: string;
}

/**
 * Detects stalled deals, overdue invoices, or inactive leads in entity context
 * and returns a proactive workflow suggestion.
 *
 * Tasks 3.6.1, 3.6.2
 */
export function detectProactiveSuggestion(
  entityContext: EntityContext,
): WorkflowSuggestion | null {
  const { entityType, lastActivityDays, isOverdue, daysOverdue, status } = entityContext;

  // 3.6.1 — Detect stalled deal
  if (
    entityType === "opportunity" &&
    typeof lastActivityDays === "number" &&
    lastActivityDays >= 14
  ) {
    return {
      reason: `This deal has had no activity for ${lastActivityDays} days.`,
      suggestedName: "Stalled Deal Follow-up Reminder",
      suggestedIntent: `When an opportunity has no activity for 14 days, notify the owner and create a follow-up task`,
      offerMessage: `This deal looks stalled (${lastActivityDays} days without activity). I can create a workflow that automatically notifies the owner and creates a follow-up task when a deal goes quiet. Want me to set that up?`,
    };
  }

  // 3.6.1 — Detect overdue invoice
  if (
    (entityType === "invoice" || entityType === "commerce_invoice") &&
    (isOverdue === true || (typeof daysOverdue === "number" && daysOverdue > 0))
  ) {
    const days = daysOverdue ?? 1;
    return {
      reason: `This invoice is ${days} day(s) overdue.`,
      suggestedName: "Overdue Invoice Payment Reminder",
      suggestedIntent: `When an invoice becomes overdue, send an email reminder to the customer and notify the account manager`,
      offerMessage: `This invoice is overdue by ${days} day(s). I can create a workflow that automatically sends payment reminders when invoices go past due. Want me to set that up?`,
    };
  }

  // 3.6.1 — Detect inactive lead
  if (
    entityType === "lead" &&
    typeof lastActivityDays === "number" &&
    lastActivityDays >= 30
  ) {
    return {
      reason: `This lead has been inactive for ${lastActivityDays} days.`,
      suggestedName: "Inactive Lead Re-engagement",
      suggestedIntent: `When a lead has no activity for 30 days, notify the owner and update the lead status to review`,
      offerMessage: `This lead hasn't been updated in ${lastActivityDays} days. I can create a workflow to automatically flag inactive leads for review or re-engagement. Want me to set that up?`,
    };
  }

  // 3.6.1 — Detect stalled lead (status stuck)
  if (entityType === "lead" && status === "new" && typeof lastActivityDays === "number" && lastActivityDays >= 7) {
    return {
      reason: `This lead has been in "new" status for ${lastActivityDays} days without qualification.`,
      suggestedName: "Unqualified Lead Alert",
      suggestedIntent: `When a lead stays in new status for 7 days, notify the sales manager`,
      offerMessage: `This lead has been sitting as "new" for ${lastActivityDays} days. I can create a workflow to alert the sales manager when leads aren't qualified promptly. Want me to set that up?`,
    };
  }

  return null;
}

// ── Exported action map ───────────────────────────────────────────────────────

export const workflowActions = {
  create_workflow: createWorkflow,
  update_workflow: updateWorkflow,
  list_workflows: listWorkflows,
  trigger_workflow: triggerWorkflow,
};
