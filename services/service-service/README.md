# Service Service (Field Service Management)

**Port:** 3028 | **DB:** PostgreSQL (Drizzle ORM) | **Redis:** No | **Kafka:** Yes (producer)

Field service management microservice — service orders, equipment registry, maintenance scheduling, technician dispatch, and field-service parity (parts, visit reports, contracts).

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Node.js 22+, TypeScript 5.9 |
| Framework | Express 5 (ESM) |
| ORM | Drizzle ORM 0.45 + drizzle-kit 0.31 |
| DB | PostgreSQL 16 (Neon-compatible) |
| Validation | Zod 3.25 + drizzle-zod 0.8 |
| Logging | Pino 9 + pino-http 10 |
| Kafka | `@Opseron/kafka-client` (workspace package) |
| Observability | OpenTelemetry via `@Opseron/shared/observability` |
| Build | esbuild 0.27 + esbuild-plugin-pino |
| Migration | Drizzle Kit (SQL file output) |

---

## Architecture

```
┌──────────────┐    HTTP (x-tenant-id)    ┌──────────────────┐
│  Frontend    │ ────────────────────────▶ │  service-service │
│  (React SPA) │ ◀──────────────────────── │  (Express 5)     │
└──────────────┘       JSON API            └────────┬─────────┘
                                                     │
                          ┌──────────────────────────┼──────────┐
                          │                          │          │
                          ▼                          ▼          ▼
                   ┌─────────────┐         ┌──────────────┐ ┌───────┐
                   │  PostgreSQL  │         │  Kafka       │ │Config │
                   │  (Neon)      │         │  (service-   │ │Service│
                   └─────────────┘         │   events)    │ │:3026  │
                                           └──────────────┘ └───────┘
```

- **Multi-tenant:** All queries scoped by `x-tenant-id` header
- **Fire-and-forget Kafka:** Service order events published to `service-events` topic for downstream consumers (e.g. crm-service for account health scores)
- **Settings proxy:** `/settings` delegates to config-service (`:3026`) with fallback to hardcoded defaults

---

## Folder Tree

```
services/service-service/
├── src/
│   ├── index.ts                          # Entry point — starts Express on port 3028
│   ├── app.ts                            # Express app setup, middleware, routes, stats, settings
│   ├── db.ts                             # Drizzle + pg Pool singleton
│   ├── schema/
│   │   └── index.ts                      # All Drizzle table definitions, enums, Zod schemas, types
│   ├── routes/
│   │   ├── serviceOrders.ts              # /service-orders CRUD + SLA status
│   │   ├── service.ts                    # /service/* operational routes (dispatch, utilization, SLA)
│   │   ├── equipment.ts                  # /equipment CRUD + due-for-maintenance + service history
│   │   ├── maintenanceSchedules.ts       # /maintenance-schedules CRUD + upcoming + internal/process
│   │   ├── search.ts                     # /search — global search across orders + equipment
│   │   ├── savedViews.ts                 # /saved-views CRUD
│   │   └── favorites.ts                  # /favorites CRUD
│   └── events/
│       └── serviceEventsProducer.ts      # Kafka producer for service-events topic
├── drizzle/
│   ├── 0000_shiny_wallow.sql             # Initial migration
│   └── meta/                             # Drizzle Kit migration metadata
├── schema.sql                            # Idempotent raw SQL schema (for bootstrap without drizzle)
├── dist/                                 # esbuild output
├── package.json
├── tsconfig.json
└── drizzle.config.ts                     # Drizzle Kit config
```

---

## API Endpoints

### Service Orders — `/service-orders` (also mounted at `/orders`, `/cases`)

#### `GET /service-orders`
List service orders with filtering and cursor pagination.

**Query params:** `status`, `priority`, `type`, `equipmentId`, `cursor`, `limit` (default 50, max 200)
- `status` accepts aliases: `open` → `scheduled`, `active` → `in_progress`

