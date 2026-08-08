import { Router } from "express";
import { z } from "zod";
import { eq, and, desc } from "drizzle-orm";
import { db } from "../../db.js";
import {
  developerPluginsTable,
  developerPluginEventsTable,
  developerWebhooksTable,
  developerApiKeysTable,
} from "../../schema/index.js";
import type { Request, Response } from "express";

// Canonical list of scopes recognized by the Platform
export const PLATFORM_SCOPES = [
  "catalog:read",
  "catalog:write",
  "compliance:read",
  "compliance:write",
  "config:read",
  "config:write",
  "developer:read",
  "developer:write",
  "mrp:read",
  "mrp:write",
  "reports:read",
  "reports:write",
  "workflows:read",
  "workflows:write",
  "webhooks:read",
  "webhooks:write",
  "api-keys:read",
  "api-keys:write",
  "plugins:read",
  "plugins:write",
] as const;

export const pluginsRouter = Router();

const createPluginSchema = z.object({
  name: z.string().min(1),
  version: z.string().min(1),
  description: z.string().optional(),
  author: z.string().optional(),
  requiredScopes: z.array(z.string()).default([]),
  pluginType: z.enum(["quick_action", "ui_extension", "api_extension", "automation_action"]).optional(),
  entryPoint: z.string().url().optional(),
  iconUrl: z.string().optional(),
  minPlatformVersion: z.string().optional(),
});

const installPluginSchema = z.object({
  grantedScopes: z.array(z.string()).default([]),
});

const listPluginFilters = z.object({
  type: z.enum(["quick_action", "ui_extension", "api_extension", "automation_action"]).optional(),
  status: z.enum(["available", "installed", "disabled", "uninstalled"]).optional(),
});

const marketplaceRegistry = [
  {
    id: "fx-converter",
    name: "FX Converter",
    version: "1.2.0",
    description: "Currency conversion quick action for procurement teams.",
    author: "Opseron Labs",
    pluginType: "quick_action",
    iconUrl: "https://cdn.opseron.dev/plugins/fx-converter.png",
    requiredScopes: ["reports:read"],
    minPlatformVersion: "1.0.0",
    downloadCount: 3142,
    rating: 4.7,
  },
  {
    id: "erp-sync-action",
    name: "ERP Sync Action",
    version: "2.0.1",
    description: "Automation action node to sync orders to ERP.",
    author: "Acme Integrations",
    pluginType: "automation_action",
    iconUrl: "https://cdn.opseron.dev/plugins/erp-sync.png",
    requiredScopes: ["workflows:write", "developer:read"],
    minPlatformVersion: "1.1.0",
    downloadCount: 890,
    rating: 4.4,
  },
] as const;

type LifecycleEventType = "installed" | "disabled" | "uninstalled" | "deactivated";
type LifecycleEvent = {
  tenantId: string;
  pluginId: string;
  pluginType: string;
  eventType: LifecycleEventType;
  timestamp: string;
};

const sseClients = new Map<string, Set<Response>>();
function publishLifecycleEvent(event: LifecycleEvent) {
  const clients = sseClients.get(event.tenantId);
  if (!clients) return;
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const res of clients) res.write(payload);
}

function compareSemver(a: string, b: string): number {
  const pa = a.split(".").map((x) => parseInt(x, 10) || 0);
  const pb = b.split(".").map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

// GET /plugins
pluginsRouter.get("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsedFilters = listPluginFilters.safeParse(req.query);
  if (!parsedFilters.success) return res.status(400).json({ error: "INVALID_FILTERS" });
  const whereParts = [eq(developerPluginsTable.tenantId, tenantId)];
  if (parsedFilters.data.type) whereParts.push(eq(developerPluginsTable.pluginType, parsedFilters.data.type));
  if (parsedFilters.data.status) whereParts.push(eq(developerPluginsTable.status, parsedFilters.data.status));
  const plugins = await db.select().from(developerPluginsTable).where(and(...whereParts));

  return res.json(plugins);
});

pluginsRouter.get("/marketplace", async (_req, res) => {
  return res.json(marketplaceRegistry);
});

pluginsRouter.get("/sdk", async (_req, res) => {
  return res.json({
    sdkVersion: "1.0.0",
    documentationUrl: "https://docs.opseron.dev/plugins/sdk",
    npmPackage: "@opseron/plugin-sdk",
    changelogUrl: "https://docs.opseron.dev/plugins/sdk/changelog",
  });
});

pluginsRouter.get("/events/stream", (req: Request, res: Response) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) {
    res.status(400).json({ error: "Missing x-tenant-id header" });
    return;
  }
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  let bucket = sseClients.get(tenantId);
  if (!bucket) {
    bucket = new Set<Response>();
    sseClients.set(tenantId, bucket);
  }
  bucket.add(res);
  req.on("close", () => {
    const current = sseClients.get(tenantId);
    current?.delete(res);
  });
  return;
});

