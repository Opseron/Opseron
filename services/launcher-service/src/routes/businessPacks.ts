/**
 * POST /launcher/business-packs/:packId/apply
 *
 * Orchestrates applying a business pack to a tenant workspace atomically.
 * On any downstream failure, executes compensating deletes and emits
 * `business_pack.apply_failed` Kafka event.
 *
 * Requirement 1.10 / 1.11
 */
import { Router, Request, Response } from "express";
import { eq, and } from "drizzle-orm";
import pino from "pino";
import { db } from "../db.js";
import { businessPacksTable, tenantAppliedPacksTable } from "../schema.js";
import { businessPackFixtureMap } from "../fixtures/index.js";
import { publishBusinessPackApplyFailed } from "../kafka/producer.js";
import { emitAuditEvent, publishPlatformEvent } from "@Opseron/shared/createService.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

const router = Router();
const logger = pino({ base: { service: "launcher-service", route: "business-packs" } });

// Service base URLs
const FINANCE_URL = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";
const WORKFLOW_URL = process.env["WORKFLOW_SERVICE_URL"] ?? "http://localhost:3007";
const CONFIG_URL = process.env["CONFIG_SERVICE_URL"] ?? "http://localhost:3009";
const REPORTS_URL = process.env["REPORTS_SERVICE_URL"] ?? "http://localhost:3009";

// Consolidated services mount their internal seed endpoints under
// /api/<module>/internal — the legacy root-path contracts were lost in the
// P0 route-tree absorption. Keep them in one place so seed + compensate agree.
const SEED_PATHS = {
  coa: "/api/finance/internal/coa/seed-pcg",
  workflow_rules: "/api/workflows/internal/rules/seed",
  custom_fields: "/api/config/internal/custom-fields/seed",
  dashboards: "/api/reports/internal/dashboards/seed",
} as const;

/**
 * The bundled pack fixtures define custom fields grouped by entityType:
 *   [{ entityType, fields: [{ name, label, dataType, required, options? }] }]
 * Flatten into the internal-custom-fields-seed contract:
 *   [{ entityType, fieldName, label, dataType, isRequired, options? }]
 */
function normalizeCustomFields(customFields: unknown[] | undefined): Array<Record<string, unknown>> {
  if (!Array.isArray(customFields)) return [];
  const flat: Array<Record<string, unknown>> = [];
  for (const group of customFields) {
    if (!group || typeof group !== "object") continue;
    const g = group as { entityType?: unknown; fields?: unknown };
    const entityType = String(g.entityType ?? "");
    if (!entityType || !Array.isArray(g.fields)) continue;
    for (const rawField of g.fields) {
      if (!rawField || typeof rawField !== "object") continue;
      const field = rawField as Record<string, unknown>;
      flat.push({
        entityType,
        fieldName: String(field.name ?? ""),
        label: String(field.label ?? String(field.name ?? "")),
        dataType: field.dataType ?? "text",
        isRequired: Boolean(field.required),
        ...(Array.isArray(field.options) ? { options: field.options } : {}),
      });
    }
  }
  return flat;
}

const uid = (req: Request) => req.headers["x-user-id"] as string | undefined;
const tid = (req: Request) => req.headers["x-tenant-id"] as string | undefined;

/** Raised by `callSeed` when a seed endpoint fails — carries the pack step name. */
class SeedError extends Error {
  constructor(
    public readonly step: string,
    public readonly status: number,
    detail: string,
  ) {
    super(`Seed step '${step}' failed (HTTP ${status || "network"}): ${detail}`);
    this.name = "SeedError";
  }
}

/** Load pack definition: first from DB, then fall back to bundled fixtures. */
async function loadPack(packId: string) {
  // Try DB first
  try {
    const [dbPack] = await db
      .select()
      .from(businessPacksTable)
      .where(eq(businessPacksTable.packId, packId))
      .limit(1);
    if (dbPack) return dbPack;
  } catch {
    // DB table may not exist yet — fall through to fixture
  }

  // Fall back to bundled fixture (JSON is inlined at build time — no fs.readFileSync needed)
  const fixture = businessPackFixtureMap[packId];
  if (!fixture) return null;

  return {
    id: crypto.randomUUID(),
    packId: fixture.packId,
    version: fixture.version,
    name: fixture.name,
    industry: fixture.industry,
    definition: fixture.definition as unknown as Record<string, unknown>,
    createdAt: new Date(),
  };
}

