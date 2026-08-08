import { pgTable, uuid, text, timestamp, pgEnum, boolean, integer, numeric } from "drizzle-orm/pg-core";

export const serviceOrderStatusEnum = pgEnum("service_order_status", [
  "draft", "scheduled", "in_progress", "on_hold", "completed", "cancelled",
]);
export const serviceOrderPriorityEnum = pgEnum("service_order_priority", [
  "low", "medium", "high", "critical",
]);
export const serviceOrderTypeEnum = pgEnum("service_order_type", [
  "installation", "repair", "maintenance", "inspection", "warranty", "other",
]);
export const equipmentStatusEnum = pgEnum("equipment_status", [
  "active", "inactive", "under_maintenance", "decommissioned",
]);
export const maintenanceFrequencyEnum = pgEnum("maintenance_frequency", [
  "daily", "weekly", "monthly", "quarterly", "semi_annual", "annual",
]);

export const serviceEquipmentTable = pgTable("service_equipment", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  serialNumber: text("serial_number"),
  model: text("model"),
  manufacturer: text("manufacturer"),
  category: text("category"),
  location: text("location"),
  customerId: uuid("customer_id"),
  customerName: text("customer_name"),
  crmAccountId: uuid("crm_account_id"),
  status: equipmentStatusEnum("status").notNull().default("active"),
  purchaseDate: timestamp("purchase_date", { withTimezone: true }),
  warrantyExpiresAt: timestamp("warranty_expires_at", { withTimezone: true }),
  lastServicedAt: timestamp("last_serviced_at", { withTimezone: true }),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const serviceOrdersTable = pgTable("service_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  orderNumber: text("order_number").notNull().unique(),
  title: text("title").notNull(),
  description: text("description"),
  type: serviceOrderTypeEnum("type").notNull().default("repair"),
  status: serviceOrderStatusEnum("status").notNull().default("draft"),
  priority: serviceOrderPriorityEnum("priority").notNull().default("medium"),
  equipmentId: uuid("equipment_id").references(() => serviceEquipmentTable.id),
  customerId: uuid("customer_id"),
  customerName: text("customer_name"),
  crmAccountId: uuid("crm_account_id"),
  assignedTechnicianId: uuid("assigned_technician_id"),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  estimatedDurationMinutes: integer("estimated_duration_minutes"),
  actualDurationMinutes: integer("actual_duration_minutes"),
  laborCost: numeric("labor_cost", { precision: 15, scale: 2 }),
  partsCost: numeric("parts_cost", { precision: 15, scale: 2 }),
  currency: text("currency").notNull().default("USD"),
  resolution: text("resolution"),
  maintenanceScheduleId: uuid("maintenance_schedule_id"),
  slaDeadlineAt: timestamp("sla_deadline_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const serviceMaintenanceSchedulesTable = pgTable("service_maintenance_schedules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  name: text("name").notNull(),
  equipmentId: uuid("equipment_id").notNull().references(() => serviceEquipmentTable.id),
  frequency: maintenanceFrequencyEnum("frequency").notNull().default("monthly"),
  description: text("description"),
  assignedTechnicianId: uuid("assigned_technician_id"),
  estimatedDurationMinutes: integer("estimated_duration_minutes").notNull().default(60),
  isActive: boolean("is_active").notNull().default(true),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  nextRunAt: timestamp("next_run_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const serviceTechnicianAssignmentsTable = pgTable("service_technician_assignments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  technicianId: uuid("technician_id").notNull(),
  technicianName: text("technician_name").notNull(),
  serviceOrderId: uuid("service_order_id").notNull().references(() => serviceOrdersTable.id, { onDelete: "cascade" }),
  assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const serviceDispatchEventsTable = pgTable("service_dispatch_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  serviceOrderId: uuid("service_order_id").notNull().references(() => serviceOrdersTable.id, { onDelete: "cascade" }),
  technicianId: uuid("technician_id"),
  eventType: text("event_type").notNull(),
  message: text("message"),
  dispatchedBy: uuid("dispatched_by"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const serviceSavedViewsTable = pgTable("service_saved_views", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id"),
  entityType: text("entity_type").notNull(),
  name: text("name").notNull(),
  filters: text("filters").notNull().default("{}"),
  sort: text("sort").notNull().default("[]"),
  columns: text("columns").notNull().default("[]"),
  isDefault: boolean("is_default").notNull().default(false),
  isShared: boolean("is_shared").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const serviceFavoritesTable = pgTable("service_favorites", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ServiceEquipment = typeof serviceEquipmentTable.$inferSelect;
export type ServiceOrder = typeof serviceOrdersTable.$inferSelect;
export type ServiceMaintenanceSchedule = typeof serviceMaintenanceSchedulesTable.$inferSelect;
export type ServiceTechnicianAssignment = typeof serviceTechnicianAssignmentsTable.$inferSelect;
export type ServiceDispatchEvent = typeof serviceDispatchEventsTable.$inferSelect;
export type ServiceSavedView = typeof serviceSavedViewsTable.$inferSelect;
export type ServiceFavorite = typeof serviceFavoritesTable.$inferSelect;