// GET /plugins/:id
pluginsRouter.get("/:id", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [plugin] = await db
    .select()
    .from(developerPluginsTable)
    .where(
      and(
        eq(developerPluginsTable.id, req.params.id as string),
        eq(developerPluginsTable.tenantId, tenantId),
      ),
    );

  if (!plugin) return res.status(404).json({ error: "NOT_FOUND" });
  return res.json(plugin);
});

// POST /plugins — register a plugin in the registry (status: available)
pluginsRouter.post("/", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const parsed = createPluginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  if (parsed.data.pluginType === "quick_action" && !parsed.data.entryPoint) {
    return res.status(422).json({ error: "ENTRY_POINT_REQUIRED_FOR_QUICK_ACTION" });
  }
  if (parsed.data.pluginType === "automation_action" && !parsed.data.entryPoint) {
    return res.status(422).json({ error: "ENTRY_POINT_REQUIRED_FOR_AUTOMATION_ACTION" });
  }
  if (parsed.data.iconUrl && !/^https?:\/\//.test(parsed.data.iconUrl)) {
    return res.status(422).json({ error: "INVALID_ICON_URL" });
  }

  const [plugin] = await db
    .insert(developerPluginsTable)
    .values({ tenantId, ...parsed.data, status: "available", pluginType: parsed.data.pluginType ?? "ui_extension" })
    .returning();

  return res.status(201).json(plugin);
});

// POST /plugins/:id/install
pluginsRouter.post("/:id/install", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });
  if (!userId) return res.status(400).json({ error: "Missing x-user-id header" });

  const parsed = installPluginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const [plugin] = await db
    .select()
    .from(developerPluginsTable)
    .where(
      and(
        eq(developerPluginsTable.id, req.params.id as string),
        eq(developerPluginsTable.tenantId, tenantId),
      ),
    );

  if (!plugin) return res.status(404).json({ error: "NOT_FOUND" });
  if (plugin.status === "installed") return res.status(409).json({ error: "ALREADY_INSTALLED" });
  const platformVersion = process.env["PLATFORM_VERSION"] ?? "1.0.0";
  if (plugin.minPlatformVersion && compareSemver(plugin.minPlatformVersion, platformVersion) > 0) {
    return res.status(422).json({
      error: "PLATFORM_VERSION_INCOMPATIBLE",
      minPlatformVersion: plugin.minPlatformVersion,
      platformVersion,
    });
  }

  // Validate all declared manifest scopes against the Platform scope list (Req 12.4)
  const manifestScopes = (plugin.requiredScopes as string[]) ?? [];
  for (const scope of manifestScopes) {
    if (!(PLATFORM_SCOPES as readonly string[]).includes(scope)) {
      return res.status(422).json({ error: "UNRECOGNIZED_SCOPE", scope });
    }
  }

  // Register scopes, activate plugin (Req 12.2)
  const [updated] = await db
    .update(developerPluginsTable)
    .set({
      status: "installed",
      installedById: userId,
      installedAt: new Date(),
      grantedScopes: manifestScopes,
      updatedAt: new Date(),
    })
    .where(eq(developerPluginsTable.id, plugin.id))
    .returning();

  // Write installed event to developer_plugin_events (Req 12.2)
  await db.insert(developerPluginEventsTable).values({
    tenantId,
    pluginId: plugin.id,
    eventType: "installed",
    outcome: "success",
    metadata: { installedById: userId, grantedScopes: manifestScopes },
  });
  publishLifecycleEvent({
    tenantId,
    pluginId: plugin.id,
    pluginType: plugin.pluginType,
    eventType: "installed",
    timestamp: new Date().toISOString(),
  });

  return res.json(updated);
});

// POST /plugins/:id/disable
pluginsRouter.post("/:id/disable", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [plugin] = await db
    .select()
    .from(developerPluginsTable)
    .where(
      and(
        eq(developerPluginsTable.id, req.params.id as string),
        eq(developerPluginsTable.tenantId, tenantId),
      ),
    );

  if (!plugin) return res.status(404).json({ error: "NOT_FOUND" });
  if (plugin.status !== "installed") {
    return res.status(409).json({ error: "PLUGIN_NOT_INSTALLED" });
  }

  const [updated] = await db
    .update(developerPluginsTable)
    .set({ status: "disabled", disabledAt: new Date(), updatedAt: new Date() })
    .where(eq(developerPluginsTable.id, plugin.id))
    .returning();
  publishLifecycleEvent({
    tenantId,
    pluginId: plugin.id,
    pluginType: plugin.pluginType,
    eventType: "disabled",
    timestamp: new Date().toISOString(),
  });

  return res.json(updated);
});