**Response:** `200`
```json
{
  "items": [
    {
      "id": "uuid",
      "tenantId": "uuid",
      "orderNumber": "SO-XXXXXXXX",
      "title": "string",
      "description": "string | null",
      "type": "repair",
      "status": "draft",
      "priority": "medium",
      "equipmentId": "uuid | null",
      "customerId": "uuid | null",
      "customerName": "string | null",
      "crmAccountId": "uuid | null",
      "assignedTechnicianId": "uuid | null",
      "scheduledAt": "ISO8601 | null",
      "startedAt": "ISO8601 | null",
      "completedAt": "ISO8601 | null",
      "estimatedDurationMinutes": "number | null",
      "actualDurationMinutes": "number | null",
      "laborCost": "string | null",
      "partsCost": "string | null",
      "currency": "USD",
      "resolution": "string | null",
      "maintenanceScheduleId": "uuid | null",
      "slaDeadlineAt": "ISO8601 | null",
      "createdAt": "ISO8601",
      "updatedAt": "ISO8601"
    }
  ],
  "nextCursor": "uuid | null"
}
```

#### `GET /service-orders/sla-status`
Returns active orders with SLA deadline, computed remaining time, and breach/warning status.

**Response:** `200` — array of orders with extra fields: `slaStatus` (`"ok"` | `"warning"` | `"breached"`), `hoursRemaining`, `breached`, `warning`

#### `GET /service-orders/:id`
Get a single service order by ID.

**Response:** `200` — single order object | `404` `{ error: "Not found" }`

#### `POST /service-orders`
Create a service order. Auto-generates `orderNumber` (`SO-XXXXXXXX`). Publishes `service_order.created` Kafka event.

**Body:** (Zod-validated via `insertServiceOrderSchema`)
```json
{
  "title": "string (required)",
  "description": "string (optional)",
  "type": "repair | installation | maintenance | inspection | warranty | other",
  "status": "draft | scheduled | in_progress | on_hold | completed | cancelled",
  "priority": "low | medium | high | critical",
  "equipmentId": "uuid (optional)",
  "customerId": "uuid (optional)",
  "customerName": "string (optional)",
  "crmAccountId": "uuid (optional)",
  "assignedTechnicianId": "uuid (optional)",
  "scheduledAt": "ISO8601 (optional)",
  "estimatedDurationMinutes": "number (optional)",
  "actualDurationMinutes": "number (optional)",
  "laborCost": "string (optional)",
  "partsCost": "string (optional)",
  "currency": "string (default: USD)",
  "resolution": "string (optional)",
  "maintenanceScheduleId": "uuid (optional)",
  "slaDeadlineAt": "ISO8601 (optional)"
}
```
**Response:** `201` — created order object

#### `PATCH /service-orders/:id`
Update a service order. Auto-sets `startedAt` on `in_progress` transition, `completedAt` on `completed` transition. Publishes `service_order.completed` and `service_order.sla_breached` Kafka events on relevant transitions.

**Body:** (Zod-validated via `updateServiceOrderSchema`)
```json
{
  "title": "string (optional)",
  "description": "string (optional)",
  "type": "... (optional)",
  "status": "... (optional)",
  "priority": "... (optional)",
  "crmAccountId": "uuid | null (optional)",
  "assignedTechnicianId": "uuid | null (optional)",
  "scheduledAt": "ISO8601 | null (optional)",
  "estimatedDurationMinutes": "number (optional)",
  "actualDurationMinutes": "number (optional)",
  "laborCost": "string (optional)",
  "partsCost": "string (optional)",
  "resolution": "string (optional)"
}
```
**Response:** `200` — updated order object | `404` | `400` validation

#### `DELETE /service-orders/:id`
Soft-equivalent delete (hard delete from DB).

**Response:** `200` `{ "success": true }` | `404`

---

### Equipment — `/equipment`

#### `GET /equipment`
List equipment with filtering and cursor pagination.

**Query params:** `status`, `customerId`, `cursor`, `limit` (default 50, max 200)

**Response:** `200`
```json
{
  "items": [
    {
      "id": "uuid",
      "tenantId": "uuid",
      "name": "string",
      "serialNumber": "string | null",
      "model": "string | null",
      "manufacturer": "string | null",
      "category": "string | null",
      "location": "string | null",
      "customerId": "uuid | null",
      "customerName": "string | null",
      "crmAccountId": "uuid | null",
      "status": "active",
      "purchaseDate": "ISO8601 | null",
      "warrantyExpiresAt": "ISO8601 | null",
      "lastServicedAt": "ISO8601 | null",
      "notes": "string | null",
      "createdAt": "ISO8601",
      "updatedAt": "ISO8601"
    }
  ],
  "nextCursor": "uuid | null"
}
```

#### `GET /equipment/due-for-maintenance`
Returns equipment with maintenance schedules due within a window. (Must be placed before `/:id`.)

**Query params:** `limit` (default 8, max 50), `days` (default 30, max 365)

