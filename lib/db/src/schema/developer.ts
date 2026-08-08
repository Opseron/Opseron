import { pgTable, pgEnum, uuid, text, timestamp, boolean, integer, jsonb } from "drizzle-orm/pg-core";

export const pluginStatusEnum = pgEnum("developer_plugin_status", ["available", "installed", "disabled", "uninstalled"]);
export const pluginTypeEnum = pgEnum("developer_plugin_type", ["quick_action", "ui_extension", "api_extension", "automation_action"]);

export const developerApiKeysTable = pgTable("developer_api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  keyHash: text("key_hash").notNull(),
  keyPrefix: text("key_prefix").notNull(),
  scopes: jsonb("scopes").notNull().default("[]"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  isRevoked: boolean("is_revoked").notNull().default(false),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const developerApiKeyUsageTable = pgTable("developer_api_key_usage", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  apiKeyId: uuid("api_key_id").notNull().references(() => developerApiKeysTable.id),
  endpoint: text("endpoint").notNull(),
  httpStatus: integer("http_status").notNull(),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
});

export const developerWebhooksTable = pgTable("developer_webhooks", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  targetUrl: text("target_url").notNull(),
  eventTypes: jsonb("event_types").notNull().default("[]"),
  signingSecret: text("signing_secret"),
  isActive: boolean("is_active").notNull().default(true),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const developerWebhookDeliveriesTable = pgTable("developer_webhook_deliveries", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  webhookId: uuid("webhook_id").notNull().references(() => developerWebhooksTable.id),
  eventType: text("event_type").notNull(),
  payload: jsonb("payload").notNull().default("{}"),
  attemptedAt: timestamp("attempted_at", { withTimezone: true }).notNull().defaultNow(),
  httpStatus: integer("http_status"),
  responseBody: text("response_body"),
  retryCount: integer("retry_count").notNull().default(0),
  success: boolean("success").notNull().default(false),
  latencyMs: integer("latency_ms"),
  isReplay: boolean("is_replay").notNull().default(false),
  originalDeliveryId: uuid("original_delivery_id"),
});

export const developerWebhookDlqTable = pgTable("developer_webhook_dlq", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  webhookId: uuid("webhook_id").notNull().references(() => developerWebhooksTable.id),
  eventType: text("event_type").notNull(),
  payload: jsonb("payload").notNull().default("{}"),
  failureReason: text("failure_reason").notNull(),
  totalAttempts: integer("total_attempts").notNull().default(0),
  lastAttemptedAt: timestamp("last_attempted_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const developerPluginsTable = pgTable("developer_plugins", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  version: text("version").notNull(),
  description: text("description"),
  author: text("author"),
  requiredScopes: jsonb("required_scopes").notNull().default("[]"),
  status: pluginStatusEnum("status").notNull().default("available"),
  pluginType: pluginTypeEnum("plugin_type").notNull().default("ui_extension"),
  entryPoint: text("entry_point"),
  iconUrl: text("icon_url"),
  minPlatformVersion: text("min_platform_version"),
  installedById: uuid("installed_by_id"),
  installedAt: timestamp("installed_at", { withTimezone: true }),
  grantedScopes: jsonb("granted_scopes").notNull().default("[]"),
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
  uninstalledAt: timestamp("uninstalled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const developerApiKeyRateLimitsTable = pgTable("developer_api_key_rate_limits", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  apiKeyId: uuid("api_key_id").notNull().references(() => developerApiKeysTable.id),
  requestsPerMinute: integer("requests_per_minute").notNull().default(60),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const developerPluginEventsTable = pgTable("developer_plugin_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  pluginId: uuid("plugin_id").notNull().references(() => developerPluginsTable.id),
  eventType: text("event_type").notNull(),
  outcome: text("outcome").notNull(),
  metadata: jsonb("metadata"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
});

export const developerOAuthAppsTable = pgTable("developer_oauth_apps", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  clientId: text("client_id").notNull().unique(),
  clientSecretHash: text("client_secret_hash").notNull(),
  redirectUris: jsonb("redirect_uris").notNull().default("[]"),
  scopes: jsonb("scopes").notNull().default("[]"),
  isPublic: boolean("is_public").notNull().default(false),
  installCount: integer("install_count").notNull().default(0),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const developerOAuthTokensTable = pgTable("developer_oauth_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  appId: uuid("app_id").notNull().references(() => developerOAuthAppsTable.id),
  userId: uuid("user_id").notNull(),
  accessTokenHash: text("access_token_hash").notNull(),
  refreshTokenHash: text("refresh_token_hash").notNull(),
  accessTokenPrefix: text("access_token_prefix").notNull(),
  refreshTokenPrefix: text("refresh_token_prefix").notNull(),
  scopes: jsonb("scopes").notNull().default("[]"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  isRevoked: boolean("is_revoked").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const developerExtensionsTable = pgTable("developer_extensions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  extensionId: text("extension_id").notNull(),
  name: text("name").notNull(),
  version: text("version").notNull(),
  publisher: text("publisher").notNull(),
  source: text("source").notNull().default("marketplace"),
  category: text("category").notNull(),
  description: text("description"),
  icon: text("icon"),
  iconColor: text("icon_color"),
  homepage: text("homepage"),
  docsUrl: text("docs_url"),
  rating: text("rating"),
  installs: text("installs"),
  manifest: jsonb("manifest").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  config: jsonb("config").default("{}"),
  installedById: uuid("installed_by_id").notNull(),
  installedAt: timestamp("installed_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const developerOAuthAuthCodesTable = pgTable("developer_oauth_auth_codes", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  appId: uuid("app_id").notNull().references(() => developerOAuthAppsTable.id),
  userId: uuid("user_id").notNull(),
  codeHash: text("code_hash").notNull(),
  codePrefix: text("code_prefix").notNull(),
  scopes: jsonb("scopes").notNull().default("[]"),
  redirectUri: text("redirect_uri").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  isUsed: boolean("is_used").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const developerConnectorsTable = pgTable("developer_connectors", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  connectorType: text("connector_type").notNull(),
  config: jsonb("config").notNull().default("{}"),
  credentials: text("credentials"),
  isActive: boolean("is_active").notNull().default(true),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const developerEtlPipelinesTable = pgTable("developer_etl_pipelines", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  sourceConnectorId: uuid("source_connector_id"),
  targetConnectorId: uuid("target_connector_id"),
  config: jsonb("config").notNull().default("{}"),
  schedule: text("schedule"),
  status: text("status").notNull().default("draft"),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type DeveloperApiKey = typeof developerApiKeysTable.$inferSelect;
export type DeveloperApiKeyUsage = typeof developerApiKeyUsageTable.$inferSelect;
export type DeveloperWebhook = typeof developerWebhooksTable.$inferSelect;
export type DeveloperWebhookDelivery = typeof developerWebhookDeliveriesTable.$inferSelect;
export type DeveloperWebhookDlqEntry = typeof developerWebhookDlqTable.$inferSelect;
export type DeveloperPlugin = typeof developerPluginsTable.$inferSelect;
export type DeveloperApiKeyRateLimit = typeof developerApiKeyRateLimitsTable.$inferSelect;
export type DeveloperPluginEvent = typeof developerPluginEventsTable.$inferSelect;
export type DeveloperOAuthApp = typeof developerOAuthAppsTable.$inferSelect;
export type DeveloperOAuthToken = typeof developerOAuthTokensTable.$inferSelect;
export type DeveloperExtension = typeof developerExtensionsTable.$inferSelect;
export type DeveloperOAuthAuthCode = typeof developerOAuthAuthCodesTable.$inferSelect;
export type DeveloperConnector = typeof developerConnectorsTable.$inferSelect;
export type DeveloperEtlPipeline = typeof developerEtlPipelinesTable.$inferSelect;
