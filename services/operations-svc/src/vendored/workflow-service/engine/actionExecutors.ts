/**
 * Action executors for the Workflow Engine.
 *
 * Supported action types:
 *   - send_notification      Deliver to recipient channels via notification-service
 *   - update_field           Apply field update via appropriate Platform service
 *   - send_email             Send email via notification-service
 *   - create_task            Create task record with defined attributes and owner
 *   - webhook_call           POST to configured URL; record response status
 *   - add_to_campaign        Add contact/lead to a marketing campaign
 *   - add_to_segment         Add contact/lead to a marketing segment
 *   - remove_from_segment    Remove contact/lead from a marketing segment
 *   - update_lead_score      Adjust lead score by given points via scoring model
 *   - assign_ticket          Assign a ticket to a user or department manager
 *   - create_invoice         Auto-generate customer invoice via finance-service
 *   - update_contract_status Change contract state via commerce-service
 *   - move_lead_stage        Advance opportunity to next pipeline stage via lead-service
 *   - create_purchase_order  Convert approved PR to PO via procurement-service
 *   - create_project         Auto-create project when deal closes via project-service
 *   - apply_discount         Apply CPQ discount rule to quote via quotation-service
 *   - send_slack_message     Post to Slack via integration-service
 *
 * Supports sequential execution by default; parallel when executionMode = "parallel".
 *
 * Requirements: 26.1, 26.2, 26.3, 26.4, 26.5, 24.4
 */

