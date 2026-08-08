/**
 * Sandbox Workspace Isolation — Requirement R9
 *
 * POST /launcher/sandbox/create
 *   Clone production config (workflows, custom fields, COA) to a new sandbox tenant.
 *
 * POST /launcher/sandbox/reset
 *   Truncate all transactional tables in the sandbox tenant within 60 seconds.
 *
 * POST /launcher/sandbox/promote/:workflowId
 *   Initiate 2-admin approval flow via config-service approval workflows.
 */
import { Router, Request, Response } from "express";
import { z } from "zod";
import pino from "pino";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

const router = Router();
const logger = pino({ base: { service: "launcher-service", route: "sandbox" } });

// Service base URLs
    const AUTH_URL     = process.env["AUTH_SERVICE_URL"]     ?? "http://localhost:3001";
const WORKFLOW_URL = process.env["WORKFLOW_SERVICE_URL"] ?? "http://localhost:3007";
const CONFIG_URL   = process.env["CONFIG_SERVICE_URL"]   ?? "http://localhost:3009";
const FINANCE_URL  = process.env["FINANCE_SERVICE_URL"]  ?? "http://localhost:3015";

const tid = (req: Request) => req.headers["x-tenant-id"] as string | undefined;
const uid = (req: Request) => req.headers["x-user-id"]   as string | undefined;

/** Forward a JSON request to a downstream service. Returns parsed body or throws. */
async function callService(
  url: string,
  method: "GET" | "POST" | "DELETE",
  tenantId: string,
  body?: unknown,
): Promise<unknown> {
  const resp = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": tenantId,
      "x-user-id": "system",
      ...internalAuthHeaders(),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(55_000),
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => "");
    throw new Error(`${method} ${url} → ${resp.status}: ${text}`);
  }

  return resp.json().catch(() => ({}));
}

/* ─────────────────────────────────────────────────────────────────────────────
 * POST /sandbox/create
 * Body: { sandboxName?: string }
 *
 * 1. Create a new tenant in auth-service with is_sandbox=true, production_tenant_id=<caller>
 * 2. Clone workflows from workflow-service
 * 3. Clone custom fields from config-service
 * 4. Clone chart of accounts from finance-service
 * ───────────────────────────────────────────────────────────────────────────── */
const createSandboxSchema = z.object({
  sandboxName: z.string().min(1).max(120).optional(),
});

router.post("/sandbox/create", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  const userId   = uid(req);

  if (!tenantId || !userId) {
    res.status(401).json({ error: "Unauthorized", message: "Missing tenant or user context" });
    return;
  }

  const parsed = createSandboxSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation error", details: parsed.error.flatten() });
    return;
  }

  const sandboxName = parsed.data.sandboxName ?? `Sandbox (${new Date().toISOString().slice(0, 10)})`;

  try {
    // Step 1: Create sandbox tenant in auth-service
    logger.info({ tenantId }, "sandbox/create: creating sandbox tenant");
    const sandboxTenant = await callService(
      `${AUTH_URL}/tenants/sandbox`,
      "POST",
      tenantId,
      {
        name: sandboxName,
        productionTenantId: tenantId,
        createdByUserId: userId,
      },
    ) as { id: string; slug: string };

    const sandboxTenantId = sandboxTenant.id;
    logger.info({ sandboxTenantId }, "sandbox/create: sandbox tenant created");

    const cloneErrors: string[] = [];

    // Step 2: Clone workflows
    try {
      await callService(
        `${WORKFLOW_URL}/internal/workflows/clone`,
        "POST",
        tenantId,
        { targetTenantId: sandboxTenantId },
      );
      logger.info({ sandboxTenantId }, "sandbox/create: workflows cloned");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn({ err: msg }, "sandbox/create: workflow clone failed (non-fatal)");
      cloneErrors.push(`workflows: ${msg}`);
    }

    // Step 3: Clone custom fields
    try {
      await callService(
        `${CONFIG_URL}/internal/custom-fields/clone`,
        "POST",
        tenantId,
        { targetTenantId: sandboxTenantId },
      );
      logger.info({ sandboxTenantId }, "sandbox/create: custom fields cloned");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn({ err: msg }, "sandbox/create: custom fields clone failed (non-fatal)");
      cloneErrors.push(`custom-fields: ${msg}`);
    }

    // Step 4: Clone chart of accounts
    try {
      await callService(
        `${FINANCE_URL}/internal/coa/clone`,
        "POST",
        tenantId,
        { targetTenantId: sandboxTenantId },
      );
      logger.info({ sandboxTenantId }, "sandbox/create: COA cloned");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn({ err: msg }, "sandbox/create: COA clone failed (non-fatal)");
      cloneErrors.push(`coa: ${msg}`);
    }

    res.status(201).json({
      sandboxTenantId,
      sandboxSlug: sandboxTenant.slug,
      sandboxName,
      productionTenantId: tenantId,
      cloneErrors: cloneErrors.length > 0 ? cloneErrors : undefined,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error({ err: message, tenantId }, "sandbox/create: failed");
    res.status(500).json({ error: "Sandbox creation failed", message });
  }
});

