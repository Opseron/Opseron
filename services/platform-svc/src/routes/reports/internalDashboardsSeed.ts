/**
 * POST /reports/internal/dashboards/seed
 * DELETE /reports/internal/dashboards/seed
 *
 * Internal endpoint used by launcher-service during business pack application (step 5).
 * Seeds dashboard layouts for a tenant from a business pack definition.
 * Idempotent: skips dashboards that already exist for the same tenantId + packId + name.
 *
 * Requirement 1.7 / R1
 */
import { Router, Request, Response } from "express";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { db, pool } from "../../db.js";
import { reportsDashboardsTable } from "../../schema/index.js";

const router = Router();

const tid = (req: Request): string => String(req.headers["x-tenant-id"] ?? "");

const dashboardSchema = z.object({
  name: z.string().min(1),
  layout: z.array(z.unknown()).default([]),
  isShared: z.boolean().optional().default(false),
});

const seedBodySchema = z.object({
  tenantId: z.string().min(1),
  packId: z.string().min(1),
  dashboards: z.array(dashboardSchema).min(1),
});

/**
 * POST /internal/dashboards/seed
 *
 * Accepts { tenantId, packId, dashboards[] } and inserts dashboard records for the tenant.
 * Idempotent: dashboards with the same tenantId + packId + name are skipped.
 * All inserts are wrapped in a single database transaction.
 *
 * Returns { seeded: number, skipped: number }
 */
router.post("/dashboards/seed", async (req: Request, res: Response) => {
  const parsed = seedBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
    return;
  }

  const { tenantId, packId, dashboards } = parsed.data;

  // Validate that x-tenant-id header matches body tenantId when header is present
  const headerTenantId = tid(req);
  if (headerTenantId && headerTenantId !== tenantId) {
    res.status(400).json({ error: "tenantId in body does not match x-tenant-id header" });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Fetch existing dashboards for this tenant + pack to enable idempotency check
    const existing = await db
      .select({ id: reportsDashboardsTable.id, name: reportsDashboardsTable.name })
      .from(reportsDashboardsTable)
      .where(
        and(
          eq(reportsDashboardsTable.tenantId, tenantId),
          eq(reportsDashboardsTable.packId, packId),
        ),
      );

    const existingNames = new Set(existing.map((d) => d.name));

    let seeded = 0;
    let skipped = 0;

    for (const dashboard of dashboards) {
      if (existingNames.has(dashboard.name)) {
        skipped++;
        continue;
      }

      await db.insert(reportsDashboardsTable).values({
        tenantId,
        name: dashboard.name,
        layout: dashboard.layout,
        ownerId: tenantId, // system-owned when seeded by a pack
        isShared: dashboard.isShared,
        sharePermission: "view",
        packId,
      });

      existingNames.add(dashboard.name);
      seeded++;
    }

    await client.query("COMMIT");

    res.status(200).json({ seeded, skipped });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[internal/dashboards/seed] Error seeding dashboards:", err);
    res.status(500).json({
      error: "Internal server error",
      message: err instanceof Error ? err.message : String(err),
    });
  } finally {
    client.release();
  }
});

/**
 * DELETE /internal/dashboards/seed
 *
 * Compensating transaction: removes seeded dashboards for a tenant + pack.
 * Accepts { tenantId, packId } in the request body.
 * Called by launcher-service during rollback.
 */
router.delete("/dashboards/seed", async (req: Request, res: Response) => {
  const headerTenantId = tid(req);

  const bodySchema = z.object({
    tenantId: z.string().uuid(),
    packId: z.string().min(1),
  });

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation Error", details: parsed.error.flatten() });
    return;
  }

  const { tenantId, packId } = parsed.data;

  if (headerTenantId && headerTenantId !== tenantId) {
    res.status(400).json({ error: "tenantId in body does not match x-tenant-id header" });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const result = await db
      .delete(reportsDashboardsTable)
      .where(
        and(
          eq(reportsDashboardsTable.tenantId, tenantId),
          eq(reportsDashboardsTable.packId, packId),
        ),
      )
      .returning({ id: reportsDashboardsTable.id });

    await client.query("COMMIT");

    res.status(200).json({ ok: true, deleted: result.length });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[internal/dashboards/seed] Error rolling back dashboards:", err);
    res.status(500).json({
      error: "Internal server error",
      message: err instanceof Error ? err.message : String(err),
    });
  } finally {
    client.release();
  }
});

export default router;
