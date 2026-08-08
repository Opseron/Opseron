import { pgTable, pgEnum, uuid, text, integer, numeric, timestamp, boolean, unique, varchar } from "drizzle-orm/pg-core";

export const purchaseRequestStatusEnum = pgEnum("procurement_pr_status",
  ["draft", "open", "pending_approval", "approved", "rejected", "converted"]);
export const purchaseOrderStatusEnum = pgEnum("procurement_po_status",
  ["draft", "sent", "acknowledged", "partially_received", "received", "cancelled"]);
export const shipmentStatusEnum = pgEnum("procurement_shipment_status",
  ["pending", "picked_up", "in_transit", "out_for_delivery", "delivered", "failed_delivery", "returned"]);
export const rfqStatusEnum = pgEnum("procurement_rfq_status",
  ["draft", "sent", "closed", "awarded", "cancelled"]);

export const procurementPurchaseRequestsTable = pgTable("procurement_purchase_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  requesterId: uuid("requester_id").notNull(),
  estimatedCost: numeric("estimated_cost", { precision: 15, scale: 2 }),
  currency: text("currency").notNull().default("USD"),
  justification: text("justification"),
  status: purchaseRequestStatusEnum("status").notNull().default("draft"),
  approvedById: uuid("approved_by_id"),
  convertedPoId: uuid("converted_po_id"),
  plannedOrderId: uuid("planned_order_id"),
  skuId: uuid("sku_id"),
  quantity: integer("quantity"),
  requiredDate: timestamp("required_date", { withTimezone: true }),
  source: text("source"),
  branchId: uuid("branch_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const procurementPurchaseOrdersTable = pgTable("procurement_purchase_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  purchaseRequestId: uuid("purchase_request_id"),
  vendorId: uuid("vendor_id").notNull(),
  poNumber: text("po_number").notNull(),
  deliveryAddress: text("delivery_address"),
  paymentTerms: text("payment_terms"),
  currency: text("currency").notNull().default("USD"),
  total: numeric("total", { precision: 15, scale: 2 }).notNull().default("0"),
  status: purchaseOrderStatusEnum("status").notNull().default("draft"),
  branchId: uuid("branch_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const procurementPoLineItemsTable = pgTable("procurement_po_line_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  purchaseOrderId: uuid("purchase_order_id").notNull()
    .references(() => procurementPurchaseOrdersTable.id),
  skuId: uuid("sku_id"),
  description: text("description").notNull(),
  quantity: integer("quantity").notNull(),
  receivedQuantity: integer("received_quantity").notNull().default(0),
  unitCost: numeric("unit_cost", { precision: 15, scale: 2 }).notNull(),
  lineTotal: numeric("line_total", { precision: 15, scale: 2 }).notNull(),
});

export const procurementWarehousesTable = pgTable("procurement_warehouses", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  code: varchar("code", { length: 20 }).notNull(),
  address: text("address"),
  isDefault: boolean("is_default").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
});

export const procurementWarehouseBinsTable = pgTable("procurement_warehouse_bins", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  warehouseId: uuid("warehouse_id").notNull().references(() => procurementWarehousesTable.id),
  binCode: varchar("bin_code", { length: 50 }).notNull(),
  zone: text("zone").notNull().default("storage"),
  maxCapacity: integer("max_capacity"),
  isActive: boolean("is_active").notNull().default(true),
});

export const procurementPutawayRulesTable = pgTable("procurement_putaway_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  warehouseId: uuid("warehouse_id").notNull().references(() => procurementWarehousesTable.id),
  binId: uuid("bin_id").notNull().references(() => procurementWarehouseBinsTable.id),
  skuId: uuid("sku_id"),
  productCategory: text("product_category"),
  priority: integer("priority").notNull().default(10),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const procurementInventoryTable = pgTable("procurement_inventory", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  skuId: uuid("sku_id").notNull(),
  warehouseLocation: text("warehouse_location").notNull(),
  binId: uuid("bin_id").references(() => procurementWarehouseBinsTable.id),
  onHandQuantity: integer("on_hand_quantity").notNull().default(0),
  reservedQuantity: integer("reserved_quantity").notNull().default(0),
  availableQuantity: integer("available_quantity").notNull().default(0),
  reorderPoint: integer("reorder_point").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const procurementGoodsReceiptsTable = pgTable("procurement_goods_receipts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  purchaseOrderId: uuid("purchase_order_id").notNull()
    .references(() => procurementPurchaseOrdersTable.id),
  receivedById: uuid("received_by_id").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  notes: text("notes"),
});

export const procurementGoodsReceiptLinesTable = pgTable("procurement_goods_receipt_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  goodsReceiptId: uuid("goods_receipt_id").notNull()
    .references(() => procurementGoodsReceiptsTable.id),
  poLineItemId: uuid("po_line_item_id").notNull()
    .references(() => procurementPoLineItemsTable.id),
  skuId: uuid("sku_id"),
  receivedQuantity: integer("received_quantity").notNull(),
  warehouseLocation: text("warehouse_location").notNull(),
});