**Response:** `200` — array of `{ id, equipmentName, name, serialNumber, dueDate, scheduledDate, maintenanceType, type, maintenanceScheduleName }`

#### `GET /equipment/:id`
Get single equipment record.

**Response:** `200` — equipment object | `404`

#### `GET /equipment/:id/service-history`
Returns all service orders for a specific piece of equipment.

**Response:** `200` — array of service orders sorted by `createdAt` desc

#### `POST /equipment`
Create equipment record.

**Body:** (Zod-validated via `insertEquipmentSchema`)
```json
{
  "name": "string (required)",
  "serialNumber": "string (optional)",
  "model": "string (optional)",
  "manufacturer": "string (optional)",
  "category": "string (optional)",
  "location": "string (optional)",
  "customerId": "uuid (optional)",
  "customerName": "string (optional)",
  "crmAccountId": "uuid (optional)",
  "status": "active | inactive | under_maintenance | decommissioned",
  "purchaseDate": "ISO8601 (optional)",
  "warrantyExpiresAt": "ISO8601 (optional)",
  "notes": "string (optional)"
}
```
**Response:** `201` — created equipment object

#### `PATCH /equipment/:id`
Update equipment record.

**Body:** (Zod-validated via `updateEquipmentSchema`)
```json
{
  "name": "string (optional)",
  "serialNumber": "string | null (optional)",
  "model": "string | null (optional)",
  "manufacturer": "string | null (optional)",
  "category": "string | null (optional)",
  "location": "string | null (optional)",
  "crmAccountId": "uuid | null (optional)",
  "status": "... (optional)",
  "warrantyExpiresAt": "ISO8601 | null (optional)",
  "notes": "string | null (optional)"
}
```
**Response:** `200` — updated equipment | `404` | `400`

#### `DELETE /equipment/:id`
Delete equipment record.

**Response:** `200` `{ "success": true }` | `404`

---

### Maintenance Schedules — `/maintenance-schedules`

#### `GET /maintenance-schedules`
List maintenance schedules with filtering.

**Query params:** `equipmentId`, `isActive`, `cursor`, `limit` (default 50, max 200)

**Response:** `200`
```json
{
  "items": [{ "id", "tenantId", "name", "equipmentId", "frequency", "description", "assignedTechnicianId", "estimatedDurationMinutes", "isActive", "lastRunAt", "nextRunAt", "createdAt", "updatedAt" }],
  "nextCursor": "uuid | null"
}
```

#### `GET /maintenance-schedules/upcoming`
Schedules due within `days` (default 30) where `isActive = true`.

**Response:** `200` — array of schedule objects

#### `GET /maintenance-schedules/:id`
Get single schedule.

**Response:** `200` | `404`

#### `POST /maintenance-schedules`
Create schedule.

**Body:** (Zod-validated via `insertMaintenanceScheduleSchema`)
```json
{
  "name": "string (required)",
  "equipmentId": "uuid (required)",
  "frequency": "daily | weekly | monthly | quarterly | semi_annual | annual",
  "description": "string (optional)",
  "assignedTechnicianId": "uuid (optional)",
  "estimatedDurationMinutes": "number (default 60)",
  "isActive": "boolean (default true)",
  "nextRunAt": "ISO8601 (required)"
}
```
**Response:** `201`

#### `PATCH /maintenance-schedules/:id`
Update schedule.

**Body:** (Zod-validated via `updateMaintenanceScheduleSchema`)
```json
{
  "name": "string (optional)",
  "frequency": "... (optional)",
  "description": "string | null (optional)",
  "assignedTechnicianId": "uuid | null (optional)",
  "estimatedDurationMinutes": "number (optional)",
  "isActive": "boolean (optional)",
  "nextRunAt": "ISO8601 (optional)"
}
```
**Response:** `200` | `404` | `400`

#### `DELETE /maintenance-schedules/:id`
Delete schedule.

**Response:** `200` `{ "success": true }` | `404`

#### `POST /maintenance-schedules/internal/process`
Internal endpoint called by job-service worker. Finds due schedules, creates service orders for each, advances `nextRunAt` based on frequency.

**Body:** `{ "tenantId": "uuid" }`

**Response:** `200` `{ "processed": number, "created": ["uuid", ...] }`

---

### Dispatch & Operations — `/service`

#### `GET /service/orders/sla-status`
Same as `/service-orders/sla-status` — active orders with SLA breach/warning info.

