import { pgTable, uuid, text, timestamp, pgEnum, boolean, unique } from "drizzle-orm/pg-core";

export const vendorTierEnum = pgEnum("vendor_tier", ["platinum", "gold", "silver", "bronze", "registered"]);
export const licensingModelEnum = pgEnum("licensing_model", ["perpetual", "subscription", "usage_based", "per_seat", "other"]);
export const vendorContractStatusEnum = pgEnum("vendor_contract_status", ["draft", "active", "expired", "terminated"]);

export const vendorsTable = pgTable("vendors", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  website: text("website"),
  description: text("description"),
  tier: vendorTierEnum("tier").default("registered"),
  partnerNumber: text("partner_number"),
  isActive: boolean("is_active").notNull().default(true),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("vendors_tenant_name_uniq").on(t.tenantId, t.name)]);

export const vendorContactsTable = pgTable("vendor_contacts", {
  id: uuid("id").primaryKey().defaultRandom(),
  vendorId: uuid("vendor_id").notNull().references(() => vendorsTable.id),
  tenantId: uuid("tenant_id").notNull(),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: text("email"),
  phone: text("phone"),
  role: text("role"),
  isPrimary: boolean("is_primary").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const vendorProductsTable = pgTable("vendor_products", {
  id: uuid("id").primaryKey().defaultRandom(),
  vendorId: uuid("vendor_id").notNull().references(() => vendorsTable.id),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  sku: text("sku"),
  description: text("description"),
  category: text("category"),
  licensingModel: licensingModelEnum("licensing_model").default("subscription"),
  unitCost: text("unit_cost"),
  currency: text("currency").default("USD"),
  isActive: boolean("is_active").notNull().default(true),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dealRegistrationsTable = pgTable("vendor_deal_registrations", {
  id: uuid("id").primaryKey().defaultRandom(),
  vendorId: uuid("vendor_id").notNull().references(() => vendorsTable.id),
  tenantId: uuid("tenant_id").notNull(),
  opportunityId: uuid("opportunity_id"),
  registrationNumber: text("registration_number"),
  status: text("status").notNull().default("submitted"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const vendorContractsTable = pgTable("vendor_contracts", {
  id: uuid("id").primaryKey().defaultRandom(),
  vendorId: uuid("vendor_id").notNull().references(() => vendorsTable.id),
  tenantId: uuid("tenant_id").notNull(),
  title: text("title").notNull(),
  status: vendorContractStatusEnum("status").notNull().default("draft"),
  startDate: timestamp("start_date", { withTimezone: true }),
  endDate: timestamp("end_date", { withTimezone: true }),
  value: text("value"),
  currency: text("currency").notNull().default("USD"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Vendor = typeof vendorsTable.$inferSelect;
export type VendorContact = typeof vendorContactsTable.$inferSelect;
export type VendorProduct = typeof vendorProductsTable.$inferSelect;
export type DealRegistration = typeof dealRegistrationsTable.$inferSelect;
export type VendorContract = typeof vendorContractsTable.$inferSelect;
