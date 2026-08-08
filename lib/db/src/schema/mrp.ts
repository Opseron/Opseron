import { pgTable, pgEnum, uuid, text, timestamp, integer, numeric, boolean, date, jsonb } from "drizzle-orm/pg-core";

export const mrpBomStatusEnum = pgEnum("mrp_bom_status", ["draft", "pending_approval", "active", "obsolete"]);
export const mrpBomTypeEnum = pgEnum("mrp_bom_type", ["engineering", "manufacturing", "phantom", "alternative", "template"]);
export const mrpWorkOrderStatusEnum = pgEnum("mrp_work_order_status", ["draft", "planned", "approved", "released", "in_progress", "paused", "blocked", "completed", "closed", "cancelled"]);
export const mrpInspectionOutcomeEnum = pgEnum("mrp_inspection_outcome", ["pass", "fail", "conditional_pass"]);
export const mrpDefectStatusEnum = pgEnum("mrp_defect_status", ["open", "under_review", "resolved", "closed"]);
export const mrpDefectSeverityEnum = pgEnum("mrp_defect_severity", ["low", "medium", "high", "critical"]);
export const mrpNcrStatusEnum = pgEnum("mrp_ncr_status", ["open", "investigating", "approved", "rejected", "closed"]);
export const mrpCapaStatusEnum = pgEnum("mrp_capa_status", ["open", "in_progress", "implemented", "verified", "closed"]);
export const mrpQualityStageEnum = pgEnum("mrp_quality_stage", ["incoming", "in_process", "final", "random"]);