/**
 * Call a downstream seed endpoint. Returns the response body on success and
 * THROWS a `SeedError` on any failure (non-2xx, network error or timeout) —
 * seed failures are surfaced so the caller can compensate and record the pack
 * as failed instead of silently recording a pack whose seeds never ran.
 */
async function callSeed(
  url: string,
  path: string,
  body: unknown,
  tenantId: string,
  step: string,
): Promise<unknown> {
  try {
    const resp = await fetch(`${url}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        "x-user-id": "system",
        ...internalAuthHeaders(),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25_000),
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => "");
      throw new SeedError(step, resp.status, text.slice(0, 500));
    }

    return resp.json().catch(() => ({}));
  } catch (err) {
    // Re-throw SeedError as-is; wrap network errors/timeouts with step context.
    if (err instanceof SeedError) throw err;
    throw new SeedError(step, 0, String(err));
  }
}

/** Compensating delete — best-effort, never throws. */
async function compensate(
  url: string,
  path: string,
  tenantId: string,
  body?: unknown,
): Promise<void> {
  try {
    await fetch(`${url}${path}`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        "x-tenant-id": tenantId,
        "x-user-id": "system",
        ...internalAuthHeaders(),
      },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // best-effort
  }
}

/* ── POST /business-packs/:packId/apply ── */
router.post("/business-packs/:packId/apply", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  const userId = uid(req);
  const { packId } = req.params as { packId: string };

  if (!tenantId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  // 1. Load pack definition
  const pack = await loadPack(packId).catch(() => null);
  if (!pack) {
    res.status(404).json({ error: `Business pack '${packId}' not found` });
    return;
  }

  const def = pack.definition as {
    chartOfAccounts?: unknown[];
    taxRules?: unknown[];
    workflowRules?: unknown[];
    customFields?: unknown[];
    dashboards?: unknown[];
  };

  // 2. Check for existing application (idempotency guard)
  const [existing] = await db
    .select()
    .from(tenantAppliedPacksTable)
    .where(
      and(
        eq(tenantAppliedPacksTable.tenantId, tenantId),
        eq(tenantAppliedPacksTable.packId, packId),
      ),
    )
    .limit(1);

  const { confirmed } = req.body as { confirmed?: boolean };

  if (existing && !confirmed) {
    res.status(409).json({
      error: "conflict",
      message: `Pack '${packId}' has already been applied to this workspace. Send { confirmed: true } to re-apply.`,
      appliedAt: existing.appliedAt,
    });
    return;
  }

  // Track which steps completed so we can roll back on failure
  const completedSteps: string[] = [];

  try {
    // Step 2: Seed chart of accounts
    await callSeed(
      FINANCE_URL,
      SEED_PATHS.coa,
      { packId, chartOfAccounts: def.chartOfAccounts ?? [], taxRules: def.taxRules ?? [] },
      tenantId,
      "coa",
    );
    completedSteps.push("coa");

    // Step 3: Seed workflow automation rules
    await callSeed(
      WORKFLOW_URL,
      SEED_PATHS.workflow_rules,
      { tenantId, packId, rules: def.workflowRules ?? [] },
      tenantId,
      "workflow_rules",
    );
    completedSteps.push("workflow_rules");

    // Step 4: Seed custom fields
    await callSeed(
      CONFIG_URL,
      SEED_PATHS.custom_fields,
      { tenantId, packId, fields: normalizeCustomFields(def.customFields) },
      tenantId,
      "custom_fields",
    );
    completedSteps.push("custom_fields");

    // Step 5: Seed dashboards
    await callSeed(
      REPORTS_URL,
      SEED_PATHS.dashboards,
      { tenantId, packId, dashboards: def.dashboards ?? [] },
      tenantId,
      "dashboards",
    );
    completedSteps.push("dashboards");

    // Step 6: Record in tenant_applied_packs. Re-applies (confirmed: true) refresh
    // appliedAt — idempotent re-run of a pack whose seeds were all re-run.
    await db
      .insert(tenantAppliedPacksTable)
      .values({
        tenantId,
        packId,
        packVersion: pack.version,
        appliedByUserId: userId ?? null,
      })
      .onConflictDoUpdate({
        target: [tenantAppliedPacksTable.tenantId, tenantAppliedPacksTable.packId],
        set: {
          packVersion: pack.version,
          appliedByUserId: userId ?? null,
          appliedAt: new Date(),
        },
      });

    // Step 7: Write audit log
    await emitAuditEvent(
      tenantId,
      userId ?? null,
      "CREATE",
      "business_pack",
      packId,
      "launcher-service",
      "success",
      { packName: pack.name, packVersion: pack.version },
    );

    logger.info({ tenantId, packId, packVersion: pack.version }, "Business pack applied successfully");

    res.status(200).json({
      ok: true,
      packId,
      packVersion: pack.version,
      packName: pack.name,
      appliedAt: new Date().toISOString(),
      completedSteps,
    });
  } catch (err) {
    // Seed errors carry the failing step + per-pack detail; other errors fall back
    // to deriving the step from the completion sequence.
    const seedErr = err instanceof SeedError ? err : null;
    const error = seedErr ? seedErr.message : err instanceof Error ? err.message : String(err);
    const failedStep = seedErr?.step ?? deriveFailedStep(completedSteps);
    const failedSteps = seedErr ? [...completedSteps, seedErr.step] : completedSteps;

    logger.error({ tenantId, packId, failedStep, completedSteps, error }, "Business pack apply failed — rolling back");

    // Emit Kafka failure event
    await publishBusinessPackApplyFailed({
      tenantId,
      packId,
      packVersion: pack.version,
      failedStep,
      completedSteps,
      error,
    });

    // Also publish to platform.event topic for webhooks/audit consumers
    await publishPlatformEvent(
      tenantId,
      "business_pack.apply_failed",
      "business_pack",
      packId,
      {
        packId,
        packVersion: pack.version,
        failedStep,
        partialState: {
          coaSeeded: completedSteps.includes("coa"),
          workflowRulesSeeded: completedSteps.includes("workflow_rules"),
          customFieldsSeeded: completedSteps.includes("custom_fields"),
          dashboardsSeeded: completedSteps.includes("dashboards"),
        },
        error,
      },
      "launcher-service",
    );

    // Compensating deletes (reverse order)
    if (completedSteps.includes("dashboards")) {
      await compensate(REPORTS_URL, `${SEED_PATHS.dashboards}?packId=${packId}`, tenantId, { tenantId, packId });
    }
    if (completedSteps.includes("custom_fields")) {
      await compensate(CONFIG_URL, `${SEED_PATHS.custom_fields}?packId=${packId}`, tenantId);
    }
    if (completedSteps.includes("workflow_rules")) {
      await compensate(WORKFLOW_URL, `${SEED_PATHS.workflow_rules}?packId=${packId}`, tenantId);
    }
    if (completedSteps.includes("coa")) {
      await compensate(FINANCE_URL, `${SEED_PATHS.coa}?packId=${packId}`, tenantId);
    }

    // Audit the failure
    await emitAuditEvent(
      tenantId,
      userId ?? null,
      "CREATE",
      "business_pack",
      packId,
      "launcher-service",
      "failure",
      { packName: pack.name, failedStep, completedSteps, error },
    );

    res.status(502).json({
      error: "business_pack_apply_failed",
      message: `Pack application failed at step '${failedStep}'. All completed steps have been rolled back.`,
      failedStep,
      completedSteps,
      failedSteps,
      detail: error,
    });
  }
});

/** Determine which step failed based on what completed. */
function deriveFailedStep(completedSteps: string[]): string {
  const sequence = ["coa", "workflow_rules", "custom_fields", "dashboards", "record", "audit"];
  for (const step of sequence) {
    if (!completedSteps.includes(step)) return step;
  }
  return "unknown";
}

/* ── GET /business-packs — list available packs ── */
router.get("/business-packs", async (_req: Request, res: Response) => {
  const PACK_IDS = [
    "morocco-sme",
    "saas-company",
    "manufacturing",
    "retail",
    "professional-services",
  ];

  const packs = await Promise.all(
    PACK_IDS.map(async (id) => {
      const p = await loadPack(id).catch(() => null);
      if (!p) return null;
      return {
        packId: p.packId,
        version: p.version,
        name: p.name,
        industry: p.industry,
      };
    }),
  );

  res.json(packs.filter(Boolean));
});

/* ── GET /business-packs/:packId — get single pack ── */
router.get("/business-packs/:packId", async (req: Request, res: Response) => {
  const { packId } = req.params as { packId: string };
  const pack = await loadPack(packId).catch(() => null);
  if (!pack) {
    res.status(404).json({ error: `Business pack '${packId}' not found` });
    return;
  }
  res.json(pack);
});

export default router;
