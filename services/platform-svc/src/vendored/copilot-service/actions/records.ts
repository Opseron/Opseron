/**
 * Natural Language Record Operations — Task 10
 *
 * Implements create_record, update_record, run_report, and search_records
 * actions for the Copilot. All actions enforce RBAC/ABAC permissions before
 * calling downstream service APIs.
 */

import pino from "pino";

const logger = pino({ base: { service: "copilot-service", module: "records-actions" } });

// ── Service URL map ───────────────────────────────────────────────────────────

const SERVICE_URLS: Record<string, string> = {
  lead:        (process.env["LEAD_SERVICE_URL"]        ?? "http://localhost:3003") + "/api/leads",
  opportunity: (process.env["LEAD_SERVICE_URL"]        ?? "http://localhost:3003") + "/api/leads",
  deal:        (process.env["CRM_SERVICE_URL"]         ?? "http://localhost:3003") + "/api/crm",
  task:        (process.env["PROJECT_SERVICE_URL"]     ?? "http://localhost:3007") + "/api/projects",
  ticket:      (process.env["TICKET_SERVICE_URL"]      ?? "http://localhost:3007") + "/api/tickets",
  account:     (process.env["CRM_SERVICE_URL"]         ?? "http://localhost:3003") + "/api/crm",
  contact:     (process.env["CRM_SERVICE_URL"]         ?? "http://localhost:3003") + "/api/crm",
  invoice:     (process.env["FINANCE_SERVICE_URL"]     ?? "http://localhost:3015") + "/api/finance",
  order:       (process.env["COMMERCE_SERVICE_URL"]    ?? "http://localhost:3003") + "/api/commerce",
  quote:       process.env["QUOTATION_SERVICE_URL"]    ?? "http://localhost:3003",
  campaign:    (process.env["MARKETING_SERVICE_URL"]   ?? "http://localhost:3003") + "/api/marketing",
  vendor:      (process.env["VENDOR_SERVICE_URL"]      ?? "http://localhost:3003") + "/api/vendors",
};

const ENTITY_PATHS: Record<string, string> = {
  lead:        "",
  opportunity: "opportunities",
  deal:        "deals",
  task:        "tasks",
  ticket:      "",
  account:     "accounts",
  contact:     "contacts",
  invoice:     "vendor-invoices",
  order:       "orders",
  quote:       "quotations",
  campaign:    "campaigns",
  vendor:      "",
};

const ENTITY_LINKS: Record<string, string> = {
  lead:        "/leads",
  opportunity: "/leads/opportunities",
  deal:        "/crm/pipeline",
  task:        "/projects/tasks",
  ticket:      "/tickets",
  account:     "/crm/accounts",
  contact:     "/crm/contacts",
  invoice:     "/finance/invoices",
  order:       "/commerce/orders",
  quote:       "/quotations",
  campaign:    "/marketing/campaigns",
  vendor:      "/vendors",
};

const AUTH_SERVICE_URL = process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";
const REPORTS_SERVICE_URL = process.env["REPORTS_SERVICE_URL"] ?? "http://localhost:3009";

// ── Required fields per entity type ──────────────────────────────────────────

const REQUIRED_FIELDS: Record<string, string[]> = {
  lead:        ["companyName", "contactName"],
  opportunity: ["name"],
  deal:        ["name"],
  task:        ["title"],
  ticket:      ["title"],
  account:     ["companyName"],
  contact:     ["firstName", "lastName"],
  vendor:      ["name"],
  campaign:    ["name"],
};

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CopilotContext {
  tenantId: string;
  userId: string;
  userRole?: string;
}

export interface CreatedRecord {
  id: string;
  entityType: string;
  link: string;
  confirmationMessage: string;
}

export interface UpdatedRecord {
  id: string;
  entityType: string;
  field: string;
  newValue: unknown;
  confirmationMessage: string;
}