#### `GET /service/technicians/utilization`
Per-technician assignment counts and utilization rate.

**Response:** `200`
```json
{
  "rate": 75,
  "technicians": [
    { "technicianId": "uuid", "technicianName": "string", "total": 10, "active": 3, "completed": 7, "utilizationRate": 30 }
  ]
}
```

#### `POST /service/orders/:id/dispatch`
Dispatch a service order to a technician. Sets status to `scheduled` if `draft`, records dispatch event.

**Body:**
```json
{ "technicianId": "uuid (optional)", "message": "string (optional)" }
```
**Response:** `200` `{ "success": true, "event": { ...dispatchEvent } }` | `404`

#### `GET /service/orders/:id/dispatch-events`
Returns dispatch event timeline for an order.

**Response:** `200` — array of `{ id, tenantId, serviceOrderId, technicianId, eventType, message, dispatchedBy, occurredAt, createdAt }`

#### `GET /service/maintenance-schedules/upcoming`
Same as `/maintenance-schedules/upcoming`.

---

### Settings — `/settings`

#### `GET /settings`
Returns merged service settings. Proxies to config-service (`:3026/settings/service`) with fallback to defaults.

**Response:** `200`
```json
{
  "workOrderPrefix": "WO-",
  "defaultSLAHours": 8,
  "autoAssignTechnicians": false,
  "requirePhotoOnCompletion": false,
  "enableCustomerSignoff": true,
  "maintenanceReminderDays": 7,
  "travelTimeTrackingEnabled": true,
  "defaultSkillMatchRequired": true
}
```

#### `PATCH /settings`
Updates settings via config-service.

**Body:** Any subset of the settings object. **Response:** `200` — merged settings.

---

### Search — `/search`

#### `GET /search?q=term`
Global search across service orders (title, orderNumber, customerName) and equipment (name, serialNumber, model, manufacturer).

**Query params:** `q` (required), `limit` (default 5, max 20)

**Response:** `200` — array of `{ id, type: "service-order" | "equipment", title, subtitle, status, url }`

---

### Saved Views — `/saved-views`

#### `GET /saved-views?entityType=`
List saved views for tenant. Filters by `entityType`. Returns shared views + user's own views.

**Response:** `200` — array of `{ id, tenantId, userId, entityType, name, filters, sort, columns, isDefault, isShared, createdAt, updatedAt }`

#### `POST /saved-views`
Create a saved view.

**Body:** `{ entityType (required), name (required), filters, sort, columns, isDefault, isShared }`
**Response:** `201`

#### `PATCH /saved-views/:id`
Update a saved view.

**Body:** Any subset of `{ name, filters, sort, columns, isDefault, isShared }`
**Response:** `200` | `404`

#### `DELETE /saved-views/:id`
Delete a saved view.

**Response:** `204 No Content` | `404`

---

### Favorites — `/favorites`

#### `GET /favorites?entityType=`
List favorites for the current user.

**Response:** `200` — array of `{ id, tenantId, userId, entityType, entityId, createdAt }`

#### `POST /favorites`
Add a favorite. Idempotent — returns existing record on duplicate.

**Body:** `{ entityType (required), entityId (required) }`
**Response:** `201` or `200` (if already exists)

#### `DELETE /favorites/:id`
Remove a favorite.

**Response:** `204 No Content` | `404`

---

### Stats / Dashboard Widgets — `/stats`

All require `x-tenant-id` header.

| Endpoint | Returns |
|----------|---------|
| `GET /stats` | `{ total, active, label, value }` |
| `GET /stats/sla` | `{ rate, breached, total, label, value }` |
| `GET /stats/utilization` | `{ active, total, label, value }` |
| `GET /stats/open-cases` | `{ count, total, label, value }` |
| `GET /stats/avg-resolution-time` | `{ hours, avgResolutionTime, label, value }` |
| `GET /stats/csat` | `{ score: 4.2, max: 5, label, value }` (hardcoded) |
| `GET /stats/sla-breach-rate` | `{ rate, breached, total, label, value }` |
| `GET /stats/first-contact-resolution` | `{ rate, label, value }` (72% estimate) |
| `GET /stats/fcr` | Redirect to `/stats/first-contact-resolution` |
| `GET /stats/cases-by-type` | `{ types: [{type, count}], bars: [{label, value}] }` |
| `GET /stats/by-type` | Proxy to `/stats/cases-by-type` |
| `GET /stats/resolution-time-trend` | `{ points: [{month, avgHours, value}] }` |
| `GET /stats/resolution-trend` | Proxy to `/stats/resolution-time-trend` |
| `GET /stats/csat-distribution` | `{ distribution: [{score, count}] }` (hardcoded) |
| `GET /stats/agent-performance` | `{ agents: [{agentId, resolved, total, rate}] }` |

