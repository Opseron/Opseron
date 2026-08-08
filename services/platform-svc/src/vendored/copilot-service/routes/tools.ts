import pino from "pino";

const logger = pino({ base: { service: "copilot-service", module: "tools" } });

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

const ENTITY_API_PATHS: Record<string, string> = {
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

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}

export interface ToolResult {
  name: string;
  success: boolean;
  data: unknown;
  error?: string;
}

const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    name: "search_records",
    description: "Search across all entity types (leads, opportunities, tickets, projects, accounts, contacts, invoices, etc.) for records matching a query string. Searches by name, email, company, title, or description.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "The search term (name, email, company, etc.)" },
        entityType: { type: "string", enum: Object.keys(ENTITY_API_PATHS), description: "Optional — narrow to one entity type" },
        limit: { type: "number", default: 10, description: "Max results to return" },
      },
      required: ["query"],
    },
  },
  {
    name: "get_record",
    description: "Fetch a single record by its entity type and UUID. Returns the full record with all fields.",
    parameters: {
      type: "object",
      properties: {
        entityType: { type: "string", enum: Object.keys(ENTITY_API_PATHS), description: "Type of entity" },
        id: { type: "string", description: "UUID of the record" },
      },
      required: ["entityType", "id"],
    },
  },
  {
    name: "list_recent",
    description: "List the most recently created or updated records of a given entity type. Useful when the user asks 'show me leads' or 'what tickets are open?'.",
    parameters: {
      type: "object",
      properties: {
        entityType: { type: "string", enum: Object.keys(ENTITY_API_PATHS), description: "Type of entity to list" },
        limit: { type: "number", default: 10, description: "Max records to return (max 50)" },
        status: { type: "string", description: "Optional — filter by status (e.g. 'open', 'new', 'qualified', 'closed')" },
      },
      required: ["entityType"],
    },
  },
  {
    name: "get_tenant_summary",
    description: "Get a high-level summary of ALL entity types for the current tenant. Returns recent record counts and latest records across leads, opportunities, projects, tickets, and invoices.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
    },
  },
];

export function getToolDefinitions(): ToolDefinition[] {
  return TOOL_DEFINITIONS;
}

export function getToolSystemPrompt(): string {
  return `
## TOOLS — How to Look Up Data

You have tools available to query the database directly whenever you need data. Use them whenever the user asks about records or data that isn't already in your context.

### How to use tools:
At the START of your response, if you need data, output a JSON block on its own line:
\`\`\`tool_requests
[{ "name": "tool_name", "args": { ... } }]
\`\`\`
Then wait. The system will execute your tool requests and the results will be provided in the next message under ## TOOL RESULTS.

### Available tools:
${TOOL_DEFINITIONS.map(t => `- **${t.name}**: ${t.description}`).join("\n")}

### When to use each tool:
- User asks "show me leads/opportunities/tickets/projects/invoices/accounts/contacts" → call \`list_recent\`
- User asks about a specific record by name or ID → call \`search_records\` or \`get_record\`
- User asks "what's happening in my business" → call \`get_tenant_summary\`
- User asks for status-based list ("open tickets", "qualified leads") → call \`list_recent\` with status filter
- Context data is empty or unavailable → call the appropriate tool to fetch what you need
`;
}

async function toolFetch(url: string, headers: Record<string, string>, timeoutMs = 8000): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function executeToolCall(
  call: ToolCall,
  tenantId: string,
  userId: string,
): Promise<ToolResult> {
  const headers = {
    "x-tenant-id": tenantId,
    "x-user-id": userId,
    "Content-Type": "application/json",
  };

  try {
    switch (call.name) {
      case "search_records": {
        const { query, entityType, limit } = call.args as { query: string; entityType?: string; limit?: number };
        const servicesToSearch = entityType ? [entityType] : Object.keys(ENTITY_API_PATHS);
        const results: Record<string, unknown>[] = [];

        await Promise.allSettled(
          servicesToSearch.map(async (et) => {
            const baseUrl = SERVICES[et];
            const path = ENTITY_API_PATHS[et];
            if (!baseUrl || !path) return;
            const searchUrl = `${baseUrl}${path}?search=${encodeURIComponent(query)}&limit=${Math.min(limit ?? 5, 20)}`;
            try {
              const body = (await toolFetch(searchUrl, headers)) as { data?: unknown[] } | unknown[];
              const items = Array.isArray(body) ? body : (body.data ?? []);
              for (const item of items as Record<string, unknown>[]) {
                results.push({ entityType: et, ...item });
              }
            } catch { /* service might be down */ }
          }),
        );

        results.splice(0, limit ?? 10);
        return { name: "search_records", success: true, data: results };
      }

      case "get_record": {
        const { entityType, id } = call.args as { entityType: string; id: string };
        const baseUrl = SERVICES[entityType];
        const path = ENTITY_API_PATHS[entityType];
        if (!baseUrl || !path) throw new Error(`Unknown entity type: ${entityType}`);
        const data = await toolFetch(`${baseUrl}${path}/${id}`, headers);
        return { name: "get_record", success: true, data };
      }

      case "list_recent": {
        const { entityType, limit, status } = call.args as { entityType: string; limit?: number; status?: string };
        const baseUrl = SERVICES[entityType];
        const path = ENTITY_API_PATHS[entityType];
        if (!baseUrl || !path) throw new Error(`Unknown entity type: ${entityType}`);
        const params = new URLSearchParams({ limit: String(Math.min(limit ?? 10, 50)) });
        if (status) params.set("status", status);
        const data = await toolFetch(`${baseUrl}${path}?${params}`, headers);
        return { name: "list_recent", success: true, data };
      }

      case "get_tenant_summary": {
        const results: Record<string, unknown> = {};
        await Promise.allSettled(
          Object.entries(ENTITY_API_PATHS).map(async ([et, path]) => {
            const baseUrl = SERVICES[et];
            if (!baseUrl) return;
            try {
              const data = await toolFetch(`${baseUrl}${path}?limit=5`, headers);
              results[et] = data;
            } catch { /* skip */ }
          }),
        );
        return { name: "get_tenant_summary", success: true, data: results };
      }

      default:
        throw new Error(`Unknown tool: ${call.name}`);
    }
  } catch (err) {
    logger.warn({ err, toolName: call.name }, "Tool execution failed");
    return { name: call.name, success: false, data: null, error: (err as Error).message };
  }
}