export interface ReportResult {
  reportId: string;
  reportName: string;
  data: unknown;
  generatedAt: string;
}

export interface RankedSearchResult {
  id: string;
  entityType: string;
  title: string;
  score: number;
  link: string;
  snippet?: string;
}

export interface MissingFieldsError {
  type: "missing_fields";
  missingFields: string[];
  message: string;
}

export interface AmbiguousRecordError {
  type: "ambiguous_record";
  message: string;
}

export interface PermissionDeniedError {
  type: "permission_denied";
  message: string;
}

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: MissingFieldsError | AmbiguousRecordError | PermissionDeniedError | { type: "api_error"; message: string } };

// ── ABAC permission check ─────────────────────────────────────────────────────

async function checkPermission(
  ctx: CopilotContext,
  resource: string,
  action: "read" | "write" | "delete" | "admin",
  resourceContext: Record<string, unknown> = {},
): Promise<boolean> {
  try {
    const res = await fetch(`${AUTH_SERVICE_URL}/abac/evaluate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": ctx.tenantId,
        "x-user-id": ctx.userId,
      },
      body: JSON.stringify({
        userId: ctx.userId,
        resource,
        action,
        resourceContext,
      }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return false;
    const body = await res.json() as { allowed?: boolean; decision?: string; userRole?: string };
    if (body.allowed === true) return true;

    // ABAC returns "not_applicable" when the tenant has no policy rows for
    // this resource — tenants without custom ABAC policies must not lose the
    // platform default. Tenant owners/admins bypass by convention (mirrors
    // hasModuleAccess admin/* semantics elsewhere in the platform).
    if (body.decision === "not_applicable") {
      const role = String(body.userRole ?? ctx.userRole ?? "").toLowerCase();
      if (["admin", "tenant_owner", "super_admin"].includes(role)) return true;
    }
    return false;
  } catch (err) {
    logger.warn({ err, resource, action }, "ABAC check failed — defaulting to deny");
    return false;
  }
}

// ── NLP field extraction ──────────────────────────────────────────────────────

/**
 * Extracts structured fields from a natural language message for a given entity type.
 * Handles conversational phrasings like:
 *   "create a lead, name: Larbi, company: ONETIC AFRICA, email: a@b.com, phone: +212..."
 *   "new lead for Solarwinds, contact is John Smith, email j.smith@oneticafrica.ma"
 */
export function extractFields(
  entityType: string,
  naturalLanguageInput: string,
): Record<string, string> {
  const text = naturalLanguageInput;
  const fields: Record<string, string> = {};

  // ── Key:value patterns — "name: X", "name is X", "name = X" ───────────────
  const kvPattern = /\b(name|company|contact|email|phone|title|priority|amount|value|first[\s_]?name|last[\s_]?name|job[\s_]?title|source|status|industry|website|address|description)\s*[:\-=]\s*["']?([^"'\n,;]+?)["']?(?:\s*[,;]|\s*$)/gi;
  let kvm: RegExpExecArray | null;
  while ((kvm = kvPattern.exec(text)) !== null) {
    const key = kvm[1]!.toLowerCase().replace(/[\s_]+/g, "");
    const val = kvm[2]!.trim();
    if (key === "company") fields["companyName"] = val;
    else if (key === "contact") fields["contactName"] = val;
    else if (key === "firstname") fields["firstName"] = val;
    else if (key === "lastname") fields["lastName"] = val;
    else if (key === "jobtitle") fields["jobTitle"] = val;
    else fields[key] = val;
  }

  // ── Email — always reliable ────────────────────────────────────────────────
  const emailMatch = text.match(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/);
  if (emailMatch?.[1]) {
    fields["email"] = emailMatch[1];
    fields["contactEmail"] = emailMatch[1];
  }

  // ── Phone — international or local ────────────────────────────────────────
  const phoneMatch = text.match(/(?:phone|tel|call|mob(?:ile)?)\s*[:-]?\s*(\+?[\d\s().-]{7,20})/i)
    ?? text.match(/(\+[\d\s().-]{8,20})/);
  if (phoneMatch?.[1]) {
    fields["phone"] = phoneMatch[1].trim();
    fields["contactPhone"] = phoneMatch[1].trim();
  }

  // ── Quoted phrase — most specific: "create a task: 'Book discovery call with X'" ─
  const quotedMatch = text.match(/["“”‘]([^"“”‘\n]{4,90})["”’]/);
  if (quotedMatch?.[1] && !fields["title"] && !fields["name"]) {
    fields["title"] = quotedMatch[1].trim();
    fields["name"] = quotedMatch[1].trim();
  }

  // ── Task-specific: "task to <action>", "task: <what>", "follow-up: <what>" ─
  if (entityType === "task" && !fields["title"] && !fields["name"]) {
    const taskTitle = text.match(/\b(?:task|to-do|todo|follow-up|followup|reminder|action\s+item)\b\s*(?::|to|–|—|-)?\s*["“”‘]?([^"“”‘\n]{4,120})["”’]?/i);
    if (taskTitle?.[1]) {
      const candidate = taskTitle[1].trim();
      const isKeywordWord = /^(task|tasks|to-do|todo|follow-up|followup|reminder|it|this|that|one|the|a|an|them|those)$/i.test(candidate);
      const hasUuid = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/.test(candidate);
      if (!isKeywordWord && !hasUuid) {
        fields["title"] = candidate;
        fields["name"] = candidate;
      }
    }
  }

  // ── Generic title / name  ─────────────────────────────────────────────────
  const titleMatch = text.match(/(?:titled?|called?|named?|for)\s+"?([^",\n]+)"?/i);
  if (titleMatch?.[1] && !fields["name"] && !fields["title"]) {
    const candidate = titleMatch[1].trim();
    const hasUuid = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/.test(candidate);
    if (!hasUuid) {
      fields["title"] = candidate;
      fields["name"] = candidate;
    }
  }

  // ── Priority ──────────────────────────────────────────────────────────────
  const priorityMatch = text.match(/\b(low|medium|high|urgent|critical)\b/i);
  if (priorityMatch?.[1] && !fields["priority"]) fields["priority"] = priorityMatch[1].toLowerCase();

  // ── Amount / value ────────────────────────────────────────────────────────
  const amountMatch = text.match(/(?:value|amount|budget|worth|deal\s+size)\s*[:\-=]?\s*\$?([\d,]+(?:\.\d{1,2})?)/i)
    ?? text.match(/\$\s*([\d,]+(?:\.\d{1,2})?)/);
  if (amountMatch?.[1]) {
    fields["amount"] = amountMatch[1].replace(/,/g, "");
    fields["estimatedValue"] = fields["amount"];
  }

  // ── Entity-specific extraction ────────────────────────────────────────────
  switch (entityType) {
    case "lead": {
      // "lead for <company>" / "lead name <name> company <company>"
      const leadNameMatch = text.match(/lead\s+(?:name|is)?\s*["']?([A-Za-z0-9 &.'()-]+?)["']?(?:\s+company|\s+contact|\s+email|\s*,|\s*$)/i);
      if (leadNameMatch?.[1] && !fields["companyName"]) {
        fields["companyName"] = leadNameMatch[1].trim();
        if (!fields["name"]) fields["name"] = leadNameMatch[1].trim();
      }
      const forMatch = text.match(/(?:lead\s+for|for\s+company)\s+["']?([A-Za-z0-9 &.'()-]+?)["']?(?:\s*,|\s+contact|\s+email|\s*$)/i);
      if (forMatch?.[1] && !fields["companyName"]) fields["companyName"] = forMatch[1].trim();

      // Contact name from "contact is X" or "contact: X"
      const contactNameMatch = text.match(/contact\s+(?:is\s+|name\s+)?["']?([A-Za-z]+ [A-Za-z]+)["']?/i);
      if (contactNameMatch?.[1] && !fields["contactName"]) fields["contactName"] = contactNameMatch[1].trim();

      // Fall back: derive contact name from email prefix (j.smith → "J Smith")
      if (!fields["contactName"] && fields["email"]) {
        const prefix = fields["email"].split("@")[0] ?? "";
        const parts = prefix.split(/[._\-+]/).map(p => p.charAt(0).toUpperCase() + p.slice(1));
        if (parts.length >= 2) fields["contactName"] = parts.slice(0, 2).join(" ");
      }
      break;
    }
    case "account": {
      const nameMatch = text.match(/account\s+(?:name|for|called)\s+["']?([A-Za-z0-9 &.'()-]+?)["']?(?:\s*,|\s*$)/i);
      if (nameMatch?.[1] && !fields["companyName"]) fields["companyName"] = nameMatch[1].trim();
      break;
    }
    case "contact": {
      // "contact John Doe" / "contact for John Doe"
      const fullNameMatch = text.match(/contact\s+(?:for\s+)?([A-Z][a-z]+ [A-Z][a-z]+)/);
      if (fullNameMatch?.[1] && !fields["firstName"]) {
        const parts = fullNameMatch[1].split(" ");
        fields["firstName"] = parts[0]!;
        fields["lastName"] = parts.slice(1).join(" ");
      }
      break;
    }
    case "opportunity":
    case "deal": {
      const oppMatch = text.match(/(?:opportunity|deal)\s+(?:for|with|named?)\s+["']?([A-Za-z0-9 &.'()-]+?)["']?(?:\s*,|\s*$)/i);
      if (oppMatch?.[1] && !fields["name"]) fields["name"] = oppMatch[1].trim();
      break;
    }
    case "ticket": {
      const ticketMatch = text.match(/ticket\s+(?:about|for|regarding|on)\s+["']?([^"',\n]+?)["']?(?:\s*,|\s*$)/i);
      if (ticketMatch?.[1] && !fields["title"]) fields["title"] = ticketMatch[1].trim();
      break;
    }
  }

  return fields;
}

/**
 * Returns the list of required fields that are missing from the extracted fields.
 * Task 10.1.2 — Validate required fields
 */
export function getMissingFields(entityType: string, fields: Record<string, string>): string[] {
  const required = REQUIRED_FIELDS[entityType] ?? [];
  return required.filter((f) => {
    // Check direct field and common aliases
    const aliases: Record<string, string[]> = {
      companyName: ["companyName", "company", "name", "org"],
      contactName: ["contactName", "contact", "contactPerson"],
      firstName:   ["firstName", "first_name", "first"],
      lastName:    ["lastName", "last_name", "last"],
      name:        ["name", "title", "companyName"],
      title:       ["title", "name", "subject"],
    };
    const checks = aliases[f] ?? [f];
    return !checks.some(k => fields[k] && fields[k].trim() !== "");
  });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function safeFetch(
  url: string,
  options: RequestInit,
): Promise<{ ok: boolean; status: number; body: unknown }> {
  try {
    const res = await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(8000),
    });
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

function buildSvcUrl(serviceUrl: string, path: string, ...parts: string[]): string {
  const base = path ? `${serviceUrl}/${path}` : serviceUrl;
  return parts.length ? `${base}/${parts.join("/")}` : base;
}

  // ── Payload normaliser ────────────────────────────────────────────────────────

/**
 * Tasks are project-scoped — resolve a projectId from the entity context
 * (user viewing a project) or fall back to the tenant's first project.
 */
async function resolveTaskProjectId(
  ctx: CopilotContext,
  entityContext?: Record<string, unknown>,
): Promise<string | null> {
  const record = (entityContext?.["record"] ?? {}) as Record<string, unknown>;
  const projectId = record["projectId"] ?? record["project_id"];
  if (typeof projectId === "string" && projectId) return projectId;

  const result = await safeFetch(buildSvcUrl(SERVICE_URLS["task"] ?? "", ""), {
    method: "GET",
    headers: makeHeaders(ctx),
  });
  const body = result.body as { items?: Array<{ id?: string }> } | null;
  const items = Array.isArray(body?.items) ? body.items : [];
  return items[0]?.id ?? null;
}

/**
 * Maps extracted NLP fields to the exact shape each service API expects.
 */
async function buildPayload(
  entityType: string,
  fields: Record<string, string>,
  ctx: CopilotContext,
  entityContext?: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const f = fields;
  switch (entityType) {
    case "lead":
      return {
        companyName:  f["companyName"] ?? f["company"] ?? f["name"] ?? "",
        contactName:  f["contactName"] ?? f["contact"] ?? "",
        contactEmail: f["contactEmail"] ?? f["email"] ?? undefined,
        contactPhone: f["contactPhone"] ?? f["phone"] ?? undefined,
        jobTitle:     f["jobTitle"] ?? f["job_title"] ?? undefined,
        source:       f["source"] ?? "other",
        status:       f["status"] ?? "new",
        estimatedValue: f["estimatedValue"] ?? f["amount"] ?? undefined,
      };
    case "account":
      return {
        companyName:  f["companyName"] ?? f["company"] ?? f["name"] ?? "",
        industry:     f["industry"] ?? undefined,
        website:      f["website"] ?? undefined,
        billingAddress: f["address"] ?? undefined,
      };
    case "contact":
      return {
        firstName:      f["firstName"] ?? f["first"] ?? "",
        lastName:       f["lastName"] ?? f["last"] ?? "",
        email:          f["email"] ?? undefined,
        phone:          f["phone"] ?? undefined,
        jobTitle:       f["jobTitle"] ?? f["job_title"] ?? undefined,
        relationshipType: "primary",
      };
    case "deal":
    case "opportunity":
      return {
        name:            f["name"] ?? f["title"] ?? f["companyName"] ?? "",
        stage:           f["stage"] ?? "prospecting",
        estimatedValue:  f["estimatedValue"] ?? f["amount"] ?? undefined,
        companyName:     f["companyName"] ?? f["company"] ?? undefined,
      };
    case "ticket":
      return {
        title:       f["title"] ?? f["name"] ?? "",
        description: f["description"] ?? undefined,
        priority:    f["priority"] ?? "medium",
        status:      "open",
      };
    case "task": {
      const projectId = await resolveTaskProjectId(ctx, entityContext);
      if (!projectId) {
        throw new Error("No project found — a task must belong to a project. Create a project first, then ask me to create the task.");
      }
      return {
        title:    f["title"] ?? f["name"] ?? "",
        description: f["description"] ?? undefined,
        priority: f["priority"] ?? "medium",
        status:   f["status"] ?? "todo",
        projectId,
        assigneeId: f["assigneeId"] ?? f["ownerId"] ?? f["owner"] ?? undefined,
      };
    }
    default:
      return { ...f };
  }
}

// ── 10.1: create_record ───────────────────────────────────────────────────────

/**
 * Creates a record of the given entity type from a natural language input.
 *
 * Flow:
 *  1. NLP field extraction (10.1.1)
 *  2. Validate required fields; ask for missing ones (10.1.2)
 *  3. RBAC/ABAC permission check (10.1.3)
 *  4. Call service API and return confirmation with link (10.1.4)
 */
export async function createRecord(
  ctx: CopilotContext,
  entityType: string,
  naturalLanguageInput: string,
  priorAssistantContent?: string,
  entityContext?: Record<string, unknown>,
): Promise<ActionResult<CreatedRecord>> {
  // 10.1.1 — NLP extraction
  // When the user only confirms a previously recommended action ("yes",
  // "please", "go ahead"…) or gives a terse follow-up with no details of
  // their own, the details live in the assistant's own last message
  // ("Create a task for the owner … 'Book discovery call with Weyland-Yutani'").
  // Merge it in so the extractor can pull the title/fields from the
  // recommendation. Skipped when the input already carries its own details
  // (long message, key:value pairs, or an inline quoted phrase).
  const hasOwnDetails = naturalLanguageInput.length > 140
    || /:\s*["'“”]/i.test(naturalLanguageInput)
    || /["“”‘][^"“”‘]{4,}["”’]/.test(naturalLanguageInput);
  const extractionText = !hasOwnDetails && priorAssistantContent
    ? `${naturalLanguageInput}\n\n[Assistant's prior recommendation]\n${priorAssistantContent}`
    : naturalLanguageInput;
  const fields = extractFields(entityType, extractionText);

  // 10.1.2 — Validate required fields
  const missing = getMissingFields(entityType, fields);
  if (missing.length > 0) {
    return {
      ok: false,
      error: {
        type: "missing_fields",
        missingFields: missing,
        message: `To create a ${entityType}, I need the following information: ${missing.join(", ")}. Could you provide those?`,
      },
    };
  }

  // 10.1.3 — RBAC/ABAC permission check
  const allowed = await checkPermission(ctx, entityType, "write");
  if (!allowed) {
    return {
      ok: false,
      error: {
        type: "permission_denied",
        message: `You don't have permission to create ${entityType} records.`,
      },
    };
  }

  // 10.1.4 — Call service API
  const serviceUrl = SERVICE_URLS[entityType];
  const path = ENTITY_PATHS[entityType];
  if (!serviceUrl || path === undefined) {
    return {
      ok: false,
      error: { type: "api_error", message: `Unsupported entity type: ${entityType}` },
    };
  }

  // Normalise payload per entity type
  let payload: Record<string, unknown>;
  try {
    payload = await buildPayload(entityType, fields, ctx, entityContext);
  } catch (err) {
    return {
      ok: false,
      error: { type: "api_error", message: err instanceof Error ? err.message : "Failed to build record payload" },
    };
  }

  const result = await safeFetch(buildSvcUrl(serviceUrl, path), {
    method: "POST",
    headers: makeHeaders(ctx),
    body: JSON.stringify(payload),
  });

  if (!result.ok) {
    return {
      ok: false,
      error: { type: "api_error", message: `Failed to create ${entityType}: HTTP ${result.status}` },
    };
  }

  const record = result.body as Record<string, unknown>;
  const id = (record["id"] ?? record["_id"] ?? "unknown") as string;
  const basePath = ENTITY_LINKS[entityType] ?? `/${entityType}s`;
  const link = `${basePath}/${id}`;
  const displayName = (record["name"] ?? record["title"] ?? record["company"] ?? id) as string;

  return {
    ok: true,
    data: {
      id,
      entityType,
      link,
      confirmationMessage: `${entityType.charAt(0).toUpperCase() + entityType.slice(1)} created: [${displayName}](${link})`,
    },
  };
}

// ── 10.2: update_record ───────────────────────────────────────────────────────

/**
 * Identifies the field and value to update from natural language, then applies the update.
 *
 * Flow:
 *  1. Identify target record and field from message + entity context (10.2.1)
 *  2. Ask user to clarify if record cannot be identified (10.2.2)
 *  3. RBAC/ABAC permission check (10.2.3)
 *  4. Apply update and return confirmation (10.2.4)
 */
export async function updateRecord(
  ctx: CopilotContext,
  entityType: string,
  recordId: string | null,
  naturalLanguageInput: string,
): Promise<ActionResult<UpdatedRecord>> {
  // 10.2.1 — Identify target record
  if (!recordId || recordId.trim() === "") {
    // 10.2.2 — Ask user to clarify
    return {
      ok: false,
      error: {
        type: "ambiguous_record",
        message: `I couldn't identify which ${entityType} to update. Could you specify the record name or ID?`,
      },
    };
  }

  // Extract field and value from natural language
  const fields = extractFields(entityType, naturalLanguageInput);

  // Try to detect explicit "set <field> to <value>" patterns
  const setMatch = naturalLanguageInput.match(/set\s+(\w+)\s+to\s+["']?([^"',]+?)["']?(?:\s*$|,)/i);
  const updateMatch = naturalLanguageInput.match(/update\s+(\w+)\s+(?:to|as)\s+["']?([^"',]+?)["']?(?:\s*$|,)/i);
  const changeMatch = naturalLanguageInput.match(/change\s+(\w+)\s+(?:to|from\s+\S+\s+to)\s+["']?([^"',]+?)["']?(?:\s*$|,)/i);

  const match = setMatch ?? updateMatch ?? changeMatch;
  if (match?.[1] && match?.[2]) {
    fields[match[1]] = match[2].trim();
  }

  if (Object.keys(fields).length === 0) {
    return {
      ok: false,
      error: {
        type: "ambiguous_record",
        message: `I couldn't determine what to update on the ${entityType}. Please specify the field and new value (e.g., "set priority to high").`,
      },
    };
  }

  // 10.2.3 — RBAC/ABAC permission check
  const allowed = await checkPermission(ctx, entityType, "write", { id: recordId });
  if (!allowed) {
    return {
      ok: false,
      error: {
        type: "permission_denied",
        message: `You don't have permission to update this ${entityType}.`,
      },
    };
  }

  // 10.2.4 — Apply update
  const serviceUrl = SERVICE_URLS[entityType];
  const path = ENTITY_PATHS[entityType];
  if (!serviceUrl || path === undefined) {
    return {
      ok: false,
      error: { type: "api_error", message: `Unsupported entity type: ${entityType}` },
    };
  }

  const result = await safeFetch(buildSvcUrl(serviceUrl, path, recordId), {
    method: "PATCH",
    headers: makeHeaders(ctx),
    body: JSON.stringify(fields),
  });

  if (!result.ok) {
    return {
      ok: false,
      error: { type: "api_error", message: `Failed to update ${entityType}: HTTP ${result.status}` },
    };
  }

  const updatedFields = Object.entries(fields);
  const [firstField, firstValue] = updatedFields[0] ?? ["field", "value"];
  const basePath = ENTITY_LINKS[entityType] ?? `/${entityType}s`;
  const link = `${basePath}/${recordId}`;

  return {
    ok: true,
    data: {
      id: recordId,
      entityType,
      field: firstField,
      newValue: firstValue,
      confirmationMessage: `Updated [${entityType} ${recordId}](${link}): ${updatedFields.map(([k, v]) => `${k} → ${v}`).join(", ")}`,
    },
  };
}

// ── 10.3: run_report ──────────────────────────────────────────────────────────

/**
 * Matches a report name/description to the reports-service catalog and returns results inline.
 *
 * Flow:
 *  1. Match report name/description to reports-service catalog (10.3.1)
 *  2. Trigger report execution and return results inline (10.3.2)
 */
export async function runReport(
  ctx: CopilotContext,
  reportNameOrDescription: string,
): Promise<ActionResult<ReportResult>> {
  // Permission check
  const allowed = await checkPermission(ctx, "report", "read");
  if (!allowed) {
    return {
      ok: false,
      error: {
        type: "permission_denied",
        message: "You don't have permission to run reports.",
      },
    };
  }

  // 10.3.1 — Match report from catalog
  const catalogResult = await safeFetch(
    `${REPORTS_SERVICE_URL}/api/reports?search=${encodeURIComponent(reportNameOrDescription)}&limit=1`,
    { headers: makeHeaders(ctx) },
  );

  if (!catalogResult.ok) {
    return {
      ok: false,
      error: { type: "api_error", message: "Failed to search report catalog." },
    };
  }

  const catalog = catalogResult.body as { data?: Array<{ id: string; name: string }> } | Array<{ id: string; name: string }>;
  const reports = Array.isArray(catalog) ? catalog : (catalog.data ?? []);

  if (reports.length === 0) {
    return {
      ok: false,
      error: { type: "api_error", message: `No report found matching "${reportNameOrDescription}".` },
    };
  }

  const report = reports[0]!;

  // 10.3.2 — Trigger report execution
  const execResult = await safeFetch(`${REPORTS_SERVICE_URL}/api/reports/${report.id}/run`, {
    method: "POST",
    headers: makeHeaders(ctx),
    body: JSON.stringify({}),
  });

  if (!execResult.ok) {
    return {
      ok: false,
      error: { type: "api_error", message: `Failed to execute report "${report.name}".` },
    };
  }

  return {
    ok: true,
    data: {
      reportId: report.id,
      reportName: report.name,
      data: execResult.body,
      generatedAt: new Date().toISOString(),
    },
  };
}

// ── 10.4: search_records ──────────────────────────────────────────────────────

/**
 * Executes a semantic search across indexed entity types and returns ranked results.
 *
 * Flow:
 *  1. Execute semantic search across indexed entity types (10.4.1)
 *  2. Return ranked results with links (10.4.2)
 */
export async function searchRecords(
  ctx: CopilotContext,
  query: string,
  entityTypes?: string[],
): Promise<ActionResult<RankedSearchResult[]>> {
  // Permission check
  const allowed = await checkPermission(ctx, "search", "read");
  if (!allowed) {
    return {
      ok: false,
      error: {
        type: "permission_denied",
        message: "You don't have permission to search records.",
      },
    };
  }

  // 10.4.1 — Execute semantic search
  const types = entityTypes ?? Object.keys(ENTITY_PATHS);
  const searchParams = new URLSearchParams({
    q: query,
    types: types.join(","),
    limit: "20",
  });

  // Try the reports-service search endpoint first (semantic search index)
  const searchResult = await safeFetch(
    `${REPORTS_SERVICE_URL}/api/reports/search?${searchParams.toString()}`,
    { headers: makeHeaders(ctx) },
  );

  if (searchResult.ok) {
    const body = searchResult.body as { results?: RankedSearchResult[] } | RankedSearchResult[];
    const results = Array.isArray(body) ? body : (body.results ?? []);
    return { ok: true, data: results };
  }

  // Fallback: fan out to individual services
  const allResults: RankedSearchResult[] = [];

  await Promise.allSettled(
    types.map(async (entityType) => {
      const serviceUrl = SERVICE_URLS[entityType];
      const path = ENTITY_PATHS[entityType];
      if (!serviceUrl || path === undefined) return;

      const res = await safeFetch(
        `${buildSvcUrl(serviceUrl, path)}?search=${encodeURIComponent(query)}&limit=5`,
        { headers: makeHeaders(ctx) },
      );
      if (!res.ok) return;

      const body = res.body as { data?: unknown[] } | unknown[];
      const items = Array.isArray(body) ? body : (body.data ?? []);
      const basePath = ENTITY_LINKS[entityType] ?? `/${entityType}s`;

      for (const item of items as Record<string, unknown>[]) {
        const id = (item["id"] ?? item["_id"] ?? "") as string;
        const title = (item["name"] ?? item["title"] ?? item["company"] ?? id) as string;
        allResults.push({
          id,
          entityType,
          title,
          score: 1.0, // no ranking in fallback mode
          link: `${basePath}/${id}`,
          snippet: (item["description"] ?? item["summary"] ?? undefined) as string | undefined,
        });
      }
    }),
  );

  // 10.4.2 — Return ranked results (sorted by score desc)
  allResults.sort((a, b) => b.score - a.score);

  return { ok: true, data: allResults };
}

// ── Exported action map (matches design.md interface) ────────────────────────

export const recordActions = {
  create_record: createRecord,
  update_record: updateRecord,
  run_report:    runReport,
  search_records: searchRecords,
};