### Widget List Endpoints

| Endpoint | Returns |
|----------|---------|
| `GET /cases/escalated?limit=N` | Critical/high priority orders |
| `GET /cases/sla-breached?limit=N` | Orders past SLA deadline |

### Internal Endpoints

| Endpoint | Returns |
|----------|---------|
| `GET /internal/accounts/:accountId/service-stats` | `{ totalOrders, breachedOrders, slaComplianceRate }` for a specific CRM account |

### Metrics

| Endpoint | Returns |
|----------|---------|
| `GET /metrics/sla-rate` | `{ rate: 95, total: 0, breached: 0 }` (placeholder) |

---

## Database Schema

All tables live in the `public` schema. Every table includes `tenant_id` for multi-tenant isolation.

### Enums

| Enum Name | Values |
|-----------|--------|
| `service_order_status` | `draft`, `scheduled`, `in_progress`, `on_hold`, `completed`, `cancelled` |
| `service_order_priority` | `low`, `medium`, `high`, `critical` |
| `service_order_type` | `installation`, `repair`, `maintenance`, `inspection`, `warranty`, `other` |
| `equipment_status` | `active`, `inactive`, `under_maintenance`, `decommissioned` |
| `maintenance_frequency` | `daily`, `weekly`, `monthly`, `quarterly`, `semi_annual`, `annual` |

### Table: `service_equipment`

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` |
| `tenant_id` | `UUID` | NOT NULL |
| `name` | `TEXT` | NOT NULL |
| `serial_number` | `TEXT` | |
| `model` | `TEXT` | |
| `manufacturer` | `TEXT` | |
| `category` | `TEXT` | |
| `location` | `TEXT` | |
| `customer_id` | `UUID` | |
| `customer_name` | `TEXT` | |
| `crm_account_id` | `UUID` | (not in schema.sql, only in Drizzle schema) |
| `status` | `equipment_status` | NOT NULL, DEFAULT `'active'` |
| `purchase_date` | `TIMESTAMPTZ` | |
| `warranty_expires_at` | `TIMESTAMPTZ` | |
| `last_serviced_at` | `TIMESTAMPTZ` | |
| `notes` | `TEXT` | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |

**Indexes:**
- `service_equipment_tenant_idx` — `(tenant_id)`
- `service_equipment_status_idx` — `(tenant_id, status)`

### Table: `service_orders`

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` |
| `tenant_id` | `UUID` | NOT NULL |
| `order_number` | `TEXT` | NOT NULL, UNIQUE |
| `title` | `TEXT` | NOT NULL |
| `description` | `TEXT` | |
| `type` | `service_order_type` | NOT NULL, DEFAULT `'repair'` |
| `status` | `service_order_status` | NOT NULL, DEFAULT `'draft'` |
| `priority` | `service_order_priority` | NOT NULL, DEFAULT `'medium'` |
| `equipment_id` | `UUID` | FK → `service_equipment(id)` |
| `customer_id` | `UUID` | |
| `customer_name` | `TEXT` | |
| `crm_account_id` | `UUID` | (schema.ts only) |
| `assigned_technician_id` | `UUID` | |
| `scheduled_at` | `TIMESTAMPTZ` | |
| `started_at` | `TIMESTAMPTZ` | |
| `completed_at` | `TIMESTAMPTZ` | |
| `sla_deadline_at` | `TIMESTAMPTZ` | |
| `estimated_duration_minutes` | `INTEGER` | |
| `actual_duration_minutes` | `INTEGER` | |
| `labor_cost` | `NUMERIC(15,2)` | |
| `parts_cost` | `NUMERIC(15,2)` | |
| `currency` | `TEXT` | NOT NULL, DEFAULT `'USD'` |
| `resolution` | `TEXT` | |
| `maintenance_schedule_id` | `UUID` | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |

**Indexes:**
- `service_orders_tenant_idx` — `(tenant_id)`
- `service_orders_status_idx` — `(tenant_id, status)`
- `service_orders_technician_idx` — `(tenant_id, assigned_technician_id)`
- `service_orders_sla_idx` — `(tenant_id, sla_deadline_at)` WHERE `status NOT IN ('completed', 'cancelled')`