// ── Service URL constants (env-var with localhost fallback) ───────────────────
const NOTIFICATION_SERVICE_URL =
  (process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010").replace(/\/$/, "");
const FINANCE_SERVICE_URL =
  (process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015").replace(/\/$/, "");
const COMMERCE_SERVICE_URL =
  (process.env["COMMERCE_SERVICE_URL"] ?? "http://localhost:3003").replace(/\/$/, "");
const LEAD_SERVICE_URL =
  (process.env["LEAD_SERVICE_URL"] ?? "http://localhost:3003").replace(/\/$/, "");
const PROCUREMENT_SERVICE_URL =
  (process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015").replace(/\/$/, "");
const PROJECT_SERVICE_URL_DEFAULT =
  (process.env["PROJECT_SERVICE_URL"] ?? "http://localhost:3007").replace(/\/$/, "");
const QUOTATION_SERVICE_URL =
  (process.env["QUOTATION_SERVICE_URL"] ?? "http://localhost:3003").replace(/\/$/, "");
const INTEGRATION_SERVICE_URL =
  (process.env["INTEGRATION_SERVICE_URL"] ?? "http://localhost:3009").replace(/\/$/, "");

export interface ActionDefinition {
  type: string;
  name: string;
  config: unknown;
  executionMode?: "sequential" | "parallel" | "continue_on_error";
}

export interface ActionResult {
  actionType: string;
  actionName: string;
  status: "success" | "failed" | "skipped";
  outputPayload: Record<string, unknown>;
  errorMessage?: string;
  attemptCount: number;
}

// ── Config shapes per action type ────────────────────────────────────────────

interface SendNotificationConfig {
  recipients: string[];          // user IDs or channel identifiers
  message: string;
  channels?: ("in_app" | "email" | "sms")[];
}

interface UpdateFieldConfig {
  serviceUrl: string;            // base URL of the target Platform service
  resourceType: string;          // e.g. "products", "orders"
  resourceId: string;
  field: string;
  value: unknown;
}

interface SendEmailConfig {
  to: string[];
  subject: string;
  body: string;
  cc?: string[];
}

interface CreateTaskConfig {
  title: string;
  description?: string;
  ownerId: string;
  dueDate?: string;              // ISO 8601
  priority?: "low" | "medium" | "high";
  serviceUrl: string;            // base URL of the task service
}

interface WebhookCallConfig {
  url: string;
  method?: "POST" | "PUT" | "PATCH";
  headers?: Record<string, string>;
  payload?: Record<string, unknown>;
  timeoutMs?: number;
}

interface AddToCampaignConfig {
  campaignId: string;
  serviceUrl: string;           // base URL of the marketing service
  memberId: string;             // contact or lead ID to add
  memberType?: "contact" | "lead";
}

interface AddToSegmentConfig {
  segmentId: string;
  serviceUrl: string;           // base URL of the marketing service
  memberId: string;             // contact or lead ID to add
  memberType?: "contact" | "lead";
}

interface RemoveFromSegmentConfig {
  segmentId: string;
  serviceUrl: string;           // base URL of the marketing service
  memberId: string;             // contact or lead ID to remove
}

interface UpdateLeadScoreConfig {
  modelId: string;              // scoring model ID
  points: number;               // points to add (positive) or subtract (negative)
  reason: string;               // human-readable reason for the adjustment
  leadId: string;               // lead ID to update
  serviceUrl: string;           // base URL of the marketing service
}

interface AssignTicketConfig {
  assigneeUserId?: string;
  useDepartmentManager?: boolean;
  departmentCode?: string;
}

// ── New action config interfaces ──────────────────────────────────────────────

interface CreateInvoiceConfig {
  customerId: string;
  amount: number;
  currency: string;
  description?: string;
  dueDate?: string;       // ISO-8601
  orderId?: string;
  serviceUrl?: string;    // overrides FINANCE_SERVICE_URL env var
}

interface UpdateContractStatusConfig {
  contractId: string;
  status: string;
  reason?: string;
  serviceUrl?: string;    // overrides COMMERCE_SERVICE_URL env var
}

interface MoveLeadStageConfig {
  opportunityId: string;
  stage: string;
  reason?: string;
  serviceUrl?: string;    // overrides LEAD_SERVICE_URL env var
}

interface CreatePurchaseOrderConfig {
  supplierId: string;
  lineItems: Array<{ productId: string; quantity: number; unitPrice: number }>;
  currency?: string;
  notes?: string;
  serviceUrl?: string;    // overrides PROCUREMENT_SERVICE_URL env var
}

interface CreateProjectConfig {
  name: string;
  ownerId: string;
  description?: string;
  startDate?: string;     // ISO-8601
  endDate?: string;       // ISO-8601
  opportunityId?: string;
  orderId?: string;
  serviceUrl?: string;    // overrides PROJECT_SERVICE_URL env var
}

interface ApplyDiscountConfig {
  quotationId: string;
  discountPercent: number;
  reason?: string;
  serviceUrl?: string;    // overrides QUOTATION_SERVICE_URL env var
}

interface SendSlackMessageConfig {
  channel: string;
  text: string;
  blocks?: Record<string, unknown>[];
  serviceUrl?: string;    // overrides INTEGRATION_SERVICE_URL env var
}

interface PluginActionConfig {
  actionHandlerUrl: string;
}

// ── Individual executors ──────────────────────────────────────────────────────

async function executeSendNotification(
  config: SendNotificationConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { recipients, message, channels = ["in_app"] } = config;

  if (!recipients || recipients.length === 0) {
    throw new Error("send_notification: recipients list is empty");
  }
  if (!message) {
    throw new Error("send_notification: message is required");
  }

  const tenantId = String(triggerPayload["tenantId"] ?? "");
  const url = `${NOTIFICATION_SERVICE_URL}/api/notifications/emit`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      "x-user-id": "system",
    },
    body: JSON.stringify({
      tenantId,
      type: "workflow_notification",
      recipients,
      title: message,
      body: message,
      channels,
      entityType: triggerPayload["entityType"] ? String(triggerPayload["entityType"]) : undefined,
      entityId: triggerPayload["entityId"] ? String(triggerPayload["entityId"]) : undefined,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `send_notification: delivery failed — HTTP ${response.status} ${body}`,
    );
  }

  const result = await response.json().catch(() => ({}));

  return {
    recipients,
    channels,
    result,
    triggerContext: triggerPayload,
  };
}

async function executeUpdateField(
  config: UpdateFieldConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { serviceUrl, resourceType, resourceId, field, value } = config;

  if (!serviceUrl || !resourceType || !resourceId || !field) {
    throw new Error("update_field: serviceUrl, resourceType, resourceId, and field are required");
  }

  const url = `${serviceUrl.replace(/\/$/, "")}/${resourceType}/${resourceId}`;

  // Confirm the resource exists before applying the update
  const checkResponse = await fetch(url, {
    method: "GET",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(10_000),
  });

  if (!checkResponse.ok) {
    throw new Error(
      `update_field: resource not found — ${resourceType}/${resourceId} (HTTP ${checkResponse.status})`
    );
  }

  // Apply the field update
  const patchResponse = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ [field]: value }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!patchResponse.ok) {
    const body = await patchResponse.text().catch(() => "");
    throw new Error(
      `update_field: update failed — HTTP ${patchResponse.status} ${body}`
    );
  }

  const updated = await patchResponse.json().catch(() => ({}));

  return {
    resourceType,
    resourceId,
    field,
    value,
    updated,
    triggerContext: triggerPayload,
  };
}

