import pino from "pino";

const logger = pino({ base: { service: "copilot-service" } });

const SERVICES: Record<string, string> = {
  lead:        process.env["LEAD_SERVICE_URL"]        ?? "http://localhost:3003",
  opportunity: process.env["LEAD_SERVICE_URL"]        ?? "http://localhost:3003",
  presales:    process.env["PRESALES_SERVICE_URL"]    ?? "http://localhost:3003",
  vendor:      process.env["VENDOR_SERVICE_URL"]      ?? "http://localhost:3003",
  quotation:   process.env["QUOTATION_SERVICE_URL"]   ?? "http://localhost:3003",
  project:     process.env["PROJECT_SERVICE_URL"]     ?? "http://localhost:3007",
  ticket:      process.env["TICKET_SERVICE_URL"]      ?? "http://localhost:3007",
  account:     process.env["CRM_SERVICE_URL"]         ?? "http://localhost:3003",
  contact:     process.env["CRM_SERVICE_URL"]         ?? "http://localhost:3003",
  invoice:     process.env["FINANCE_SERVICE_URL"]     ?? "http://localhost:3015",
  employee:    process.env["HR_SERVICE_URL"]          ?? "http://localhost:3010",
  order:       process.env["COMMERCE_SERVICE_URL"]    ?? "http://localhost:3003",
  contract:    process.env["COMMERCE_SERVICE_URL"]    ?? "http://localhost:3003",
  product:     process.env["CATALOG_SERVICE_URL"]     ?? "http://localhost:3003",
  campaign:    process.env["MARKETING_SERVICE_URL"]   ?? "http://localhost:3003",
};

// Maps entityType → the REST path to fetch the record
const ENTITY_PATHS: Record<string, string> = {
  lead:        "/api/leads",
  opportunity: "/api/leads/opportunities",
  presales:    "/api/presales",
  vendor:      "/api/vendors",
  quotation:   "/api/quotations",
  project:     "/api/projects",
  ticket:      "/api/tickets",
  account:     "/api/accounts",
  contact:     "/api/contacts",
  invoice:     "/api/vendor-invoices",
  employee:    "/api/employees",
  order:       "/api/orders",
  contract:    "/api/contracts",
  product:     "/api/products",
  campaign:    "/api/campaigns",
};

async function strictFetch(url: string, headers: Record<string, string>): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function optionalFetch(url: string, headers: Record<string, string>): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

const USER_SERVICE_URL = process.env["USER_SERVICE_URL"] ?? "http://localhost:3010";

/**
 * Resolves raw user/owner UUIDs in a record to human-readable names via
 * people-svc (best-effort). Without this the LLM can only echo raw IDs like
 * "owner (ID 00000000-...-0204)" instead of "Ethan Martinez".
 */
async function resolveUserNames(
  record: Record<string, unknown>,
  headers: Record<string, string>,
): Promise<void> {
  if (!record || typeof record !== "object") return;
  const ID_FIELDS = ["ownerId", "assigneeId", "assignedTo", "createdById", "createdBy", "repId", "agentId"];
  const ids = new Set<string>();
  for (const k of ID_FIELDS) {
    const v = record[k];
    if (typeof v === "string" && /^[0-9a-fA-F-]{36}$/.test(v)) ids.add(v);
  }
  if (ids.size === 0) return;
  const names = new Map<string, string>();
  for (const id of ids) {
    const user = await optionalFetch(`${USER_SERVICE_URL}/api/users/${id}`, headers);
    if (user && typeof user === "object") {
      const u = user as Record<string, unknown>;
      const first = String(u["firstName"] ?? u["first_name"] ?? "");
      const last = String(u["lastName"] ?? u["last_name"] ?? "");
      const full = [first, last].filter(Boolean).join(" ").trim();
      if (full) names.set(id, full);
    }
  }
  for (const k of ID_FIELDS) {
    const v = record[k];
    if (typeof v === "string" && names.has(v)) {
      record[`${k}Name`] = names.get(v);
    }
  }
}

