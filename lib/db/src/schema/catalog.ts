import { pgTable, uuid, text, timestamp, pgEnum, integer, numeric, boolean, jsonb } from "drizzle-orm/pg-core";

export const productLifecycleEnum = pgEnum("catalog_product_lifecycle", ["concept", "active", "end_of_life", "discontinued"]);
export const productTypeEnum = pgEnum("catalog_product_type", ["finished_good", "semi_finished", "raw_material", "consumable", "service", "kit"]);
export const stockStatusEnum = pgEnum("catalog_stock_status", ["in_stock", "out_of_stock", "discontinued", "backordered"]);
export const pricingTierNameEnum = pgEnum("catalog_pricing_tier_name", ["list", "partner", "distributor", "end_customer"]);

export const catalogProductsTable = pgTable("catalog_products", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  category: text("category"),
  family: text("family"),
  productType: productTypeEnum("product_type").notNull().default("finished_good"),
  unitOfMeasure: text("unit_of_measure").notNull().default("each"),
  barcode: text("barcode"),
  qrCode: text("qr_code"),
  revision: text("revision").notNull().default("A"),
  lifecycleStatus: productLifecycleEnum("lifecycle_status").notNull().default("active"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const catalogSkusTable = pgTable("catalog_skus", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  productId: uuid("product_id").notNull().references(() => catalogProductsTable.id),
  skuCode: text("sku_code").notNull(),
  variantAttributes: jsonb("variant_attributes"),
  stockStatus: stockStatusEnum("stock_status").notNull().default("in_stock"),
  trackingType: text("tracking_type").notNull().default("none"),
  leadTimeDays: integer("lead_time_days").notNull().default(1),
  orderMultiple: numeric("order_multiple", { precision: 15, scale: 4 }).notNull().default("1"),
  safetyStock: numeric("safety_stock", { precision: 15, scale: 4 }).notNull().default("0"),
  reorderPoint: numeric("reorder_point", { precision: 15, scale: 4 }).notNull().default("0"),
  defaultWarehouseLocation: text("default_warehouse_location"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const catalogUomConversionsTable = pgTable("catalog_uom_conversions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  skuId: uuid("sku_id").notNull().references(() => catalogSkusTable.id),
  fromUom: text("from_uom").notNull(),
  toUom: text("to_uom").notNull(),
  conversionFactor: numeric("conversion_factor", { precision: 20, scale: 8 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniqueConversion: { name: "catalog_uom_conversions_unique", columns: [t.tenantId, t.skuId, t.fromUom, t.toUom] },
}));

export const catalogPricingTiersTable = pgTable("catalog_pricing_tiers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  skuId: uuid("sku_id").notNull().references(() => catalogSkusTable.id),
  tierName: pricingTierNameEnum("tier_name").notNull(),
  unitPrice: numeric("unit_price", { precision: 20, scale: 4 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  effectiveFrom: timestamp("effective_from", { withTimezone: true }),
  effectiveTo: timestamp("effective_to", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const catalogPricingHistoryTable = pgTable("catalog_pricing_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  skuId: uuid("sku_id").notNull(),
  previousPrice: numeric("previous_price", { precision: 15, scale: 4 }).notNull(),
  newPrice: numeric("new_price", { precision: 15, scale: 4 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  changedById: uuid("changed_by_id").notNull(),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const catalogVolumePricingTable = pgTable("catalog_volume_pricing", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  productId: uuid("product_id").notNull().references(() => catalogProductsTable.id),
  minQty: integer("min_qty").notNull(),
  maxQty: integer("max_qty"),
  pricePerUnit: numeric("price_per_unit", { precision: 20, scale: 4 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  label: text("label"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const catalogProductBundlesTable = pgTable("catalog_product_bundles", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  skuCode: text("sku_code").notNull(),
  basePrice: numeric("base_price", { precision: 15, scale: 4 }).notNull().default("0"),
  currency: text("currency").notNull().default("USD"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const catalogBundleComponentsTable = pgTable("catalog_bundle_components", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  bundleId: uuid("bundle_id").notNull().references(() => catalogProductBundlesTable.id),
  skuId: uuid("sku_id").notNull().references(() => catalogSkusTable.id),
  componentName: text("component_name").notNull(),
  defaultQuantity: integer("default_quantity").notNull().default(1),
  isOptional: boolean("is_optional").notNull().default(false),
  priceContribution: numeric("price_contribution", { precision: 15, scale: 4 }).notNull().default("0"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const catalogCategoriesTable = pgTable("catalog_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const catalogBulkImportJobsTable = pgTable("catalog_bulk_import_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  status: text("status").notNull().default("pending"),
  totalRecords: integer("total_records"),
  createdCount: integer("created_count").notNull().default(0),
  updatedCount: integer("updated_count").notNull().default(0),
  errorReport: jsonb("error_report"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export type CatalogProduct = typeof catalogProductsTable.$inferSelect;
export type CatalogSku = typeof catalogSkusTable.$inferSelect;
export type CatalogUomConversion = typeof catalogUomConversionsTable.$inferSelect;
export type CatalogPricingTier = typeof catalogPricingTiersTable.$inferSelect;
export type CatalogPricingHistory = typeof catalogPricingHistoryTable.$inferSelect;
export type CatalogVolumePricing = typeof catalogVolumePricingTable.$inferSelect;
export type CatalogProductBundle = typeof catalogProductBundlesTable.$inferSelect;
export type CatalogBundleComponent = typeof catalogBundleComponentsTable.$inferSelect;
export type CatalogCategory = typeof catalogCategoriesTable.$inferSelect;
export type CatalogBulkImportJob = typeof catalogBulkImportJobsTable.$inferSelect;
