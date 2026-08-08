/**
 * Feature Flags routes — REQ-BE-09 / REQ-ARCH
 *
 * GET  /feature-flags          — list all flags for a tenant
 * GET  /feature-flags/:key     — get a single flag by key (used by getFeatureFlag helper)
 * POST /feature-flags          — create a new flag
 * PATCH /feature-flags/:key    — update enabled state or description
 * DELETE /feature-flags/:key   — delete a flag
 */

import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import { configFeatureFlagsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const featureFlagsRouter = Router();

// ── GET /feature-flags ────────────────────────────────────────────────────────
// List all feature flags for the tenant (from x-tenant-id header or ?tenantId= query param)
featureFlagsRouter.get("/", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string) || (req.query["tenantId"] as string);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing tenantId — provide x-tenant-id header or ?tenantId= query param");
    return;
  }

  try {
    const flags = await db
      .select()
      .from(configFeatureFlagsTable)
      .where(eq(configFeatureFlagsTable.tenantId, tenantId));

    res.json({ flags, total: flags.length });
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to list feature flags", { err: String(err) });
  }
});

// ── GET /feature-flags/:key ───────────────────────────────────────────────────
// Returns { enabled, value } — consumed by the shared getFeatureFlag() helper.
// Accepts tenantId via x-tenant-id header OR ?tenantId= query param so that
// server-side helpers (which don't set headers) can call this endpoint directly.
featureFlagsRouter.get("/:key", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string) || (req.query["tenantId"] as string);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing tenantId — provide x-tenant-id header or ?tenantId= query param");
    return;
  }

  const flagKey = req.params["key"]!;

  try {
    const [flag] = await db
      .select()
      .from(configFeatureFlagsTable)
      .where(
        and(
          eq(configFeatureFlagsTable.tenantId, tenantId),
          eq(configFeatureFlagsTable.flagKey, flagKey),
        ),
      );

    if (!flag) {
      // Unknown flags default to disabled — this allows services to call the endpoint
      // before the flag has been explicitly created in the admin UI.
      res.json({ flagKey, enabled: false, value: false });
      return;
    }

    res.json({
      id: flag.id,
      flagKey: flag.flagKey,
      enabled: flag.enabled,
      value: flag.enabled,   // alias: getFeatureFlag() checks both `enabled` and `value`
      description: flag.description,
      updatedAt: flag.updatedAt,
    });
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to get feature flag", { err: String(err) });
  }
});

// ── POST /feature-flags ───────────────────────────────────────────────────────
const createFlagSchema = z.object({
  flagKey: z.string().min(1).regex(/^[a-z_][a-z0-9_]*$/, "flagKey must be snake_case"),
  enabled: z.boolean().optional().default(false),
  description: z.string().optional(),
});

featureFlagsRouter.post("/", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string) || (req.query["tenantId"] as string);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing tenantId");
    return;
  }

  const parsed = createFlagSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Invalid request body", { issues: parsed.error.flatten() });
    return;
  }

  const { flagKey, enabled, description } = parsed.data;

  try {
    // Uniqueness check
    const [existing] = await db
      .select({ id: configFeatureFlagsTable.id })
      .from(configFeatureFlagsTable)
      .where(
        and(
          eq(configFeatureFlagsTable.tenantId, tenantId),
          eq(configFeatureFlagsTable.flagKey, flagKey),
        ),
      );

    if (existing) {
      errorResponse(res, 409, "FLAG_KEY_CONFLICT", `Feature flag '${flagKey}' already exists for this tenant`);
      return;
    }

    const [flag] = await db
      .insert(configFeatureFlagsTable)
      .values({ tenantId, flagKey, enabled, description })
      .returning();

    res.status(201).json(flag);
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to create feature flag", { err: String(err) });
  }
});

// ── PATCH /feature-flags/:key ─────────────────────────────────────────────────
const patchFlagSchema = z.object({
  enabled: z.boolean().optional(),
  description: z.string().optional(),
});

featureFlagsRouter.patch("/:key", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string) || (req.query["tenantId"] as string);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing tenantId");
    return;
  }

  const parsed = patchFlagSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Invalid request body", { issues: parsed.error.flatten() });
    return;
  }

  const flagKey = req.params["key"]!;

  try {
    const [updated] = await db
      .update(configFeatureFlagsTable)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(
        and(
          eq(configFeatureFlagsTable.tenantId, tenantId),
          eq(configFeatureFlagsTable.flagKey, flagKey),
        ),
      )
      .returning();

    if (!updated) {
      errorResponse(res, 404, "NOT_FOUND", `Feature flag '${flagKey}' not found`);
      return;
    }

    res.json(updated);
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to update feature flag", { err: String(err) });
  }
});

// ── DELETE /feature-flags/:key ────────────────────────────────────────────────
featureFlagsRouter.delete("/:key", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string) || (req.query["tenantId"] as string);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing tenantId");
    return;
  }

  const flagKey = req.params["key"]!;

  try {
    const [deleted] = await db
      .delete(configFeatureFlagsTable)
      .where(
        and(
          eq(configFeatureFlagsTable.tenantId, tenantId),
          eq(configFeatureFlagsTable.flagKey, flagKey),
        ),
      )
      .returning({ id: configFeatureFlagsTable.id });

    if (!deleted) {
      errorResponse(res, 404, "NOT_FOUND", `Feature flag '${flagKey}' not found`);
      return;
    }

    res.status(204).send();
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to delete feature flag", { err: String(err) });
  }
});