### Table: `service_maintenance_schedules`

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` |
| `tenant_id` | `UUID` | NOT NULL |
| `name` | `TEXT` | NOT NULL |
| `equipment_id` | `UUID` | NOT NULL, FK → `service_equipment(id)` |
| `frequency` | `maintenance_frequency` | NOT NULL, DEFAULT `'monthly'` |
| `description` | `TEXT` | |
| `assigned_technician_id` | `UUID` | |
| `estimated_duration_minutes` | `INTEGER` | NOT NULL, DEFAULT `60` |
| `is_active` | `BOOLEAN` | NOT NULL, DEFAULT `TRUE` |
| `last_run_at` | `TIMESTAMPTZ` | |
| `next_run_at` | `TIMESTAMPTZ` | NOT NULL |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |

**Indexes:**
- `service_maintenance_schedules_tenant_idx` — `(tenant_id)`
- `service_maintenance_schedules_next_run_idx` — `(tenant_id, next_run_at)` WHERE `is_active = TRUE`

### Table: `service_technician_assignments`

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` |
| `tenant_id` | `UUID` | NOT NULL |
| `technician_id` | `UUID` | NOT NULL |
| `technician_name` | `TEXT` | NOT NULL |
| `service_order_id` | `UUID` | NOT NULL, FK → `service_orders(id)` ON DELETE CASCADE |
| `assigned_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |
| `started_at` | `TIMESTAMPTZ` | |
| `completed_at` | `TIMESTAMPTZ` | |
| `notes` | `TEXT` | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |

**Indexes:**
- `service_technician_assignments_tenant_idx` — `(tenant_id)`
- `service_technician_assignments_technician_idx` — `(tenant_id, technician_id)`
- `service_technician_assignments_order_idx` — `(service_order_id)`

### Table: `service_dispatch_events`

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` |
| `tenant_id` | `UUID` | NOT NULL |
| `service_order_id` | `UUID` | NOT NULL, FK → `service_orders(id)` ON DELETE CASCADE |
| `technician_id` | `UUID` | |
| `event_type` | `TEXT` | NOT NULL (e.g. `dispatched`, `acknowledged`, `en_route`, `arrived`, `completed`) |
| `message` | `TEXT` | |
| `dispatched_by` | `UUID` | |
| `occurred_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |

**Indexes:**
- `service_dispatch_events_tenant_idx` — `(tenant_id)`
- `service_dispatch_events_order_idx` — `(service_order_id)`

### Table: `service_parts_used` (field-service parity)

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` |
| `tenant_id` | `UUID` | NOT NULL |
| `service_order_id` | `UUID` | NOT NULL, FK → `service_orders(id)` ON DELETE CASCADE |
| `sku_id` | `UUID` | NOT NULL |
| `description` | `TEXT` | |
| `quantity` | `NUMERIC(12,3)` | NOT NULL |
| `unit_cost` | `NUMERIC(15,2)` | |
| `billable` | `BOOLEAN` | NOT NULL, DEFAULT `TRUE` |
| `notes` | `TEXT` | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |

**Indexes:** `service_parts_used_order_idx` — `(service_order_id)`

### Table: `service_visit_reports`

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` |
| `tenant_id` | `UUID` | NOT NULL |
| `service_order_id` | `UUID` | NOT NULL, FK → `service_orders(id)` ON DELETE CASCADE |
| `technician_id` | `UUID` | NOT NULL |
| `arrived_at` | `TIMESTAMPTZ` | |
| `departed_at` | `TIMESTAMPTZ` | |
| `work_performed` | `TEXT` | |
| `findings` | `TEXT` | |
| `recommendation` | `TEXT` | |
| `customer_signature_url` | `TEXT` | |
| `photos` | `TEXT[]` | |
| `csat_rating` | `INTEGER` | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |

**Indexes:** `service_visit_reports_order_idx` — `(service_order_id)`

### Table: `service_contracts`

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` |
| `tenant_id` | `UUID` | NOT NULL |
| `customer_id` | `UUID` | NOT NULL |
| `equipment_id` | `UUID` | FK → `service_equipment(id)` |
| `contract_number` | `TEXT` | NOT NULL |
| `start_date` | `DATE` | NOT NULL |
| `end_date` | `DATE` | NOT NULL |
| `service_level` | `TEXT` | NOT NULL, DEFAULT `'standard'` (`standard`, `premium`, `enterprise`) |
| `response_sla_hours` | `INTEGER` | |
| `resolution_sla_hours` | `INTEGER` | |
| `visits_included` | `INTEGER` | |
| `visits_used` | `INTEGER` | NOT NULL, DEFAULT `0` |
| `monthly_fee` | `NUMERIC(15,2)` | |
| `status` | `TEXT` | NOT NULL, DEFAULT `'active'` (`active`, `expired`, `suspended`, `cancelled`) |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |

