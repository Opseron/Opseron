import { createSchemaFactory } from "drizzle-zod";
import { z } from "zod";
import {
  serviceOrderStatusEnum, serviceOrderPriorityEnum, serviceOrderTypeEnum,
  equipmentStatusEnum, maintenanceFrequencyEnum, serviceEquipmentTable,
  serviceOrdersTable, serviceMaintenanceSchedulesTable,
  serviceTechnicianAssignmentsTable, serviceDispatchEventsTable,
  serviceSavedViewsTable, serviceFavoritesTable,
} from "@workspace/db/schema";

export {
  serviceOrderStatusEnum, serviceOrderPriorityEnum, serviceOrderTypeEnum,
  equipmentStatusEnum, maintenanceFrequencyEnum, serviceEquipmentTable,
  serviceOrdersTable, serviceMaintenanceSchedulesTable,
  serviceTechnicianAssignmentsTable, serviceDispatchEventsTable,
  serviceSavedViewsTable, serviceFavoritesTable,
};

const { createInsertSchema } = createSchemaFactory({ coerce: { date: true } });

export const insertServiceOrderSchema = createInsertSchema(serviceOrdersTable).omit({
  id: true, createdAt: true, updatedAt: true, startedAt: true, completedAt: true, orderNumber: true,
});

export const updateServiceOrderSchema = z.object({
  title: z.string().optional(),
  description: z.string().optional(),
  type: z.enum(["installation", "repair", "maintenance", "inspection", "warranty", "other"]).optional(),
  status: z.enum(["draft", "scheduled", "in_progress", "on_hold", "completed", "cancelled"]).optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  crmAccountId: z.string().uuid().nullable().optional(),
  assignedTechnicianId: z.string().uuid().nullable().optional(),
  scheduledAt: z.coerce.date().nullable().optional(),
  estimatedDurationMinutes: z.number().int().positive().optional(),
  actualDurationMinutes: z.number().int().positive().optional(),
  laborCost: z.string().optional(),
  partsCost: z.string().optional(),
  resolution: z.string().optional(),
});

export const insertEquipmentSchema = createInsertSchema(serviceEquipmentTable).omit({
  id: true, createdAt: true, updatedAt: true, lastServicedAt: true,
});

export const updateEquipmentSchema = z.object({
  name: z.string().optional(),
  serialNumber: z.string().nullable().optional(),
  model: z.string().nullable().optional(),
  manufacturer: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  crmAccountId: z.string().uuid().nullable().optional(),
  status: z.enum(["active", "inactive", "under_maintenance", "decommissioned"]).optional(),
  warrantyExpiresAt: z.coerce.date().nullable().optional(),
  notes: z.string().nullable().optional(),
});

export const insertMaintenanceScheduleSchema = createInsertSchema(serviceMaintenanceSchedulesTable).omit({
  id: true, createdAt: true, updatedAt: true, lastRunAt: true,
});

export const updateMaintenanceScheduleSchema = z.object({
  name: z.string().optional(),
  frequency: z.enum(["daily", "weekly", "monthly", "quarterly", "semi_annual", "annual"]).optional(),
  description: z.string().nullable().optional(),
  assignedTechnicianId: z.string().uuid().nullable().optional(),
  estimatedDurationMinutes: z.number().int().positive().optional(),
  isActive: z.boolean().optional(),
  nextRunAt: z.coerce.date().optional(),
});

export type ServiceOrder = typeof serviceOrdersTable.$inferSelect;
export type ServiceEquipment = typeof serviceEquipmentTable.$inferSelect;
export type ServiceMaintenanceSchedule = typeof serviceMaintenanceSchedulesTable.$inferSelect;
export type ServiceTechnicianAssignment = typeof serviceTechnicianAssignmentsTable.$inferSelect;
export type ServiceDispatchEvent = typeof serviceDispatchEventsTable.$inferSelect;