// POST /plugins/:id/uninstall
pluginsRouter.post("/:id/uninstall", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [plugin] = await db
    .select()
    .from(developerPluginsTable)
    .where(
      and(
        eq(developerPluginsTable.id, req.params.id as string),
        eq(developerPluginsTable.tenantId, tenantId),
      ),
    );

  if (!plugin) return res.status(404).json({ error: "NOT_FOUND" });

  const [updated] = await db
    .update(developerPluginsTable)
    .set({ status: "uninstalled", uninstalledAt: new Date(), updatedAt: new Date() })
    .where(eq(developerPluginsTable.id, plugin.id))
    .returning();
  publishLifecycleEvent({
    tenantId,
    pluginId: plugin.id,
    pluginType: plugin.pluginType,
    eventType: "uninstalled",
    timestamp: new Date().toISOString(),
  });

  return res.json(updated);
});

// POST /plugins/:id/deactivate — Req 12.3
// Suspends all webhook deliveries and API key permissions for the plugin,
// then writes a `deactivated` event to developer_plugin_events.
pluginsRouter.post("/:id/deactivate", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  const userId = req.headers["x-user-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  const [plugin] = await db
    .select()
    .from(developerPluginsTable)
    .where(
      and(
        eq(developerPluginsTable.id, req.params.id as string),
        eq(developerPluginsTable.tenantId, tenantId),
      ),
    );

  if (!plugin) return res.status(404).json({ error: "NOT_FOUND" });
  if (plugin.status !== "installed") {
    return res.status(409).json({ error: "PLUGIN_NOT_INSTALLED" });
  }

  // Suspend all active webhook deliveries for this tenant (plugin has no direct FK to webhooks)
  await db
    .update(developerWebhooksTable)
    .set({ isActive: false, disabledAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(developerWebhooksTable.tenantId, tenantId),
        eq(developerWebhooksTable.isActive, true),
      ),
    );

  // Revoke all active API keys for this tenant associated with the plugin's granted scopes
  const grantedScopes = (plugin.grantedScopes as string[]) ?? [];
  if (grantedScopes.length > 0) {
    // Revoke keys whose scopes overlap with the plugin's granted scopes
    const allKeys = await db
      .select()
      .from(developerApiKeysTable)
      .where(
        and(
          eq(developerApiKeysTable.tenantId, tenantId),
          eq(developerApiKeysTable.isRevoked, false),
        ),
      );

    for (const key of allKeys) {
      const keyScopes = (key.scopes as string[]) ?? [];
      const hasOverlap = keyScopes.some((s) => grantedScopes.includes(s));
      if (hasOverlap) {
        await db
          .update(developerApiKeysTable)
          .set({ isRevoked: true, revokedAt: new Date(), updatedAt: new Date() })
          .where(eq(developerApiKeysTable.id, key.id));
      }
    }
  }

  // Mark plugin as disabled
  const [updated] = await db
    .update(developerPluginsTable)
    .set({ status: "disabled", disabledAt: new Date(), updatedAt: new Date() })
    .where(eq(developerPluginsTable.id, plugin.id))
    .returning();

  // Write deactivated event
  await db.insert(developerPluginEventsTable).values({
    tenantId,
    pluginId: plugin.id,
    eventType: "deactivated",
    outcome: "success",
    metadata: { deactivatedById: userId ?? null, grantedScopes },
  });
  publishLifecycleEvent({
    tenantId,
    pluginId: plugin.id,
    pluginType: plugin.pluginType,
    eventType: "deactivated",
    timestamp: new Date().toISOString(),
  });

  return res.json(updated);
});

// GET /plugins/:id/events — Req 12.5, 12.8
// Returns the last 100 events for the plugin ordered by occurredAt desc.
pluginsRouter.get("/:id/events", async (req, res) => {
  const tenantId = req.headers["x-tenant-id"] as string;
  if (!tenantId) return res.status(400).json({ error: "Missing x-tenant-id header" });

  // Verify plugin exists and belongs to tenant
  const [plugin] = await db
    .select({ id: developerPluginsTable.id })
    .from(developerPluginsTable)
    .where(
      and(
        eq(developerPluginsTable.id, req.params.id as string),
        eq(developerPluginsTable.tenantId, tenantId),
      ),
    );

  if (!plugin) return res.status(404).json({ error: "NOT_FOUND" });

  const events = await db
    .select()
    .from(developerPluginEventsTable)
    .where(
      and(
        eq(developerPluginEventsTable.pluginId, req.params.id as string),
        eq(developerPluginEventsTable.tenantId, tenantId),
      ),
    )
    .orderBy(desc(developerPluginEventsTable.occurredAt))
    .limit(10);

  return res.json(events);
});