**Indexes:** `service_contracts_customer_idx` — `(tenant_id, customer_id)`

### Table: `service_favorites`

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` |
| `tenant_id` | `UUID` | NOT NULL |
| `user_id` | `UUID` | NOT NULL |
| `entity_type` | `TEXT` | NOT NULL |
| `entity_id` | `UUID` | NOT NULL |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |

**Unique constraint:** `(user_id, entity_type, entity_id)`
**Indexes:** `service_favorites_user_idx` — `(tenant_id, user_id)`

### Table: `service_saved_views`

| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `UUID` | PK, `DEFAULT gen_random_uuid()` |
| `tenant_id` | `UUID` | NOT NULL |
| `user_id` | `UUID` | |
| `entity_type` | `TEXT` | NOT NULL |
| `name` | `TEXT` | NOT NULL |
| `filters` | `JSONB` | NOT NULL, DEFAULT `'{}'` |
| `sort` | `JSONB` | NOT NULL, DEFAULT `'[]'` |
| `columns` | `JSONB` | NOT NULL, DEFAULT `'[]'` |
| `is_default` | `BOOLEAN` | NOT NULL, DEFAULT `FALSE` |
| `is_shared` | `BOOLEAN` | NOT NULL, DEFAULT `FALSE` |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` |

**Indexes:** `service_saved_views_entity_idx` — `(tenant_id, entity_type)`

---

## Entity Relationships

```
service_equipment
  ├── 1:N ───────────────────────────── service_orders (equipment_id)
  ├── 1:N ───────────────────────────── service_maintenance_schedules (equipment_id)
  └── 1:N ───────────────────────────── service_contracts (equipment_id)

service_orders
  ├── 1:N ───────────────────────────── service_technician_assignments (service_order_id) [CASCADE]
  ├── 1:N ───────────────────────────── service_dispatch_events (service_order_id) [CASCADE]
  ├── 1:N ───────────────────────────── service_parts_used (service_order_id) [CASCADE]
  └── 1:N ───────────────────────────── service_visit_reports (service_order_id) [CASCADE]
```

---

## Configuration

### Environment Variables

| Variable | Required | Default | Purpose |
|----------|----------|---------|---------|
| `SERVICE_DATABASE_URL` | Yes* | — | PostgreSQL connection string |
| `NEON_DATABASE_URL` | Yes* | — | Fallback for Neon deployments |
| `DATABASE_URL` | Yes* | — | Final fallback |
| `PORT` | No | `3028` | HTTP listen port |
| `SERVICE_PORT` | No | `3028` | Alternative port |
| `LOG_LEVEL` | No | `info` | Pino log level |
| `NODE_ENV` | No | `development` | Enables pino-pretty when not `production` |
| `JWT_SECRET` | — | — | (documented in old README; not used in code) |
| `KAFKA_BROKERS` | No | `localhost:9092` | Comma-separated Kafka broker list |
| `CONFIG_SERVICE_URL` | No | `http://config-service:3026` | Config service for settings |

*At least one `*_DATABASE_URL` must be set.

### Drizzle Kit Config

`drizzle.config.ts` reads `SERVICE_DATABASE_URL` → `NEON_DATABASE_URL` → `DATABASE_URL`. It strips `channel_binding=require` and enables `rejectUnauthorized: false` SSL for `neon.tech` connections.

---

## Middleware Stack (in order)

1. `pino-http` — HTTP request logging
2. `cors` — `{ origin: true, credentials: true }`
3. `cookie-parser` — Cookie parsing
4. `express.json()` — JSON body parsing
5. `express.urlencoded({ extended: true })` — URL-encoded body parsing
6. `createObservabilityRouter('service-service')` — OpenTelemetry health/metrics
7. `requestMetricsMiddleware('service-service')` — Request metrics

No authentication middleware at the application level — auth is expected to be handled by a gateway/proxy. Tenant isolation is enforced via `x-tenant-id` header on every query.

