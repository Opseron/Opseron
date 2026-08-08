import { Router, Request, Response } from "express";
import { z } from "zod";

const router = Router();

const offlineActionSchema = z.object({
  id: z.string(),
  type: z.string(),
  entity: z.string(),
  entityId: z.string().optional(),
  payload: z.record(z.unknown()).optional(),
  queuedAt: z.string(), // ISO timestamp
});

const offlineSyncSchema = z.object({
  actions: z.array(offlineActionSchema),
});

/**
 * POST /offline-sync
 *
 * Processes queued offline actions in order of queuedAt.
 * For each action, attempts to apply it via internal service calls.
 * Detects conflicts: if the record was modified server-side after queuedAt, it's a conflict.
 *
 * Returns: { processed: number, conflicts: Array<{ actionId, serverVersion, clientVersion }> }
 */
router.post("/offline-sync", async (req: Request, res: Response) => {
  const parsed = offlineSyncSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation error", details: parsed.error.flatten() });
    return;
  }

  const { actions } = parsed.data;

  // Sort actions by queuedAt ascending
  const sorted = [...actions].sort(
    (a, b) => new Date(a.queuedAt).getTime() - new Date(b.queuedAt).getTime()
  );

  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;

  let processed = 0;
  const conflicts: Array<{ actionId: string; serverVersion: unknown; clientVersion: unknown }> = [];

  for (const action of sorted) {
    try {
      const result = await applyAction(action, tenantId, userId);
      if (result.conflict) {
        conflicts.push({
          actionId: action.id,
          serverVersion: result.serverVersion,
          clientVersion: action.payload ?? null,
        });
      } else {
        processed++;
      }
    } catch (err) {
      console.error(`[offline-sync] Failed to apply action ${action.id}:`, err);
      // Treat unrecoverable errors as conflicts so the client can handle them
      conflicts.push({
        actionId: action.id,
        serverVersion: null,
        clientVersion: action.payload ?? null,
      });
    }
  }

  res.json({ processed, conflicts });
});

interface ActionResult {
  conflict: boolean;
  serverVersion?: unknown;
}

/**
 * Attempts to apply a single offline action.
 * Detects conflicts by comparing the record's server-side updatedAt with the action's queuedAt.
 */
async function applyAction(
  action: z.infer<typeof offlineActionSchema>,
  tenantId: string,
  userId: string,
): Promise<ActionResult> {
  const serviceUrl = resolveServiceUrl(action.entity);
  if (!serviceUrl) {
    // Unknown entity — treat as processed (no-op)
    return { conflict: false };
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(tenantId ? { "x-tenant-id": tenantId } : {}),
    ...(userId ? { "x-user-id": userId } : {}),
  };

  // For update actions, check if the record was modified after queuedAt
  if ((action.type === "update" || action.type === "patch") && action.entityId) {
    try {
      const checkRes = await fetch(`${serviceUrl}/${action.entityId}`, { headers });
      if (checkRes.ok) {
        const serverRecord = await checkRes.json() as Record<string, unknown>;
        const serverUpdatedAt = serverRecord["updatedAt"] ?? serverRecord["updated_at"];
        if (serverUpdatedAt && new Date(serverUpdatedAt as string) > new Date(action.queuedAt)) {
          // Conflict: server record was modified after the action was queued
          return { conflict: true, serverVersion: serverRecord };
        }
      }
    } catch {
      // If we can't check, proceed with the action
    }
  }

  // Apply the action
  const method = resolveMethod(action.type);
  const url = action.entityId
    ? `${serviceUrl}/${action.entityId}`
    : serviceUrl;

  const applyRes = await fetch(url, {
    method,
    headers,
    body: action.payload ? JSON.stringify(action.payload) : undefined,
  });

  if (!applyRes.ok) {
    const body = await applyRes.json().catch(() => ({})) as Record<string, unknown>;
    throw new Error(`Service returned ${applyRes.status}: ${JSON.stringify(body)}`);
  }

  return { conflict: false };
}

function resolveMethod(actionType: string): string {
  switch (actionType) {
    case "create": return "POST";
    case "update": return "PUT";
    case "patch":  return "PATCH";
    case "delete": return "DELETE";
    default:       return "POST";
  }
}

function resolveServiceUrl(entity: string): string | null {
  const SERVICE_MAP: Record<string, string> = {
    ticket:       process.env["TICKET_SERVICE_URL"]       ?? "http://operations-svc:3007/tickets",
    lead:         process.env["LEAD_SERVICE_URL"]         ?? "http://sales-svc:3003/leads",
    account:      process.env["CRM_SERVICE_URL"]          ?? "http://sales-svc:3003/accounts",
    contact:      process.env["CRM_SERVICE_URL"]          ?? "http://sales-svc:3003/contacts",
    invoice:      process.env["FINANCE_SERVICE_URL"]      ?? "http://finance-svc:3015/invoices",
    project:      process.env["PROJECT_SERVICE_URL"]      ?? "http://operations-svc:3007/projects",
    workorder:    process.env["SERVICE_SERVICE_URL"]      ?? "http://service-service:3028/work-orders",
    timeentry:    process.env["PROJECT_SERVICE_URL"]      ?? "http://operations-svc:3007/time-logs",
  };

  return SERVICE_MAP[entity.toLowerCase()] ?? null;
}

export default router;