async function executeSendEmail(
  config: SendEmailConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { to, subject, body, cc = [] } = config;

  if (!to || to.length === 0) {
    throw new Error("send_email: to list is empty");
  }
  if (!subject) {
    throw new Error("send_email: subject is required");
  }
  if (!body) {
    throw new Error("send_email: body is required");
  }

  const tenantId = String(triggerPayload["tenantId"] ?? "");
  const url = `${NOTIFICATION_SERVICE_URL}/api/notifications/send-email`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      "x-user-id": "system",
    },
    body: JSON.stringify({ to, cc, subject, htmlBody: body, textBody: body }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => "");
    throw new Error(
      `send_email: delivery failed — HTTP ${response.status} ${errBody}`,
    );
  }

  const result = await response.json().catch(() => ({}));

  return {
    to,
    cc,
    subject,
    result,
    triggerContext: triggerPayload,
  };
}

async function executeCreateTask(
  config: CreateTaskConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { title, description, ownerId, dueDate, priority = "medium", serviceUrl } = config;

  if (!title) {
    throw new Error("create_task: title is required");
  }
  if (!ownerId) {
    throw new Error("create_task: ownerId is required");
  }
  if (!serviceUrl) {
    throw new Error("create_task: serviceUrl is required");
  }

  const url = `${serviceUrl.replace(/\/$/, "")}/tasks`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, description, ownerId, dueDate, priority }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`create_task: failed to create task — HTTP ${response.status} ${body}`);
  }

  const task = await response.json().catch(() => ({}));

  return {
    task,
    triggerContext: triggerPayload,
  };
}

async function executeWebhookCall(
  config: WebhookCallConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { url, method = "POST", headers = {}, payload = {}, timeoutMs = 10_000 } = config;

  if (!url) {
    throw new Error("webhook_call: url is required");
  }

  const mergedPayload = { ...payload, triggerContext: triggerPayload };

  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(mergedPayload),
    signal: AbortSignal.timeout(timeoutMs),
  });

  const responseBody = await response.text().catch(() => "");

  return {
    url,
    method,
    httpStatus: response.status,
    responseBody,
    success: response.ok,
  };
}

async function executeAddToCampaign(
  config: AddToCampaignConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { campaignId, serviceUrl, memberId, memberType = "lead" } = config;

  if (!campaignId) {
    throw new Error("add_to_campaign: campaignId is required");
  }
  if (!serviceUrl) {
    throw new Error("add_to_campaign: serviceUrl is required");
  }
  if (!memberId) {
    throw new Error("add_to_campaign: memberId is required");
  }

  const url = `${serviceUrl.replace(/\/$/, "")}/campaigns/${campaignId}/members`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ memberId, memberType }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `add_to_campaign: failed to add member to campaign — HTTP ${response.status} ${body}`
    );
  }

  const member = await response.json().catch(() => ({}));

  return {
    campaignId,
    memberId,
    memberType,
    member,
    triggerContext: triggerPayload,
  };
}