export const mrpBomsTable = pgTable("mrp_boms", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  branchId: uuid("branch_id"),
  parentSkuId: uuid("parent_sku_id").notNull(),
  version: text("version").notNull(),
  type: mrpBomTypeEnum("type").notNull().default("manufacturing"),
  status: mrpBomStatusEnum("status").notNull().default("draft"),
  description: text("description"),
  effectiveFrom: timestamp("effective_from", { withTimezone: true }),
  effectiveTo: timestamp("effective_to", { withTimezone: true }),
  isLocked: boolean("is_locked").notNull().default(false),
  isTemplate: boolean("is_template").notNull().default(false),
  templateName: text("template_name"),
  baseBomId: uuid("base_bom_id"),
  approvedById: uuid("approved_by_id"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdById: uuid("created_by_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpBomItemsTable = pgTable("mrp_bom_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  bomId: uuid("bom_id").notNull().references(() => mrpBomsTable.id),
  componentSkuId: uuid("component_sku_id").notNull(),
  childBomId: uuid("child_bom_id"),
  quantity: numeric("quantity", { precision: 15, scale: 4 }).notNull(),
  unit: text("unit").notNull().default("each"),
  sequence: integer("sequence").notNull().default(0),
  scrapPercentage: numeric("scrap_percentage", { precision: 8, scale: 4 }).notNull().default("0"),
  yieldPercentage: numeric("yield_percentage", { precision: 8, scale: 4 }).notNull().default("100"),
  isOptional: boolean("is_optional").notNull().default(false),
  substituteGroupId: uuid("substitute_group_id"),
  isPhantom: boolean("is_phantom").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpBomSubstitutesTable = pgTable("mrp_bom_substitutes", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  bomId: uuid("bom_id").notNull().references(() => mrpBomsTable.id),
  groupId: uuid("group_id").notNull(),
  componentSkuId: uuid("component_sku_id").notNull(),
  priority: integer("priority").notNull().default(1),
  isPreferred: boolean("is_preferred").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpBomApprovalsTable = pgTable("mrp_bom_approvals", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  bomId: uuid("bom_id").notNull().references(() => mrpBomsTable.id),
  requestedById: uuid("requested_by_id").notNull(),
  approverId: uuid("approver_id"),
  status: text("status").notNull().default("pending"),
  decisionNotes: text("decision_notes"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpWorkOrdersTable = pgTable("mrp_work_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  branchId: uuid("branch_id"),
  productSkuId: uuid("product_sku_id").notNull(),
  bomId: uuid("bom_id").notNull().references(() => mrpBomsTable.id),
  bomVersion: text("bom_version").notNull(),
  plannedQuantity: integer("planned_quantity").notNull(),
  actualQuantity: integer("actual_quantity").default(0),
  scheduledStart: timestamp("scheduled_start", { withTimezone: true }).notNull(),
  scheduledEnd: timestamp("scheduled_end", { withTimezone: true }).notNull(),
  actualStart: timestamp("actual_start", { withTimezone: true }),
  actualEnd: timestamp("actual_end", { withTimezone: true }),
  workCenter: text("work_center"),
  availableHours: numeric("available_hours", { precision: 8, scale: 2 }),
  scheduledHours: numeric("scheduled_hours", { precision: 8, scale: 2 }),
  batchNumber: text("batch_number"),
  priority: integer("priority").notNull().default(5),
  status: mrpWorkOrderStatusEnum("status").notNull().default("draft"),
  pausedAt: timestamp("paused_at", { withTimezone: true }),
  blockReason: text("block_reason"),
  releasedAt: timestamp("released_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpWorkOrderStatusHistoryTable = pgTable("mrp_work_order_status_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  workOrderId: uuid("work_order_id").notNull().references(() => mrpWorkOrdersTable.id),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  changedById: uuid("changed_by_id").notNull(),
  notes: text("notes"),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpWorkOrderCostsTable = pgTable("mrp_work_order_costs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  branchId: uuid("branch_id"),
  workOrderId: uuid("work_order_id").notNull().references(() => mrpWorkOrdersTable.id),
  materialCost: numeric("material_cost", { precision: 15, scale: 2 }).notNull().default("0"),
  laborCost: numeric("labor_cost", { precision: 15, scale: 2 }).notNull().default("0"),
  overheadCost: numeric("overhead_cost", { precision: 15, scale: 2 }).notNull().default("0"),
  totalCost: numeric("total_cost", { precision: 15, scale: 2 }).notNull().default("0"),
  actualQuantity: integer("actual_quantity").notNull().default(0),
  estimatedCost: numeric("estimated_cost", { precision: 15, scale: 2 }).notNull().default("0"),
  varianceAmount: numeric("variance_amount", { precision: 15, scale: 2 }).notNull().default("0"),
  variancePercent: numeric("variance_percent", { precision: 8, scale: 4 }).notNull().default("0"),
  currency: text("currency").notNull().default("USD"),
  snapshottedAt: timestamp("snapshotted_at", { withTimezone: true }).notNull().defaultNow(),
  recordedById: uuid("recorded_by_id"),
}, (t) => ({
  uniqueCost: { name: "mrp_work_order_costs_unique", columns: [t.tenantId, t.workOrderId] },
}));

export const mrpQualityInspectionsTable = pgTable("mrp_quality_inspections", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  workOrderId: uuid("work_order_id"),
  goodsReceiptId: uuid("goods_receipt_id"),
  inspectorId: uuid("inspector_id").notNull(),
  productSkuId: uuid("product_sku_id").notNull(),
  stage: mrpQualityStageEnum("stage").notNull().default("final"),
  inspectionPlanId: uuid("inspection_plan_id"),
  sampleSize: integer("sample_size").notNull(),
  passQuantity: integer("pass_quantity").notNull().default(0),
  failQuantity: integer("fail_quantity").notNull().default(0),
  outcome: mrpInspectionOutcomeEnum("outcome").notNull(),
  notes: text("notes"),
  inspectedAt: timestamp("inspected_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpDefectsTable = pgTable("mrp_defects", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  inspectionId: uuid("inspection_id").notNull().references(() => mrpQualityInspectionsTable.id),
  productSkuId: uuid("product_sku_id").notNull(),
  defectType: text("defect_type").notNull(),
  severity: mrpDefectSeverityEnum("severity").notNull().default("medium"),
  description: text("description"),
  correctiveAction: text("corrective_action"),
  status: mrpDefectStatusEnum("status").notNull().default("open"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpNcrsTable = pgTable("mrp_ncrs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  ncrNumber: text("ncr_number").notNull(),
  productSkuId: uuid("product_sku_id").notNull(),
  source: text("source").notNull().default("inspection"),
  sourceId: uuid("source_id"),
  description: text("description").notNull(),
  severity: mrpDefectSeverityEnum("severity").notNull().default("medium"),
  status: mrpNcrStatusEnum("status").notNull().default("open"),
  rootCause: text("root_cause"),
  disposition: text("disposition"),
  actionRequired: text("action_required"),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpCapaTable = pgTable("mrp_capa", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  ncrId: uuid("ncr_id").references(() => mrpNcrsTable.id),
  capaNumber: text("capa_number").notNull(),
  title: text("title").notNull(),
  category: text("category").notNull().default("corrective"),
  status: mrpCapaStatusEnum("status").notNull().default("open"),
  rootCause: text("root_cause"),
  correctiveAction: text("corrective_action"),
  preventiveAction: text("preventive_action"),
  responsibleById: uuid("responsible_by_id"),
  dueDate: timestamp("due_date", { withTimezone: true }),
  verifiedById: uuid("verified_by_id"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  createdById: uuid("created_by_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpInspectionPlansTable = pgTable("mrp_inspection_plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  productSkuId: uuid("product_sku_id").notNull(),
  name: text("name").notNull(),
  stage: mrpQualityStageEnum("stage").notNull().default("incoming"),
  sampleSize: integer("sample_size").notNull().default(5),
  acceptanceCriteria: text("acceptance_criteria"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpCapacityCalendarsTable = pgTable("mrp_capacity_calendars", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  branchId: uuid("branch_id"),
  name: text("name").notNull(),
  standardStartTime: text("standard_start_time").notNull(),
  standardEndTime: text("standard_end_time").notNull(),
  workDays: text("work_days").array().notNull(),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpCapacityExceptionsTable = pgTable("mrp_capacity_exceptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  calendarId: uuid("calendar_id").notNull().references(() => mrpCapacityCalendarsTable.id),
  exceptionDate: date("exception_date").notNull(),
  exceptionType: text("exception_type").notNull(),
  notes: text("notes"),
});

export const mrpCalculationRunsTable = pgTable("mrp_calculation_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  branchId: uuid("branch_id"),
  status: text("status").notNull().default("running"),
  triggeredById: uuid("triggered_by_id").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  capacityConflicts: jsonb("capacity_conflicts"),
  mode: text("mode").notNull().default("live"),
});

export const mrpPlannedOrdersTable = pgTable("mrp_planned_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  branchId: uuid("branch_id"),
  runId: uuid("run_id").notNull().references(() => mrpCalculationRunsTable.id),
  materialSkuId: uuid("material_sku_id").notNull(),
  quantity: numeric("quantity", { precision: 10, scale: 4 }).notNull(),
  dueDate: timestamp("due_date", { withTimezone: true }).notNull(),
  estimatedCost: numeric("estimated_cost", { precision: 15, scale: 2 }),
  costStaleness: boolean("cost_staleness").notNull().default(false),
  status: text("status").notNull().default("open"),
  category: text("category"),
  purchaseRequestId: uuid("purchase_request_id"),
  isManualOverride: boolean("is_manual_override").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpWorkCentersTable = pgTable("mrp_work_centers", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  branchId: uuid("branch_id"),
  name: text("name").notNull(),
  code: text("code").notNull(),
  capacityPerHour: numeric("capacity_per_hour", { precision: 8, scale: 2 }).notNull().default("1"),
  costPerHour: numeric("cost_per_hour", { precision: 10, scale: 2 }),
  currency: text("currency").notNull().default("USD"),
  calendarId: uuid("calendar_id"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpRoutingsTable = pgTable("mrp_routings", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  branchId: uuid("branch_id"),
  name: text("name").notNull(),
  productSkuId: uuid("product_sku_id").notNull(),
  version: text("version").notNull().default("A"),
  isActive: boolean("is_active").notNull().default(true),
  isLocked: boolean("is_locked").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpRoutingOperationsTable = pgTable("mrp_routing_operations", {
  id: uuid("id").primaryKey().defaultRandom(),
  routingId: uuid("routing_id").notNull().references(() => mrpRoutingsTable.id),
  tenantId: uuid("tenant_id").notNull(),
  sequence: integer("sequence").notNull(),
  operationName: text("operation_name").notNull(),
  workCenterId: uuid("work_center_id").notNull().references(() => mrpWorkCentersTable.id),
  setupTimeMinutes: integer("setup_time_minutes").notNull().default(0),
  cycleTimeMinutes: integer("cycle_time_minutes").notNull().default(0),
  queueTimeMinutes: integer("queue_time_minutes").notNull().default(0),
  moveTimeMinutes: integer("move_time_minutes").notNull().default(0),
  machineCostPerHour: numeric("machine_cost_per_hour", { precision: 10, scale: 2 }),
  laborCostPerHour: numeric("labor_cost_per_hour", { precision: 10, scale: 2 }),
  workInstructions: jsonb("work_instructions"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpWorkOrderOperationsTable = pgTable("mrp_work_order_operations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  workOrderId: uuid("work_order_id").notNull().references(() => mrpWorkOrdersTable.id),
  routingOperationId: uuid("routing_operation_id").references(() => mrpRoutingOperationsTable.id),
  sequence: integer("sequence").notNull(),
  operationName: text("operation_name").notNull(),
  workCenterId: uuid("work_center_id").notNull().references(() => mrpWorkCentersTable.id),
  setupTimeMinutes: integer("setup_time_minutes").notNull().default(0),
  cycleTimeMinutes: integer("cycle_time_minutes").notNull().default(0),
  scheduledStart: timestamp("scheduled_start", { withTimezone: true }),
  scheduledEnd: timestamp("scheduled_end", { withTimezone: true }),
  actualStart: timestamp("actual_start", { withTimezone: true }),
  actualEnd: timestamp("actual_end", { withTimezone: true }),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mrpWorkCenterCapacityTable = pgTable("mrp_work_center_capacity", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  workCenterId: uuid("work_center_id").notNull().references(() => mrpWorkCentersTable.id),
  workDate: date("work_date").notNull(),
  availableHours: numeric("available_hours", { precision: 8, scale: 2 }).notNull().default("0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniqueCapacity: { name: "mrp_work_center_capacity_unique", columns: [t.tenantId, t.workCenterId, t.workDate] },
}));

export const mrpInventoryTable = pgTable("mrp_inventory", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  branchId: uuid("branch_id"),
  skuId: uuid("sku_id").notNull(),
  warehouseLocation: text("warehouse_location").notNull(),
  quantityOnHand: numeric("quantity_on_hand", { precision: 15, scale: 4 }).notNull().default("0"),
  reservedQuantity: numeric("reserved_quantity", { precision: 15, scale: 4 }).notNull().default("0"),
  reorderPoint: numeric("reorder_point", { precision: 15, scale: 4 }).notNull().default("0"),
  safetyStock: numeric("safety_stock", { precision: 15, scale: 4 }).notNull().default("0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniqueInventory: { name: "mrp_inventory_unique", columns: [t.tenantId, t.skuId, t.warehouseLocation] },
}));

export const mrpDemandForecastInputsTable = pgTable("mrp_demand_forecast_inputs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  branchId: uuid("branch_id"),
  procurementForecastId: uuid("procurement_forecast_id").notNull(),
  skuId: uuid("sku_id").notNull(),
  forecastPeriod: text("forecast_period").notNull(),
  forecastedQuantity: integer("forecasted_quantity").notNull(),
  manualOverride: integer("manual_override"),
  effectiveQuantity: integer("effective_quantity").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniqueForecastInput: { name: "mrp_demand_forecast_inputs_unique", columns: [t.tenantId, t.skuId, t.forecastPeriod] },
}));

export type MrpBom = typeof mrpBomsTable.$inferSelect;
export type MrpBomItem = typeof mrpBomItemsTable.$inferSelect;
export type MrpBomSubstitute = typeof mrpBomSubstitutesTable.$inferSelect;
export type MrpBomApproval = typeof mrpBomApprovalsTable.$inferSelect;
export type MrpWorkOrder = typeof mrpWorkOrdersTable.$inferSelect;
export type MrpWorkOrderStatusHistory = typeof mrpWorkOrderStatusHistoryTable.$inferSelect;
export type MrpWorkOrderCost = typeof mrpWorkOrderCostsTable.$inferSelect;
export type MrpQualityInspection = typeof mrpQualityInspectionsTable.$inferSelect;
export type MrpDefect = typeof mrpDefectsTable.$inferSelect;
export type MrpNcr = typeof mrpNcrsTable.$inferSelect;
export type MrpCapa = typeof mrpCapaTable.$inferSelect;
export type MrpInspectionPlan = typeof mrpInspectionPlansTable.$inferSelect;
export type MrpCapacityCalendar = typeof mrpCapacityCalendarsTable.$inferSelect;
export type MrpCapacityException = typeof mrpCapacityExceptionsTable.$inferSelect;
export type MrpCalculationRun = typeof mrpCalculationRunsTable.$inferSelect;
export type MrpPlannedOrder = typeof mrpPlannedOrdersTable.$inferSelect;
export type MrpWorkCenter = typeof mrpWorkCentersTable.$inferSelect;
export type MrpRouting = typeof mrpRoutingsTable.$inferSelect;
export type MrpRoutingOperation = typeof mrpRoutingOperationsTable.$inferSelect;
export type MrpWorkOrderOperation = typeof mrpWorkOrderOperationsTable.$inferSelect;
export type MrpWorkCenterCapacity = typeof mrpWorkCenterCapacityTable.$inferSelect;
export type MrpInventory = typeof mrpInventoryTable.$inferSelect;
export type MrpDemandForecastInput = typeof mrpDemandForecastInputsTable.$inferSelect;
