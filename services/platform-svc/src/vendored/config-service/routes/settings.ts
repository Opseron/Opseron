import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../db.js";
import { configSettingsTable } from "../schema/index.js";
import { errorResponse } from "@Opseron/shared/errorResponse.js";

export const settingsRouter = Router();

const VALID_MODULES = [
  "hr", "crm", "tickets", "marketing", "commerce",
  "procurement", "service", "finance",
] as const;

function moduleKey(module: string): string {
  return `settings:${module}`;
}

// ── GET /settings/:module ──────────────────────────────────────────────────────
settingsRouter.get("/:module", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string) || (req.query["tenantId"] as string);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing tenantId");
    return;
  }

  const module = req.params["module"];
  if (!module || !(VALID_MODULES as readonly string[]).includes(module)) {
    errorResponse(res, 400, "INVALID_MODULE", `Invalid module '${module}'`);
    return;
  }

  try {
    const key = moduleKey(module);
    const [row] = await db
      .select()
      .from(configSettingsTable)
      .where(
        and(
          eq(configSettingsTable.tenantId, tenantId),
          eq(configSettingsTable.key, key),
        ),
      );

    if (!row) {
      res.json({ key, value: {} });
      return;
    }

    res.json({ key, value: row.value, updatedAt: row.updatedAt });
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to get settings", { err: String(err) });
  }
});

// ── PUT /settings/:module ──────────────────────────────────────────────────────
const putSettingsSchema = z.object({
  value: z.record(z.string(), z.unknown()),
});

settingsRouter.put("/:module", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string) || (req.query["tenantId"] as string);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing tenantId");
    return;
  }

  const module = req.params["module"];
  if (!module || !(VALID_MODULES as readonly string[]).includes(module)) {
    errorResponse(res, 400, "INVALID_MODULE", `Invalid module '${module}'`);
    return;
  }

  const parsed = putSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    errorResponse(res, 400, "VALIDATION_ERROR", "Invalid request body", { issues: parsed.error.flatten() });
    return;
  }

  const key = moduleKey(module);

  try {
    const [existing] = await db
      .select({ id: configSettingsTable.id })
      .from(configSettingsTable)
      .where(
        and(
          eq(configSettingsTable.tenantId, tenantId),
          eq(configSettingsTable.key, key),
        ),
      );

    if (existing) {
      const [updated] = await db
        .update(configSettingsTable)
        .set({ value: parsed.data.value, updatedAt: new Date() })
        .where(eq(configSettingsTable.id, existing.id))
        .returning();

      res.json({ key, value: updated.value, updatedAt: updated.updatedAt });
    } else {
      const [created] = await db
        .insert(configSettingsTable)
        .values({ tenantId, key, value: parsed.data.value })
        .returning();

      res.status(201).json({ key, value: created.value, updatedAt: created.updatedAt });
    }
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to save settings", { err: String(err) });
  }
});

// ── GET /settings ──────────────────────────────────────────────────────────────
// List all module settings for the tenant (for admin dashboard)
settingsRouter.get("/", async (req, res) => {
  const tenantId = (req.headers["x-tenant-id"] as string) || (req.query["tenantId"] as string);
  if (!tenantId) {
    errorResponse(res, 400, "MISSING_TENANT", "Missing tenantId");
    return;
  }

  try {
    const rows = await db
      .select()
      .from(configSettingsTable)
      .where(and(eq(configSettingsTable.tenantId, tenantId)));

    const moduleSettings = rows
      .filter(r => r.key !== null && r.key.startsWith("settings:"))
      .reduce((acc, r) => {
        const moduleName = r.key.replace("settings:", "");
        acc[moduleName] = r.value;
        return acc;
      }, {} as Record<string, unknown>);

    res.json({ moduleSettings, total: Object.keys(moduleSettings).length });
  } catch (err) {
    errorResponse(res, 500, "INTERNAL_ERROR", "Failed to list settings", { err: String(err) });
  }
});