async function executeAddToSegment(
  config: AddToSegmentConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { segmentId, serviceUrl, memberId, memberType = "lead" } = config;

  if (!segmentId) {
    throw new Error("add_to_segment: segmentId is required");
  }
  if (!serviceUrl) {
    throw new Error("add_to_segment: serviceUrl is required");
  }
  if (!memberId) {
    throw new Error("add_to_segment: memberId is required");
  }

  const url = `${serviceUrl.replace(/\/$/, "")}/segments/${segmentId}/members`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ memberId, memberType }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `add_to_segment: failed to add member to segment — HTTP ${response.status} ${body}`
    );
  }

  const result = await response.json().catch(() => ({}));

  return {
    segmentId,
    memberId,
    memberType,
    result,
    triggerContext: triggerPayload,
  };
}

async function executeRemoveFromSegment(
  config: RemoveFromSegmentConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { segmentId, serviceUrl, memberId } = config;

  if (!segmentId) {
    throw new Error("remove_from_segment: segmentId is required");
  }
  if (!serviceUrl) {
    throw new Error("remove_from_segment: serviceUrl is required");
  }
  if (!memberId) {
    throw new Error("remove_from_segment: memberId is required");
  }

  const url = `${serviceUrl.replace(/\/$/, "")}/segments/${segmentId}/members/${memberId}`;

  const response = await fetch(url, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `remove_from_segment: failed to remove member from segment — HTTP ${response.status} ${body}`
    );
  }

  return {
    segmentId,
    memberId,
    removed: true,
    triggerContext: triggerPayload,
  };
}

async function executeUpdateLeadScore(
  config: UpdateLeadScoreConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { modelId, points, reason, leadId, serviceUrl } = config;

  if (!modelId) {
    throw new Error("update_lead_score: modelId is required");
  }
  if (points === undefined || points === null) {
    throw new Error("update_lead_score: points is required");
  }
  if (!reason) {
    throw new Error("update_lead_score: reason is required");
  }
  if (!leadId) {
    throw new Error("update_lead_score: leadId is required");
  }
  if (!serviceUrl) {
    throw new Error("update_lead_score: serviceUrl is required");
  }

  const url = `${serviceUrl.replace(/\/$/, "")}/lead-scores/${leadId}/adjust`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ modelId, points, reason }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `update_lead_score: failed to update lead score — HTTP ${response.status} ${body}`
    );
  }

  const result = await response.json().catch(() => ({}));

  return {
    leadId,
    modelId,
    points,
    reason,
    result,
    triggerContext: triggerPayload,
  };
}

async function executeAssignTicket(
  config: AssignTicketConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const ticketId = String(triggerPayload.ticketId ?? triggerPayload["ticket_id"] ?? "").trim();
  const tenantId = String(triggerPayload.tenantId ?? "").trim();
  if (!ticketId) {
    throw new Error("assign_ticket: trigger payload must include ticketId");
  }
  if (!tenantId) {
    throw new Error("assign_ticket: trigger payload must include tenantId");
  }

  let assigneeUserId = typeof config.assigneeUserId === "string" ? config.assigneeUserId.trim() : "";

  // Dynamic department manager lookup — no hardcoded user IDs needed
  if (!assigneeUserId && config.useDepartmentManager && config.departmentCode) {
    const userServiceBase = (process.env["USER_SERVICE_URL"] ?? "http://localhost:3010").replace(/\/$/, "");
    const lookupUrl = `${userServiceBase}/api/users?role=${encodeURIComponent(config.departmentCode)}`;

    const lookupResponse = await fetch(lookupUrl, {
      headers: { "x-tenant-id": tenantId, "x-user-id": "system" },
      signal: AbortSignal.timeout(5_000),
    });

    if (lookupResponse.ok) {
      const users: unknown = await lookupResponse.json().catch(() => []);
      const list: Array<{ id: string }> = Array.isArray(users) ? users : ((users as Record<string, unknown>)?.users as Array<{ id: string }> ?? []);
      if (list.length > 0) {
        assigneeUserId = list[0].id;
      }
    }
  }

  if (!assigneeUserId) {
    throw new Error(
      `assign_ticket: could not resolve an assignee — set assigneeUserId on the action, or ensure a user with departmentCode="${config.departmentCode}" exists in the tenant`,
    );
  }

  const base = (process.env["TICKET_SERVICE_URL"] ?? "http://localhost:3007").replace(/\/$/, "");
  const url = `${base}/api/tickets/${ticketId}`;

  const patchResponse = await fetch(url, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      "x-user-id": "system",
    },
    body: JSON.stringify({ assignedToId: assigneeUserId }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!patchResponse.ok) {
    const body = await patchResponse.text().catch(() => "");
    throw new Error(`assign_ticket: PATCH failed — HTTP ${patchResponse.status} ${body}`);
  }

  const updated = await patchResponse.json().catch(() => ({}));

  return {
    ticketId,
    assignedToId: assigneeUserId,
    updated,
    triggerContext: triggerPayload,
  };
}