/* ─────────────────────────────────────────────────────────────────────────────
 * POST /sandbox/reset
 *
 * Truncates all transactional tables in the sandbox tenant within 60 seconds.
 * Only callable from a sandbox tenant (is_sandbox must be true).
 * ───────────────────────────────────────────────────────────────────────────── */
router.post("/sandbox/reset", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  const userId   = uid(req);

  if (!tenantId || !userId) {
    res.status(401).json({ error: "Unauthorized", message: "Missing tenant or user context" });
    return;
  }

  try {
    // Verify this is actually a sandbox tenant
    const tenantInfo = await callService(
      `${AUTH_URL}/tenants/${tenantId}`,
      "GET",
      tenantId,
    ) as { isSandbox?: boolean };

    if (!tenantInfo.isSandbox) {
      res.status(403).json({
        error: "Forbidden",
        message: "Reset is only allowed on sandbox tenants",
      });
      return;
    }

    logger.info({ tenantId }, "sandbox/reset: starting transactional data truncation");

    // Delegate truncation to each service's internal reset endpoint
    const SERVICES_TO_RESET = [
      { name: "finance",     url: `${FINANCE_URL}/internal/sandbox/reset` },
      { name: "workflow",    url: `${WORKFLOW_URL}/internal/sandbox/reset` },
      { name: "config",      url: `${CONFIG_URL}/internal/sandbox/reset` },
    ];

    const resetErrors: string[] = [];

    await Promise.allSettled(
      SERVICES_TO_RESET.map(async ({ name, url }) => {
        try {
          await callService(url, "POST", tenantId, {});
          logger.info({ tenantId, service: name }, "sandbox/reset: service reset ok");
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          logger.warn({ tenantId, service: name, err: msg }, "sandbox/reset: service reset failed");
          resetErrors.push(`${name}: ${msg}`);
        }
      }),
    );

    res.json({
      ok: true,
      tenantId,
      resetAt: new Date().toISOString(),
      errors: resetErrors.length > 0 ? resetErrors : undefined,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error({ err: message, tenantId }, "sandbox/reset: failed");
    res.status(500).json({ error: "Sandbox reset failed", message });
  }
});

/* ─────────────────────────────────────────────────────────────────────────────
 * POST /sandbox/promote/:workflowId
 *
 * Initiates a 2-admin approval flow via config-service approval workflows.
 * The workflow definition is copied to production only after both admins approve.
 * ───────────────────────────────────────────────────────────────────────────── */
const promoteSchema = z.object({
  targetProductionTenantId: z.string().uuid().optional(),
  notes: z.string().max(1000).optional(),
});

router.post("/sandbox/promote/:workflowId", async (req: Request, res: Response) => {
  const tenantId  = tid(req);
  const userId    = uid(req);
  const { workflowId } = req.params;

  if (!tenantId || !userId) {
    res.status(401).json({ error: "Unauthorized", message: "Missing tenant or user context" });
    return;
  }

  if (!workflowId) {
    res.status(400).json({ error: "Bad Request", message: "workflowId is required" });
    return;
  }

  const parsed = promoteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation error", details: parsed.error.flatten() });
    return;
  }

  try {
    // Verify this is a sandbox tenant and get the production tenant ID
    const tenantInfo = await callService(
      `${AUTH_URL}/tenants/${tenantId}`,
      "GET",
      tenantId,
    ) as { isSandbox?: boolean; productionTenantId?: string };

    if (!tenantInfo.isSandbox) {
      res.status(403).json({
        error: "Forbidden",
        message: "Promote is only allowed from sandbox tenants",
      });
      return;
    }

    const productionTenantId =
      parsed.data.targetProductionTenantId ?? tenantInfo.productionTenantId;

    if (!productionTenantId) {
      res.status(400).json({
        error: "Bad Request",
        message: "No production tenant linked to this sandbox. Provide targetProductionTenantId.",
      });
      return;
    }

    logger.info({ tenantId, workflowId, productionTenantId }, "sandbox/promote: creating approval instance");

    // Create a 2-admin approval instance in config-service
    const approvalInstance = await callService(
      `${CONFIG_URL}/approvals/instances`,
      "POST",
      tenantId,
      {
        entityType: "sandbox_promotion",
        entityId: workflowId,
        requestedByUserId: userId,
        metadata: {
          sandboxTenantId: tenantId,
          productionTenantId,
          workflowId,
          notes: parsed.data.notes ?? "",
        },
        steps: [
          { order: 1, approverRole: "admin", label: "First admin approval" },
          { order: 2, approverRole: "admin", label: "Second admin approval" },
        ],
      },
    ) as { id: string };

    res.status(202).json({
      approvalInstanceId: approvalInstance.id,
      workflowId,
      sandboxTenantId: tenantId,
      productionTenantId,
      status: "pending_approval",
      message: "Promotion requires approval from 2 administrators. An approval request has been created.",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    logger.error({ err: message, tenantId, workflowId }, "sandbox/promote: failed");
    res.status(500).json({ error: "Sandbox promotion failed", message });
  }
});

export default router;
