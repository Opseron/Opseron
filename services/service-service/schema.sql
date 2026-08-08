-- service-service schema
-- Idempotent: safe to run multiple times

DO $$ BEGIN CREATE TYPE service_order_status AS ENUM (
  'draft', 'scheduled', 'in_progress', 'on_hold', 'completed', 'cancelled'
); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE service_order_priority AS ENUM (
  'low', 'medium', 'high', 'critical'
); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE service_order_type AS ENUM (
  'installation', 'repair', 'maintenance', 'inspection', 'warranty', 'other'
); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE equipment_status AS ENUM (
  'active', 'inactive', 'under_maintenance', 'decommissioned'
); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE maintenance_frequency AS ENUM (
  'daily', 'weekly', 'monthly', 'quarterly', 'semi_annual', 'annual'
); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS service_equipment (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id            UUID NOT NULL,
  name                 TEXT NOT NULL,
  serial_number        TEXT,
  model                TEXT,
  manufacturer         TEXT,
  category             TEXT,
  location             TEXT,
  customer_id          UUID,
  customer_name        TEXT,
  status               equipment_status NOT NULL DEFAULT 'active',
  purchase_date        TIMESTAMPTZ,
  warranty_expires_at  TIMESTAMPTZ,
  last_serviced_at     TIMESTAMPTZ,
  notes                TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS service_equipment_tenant_idx ON service_equipment(tenant_id);
CREATE INDEX IF NOT EXISTS service_equipment_status_idx ON service_equipment(tenant_id, status);

CREATE TABLE IF NOT EXISTS service_orders (
  id                           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                    UUID NOT NULL,
  order_number                 TEXT NOT NULL UNIQUE,
  title                        TEXT NOT NULL,
  description                  TEXT,
  type                         service_order_type NOT NULL DEFAULT 'repair',
  status                       service_order_status NOT NULL DEFAULT 'draft',
  priority                     service_order_priority NOT NULL DEFAULT 'medium',
  equipment_id                 UUID REFERENCES service_equipment(id),
  customer_id                  UUID,
  customer_name                TEXT,
  assigned_technician_id       UUID,
  scheduled_at                 TIMESTAMPTZ,
  started_at                   TIMESTAMPTZ,
  completed_at                 TIMESTAMPTZ,
  sla_deadline_at              TIMESTAMPTZ,
  estimated_duration_minutes   INTEGER,
  actual_duration_minutes      INTEGER,
  labor_cost                   NUMERIC(15, 2),
  parts_cost                   NUMERIC(15, 2),
  currency                     TEXT NOT NULL DEFAULT 'USD',
  resolution                   TEXT,
  maintenance_schedule_id      UUID,
  created_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS service_orders_tenant_idx     ON service_orders(tenant_id);
CREATE INDEX IF NOT EXISTS service_orders_status_idx     ON service_orders(tenant_id, status);
CREATE INDEX IF NOT EXISTS service_orders_technician_idx ON service_orders(tenant_id, assigned_technician_id);
-- Add sla_deadline_at to existing deployments
DO $$ BEGIN
  ALTER TABLE service_orders ADD COLUMN sla_deadline_at TIMESTAMPTZ;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS service_orders_sla_idx        ON service_orders(tenant_id, sla_deadline_at) WHERE status NOT IN ('completed', 'cancelled');

CREATE TABLE IF NOT EXISTS service_maintenance_schedules (
  id                           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                    UUID NOT NULL,
  name                         TEXT NOT NULL,
  equipment_id                 UUID NOT NULL REFERENCES service_equipment(id),
  frequency                    maintenance_frequency NOT NULL DEFAULT 'monthly',
  description                  TEXT,
  assigned_technician_id       UUID,
  estimated_duration_minutes   INTEGER NOT NULL DEFAULT 60,
  is_active                    BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_at                  TIMESTAMPTZ,
  next_run_at                  TIMESTAMPTZ NOT NULL,
  created_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS service_maintenance_schedules_tenant_idx   ON service_maintenance_schedules(tenant_id);
CREATE INDEX IF NOT EXISTS service_maintenance_schedules_next_run_idx ON service_maintenance_schedules(tenant_id, next_run_at) WHERE is_active = TRUE;

CREATE TABLE IF NOT EXISTS service_technician_assignments (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  technician_id    UUID NOT NULL,
  technician_name  TEXT NOT NULL,
  service_order_id UUID NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
  assigned_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at       TIMESTAMPTZ,
  completed_at     TIMESTAMPTZ,
  notes            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS service_technician_assignments_tenant_idx     ON service_technician_assignments(tenant_id);
CREATE INDEX IF NOT EXISTS service_technician_assignments_technician_idx ON service_technician_assignments(tenant_id, technician_id);
CREATE INDEX IF NOT EXISTS service_technician_assignments_order_idx      ON service_technician_assignments(service_order_id);

CREATE TABLE IF NOT EXISTS service_dispatch_events (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID NOT NULL,
  service_order_id UUID NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
  technician_id    UUID,
  event_type       TEXT NOT NULL,
  message          TEXT,
  dispatched_by    UUID,
  occurred_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS service_dispatch_events_tenant_idx ON service_dispatch_events(tenant_id);
CREATE INDEX IF NOT EXISTS service_dispatch_events_order_idx  ON service_dispatch_events(service_order_id);

-- =============================================================================
-- Field-service parity (ServiceNow / Salesforce FSL)
-- =============================================================================

CREATE TABLE IF NOT EXISTS service_parts_used (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  service_order_id UUID NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
  sku_id          UUID NOT NULL,
  description     TEXT,
  quantity        NUMERIC(12,3) NOT NULL,
  unit_cost       NUMERIC(15,2),
  billable        BOOLEAN NOT NULL DEFAULT TRUE,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_parts_used_order_idx ON service_parts_used(service_order_id);

CREATE TABLE IF NOT EXISTS service_visit_reports (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL,
  service_order_id UUID NOT NULL REFERENCES service_orders(id) ON DELETE CASCADE,
  technician_id   UUID NOT NULL,
  arrived_at      TIMESTAMPTZ,
  departed_at     TIMESTAMPTZ,
  work_performed  TEXT,
  findings        TEXT,
  recommendation  TEXT,
  customer_signature_url TEXT,
  photos          TEXT[],
  csat_rating     INTEGER,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_visit_reports_order_idx ON service_visit_reports(service_order_id);

CREATE TABLE IF NOT EXISTS service_contracts (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL,
  customer_id        UUID NOT NULL,
  equipment_id       UUID REFERENCES service_equipment(id),
  contract_number    TEXT NOT NULL,
  start_date         DATE NOT NULL,
  end_date           DATE NOT NULL,
  service_level      TEXT NOT NULL DEFAULT 'standard',   -- standard | premium | enterprise
  response_sla_hours INTEGER,
  resolution_sla_hours INTEGER,
  visits_included    INTEGER,
  visits_used        INTEGER NOT NULL DEFAULT 0,
  monthly_fee        NUMERIC(15,2),
  status             TEXT NOT NULL DEFAULT 'active',   -- active | expired | suspended | cancelled
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_contracts_customer_idx ON service_contracts(tenant_id, customer_id);

-- User favorites (star any entity)
CREATE TABLE IF NOT EXISTS service_favorites (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   UUID NOT NULL,
  user_id     UUID NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id   UUID NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, entity_type, entity_id)
);
CREATE INDEX IF NOT EXISTS service_favorites_user_idx ON service_favorites(tenant_id, user_id);

-- Saved views (filters/sort/columns per user per entity)
CREATE TABLE IF NOT EXISTS service_saved_views (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    UUID NOT NULL,
  user_id      UUID,
  entity_type  TEXT NOT NULL,
  name         TEXT NOT NULL,
  filters      JSONB NOT NULL DEFAULT '{}',
  sort         JSONB NOT NULL DEFAULT '[]',
  columns      JSONB NOT NULL DEFAULT '[]',
  is_default   BOOLEAN NOT NULL DEFAULT FALSE,
  is_shared    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS service_saved_views_entity_idx ON service_saved_views(tenant_id, entity_type);