// ── New action executors ──────────────────────────────────────────────────────

async function executeCreateInvoice(
  config: CreateInvoiceConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { customerId, amount, currency, description, dueDate, orderId } = config;

  if (!customerId) {
    throw new Error("create_invoice: customerId is required");
  }
  if (amount === undefined || amount === null || amount <= 0) {
    throw new Error("create_invoice: amount must be a positive number");
  }
  if (!currency) {
    throw new Error("create_invoice: currency is required");
  }

  const base = (config.serviceUrl ?? FINANCE_SERVICE_URL).replace(/\/$/, "");
  const tenantId = String(triggerPayload["tenantId"] ?? "");

  const response = await fetch(`${base}/api/customer-invoices`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      "x-user-id": "system",
    },
    body: JSON.stringify({ customerId, amount, currency, description, dueDate, orderId }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`create_invoice: failed to create invoice — HTTP ${response.status} ${body}`);
  }

  const invoice = await response.json().catch(() => ({}));
  return { invoice, triggerContext: triggerPayload };
}

async function executeUpdateContractStatus(
  config: UpdateContractStatusConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { contractId, status, reason } = config;

  if (!contractId) {
    throw new Error("update_contract_status: contractId is required");
  }
  if (!status) {
    throw new Error("update_contract_status: status is required");
  }

  const base = (config.serviceUrl ?? COMMERCE_SERVICE_URL).replace(/\/$/, "");
  const tenantId = String(triggerPayload["tenantId"] ?? "");

  const response = await fetch(`${base}/api/contracts/${contractId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      "x-user-id": "system",
    },
    body: JSON.stringify({ status, reason }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`update_contract_status: failed to update contract — HTTP ${response.status} ${body}`);
  }

  const contract = await response.json().catch(() => ({}));
  return { contract, triggerContext: triggerPayload };
}

async function executeMoveLeadStage(
  config: MoveLeadStageConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { opportunityId, stage, reason } = config;

  if (!opportunityId) {
    throw new Error("move_lead_stage: opportunityId is required");
  }
  if (!stage) {
    throw new Error("move_lead_stage: stage is required");
  }

  const base = (config.serviceUrl ?? LEAD_SERVICE_URL).replace(/\/$/, "");
  const tenantId = String(triggerPayload["tenantId"] ?? "");

  const response = await fetch(`${base}/api/leads/opportunities/${opportunityId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      "x-user-id": "system",
    },
    body: JSON.stringify({ stage, reason }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`move_lead_stage: failed to update opportunity — HTTP ${response.status} ${body}`);
  }

  const opportunity = await response.json().catch(() => ({}));
  return { opportunity, triggerContext: triggerPayload };
}

