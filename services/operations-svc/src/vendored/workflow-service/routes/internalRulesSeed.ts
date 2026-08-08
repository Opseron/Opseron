/**
 * POST /internal/rules/seed
 * DELETE /internal/rules/seed?packId=
 *
 * Internal endpoint used by launcher-service during business pack application.
 * Seeds automation rules for a tenant from a business pack definition.
 * Idempotent: skips rules that already exist for the same packId + name combination.
 *
 * Requirement 1.5 / R1.4
 */
import { Router, Request, Response } from "express";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db.js";
import { workflowsTable } from "../schema/index.js";

const router = Router();

const tid = (req: Request): string => String(req.headers["x-tenant-id"] ?? "");

/** Schema for a single automation rule from a business pack */
const ruleSchema = z.object({
  name: z.string().min(1),
  status: z.enum(["draft", "active", "paused"]).optional().default("active"),
  graph: z
    .object({
      nodes: z.array(z.unknown()),
      edges: z.array(z.unknown()),
      viewport: z.unknown().optional(),
    })
    .optional(),
  triggerConfig: z.record(z.unknown()).optional().nullable(),
  conditions: z.array(z.record(z.unknown())).optional().nullable(),
  actions: z.array(z.record(z.unknown())).optional().nullable(),
});

const seedBodySchema = z.object({
  tenantId: z.string().min(1),
  packId: z.string().min(1),
  rules: z.array(ruleSchema),
});

const defaultGraph = () => ({
  nodes: [
    {
      id: "trigger-1",
      type: "input",
      position: { x: 80, y: 120 },
      data: { label: "Trigger", sublabel: "Pack automation" },
    },
    {
      id: "action-1",
      type: "default",
      position: { x: 380, y: 120 },
      data: { label: "Action", sublabel: "Execute rule" },
    },
  ],
  edges: [{ id: "e1", source: "trigger-1", target: "action-1" }],
  viewport: { x: 0, y: 0, zoom: 1 },
});

/**
 * POST /internal/rules/seed
 * Accepts { tenantId, packId, rules[] } and inserts rules for the tenant.
 * Idempotent: rules with the same tenantId + name + packId tag are skipped.
 */
router.post("/rules/seed", async (req: Request, res: Response) => {
  const parsed = seedBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
    return;
  }

  const { tenantId, packId, rules } = parsed.data;

  // Validate that x-tenant-id header matches body tenantId when header is present
  const headerTenantId = tid(req);
  if (headerTenantId && headerTenantId !== tenantId) {
    res.status(400).json({ error: "tenantId in body does not match x-tenant-id header" });
    return;
  }

  try {
    // Fetch existing rules for this tenant to enable idempotency check
    const existingRules = await db.query.workflowsTable.findMany({
      where: eq(workflowsTable.tenantId, tenantId),
      columns: { name: true },
    });

    const existingNames = new Set(existingRules.map((r) => r.name));

    // Build the pack-scoped rule name to detect duplicates
    // Convention: "[packId] <ruleName>" so we can identify pack-seeded rules
    const packPrefix = `[${packId}] `;

    let seeded = 0;
    let skipped = 0;

    for (const rule of rules) {
      const scopedName = rule.name.startsWith(packPrefix)
        ? rule.name
        : `${packPrefix}${rule.name}`;

      // Skip if a rule with this scoped name already exists (idempotency)
      if (existingNames.has(scopedName)) {
        skipped++;
        continue;
      }

      await db.insert(workflowsTable).values({
        tenantId,
        name: scopedName,
        status: rule.status ?? "active",
        graph: (rule.graph ?? defaultGraph()) as typeof workflowsTable.$inferInsert["graph"],
        createdByUserId: null,
        ...(rule.triggerConfig !== undefined && rule.triggerConfig !== null && {
          triggerConfig: rule.triggerConfig as typeof workflowsTable.$inferInsert["triggerConfig"],
        }),
        ...(rule.conditions !== undefined && rule.conditions !== null && {
          conditions: rule.conditions as typeof workflowsTable.$inferInsert["conditions"],
        }),
        ...(rule.actions !== undefined && rule.actions !== null && {
          actions: rule.actions as typeof workflowsTable.$inferInsert["actions"],
        }),
      });

      existingNames.add(scopedName);
      seeded++;
    }

    res.status(200).json({
      ok: true,
      tenantId,
      packId,
      seeded,
      skipped,
      total: rules.length,
    });
  } catch (err) {
    console.error("[internal/rules/seed] Error seeding rules:", err);
    res.status(500).json({
      error: "Internal server error",
      message: err instanceof Error ? err.message : String(err),
    });
  }
});

/**
 * DELETE /internal/rules/seed?packId=
 * Compensating transaction: removes all rules seeded for a given packId + tenant.
 * Called by launcher-service during rollback.
 */
router.delete("/rules/seed", async (req: Request, res: Response) => {
  const tenantId = tid(req);
  const packId = req.query["packId"] as string | undefined;

  if (!tenantId) {
    res.status(400).json({ error: "x-tenant-id header is required" });
    return;
  }

  if (!packId) {
    res.status(400).json({ error: "packId query parameter is required" });
    return;
  }

  try {
    const packPrefix = `[${packId}] `;

    // Fetch all rules for this tenant that were seeded by this pack
    const allRules = await db.query.workflowsTable.findMany({
      where: eq(workflowsTable.tenantId, tenantId),
      columns: { id: true, name: true },
    });

    const packRules = allRules.filter((r) => r.name.startsWith(packPrefix));

    let deleted = 0;
    for (const rule of packRules) {
      await db
        .delete(workflowsTable)
        .where(
          and(
            eq(workflowsTable.id, rule.id),
            eq(workflowsTable.tenantId, tenantId),
          ),
        );
      deleted++;
    }

    res.status(200).json({ ok: true, tenantId, packId, deleted });
  } catch (err) {
    console.error("[internal/rules/seed] Error rolling back rules:", err);
    res.status(500).json({
      error: "Internal server error",
      message: err instanceof Error ? err.message : String(err),
    });
  }
});

export default router;
