CREATE TYPE "public"."equipment_status" AS ENUM('active', 'inactive', 'under_maintenance', 'decommissioned');--> statement-breakpoint
CREATE TYPE "public"."maintenance_frequency" AS ENUM('daily', 'weekly', 'monthly', 'quarterly', 'semi_annual', 'annual');--> statement-breakpoint
CREATE TYPE "public"."service_order_priority" AS ENUM('low', 'medium', 'high', 'critical');--> statement-breakpoint
CREATE TYPE "public"."service_order_status" AS ENUM('draft', 'scheduled', 'in_progress', 'on_hold', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."service_order_type" AS ENUM('installation', 'repair', 'maintenance', 'inspection', 'warranty', 'other');--> statement-breakpoint
CREATE TABLE "service_equipment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"serial_number" text,
	"model" text,
	"manufacturer" text,
	"category" text,
	"location" text,
	"customer_id" uuid,
	"customer_name" text,
	"status" "equipment_status" DEFAULT 'active' NOT NULL,
	"purchase_date" timestamp with time zone,
	"warranty_expires_at" timestamp with time zone,
	"last_serviced_at" timestamp with time zone,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "service_maintenance_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" text NOT NULL,
	"equipment_id" uuid NOT NULL,
	"frequency" "maintenance_frequency" DEFAULT 'monthly' NOT NULL,
	"description" text,
	"assigned_technician_id" uuid,
	"estimated_duration_minutes" integer DEFAULT 60 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_run_at" timestamp with time zone,
	"next_run_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "service_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"order_number" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"type" "service_order_type" DEFAULT 'repair' NOT NULL,
	"status" "service_order_status" DEFAULT 'draft' NOT NULL,
	"priority" "service_order_priority" DEFAULT 'medium' NOT NULL,
	"equipment_id" uuid,
	"customer_id" uuid,
	"customer_name" text,
	"assigned_technician_id" uuid,
	"scheduled_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"estimated_duration_minutes" integer,
	"actual_duration_minutes" integer,
	"labor_cost" numeric(15, 2),
	"parts_cost" numeric(15, 2),
	"currency" text DEFAULT 'USD' NOT NULL,
	"resolution" text,
	"maintenance_schedule_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_orders_order_number_unique" UNIQUE("order_number")
);
--> statement-breakpoint
ALTER TABLE "service_maintenance_schedules" ADD CONSTRAINT "service_maintenance_schedules_equipment_id_service_equipment_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."service_equipment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_orders" ADD CONSTRAINT "service_orders_equipment_id_service_equipment_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."service_equipment"("id") ON DELETE no action ON UPDATE no action;