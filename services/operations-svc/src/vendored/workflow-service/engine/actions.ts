import crypto from "crypto";

export interface ActionContext {
  instanceId: string;
  workflowId: string;
  tenantId: string;
  stepId: string;
  context: Record<string, unknown>;
}

export interface ActionResult {
  success: boolean;
  output: Record<string, unknown>;
  error?: string;
}

export type ActionHandler = (config: Record<string, unknown>, ctx: ActionContext) => Promise<ActionResult>;
export type RollbackHandler = (config: Record<string, unknown>, ctx: ActionContext, output: Record<string, unknown>) => Promise<void>;

interface ActionRegistration {
  execute: ActionHandler;
  rollback?: RollbackHandler;
}

const registry = new Map<string, ActionRegistration>();

export function registerAction(type: string, handler: ActionRegistration): void {
  registry.set(type, handler);
}

export function getAction(type: string): ActionRegistration | undefined {
  return registry.get(type);
}

export function getRegisteredActionTypes(): string[] {
  return [...registry.keys()];
}

const NOTIFICATION_SVC = (process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010").replace(/\/+$/, "");

async function executeCreateRecord(config: Record<string, unknown>, ctx: ActionContext): Promise<ActionResult> {
  const serviceUrl = String(config["serviceUrl"] ?? "");
  const resource = String(config["resource"] ?? "");
  const data = config["data"] as Record<string, unknown> | undefined;
  if (!serviceUrl || !resource) return { success: false, output: {}, error: "create_record: serviceUrl and resource are required" };
  try {
    const res = await fetch(`${serviceUrl.replace(/\/+$/, "")}/${resource}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": ctx.tenantId, "x-user-id": "system" },
      body: JSON.stringify(data ?? {}),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { success: false, output: {}, error: `create_record: HTTP ${res.status}` };
    const body = await res.json();
    return { success: true, output: { record: body } };
  } catch (e) { return { success: false, output: {}, error: String(e) }; }
}

async function rollbackCreateRecord(config: Record<string, unknown>, ctx: ActionContext, output: Record<string, unknown>): Promise<void> {
  const record = output["record"] as Record<string, unknown> | undefined;
  const id = record?.["id"];
  if (!id) return;
  const serviceUrl = String(config["serviceUrl"] ?? "");
  const resource = String(config["resource"] ?? "");
  try {
    await fetch(`${serviceUrl.replace(/\/+$/, "")}/${resource}/${id}`, { method: "DELETE", signal: AbortSignal.timeout(10_000) });
  } catch {
    // rollback is best-effort — ignore failures
  }
}

async function executeUpdateRecord(config: Record<string, unknown>, ctx: ActionContext): Promise<ActionResult> {
  const serviceUrl = String(config["serviceUrl"] ?? "");
  const resource = String(config["resource"] ?? "");
  const recordId = String(config["recordId"] ?? "");
  const data = config["data"] as Record<string, unknown> | undefined;
  if (!serviceUrl || !resource || !recordId) return { success: false, output: {}, error: "update_record: serviceUrl, resource, and recordId are required" };
  try {
    const res = await fetch(`${serviceUrl.replace(/\/+$/, "")}/${resource}/${recordId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-tenant-id": ctx.tenantId, "x-user-id": "system" },
      body: JSON.stringify(data ?? {}),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { success: false, output: {}, error: `update_record: HTTP ${res.status}` };
    const body = await res.json();
    return { success: true, output: { record: body } };
  } catch (e) { return { success: false, output: {}, error: String(e) }; }
}

async function executeSendNotification(config: Record<string, unknown>, ctx: ActionContext): Promise<ActionResult> {
  const recipients = config["recipients"] as string[] | undefined;
  const message = String(config["message"] ?? "");
  if (!recipients?.length || !message) return { success: false, output: {}, error: "send_notification: recipients and message are required" };
  try {
    const res = await fetch(`${NOTIFICATION_SVC}/api/notifications/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": ctx.tenantId, "x-user-id": "system" },
      body: JSON.stringify({
        tenantId: ctx.tenantId,
        type: "workflow_notification",
        recipients,
        title: message,
        body: message,
        channels: config["channels"] ?? ["in_app"],
        entityType: config["entityType"] ? String(config["entityType"]) : undefined,
        entityId: config["entityId"] ? String(config["entityId"]) : undefined,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { success: false, output: {}, error: `send_notification: HTTP ${res.status}` };
    return { success: true, output: { sent: true } };
  } catch (e) { return { success: false, output: {}, error: String(e) }; }
}

async function executeSendEmail(config: Record<string, unknown>, ctx: ActionContext): Promise<ActionResult> {
  const to = config["to"] as string[] | undefined;
  const subject = String(config["subject"] ?? "");
  const body = String(config["body"] ?? "");
  if (!to?.length || !subject || !body) return { success: false, output: {}, error: "send_email: to, subject, and body are required" };
  try {
    const res = await fetch(`${NOTIFICATION_SVC}/api/notifications/send-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": ctx.tenantId, "x-user-id": "system" },
      body: JSON.stringify({ to, cc: config["cc"] ?? [], subject, htmlBody: body, textBody: body }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return { success: false, output: {}, error: `send_email: HTTP ${res.status}` };
    return { success: true, output: { sent: true } };
  } catch (e) { return { success: false, output: {}, error: String(e) }; }
}

async function executeSendWebhook(config: Record<string, unknown>, _ctx: ActionContext): Promise<ActionResult> {
  const url = String(config["url"] ?? "");
  if (!url) return { success: false, output: {}, error: "send_webhook: url is required" };
  const method = String(config["method"] ?? "POST");
  const headers = (config["headers"] as Record<string, string>) ?? {};
  const payload = config["payload"] as Record<string, unknown> | undefined;
  const timeout = Number(config["timeoutMs"] ?? 10_000);
  try {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(timeout),
    });
    const responseBody = await res.text();
    return { success: res.ok, output: { httpStatus: res.status, responseBody } };
  } catch (e) { return { success: false, output: {}, error: String(e) }; }
}

const pendingApprovals = new Map<string, {
  instanceId: string;
  stepId: string;
  tenantId: string;
  workflowId: string;
  reason: string;
  requestedBy: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  decidedAt?: string;
  decidedBy?: string;
  decisionNote?: string;
}>();

async function executeRequestApproval(config: Record<string, unknown>, ctx: ActionContext): Promise<ActionResult> {
  const approverIds = config["approverIds"] as string[] | undefined;
  const reason = String(config["reason"] ?? "");
  if (!approverIds?.length || !reason) return { success: false, output: {}, error: "request_approval: approverIds and reason are required" };
  const id = crypto.randomUUID();
  const approval = {
    instanceId: ctx.instanceId,
    stepId: ctx.stepId,
    tenantId: ctx.tenantId,
    workflowId: ctx.workflowId,
    reason,
    requestedBy: String(config["requestedBy"] ?? "system"),
    status: "pending" as const,
    createdAt: new Date().toISOString(),
  };
  pendingApprovals.set(id, approval);
  return { success: true, output: { pendingApprovalId: id, ...approval } };
}

async function executeWait(config: Record<string, unknown>, _ctx: ActionContext): Promise<ActionResult> {
  const seconds = Number(config["seconds"] ?? 0);
  const durationMs = Number(config["durationMs"] ?? seconds * 1000) || 1000;
  await new Promise((resolve) => setTimeout(resolve, durationMs));
  return { success: true, output: { waitedMs: durationMs } };
}

async function executeEvaluateCondition(config: Record<string, unknown>, ctx: ActionContext): Promise<ActionResult> {
  const expression = String(config["expression"] ?? "");
  if (!expression) return { success: false, output: {}, error: "evaluate_condition: expression is required" };
  const field = expression.replace(/^\$\{?/, "").replace(/\}?$/, "").trim();
  const expected = config["expected"];
  const actual = ctx.context[field];
  const operator = String(config["operator"] ?? "eq");
  const evaluate = (op: string): boolean => {
    switch (op) {
      case "eq": return actual === expected;
      case "neq": return actual !== expected;
      case "gt": return typeof actual === "number" && typeof expected === "number" && actual > expected;
      case "lt": return typeof actual === "number" && typeof expected === "number" && actual < expected;
      case "contains": return typeof actual === "string" && typeof expected === "string" && actual.includes(expected);
      case "is_empty": return actual === null || actual === undefined || actual === "";
      default: return false;
    }
  };
  const result = evaluate(operator);
  return { success: true, output: { result } };
}

async function executeHttpRequest(config: Record<string, unknown>, _ctx: ActionContext): Promise<ActionResult> {
  const url = String(config["url"] ?? "");
  if (!url) return { success: false, output: {}, error: "http_request: url is required" };
  const method = String(config["method"] ?? "GET");
  const headers = (config["headers"] as Record<string, string>) ?? {};
  const body = config["body"] as Record<string, unknown> | undefined;
  const timeout = Number(config["timeoutMs"] ?? 15_000);
  try {
    const fetchOpts: RequestInit = {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      signal: AbortSignal.timeout(timeout),
    };
    if (body && method !== "GET" && method !== "HEAD") fetchOpts.body = JSON.stringify(body);
    const res = await fetch(url, fetchOpts);
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // non-JSON response — keep raw text
    }
    return { success: res.ok, output: { httpStatus: res.status, body: parsed } };
  } catch (e) { return { success: false, output: {}, error: String(e) }; }
}

async function executeSubWorkflow(config: Record<string, unknown>, ctx: ActionContext): Promise<ActionResult> {
  const childWorkflowId = String(config["workflowId"] ?? "");
  if (!childWorkflowId) return { success: false, output: {}, error: "sub_workflow: workflowId is required" };
  try {
    const res = await fetch(`http://localhost:3012/workflows/${childWorkflowId}/execute`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": ctx.tenantId, "x-user-id": "system" },
      body: JSON.stringify({ context: { ...ctx.context, parentInstanceId: ctx.instanceId, parentStepId: ctx.stepId }, triggeredBy: "sub_workflow" }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) return { success: false, output: {}, error: `sub_workflow: HTTP ${res.status}` };
    const instance = await res.json() as { id?: string; status?: string };
    return { success: true, output: { childInstanceId: instance.id ?? "", childStatus: instance.status ?? "" } };
  } catch (e) { return { success: false, output: {}, error: String(e) }; }
}

registerAction("create_record", { execute: executeCreateRecord, rollback: rollbackCreateRecord });
registerAction("update_record", { execute: executeUpdateRecord });
registerAction("send_notification", { execute: executeSendNotification });
registerAction("send_email", { execute: executeSendEmail });
registerAction("send_webhook", { execute: executeSendWebhook });
registerAction("request_approval", { execute: executeRequestApproval });
registerAction("wait", { execute: executeWait });
registerAction("evaluate_condition", { execute: executeEvaluateCondition });
registerAction("http_request", { execute: executeHttpRequest });
registerAction("sub_workflow", { execute: executeSubWorkflow });

export function getPendingApproval(id: string) {
  return pendingApprovals.get(id) ?? null;
}

export function listPendingApprovals(tenantId: string) {
  return [...pendingApprovals.values()].filter((a) => a.tenantId === tenantId && a.status === "pending");
}

export function resolvePendingApproval(id: string, decision: "approved" | "rejected", decidedBy: string, note?: string): boolean {
  const approval = pendingApprovals.get(id);
  if (!approval || approval.status !== "pending") return false;
  approval.status = decision;
  approval.decidedAt = new Date().toISOString();
  approval.decidedBy = decidedBy;
  approval.decisionNote = note;
  return true;
}