async function executeCreatePurchaseOrder(
  config: CreatePurchaseOrderConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { supplierId, lineItems, currency, notes } = config;

  if (!supplierId) {
    throw new Error("create_purchase_order: supplierId is required");
  }
  if (!lineItems || lineItems.length === 0) {
    throw new Error("create_purchase_order: lineItems must be a non-empty array");
  }

  const base = (config.serviceUrl ?? PROCUREMENT_SERVICE_URL).replace(/\/$/, "");
  const tenantId = String(triggerPayload["tenantId"] ?? "");

  const response = await fetch(`${base}/api/purchase-orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      "x-user-id": "system",
    },
    body: JSON.stringify({ supplierId, lineItems, currency, notes }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`create_purchase_order: failed to create PO — HTTP ${response.status} ${body}`);
  }

  const purchaseOrder = await response.json().catch(() => ({}));
  return { purchaseOrder, triggerContext: triggerPayload };
}

async function executeCreateProject(
  config: CreateProjectConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { name, ownerId, description, startDate, endDate, opportunityId, orderId } = config;

  if (!name) {
    throw new Error("create_project: name is required");
  }
  if (!ownerId) {
    throw new Error("create_project: ownerId is required");
  }

  const base = (config.serviceUrl ?? PROJECT_SERVICE_URL_DEFAULT).replace(/\/$/, "");
  const tenantId = String(triggerPayload["tenantId"] ?? "");

  const response = await fetch(`${base}/api/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      "x-user-id": "system",
    },
    body: JSON.stringify({ name, ownerId, description, startDate, endDate, opportunityId, orderId }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`create_project: failed to create project — HTTP ${response.status} ${body}`);
  }

  const project = await response.json().catch(() => ({}));
  return { project, triggerContext: triggerPayload };
}

