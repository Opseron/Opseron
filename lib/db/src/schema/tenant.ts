import { pgTable, text, timestamp, uuid, boolean, integer, pgEnum, jsonb } from 'drizzle-orm/pg-core';

export const tierEnum = pgEnum('tier', ['free', 'starter', 'business', 'enterprise']);
export const tenantStatusEnum = pgEnum('tenant_status', ['active', 'suspended', 'terminated']);
export const provisioningStatusEnum = pgEnum('provisioning_status', ['pending', 'in_progress', 'completed', 'failed']);

export const tenants = pgTable('tenant_registry', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  tier: tierEnum('tier').notNull().default('free'),
  status: tenantStatusEnum('status').notNull().default('active'),
  region: text('region').notNull().default('af-casablanca-1'),
  databaseHost: text('database_host'),
  databasePort: integer('database_port').default(5432),
  databaseName: text('database_name'),
  databaseUser: text('database_user'),
  schemaName: text('schema_name'),
  storageQuotaGb: integer('storage_quota_gb').default(1),
  storageUsedGb: integer('storage_used_gb').default(0),
  maxUsers: integer('max_users').default(5),
  maxStorageGb: integer('max_storage_gb').default(1),
  maxAutomations: integer('max_automations').default(10),
  maxApiCallsPerMonth: integer('max_api_calls_per_month').default(1000),
  isSandbox: boolean('is_sandbox').default(false),
  provisioningStatus: provisioningStatusEnum('provisioning_status').default('pending'),
  provisioningError: text('provisioning_error'),
  customDomain: text('custom_domain'),
  domainStatus: text('domain_status').default('none'),
  stripeCustomerId: text('stripe_customer_id'),
  stripeSubscriptionId: text('stripe_subscription_id'),
  subscriptionStatus: text('subscription_status').default('trialing'),
  trialEndsAt: timestamp('trial_ends_at'),
  metadata: jsonb('metadata').default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const tenantBranchesTable = pgTable("tenant_branches", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
  name: text("name").notNull(),
  code: text("code").notNull(),
  address: text("address"),
  city: text("city"),
  country: text("country"),
  phone: text("phone"),
  email: text("email"),
  isDefault: boolean("is_default").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tenantFeaturesTable = pgTable("tenant_features", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
  featureKey: text("feature_key").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  config: jsonb("config"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Tenant = typeof tenants.$inferSelect;
export type TenantBranch = typeof tenantBranchesTable.$inferSelect;
export type TenantFeature = typeof tenantFeaturesTable.$inferSelect;