/**
 * Fetches the entity record (throws on failure) plus lightweight related data (silent on failure).
 * Throws if the entity type is unknown or the primary record fetch fails.
 */
export async function fetchEntityContext(
  entityType: string,
  entityId: string,
  tenantId: string,
  userId: string
): Promise<Record<string, unknown>> {
  const serviceUrl = SERVICES[entityType];
  const path = ENTITY_PATHS[entityType];
  if (!serviceUrl || !path) throw new Error(`Unknown entity type: ${entityType}`);

  const headers: Record<string, string> = {
    "x-tenant-id": tenantId,
    "x-user-id": userId,
    "Content-Type": "application/json",
  };

  // ENTITY_PATHS values carry a leading slash — join without an extra "/",
  // otherwise the fetch hits "//api/..." (HTTP 404).
  const record = await strictFetch(`${serviceUrl}${path}/${entityId}`, headers);

  if (record && typeof record === "object") {
    await resolveUserNames(record as Record<string, unknown>, headers);
  }

  const context: Record<string, unknown> = {
    entityType,
    entityId,
    record,
  };

  // Fetch lightweight related data per entity type (optional — silent on failure)
  try {
    switch (entityType) {
      case "lead":
      case "opportunity": {
        const [activities, notes] = await Promise.all([
          optionalFetch(`${serviceUrl}/api/activities?entityId=${entityId}&limit=10`, headers),
          optionalFetch(`${serviceUrl}/api/notes?entityId=${entityId}&limit=5`, headers),
        ]);
        if (activities) context["recentActivities"] = activities;
        if (notes) context["recentNotes"] = notes;
        break;
      }
      case "ticket": {
        const comments = await optionalFetch(`${serviceUrl}/api/tickets/${entityId}/comments?limit=10`, headers);
        if (comments) context["recentComments"] = comments;
        break;
      }
      case "project": {
        const tasks = await optionalFetch(`${serviceUrl}/api/projects/${entityId}/tasks?limit=20`, headers);
        if (tasks) context["tasks"] = tasks;
        break;
      }
      case "account": {
        const crmUrl = SERVICES["account"]!;
        const [contacts, activities] = await Promise.all([
          optionalFetch(`${crmUrl}/api/contacts?accountId=${entityId}&limit=5`, headers),
          optionalFetch(`${crmUrl}/api/activities?entityId=${entityId}&limit=10`, headers),
        ]);
        if (contacts) context["contacts"] = contacts;
        if (activities) context["recentActivities"] = activities;
        break;
      }
      case "invoice": {
        const financeUrl = SERVICES["invoice"]!;
        const lines = await optionalFetch(`${financeUrl}/api/vendor-invoices/${entityId}/lines`, headers);
        if (lines) context["lines"] = lines;
        break;
      }
    }
  } catch (err) {
    logger.warn({ err, entityType }, "Failed to fetch related context data");
  }

  return context;
}

/**
 * Fetches a high-level summary of the entire tenant's DB if no specific entity is focused.
 */
export async function fetchTenantContext(
  tenantId: string,
  userId: string
): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = {
    "x-tenant-id": tenantId,
    "x-user-id": userId,
    "Content-Type": "application/json",
  };

  const [leads, opportunities, projects, tickets, invoices] = await Promise.all([
    optionalFetch(`${SERVICES["lead"]}/api/leads?limit=5`, headers),
    optionalFetch(`${SERVICES["opportunity"]}/api/leads/opportunities?limit=5`, headers),
    optionalFetch(`${SERVICES["project"]}/api/projects?limit=5`, headers),
    optionalFetch(`${SERVICES["ticket"]}/api/tickets?limit=5`, headers),
    optionalFetch(`${SERVICES["invoice"]}/api/vendor-invoices?limit=5`, headers),
  ]);

  return {
    tenantWideRecentRecords: {
      leads: leads ?? [],
      opportunities: opportunities ?? [],
      projects: projects ?? [],
      tickets: tickets ?? [],
      invoices: invoices ?? [],
    }
  };
}