async function executeApplyDiscount(
  config: ApplyDiscountConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { quotationId, discountPercent, reason } = config;

  if (!quotationId) {
    throw new Error("apply_discount: quotationId is required");
  }
  if (discountPercent === undefined || discountPercent === null || discountPercent < 0 || discountPercent > 100) {
    throw new Error("apply_discount: discountPercent must be between 0 and 100");
  }

  const base = (config.serviceUrl ?? QUOTATION_SERVICE_URL).replace(/\/$/, "");
  const tenantId = String(triggerPayload["tenantId"] ?? "");

  const response = await fetch(`${base}/api/quotations/${quotationId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      "x-user-id": "system",
    },
    body: JSON.stringify({ discountPercent, reason }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`apply_discount: failed to apply discount — HTTP ${response.status} ${body}`);
  }

  const quotation = await response.json().catch(() => ({}));
  return { quotation, triggerContext: triggerPayload };
}

async function executeSendSlackMessage(
  config: SendSlackMessageConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const { channel, text, blocks } = config;

  if (!channel) {
    throw new Error("send_slack_message: channel is required");
  }
  if (!text) {
    throw new Error("send_slack_message: text is required");
  }

  const base = (config.serviceUrl ?? INTEGRATION_SERVICE_URL).replace(/\/$/, "");
  const tenantId = String(triggerPayload["tenantId"] ?? "");

  const response = await fetch(`${base}/api/slack/message`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      "x-user-id": "system",
    },
    body: JSON.stringify({ channel, text, blocks }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`send_slack_message: failed to send Slack message — HTTP ${response.status} ${body}`);
  }

  const result = await response.json().catch(() => ({}));
  return { channel, result, triggerContext: triggerPayload };
}

async function executePluginAction(
  actionType: string,
  config: PluginActionConfig,
  triggerPayload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  if (!config.actionHandlerUrl) {
    throw new Error(`${actionType}: actionHandlerUrl is required`);
  }
  const response = await fetch(config.actionHandlerUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(triggerPayload),
    signal: AbortSignal.timeout(15_000),
  });
  const rawBody = await response.text().catch(() => "");
  return {
    actionHandlerUrl: config.actionHandlerUrl,
    httpStatus: response.status,
    responseBody: rawBody,
    success: response.ok,
  };
}

// ── Dispatcher ────────────────────────────────────────────────────────────────

/**
 * Execute a single action and return its result.
 * Never throws — errors are captured in the result's errorMessage field.
 */
async function executeOne(
  action: ActionDefinition,
  triggerPayload: Record<string, unknown>
): Promise<ActionResult> {
  const base: Omit<ActionResult, "outputPayload" | "errorMessage"> = {
    actionType: action.type,
    actionName: action.name,
    status: "success",
    attemptCount: 1,
  };

  try {
    const cfg = action.config as Record<string, unknown>;
    let output: Record<string, unknown>;

    switch (action.type) {
      case "send_notification":
        output = await executeSendNotification(cfg as unknown as SendNotificationConfig, triggerPayload);
        break;
      case "update_field":
        output = await executeUpdateField(cfg as unknown as UpdateFieldConfig, triggerPayload);
        break;
      case "send_email":
        output = await executeSendEmail(cfg as unknown as SendEmailConfig, triggerPayload);
        break;
      case "create_task":
        output = await executeCreateTask(cfg as unknown as CreateTaskConfig, triggerPayload);
        break;
      case "webhook_call":
        output = await executeWebhookCall(cfg as unknown as WebhookCallConfig, triggerPayload);
        break;
      case "add_to_campaign":
        output = await executeAddToCampaign(cfg as unknown as AddToCampaignConfig, triggerPayload);
        break;
      case "add_to_segment":
        output = await executeAddToSegment(cfg as unknown as AddToSegmentConfig, triggerPayload);
        break;
      case "remove_from_segment":
        output = await executeRemoveFromSegment(cfg as unknown as RemoveFromSegmentConfig, triggerPayload);
        break;
      case "update_lead_score":
        output = await executeUpdateLeadScore(cfg as unknown as UpdateLeadScoreConfig, triggerPayload);
        break;
      case "assign_ticket":
        output = await executeAssignTicket(cfg as unknown as AssignTicketConfig, triggerPayload);
        break;
      case "create_invoice":
        output = await executeCreateInvoice(cfg as unknown as CreateInvoiceConfig, triggerPayload);
        break;
      case "update_contract_status":
        output = await executeUpdateContractStatus(cfg as unknown as UpdateContractStatusConfig, triggerPayload);
        break;
      case "move_lead_stage":
        output = await executeMoveLeadStage(cfg as unknown as MoveLeadStageConfig, triggerPayload);
        break;
      case "create_purchase_order":
        output = await executeCreatePurchaseOrder(cfg as unknown as CreatePurchaseOrderConfig, triggerPayload);
        break;
      case "create_project":
        output = await executeCreateProject(cfg as unknown as CreateProjectConfig, triggerPayload);
        break;
      case "apply_discount":
        output = await executeApplyDiscount(cfg as unknown as ApplyDiscountConfig, triggerPayload);
        break;
      case "send_slack_message":
        output = await executeSendSlackMessage(cfg as unknown as SendSlackMessageConfig, triggerPayload);
        break;
      default:
        if (action.type.startsWith("plugin_action_")) {
          output = await executePluginAction(action.type, cfg as unknown as PluginActionConfig, triggerPayload);
          break;
        }
        console.warn(`[workflow-engine] Unknown action type: ${action.type}`);
        output = { skipped: true, reason: `Unknown action type: ${action.type}` };
    }

    return { ...base, status: "success", outputPayload: output };
  } catch (err) {
    return {
      ...base,
      status: "failed",
      outputPayload: {},
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Execute a list of actions against a trigger payload.
 *
 * - Sequential (default): actions run one after another; stops on first failure
 *   unless `executionMode = "continue_on_error"`.
 * - Parallel: all actions run concurrently; all results collected regardless of failures.
 *
 * Returns an array of ActionResult in the same order as the input actions.
 */
export async function executeActions(
  actions: ActionDefinition[],
  triggerPayload: Record<string, unknown>
): Promise<ActionResult[]> {
  if (!actions || actions.length === 0) return [];

  // Check if any action requests parallel execution
  const hasParallel = actions.some((a) => a.executionMode === "parallel");

  if (hasParallel) {
    // Run all actions concurrently
    return Promise.all(actions.map((action) => executeOne(action, triggerPayload)));
  }

  // Sequential execution
  const results: ActionResult[] = [];

  for (const action of actions) {
    const result = await executeOne(action, triggerPayload);
    results.push(result);

    if (result.status === "failed" && action.executionMode !== "continue_on_error") {
      // Mark remaining actions as skipped
      const remaining = actions.slice(results.length);
      for (const skipped of remaining) {
        results.push({
          actionType: skipped.type,
          actionName: skipped.name,
          status: "skipped",
          outputPayload: {},
          errorMessage: "Skipped due to previous action failure",
          attemptCount: 0,
        });
      }
      break;
    }
  }

  return results;
}
