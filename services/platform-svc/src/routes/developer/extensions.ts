import { Router } from "express";
import { z } from "zod";
import { eq, and } from "drizzle-orm";
import { db } from "../../db.js";
import { developerExtensionsTable } from "../../schema/index.js";

export const extensionsRouter = Router();

const installSchema = z.object({
  extensionId: z.string().min(1),
  name: z.string().min(1),
  version: z.string().min(1),
  publisher: z.string().min(1),
  source: z.string().default("marketplace"),
  category: z.string(),
  description: z.string().optional(),
  icon: z.string().optional(),
  iconColor: z.string().optional(),
  homepage: z.string().optional(),
  docsUrl: z.string().optional(),
  rating: z.string().optional(),
  installs: z.string().optional(),
  manifest: z.record(z.unknown()),
  config: z.record(z.unknown()).optional(),
});

// GET /extensions — list installed extensions
extensionsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const extensions = await db
    .select()
    .from(developerExtensionsTable)
    .where(eq(developerExtensionsTable.tenantId, tenantId));

  return res.json(extensions);
});

// POST /extensions — install an extension
extensionsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });
  if (!userId) return res.status(400).json({ error: "Missing x-user-id header" });

  const parsed = installSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  // Check if already installed
  const existing = await db
    .select({ id: developerExtensionsTable.id })
    .from(developerExtensionsTable)
    .where(
      and(
        eq(developerExtensionsTable.tenantId, tenantId),
        eq(developerExtensionsTable.extensionId, parsed.data.extensionId),
      ),
    );

  if (existing.length > 0) {
    return res.status(409).json({ error: "ALREADY_INSTALLED" });
  }

  const [ext] = await db
    .insert(developerExtensionsTable)
    .values({
      tenantId,
      extensionId: parsed.data.extensionId,
      name: parsed.data.name,
      version: parsed.data.version,
      publisher: parsed.data.publisher,
      source: parsed.data.source,
      category: parsed.data.category,
      description: parsed.data.description,
      icon: parsed.data.icon,
      iconColor: parsed.data.iconColor,
      homepage: parsed.data.homepage,
      docsUrl: parsed.data.docsUrl,
      rating: parsed.data.rating,
      installs: parsed.data.installs,
      manifest: parsed.data.manifest as Record<string, unknown>,
      config: (parsed.data.config ?? {}) as Record<string, unknown>,
      installedById: userId,
    })
    .returning();

  return res.status(201).json(ext);
});

// DELETE /extensions/:id — uninstall an extension
extensionsRouter.delete("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [deleted] = await db
    .delete(developerExtensionsTable)
    .where(
      and(
        eq(developerExtensionsTable.id, req.params.id as string),
        eq(developerExtensionsTable.tenantId, tenantId),
      ),
    )
    .returning({ id: developerExtensionsTable.id });

  if (!deleted) return res.status(404).json({ error: "Not found" });
  return res.json({ success: true });
});

// PATCH /extensions/:id — toggle enabled or update config
extensionsRouter.patch("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const patchSchema = z.object({
    enabled: z.boolean().optional(),
    config: z.record(z.unknown()).optional(),
  });

  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const [updated] = await db
    .update(developerExtensionsTable)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(
      and(
        eq(developerExtensionsTable.id, req.params.id as string),
        eq(developerExtensionsTable.tenantId, tenantId),
      ),
    )
    .returning();

  if (!updated) return res.status(404).json({ error: "Not found" });
  return res.json(updated);
});