---

## Auth

Authentication is **not** enforced at the service level. The service relies on:
- **`x-tenant-id`** header — required for all data queries (scopes every SQL query)
- **`x-user-id`** header — used for favorites and saved views user scoping
- Expects an API gateway or reverse proxy to handle JWT validation upstream

---

## Local Development

### Prerequisites
- Node.js 22+
- pnpm (workspace root)
- PostgreSQL 16+ (local or Neon)
- Kafka (optional — events are fire-and-forget, service works without it)

### Setup

```bash
# From workspace root
pnpm install

# Set database URL
export SERVICE_DATABASE_URL="postgresql://user:pass@localhost:5432/opseron_service"

# Push schema to database
pnpm --filter @Opseron/service-service run db:push

# Start dev server with hot reload
pnpm --filter @Opseron/service-service run dev
```

### Scripts

| Script | Command | Purpose |
|--------|---------|---------|
| `dev` | `tsx watch src/index.ts` | Hot-reload dev server |
| `build` | `node ../shared/build.mjs` | esbuild production build to `dist/` |
| `start` | `node --enable-source-maps dist/index.mjs` | Run production build |
| `db:push` | `drizzle-kit push --force` | Push schema to DB |
| `typecheck` | `tsc --noEmit` | TypeScript type checking |

### Bootstrap without Drizzle

`schema.sql` contains an idempotent raw SQL schema that can be run directly:

```bash
psql $SERVICE_DATABASE_URL -f schema.sql
```

---

## Dependencies

### Runtime

| Package | Version | Purpose |
|---------|---------|---------|
| `@Opseron/shared` | workspace:* | Observability, error response helpers |
| `@Opseron/kafka-client` | workspace:* | Kafka producer client |
| `@opentelemetry/api` | ^1.9.0 | OpenTelemetry tracing |
| `cookie-parser` | ^1.4.7 | Cookie parsing |
| `cors` | ^2 | CORS headers |
| `drizzle-orm` | ^0.45.1 | ORM |
| `drizzle-zod` | ^0.8.3 | Zod schema generation from Drizzle tables |
| `express` | ^5 | HTTP framework |
| `nanoid` | ^5.1.7 | Unique order number generation |
| `pg` | ^8.20.0 | PostgreSQL driver |
| `pino` | ^9 | Structured logging |
| `pino-http` | ^10 | HTTP request logging |
| `zod` | ^3.25.76 | Schema validation |

### Dev Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| `@types/cookie-parser` | ^1.4.10 | TypeScript types |
| `@types/cors` | ^2.8.19 | TypeScript types |
| `@types/express` | ^5.0.6 | TypeScript types |
| `@types/node` | ^25.3.3 | TypeScript types |
| `@types/pg` | ^8.18.0 | TypeScript types |
| `drizzle-kit` | ^0.31.9 | Migration & schema push |
| `esbuild` | ^0.27.3 | Bundler |
| `esbuild-plugin-pino` | ^2.3.3 | Pino transport bundling |
| `pino-pretty` | ^13 | Pretty-print logs in dev |
| `tsx` | ^4.21.0 | TypeScript dev runner |
| `typescript` | ~5.9.2 | TypeScript compiler |

---

## Kafka Events

Published to topic: **`service-events`** (fire-and-forget, non-blocking)

| Event Type | Trigger | Payload Includes |
|------------|---------|-----------------|
| `service_order.created` | POST `/service-orders` | `tenantId`, `serviceOrderId`, `crmAccountId`, `priority` |
| `service_order.completed` | PATCH `/service-orders/:id` → `completed` | `tenantId`, `serviceOrderId`, `crmAccountId`, `resolutionTimeHours`, `slaBreached` |
| `service_order.sla_breached` | PATCH when active order passes SLA deadline | `tenantId`, `serviceOrderId`, `crmAccountId` |

Each event follows the schema: `{ eventId, eventType, tenantId, serviceOrderId, schemaVersion: "1.0", payload }` with Kafka key = `serviceOrderId`.

Consumed by `crm-service` for account health score calculations (Design 4.6).

---

## Status Flow

```
draft ──▶ scheduled ──▶ in_progress ──▶ on_hold ──▶ completed
                           │                            │
                           └── cancelled (from any) ◀───┘
```

Auto-timestamping:
- `startedAt` is set on transition to `in_progress` (if not already set)
- `completedAt` is set on transition to `completed` (if not already set)