export const procurementInventoryTransfersTable = pgTable("procurement_inventory_transfers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  skuId: uuid("sku_id").notNull(),
  fromLocation: text("from_location").notNull(),
  toLocation: text("to_location").notNull(),
  quantity: integer("quantity").notNull(),
  transferredById: uuid("transferred_by_id").notNull(),
  transferredAt: timestamp("transferred_at", { withTimezone: true }).notNull().defaultNow(),
  notes: text("notes"),
});

export const procurementShipmentsTable = pgTable("procurement_shipments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  salesOrderId: uuid("sales_order_id"),
  purchaseOrderId: uuid("purchase_order_id"),
  carrierName: text("carrier_name"),
  trackingNumber: text("tracking_number"),
  origin: text("origin"),
  destination: text("destination"),
  estimatedDeliveryDate: timestamp("estimated_delivery_date", { withTimezone: true }),
  status: shipmentStatusEnum("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const procurementVendorPricelistsTable = pgTable("procurement_vendor_pricelists", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  vendorId: uuid("vendor_id").notNull(),
  skuId: uuid("sku_id").notNull(),
  unitCost: numeric("unit_cost", { precision: 15, scale: 4 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  minQuantity: integer("min_quantity").notNull().default(1),
  validFrom: timestamp("valid_from", { withTimezone: true }),
  validTo: timestamp("valid_to", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const procurementInventoryCostLayersTable = pgTable("procurement_inventory_cost_layers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  skuId: uuid("sku_id").notNull(),
  warehouseLocation: text("warehouse_location").notNull(),
  quantity: numeric("quantity", { precision: 10, scale: 4 }).notNull(),
  unitCost: numeric("unit_cost", { precision: 15, scale: 4 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  remainingQuantity: numeric("remaining_quantity", { precision: 10, scale: 4 }).notNull(),
  costingMethod: text("costing_method").notNull().default("fifo"),
  goodsReceiptLineId: uuid("goods_receipt_line_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const procurementLotsTable = pgTable("procurement_lots", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  skuId: uuid("sku_id").notNull(),
  lotNumber: text("lot_number").notNull(),
  quantity: numeric("quantity", { precision: 10, scale: 4 }).notNull(),
  remainingQuantity: numeric("remaining_quantity", { precision: 10, scale: 4 }).notNull(),
  expiryDate: timestamp("expiry_date", { withTimezone: true }),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  goodsReceiptId: uuid("goods_receipt_id"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const procurementSerialNumbersTable = pgTable("procurement_serial_numbers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  skuId: uuid("sku_id").notNull(),
  serialNumber: text("serial_number").notNull(),
  status: text("status").notNull().default("in_stock"),
  goodsReceiptId: uuid("goods_receipt_id"),
  soldOrderId: uuid("sold_order_id"),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const procurementLandedCostsTable = pgTable("procurement_landed_costs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  goodsReceiptId: uuid("goods_receipt_id").notNull(),
  name: text("name").notNull(),
  vendorId: uuid("vendor_id"),
  totalAmount: numeric("total_amount", { precision: 15, scale: 4 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  allocationMethod: text("allocation_method").notNull().default("quantity"),
  status: text("status").notNull().default("draft"),
  validatedAt: timestamp("validated_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const procurementLandedCostLinesTable = pgTable("procurement_landed_cost_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  landedCostId: uuid("landed_cost_id").notNull().references(() => procurementLandedCostsTable.id),
  goodsReceiptLineId: uuid("goods_receipt_line_id").notNull(),
  skuId: uuid("sku_id").notNull(),
  allocatedAmount: numeric("allocated_amount", { precision: 15, scale: 4 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  quantity: numeric("quantity", { precision: 10, scale: 4 }),
  lineValue: numeric("line_value", { precision: 15, scale: 4 }),
  weight: numeric("weight", { precision: 10, scale: 4 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const procurementDemandForecastsTable = pgTable("procurement_demand_forecasts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  skuId: uuid("sku_id").notNull(),
  forecastPeriod: text("forecast_period").notNull(),
  forecastedQuantity: integer("forecasted_quantity").notNull(),
  manualOverride: integer("manual_override"),
  computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("procurement_demand_forecast_unique").on(t.tenantId, t.skuId, t.forecastPeriod)]);

export const procurementRfqsTable = pgTable("procurement_rfqs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  rfqNumber: text("rfq_number").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  responseDeadline: timestamp("response_deadline", { withTimezone: true }),
  status: rfqStatusEnum("status").notNull().default("draft"),
  createdById: uuid("created_by_id").notNull(),
  awardedVendorId: uuid("awarded_vendor_id"),
  branchId: uuid("branch_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const procurementRfqVendorsTable = pgTable("procurement_rfq_vendors", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  rfqId: uuid("rfq_id").notNull().references(() => procurementRfqsTable.id),
  vendorId: uuid("vendor_id").notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  quotedPrice: numeric("quoted_price", { precision: 15, scale: 2 }),
  currency: text("currency").notNull().default("USD"),
  leadTimeDays: integer("lead_time_days"),
  notes: text("notes"),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const procurementVendorEvaluationsTable = pgTable("procurement_vendor_evaluations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  vendorId: uuid("vendor_id").notNull(),
  evaluatedById: uuid("evaluated_by_id").notNull(),
  periodYear: integer("period_year").notNull(),
  periodMonth: integer("period_month").notNull(),
  qualityScore: integer("quality_score").notNull(),
  deliveryScore: integer("delivery_score").notNull(),
  pricingScore: integer("pricing_score").notNull(),
  communicationScore: integer("communication_score").notNull(),
  overallScore: numeric("overall_score", { precision: 4, scale: 2 }).notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("procurement_vendor_eval_unique").on(t.tenantId, t.vendorId, t.periodYear, t.periodMonth)]);

export type ProcurementPurchaseRequest = typeof procurementPurchaseRequestsTable.$inferSelect;
export type ProcurementPurchaseOrder = typeof procurementPurchaseOrdersTable.$inferSelect;
export type ProcurementPoLineItem = typeof procurementPoLineItemsTable.$inferSelect;
export type ProcurementWarehouse = typeof procurementWarehousesTable.$inferSelect;
export type ProcurementWarehouseBin = typeof procurementWarehouseBinsTable.$inferSelect;
export type ProcurementPutawayRule = typeof procurementPutawayRulesTable.$inferSelect;
export type ProcurementInventory = typeof procurementInventoryTable.$inferSelect;
export type ProcurementGoodsReceipt = typeof procurementGoodsReceiptsTable.$inferSelect;
export type ProcurementGoodsReceiptLine = typeof procurementGoodsReceiptLinesTable.$inferSelect;
export type ProcurementInventoryTransfer = typeof procurementInventoryTransfersTable.$inferSelect;
export type ProcurementShipment = typeof procurementShipmentsTable.$inferSelect;
export type ProcurementVendorPricelist = typeof procurementVendorPricelistsTable.$inferSelect;
export type ProcurementInventoryCostLayer = typeof procurementInventoryCostLayersTable.$inferSelect;
export type ProcurementLot = typeof procurementLotsTable.$inferSelect;
export type ProcurementSerialNumber = typeof procurementSerialNumbersTable.$inferSelect;
export type ProcurementLandedCost = typeof procurementLandedCostsTable.$inferSelect;
export type ProcurementLandedCostLine = typeof procurementLandedCostLinesTable.$inferSelect;
export type ProcurementDemandForecast = typeof procurementDemandForecastsTable.$inferSelect;
export type ProcurementRfq = typeof procurementRfqsTable.$inferSelect;
export type ProcurementRfqVendor = typeof procurementRfqVendorsTable.$inferSelect;
export type ProcurementVendorEvaluation = typeof procurementVendorEvaluationsTable.$inferSelect;
