# Operations Service (`operations-svc`)

## Purpose

The **Operations Service** is the unified API gateway for Opseron's operational domain. It aggregates and proxies requests to four downstream microservices — **Project**, **Ticket**, **Workflow**, and **MRP** — under a single Express application. It also provides lightweight widget statistic endpoints and cross-cutting concerns (tracing, metrics, pagination key sanitization).

**Port:** 3007

---

## Tech Stack

| Layer             | Technology                                      |
| ----------------- | ----------------------------------------------- |
| Runtime           | Node.js (ESM)                                   |
| Framework         | Express 5                                       |
| Database ORM      | Drizzle ORM (`drizzle-orm`)                     |
| Database Driver   | `pg` (node-postgres)                             |
| Validation        | Zod + `drizzle-zod`                              |
| Logging           | Pino                                             |
| OpenTelemetry     | HTTP, Express, PG, ioredis, KafkaJS instruments |
| Build             | esbuild (via `@Opseron/shared/build.mjs`)        |
| Dev runner        | `tsx watch`                                      |
| Kafka             | `@Opseron/kafka-client` (workspace)             |

---

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                     operations-svc (Express :3007)            │
│                                                              │
│  /api/projects/*    → project-service routes                 │
│  /api/tickets/*     → ticket-service routes                  │
│  /api/workflows/*     → workflow-service routes                │
│  /api/mrp/*         → mrp-service routes                     │
│                      + inline widget stats                   │
│                      + /milestones/upcoming                  │
└──────────────────────────────────────────────────────────────┘
         │            │             │             │
         ▼            ▼             ▼             ▼
   project-svc  ticket-svc   workflow-svc    mrp-svc
   (port 3005)  (port 3006)  (port 3008)   (port 3009)
```

The service itself has **no dedicated schema tables** — it re-exports Drizzle helpers from `src/schema/index.ts` for external consumption. All data is managed by the downstream services it proxies to.

---

## Folder Structure

```
services/operations-svc/
├── dist/                          # Compiled output (esbuild)
├── node_modules/
├── src/
│   ├── server.ts                  # App entry: tracing, middleware, route mounting
│   ├── db.ts                      # pg Pool + Drizzle instance (reads OPERATIONS_DATABASE_URL)
│   ├── schema/
│   │   └── index.ts               # Re-exports drizzle-orm helpers (no own tables)
│   └── routes/
│       ├── projects/
│       │   └── index.ts           # Proxies to project-service routes + /milestones/upcoming
│       ├── tickets/
│       │   └── index.ts           # Proxies to ticket-service routes
│       ├── workflows/
│       │   └── index.ts           # Proxies to workflow-service routes
│       └── mrp/
│           └── index.ts           # Proxies to mrp-service routes + inline stat endpoints
├── package.json
├── tsconfig.json
└── README.md
```

---

## API Endpoints

### Projects (`/api/projects/`)

All endpoints are served by `src/vendored/project-service/routes/projects.ts` (mounted at `/api/projects/`).

#### Projects CRUD

| Method | Path                                | Description                         | Request Body / Query                                                                     | Response                                          |
| ------ | ----------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------- |
| GET    | `/api/projects`                     | List projects (cursor pagination)   | `?status=&priority=&cursor=&limit=`                                                      | `{ items: Project[], nextCursor: string\|null }`   |
| POST   | `/api/projects`                     | Create project                      | `{ name, description?, status?, priority?, startDate?, targetEndDate?, customerName? }`   | `Project` (201)                                    |
| GET    | `/api/projects/search`              | Search projects by name/description | `?q=&limit=`                                                                              | `SearchResult[]`                                   |
| GET    | `/api/projects/stats`               | Widget: project counts              | —                                                                                        | `{ active, total, onTrack, overdue }`              |
| GET    | `/api/projects/stats/by-status`     | Widget: projects grouped by status  | —                                                                                        | `{ status, count }[]`                              |
| GET    | `/api/projects/stats/budget-utilization` | Widget: top-10 budget utilization | —                                                                                    | `{ name, budget, spent }[]`                        |
| GET    | `/api/projects/stats/resource-utilization` | Widget: resource utilization % | —                                                                                   | `{ utilization, pct }`                             |
| GET    | `/api/projects/stats/task-trend`    | Widget: 12-week task trend           | —                                                                                        | `{ points: { week, completed, created }[] }`       |
| GET    | `/api/projects/stats/milestone-summary` | Widget: milestone stage breakdown | —                                                                                      | `{ stages: { stage, count }[] }`                   |
| GET    | `/api/projects/stats/hours-by-member` | Widget: top-10 hours by member     | —                                                                                        | `{ members: { name, hours }[] }`                   |
| GET    | `/api/projects/stats/on-time-delivery` | Widget: on-time delivery rate     | —                                                                                        | `{ rate, pct }`                                    |
| GET    | `/api/projects/stats/status`        | Dashboard: status distribution       | —                                                                                        | `{ byStatus, bars: { label, value }[] }`           |
| GET    | `/api/projects/stats/completion`    | Dashboard: completion rate           | —                                                                                        | `{ rate, done, total, label, value }`              |
| GET    | `/api/projects/stats/team-utilization` | Dashboard: team utilization rate  | —                                                                                        | `{ rate, activeTasks, totalTasks, label, value }`  |
| GET    | `/api/projects/stats/hours-trend`   | Dashboard: estimated hours by month  | —                                                                                        | `{ points: { month, hours, value }[] }`            |
| GET    | `/api/projects/at-risk`             | Dashboard: at-risk projects (>14d)   | `?limit=`                                                                                | `Project[]`                                        |
| GET    | `/api/projects/resources/allocation` | Dashboard: resource allocation      | `?limit=`                                                                                | `{ assigneeId, taskCount, hours }[]`              |
| GET    | `/api/projects/health-distribution` | Widget: project health (on_track/at_risk/delayed/completed) | —                                                | `{ label, count }[]`                               |
| GET    | `/api/projects/events`              | Recent project events               | `?limit=`                                                                                | `{ id, projectName, type, description, createdAt }[]` |
| GET    | `/api/projects/:id`                 | Get project by ID                   | —                                                                                        | `Project`                                          |
| PUT    | `/api/projects/:id`                 | Update project (full)               | `{ status?, name?, priority?, targetEndDate?, notes? }`                                 | `Project`                                          |
| PATCH  | `/api/projects/:id`                 | Update project (partial)            | `{ status?, name?, priority?, targetEndDate?, notes? }`                                 | `Project`                                          |
| DELETE | `/api/projects/:id`                 | Delete project                      | —                                                                                        | 204 No Content                                     |

#### Milestones (scoped to project)

| Method | Path                                               | Description                        | Request Body / Query                    | Response                    |
| ------ | -------------------------------------------------- | ---------------------------------- | --------------------------------------- | --------------------------- |
| GET    | `/api/projects/:id/milestones`                     | List milestones for a project      | —                                       | `Milestone[]`               |
| POST   | `/api/projects/:id/milestones`                     | Create milestone                   | `{ name, dueDate?, description? }`      | `Milestone` (201)           |
| PATCH  | `/api/projects/:id/milestones/:milestoneId`        | Update milestone                   | `{ title?, dueDate?, assignedToId?, completedAt? }` | `Milestone` |
| PUT    | `/api/projects/:id/milestones/:milestoneId/complete` | Mark milestone complete           | —                                       | `Milestone`                 |
| DELETE | `/api/projects/:id/milestones/:milestoneId`        | Delete milestone                   | —                                       | 204 No Content              |

#### Tasks (scoped to project)

| Method | Path                                       | Description                   | Request Body / Query                          | Response                    |
| ------ | ------------------------------------------ | ----------------------------- | --------------------------------------------- | --------------------------- |
| GET    | `/api/projects/:id/tasks`                  | List tasks for project        | `?status=&assigneeId=`                       | `Task[]`                    |
| POST   | `/api/projects/:id/tasks`                  | Create task                   | `{ title, assigneeId?, status?, priority?, estimatedHours?, milestoneId? }` | `Task` (201) |
| PUT    | `/api/projects/:projectId/tasks/:taskId`   | Update task                   | `{ status?, assigneeId?, priority?, title?, ... }` | `Task`                |
| PATCH  | `/api/projects/:projectId/tasks/:taskId`   | Update task (partial)         | Same as PUT                                  | `Task`                      |
| DELETE | `/api/projects/:projectId/tasks/:taskId`   | Delete task                   | —                                             | 204 No Content              |

#### Tasks (global)

| Method | Path                              | Description                      | Request Body / Query                      | Response                    |
| ------ | --------------------------------- | -------------------------------- | ----------------------------------------- | --------------------------- |
| GET    | `/api/projects/tasks`             | List tasks (cross-project)       | `?assignedToMe=&status=&dueThisWeek=&cursor=&limit=` | `{ items: Task[], nextCursor }` |
| GET    | `/api/projects/tasks/stats`       | Task summary KPIs                | —                                         | `{ total, open, inProgress, completed }` |
| POST   | `/api/projects/tasks/:taskId/time-logs` | Log time against task      | `{ hours, description?, loggedAt? }`      | `TimeLog` (201)             |
| GET    | `/api/projects/tasks/:taskId/time-logs` | List time logs for task    | —                                         | `TimeLog[]`                 |

#### Team

| Method | Path                               | Description               | Request Body / Query        | Response                    |
| ------ | ---------------------------------- | ------------------------- | --------------------------- | --------------------------- |
| GET    | `/api/projects/:id/team`           | List team members         | —                           | `TeamMember[]`              |
| POST   | `/api/projects/:id/team`           | Add team member           | `{ userId, role? }`        | `TeamMember` (201)          |
| DELETE | `/api/projects/:id/team/:memberId` | Remove team member        | —                           | 204 No Content              |

#### Budget & Cost Entries

| Method | Path                                      | Description                 | Request Body / Query | Response                        |
| ------ | ----------------------------------------- | --------------------------- | -------------------- | ------------------------------- |
| GET    | `/api/projects/:id/budget`                | Get project budget          | —                    | `Budget \| null`                |
| PUT    | `/api/projects/:id/budget`                | Upsert project budget       | `{ totalBudget, laborBudget?, materialBudget?, expenseBudget?, currency? }` | `Budget` |
| GET    | `/api/projects/:id/cost-entries`          | List cost entries           | —                    | `CostEntry[]`                  |
| POST   | `/api/projects/:id/cost-entries`          | Create cost entry           | `{ entryType, description, amount, currency?, referenceType?, referenceId? }` | `CostEntry` (201) |
| DELETE | `/api/projects/:id/cost-entries/:entryId` | Delete cost entry           | —                    | 204 No Content                 |
| GET    | `/api/projects/:id/profitability`         | Profitability analysis      | —                    | `{ projectId, budget, actualCosts, variance, budgetUtilizationPct, costEntries }` |

#### Gantt

| Method | Path                             | Description                       | Response                     |
| ------ | -------------------------------- | --------------------------------- | ---------------------------- |
| GET    | `/api/projects/:id/gantt`        | Gantt chart data for project      | `Task[]` (with start/due dates + dependency info) |

#### Resource Assignments

| Method | Path                                   | Description                     | Query               | Response                            |
| ------ | -------------------------------------- | ------------------------------- | ------------------- | ----------------------------------- |
| GET    | `/api/projects/resources/assignments`  | Weekly resource assignments     | `?week=ISO-date`    | `{ weekStart, weekEnd, assignments }` |

#### Templates

| Method | Path                                  | Description               | Request Body                        | Response                         |
| ------ | ------------------------------------- | ------------------------- | ----------------------------------- | -------------------------------- |
| GET    | `/api/projects/templates`             | List templates            | —                                   | `Template[]`                     |
| POST   | `/api/projects/templates`             | Create template           | `{ name, templateData, description? }` | `Template` (201)             |
| POST   | `/api/projects/from-template`         | Create project from template | `{ templateId, name, managerId?, startDate? }` | `Project` (201) |

#### Internal Endpoints

| Method | Path                                                    | Description                                       | Request Body                                                                                          | Response                                    |
| ------ | ------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| POST   | `/api/projects/internal/auto-provision`                 | Auto-create project from quote.accepted event      | `{ tenantId, opportunityId?, orderId?, quotationId?, projectName, managerId? }`                       | `{ projectId, alreadyExisted? }` (200/201)  |
| POST   | `/api/projects/internal/cost-entries/labor`             | Receive labor cost entries from HR/payroll         | `{ employeeId, payslipId, payrollRunId, grossPay, currency, periodStart, periodEnd, tenantId }`       | `{ created }`                               |

#### Time Entries (Project-Scoped)

Mounted at `/api/projects/time-entries` (via `timeEntries.ts`).

| Method | Path                                         | Description                    | Response             |
| ------ | -------------------------------------------- | ------------------------------ | -------------------- |
| GET    | `/api/projects/:id/time-entries`             | List time entries for project  | `{ items: TimeEntry[] }` |

#### Milestones (Global)

Mounted at `/api/projects/milestones` (via `milestones.ts`).

| Method | Path                                    | Description                    | Request Body / Query                          | Response                         |
| ------ | --------------------------------------- | ------------------------------ | --------------------------------------------- | -------------------------------- |
| GET    | `/api/projects/milestones`              | List milestones (cursor)       | `?projectId=&cursor=&limit=`                  | `{ items: Milestone[], nextCursor }` |
| POST   | `/api/projects/milestones`              | Create milestone               | `{ projectId, name, description?, dueDate?, status? }` | `Milestone` (201)         |
| GET    | `/api/projects/milestones/upcoming`     | Upcoming milestones (local DB) | `?limit=`                                      | `Milestone[]`                     |
| GET    | `/api/projects/milestones/stats`        | Milestone summary KPIs         | —                                              | `{ total, upcoming, overdue }`     |
| GET    | `/api/projects/milestones/:id`          | Get milestone by ID            | —                                              | `Milestone`                       |
| PATCH  | `/api/projects/milestones/:id`          | Update milestone               | `{ name?, description?, dueDate?, status? }`    | `Milestone`                       |
| DELETE | `/api/projects/milestones/:id`          | Delete milestone               | —                                              | 204 No Content                    |

#### Tasks (Global via tasks.ts)

| Method | Path                                        | Description                        | Request Body                          | Response                         |
| ------ | ------------------------------------------- | ---------------------------------- | ------------------------------------- | -------------------------------- |
| GET    | `/api/projects/tasks`                       | List tasks (cursor)                | `?projectId=&cursor=&limit=`         | `{ items, nextCursor }`          |
| POST   | `/api/projects/tasks`                       | Create task                        | `{ projectId, title, description?, assigneeId?, status?, priority?, estimatedHours?, milestoneId? }` | `Task` (201) |
| GET    | `/api/projects/tasks/overdue`               | Overdue tasks                      | —                                     | `Task[]`                         |
| GET    | `/api/projects/tasks/:id`                   | Get task by ID                     | —                                     | `Task`                           |
| PATCH  | `/api/projects/tasks/:id`                   | Update task                        | `{ status?, assigneeId?, title?, ... }` | `Task`                        |
| DELETE | `/api/projects/tasks/:id`                   | Delete task                        | —                                     | 204 No Content                   |
| POST   | `/api/projects/tasks/:id/time-entries`       | Log time entry for task            | `{ hours, description?, loggedDate }`  | `TimeEntry` (201)               |

#### Search (Project)

| Method | Path                              | Description                      | Query          | Response         |
| ------ | --------------------------------- | -------------------------------- | -------------- | ---------------- |
| GET    | `/api/projects/search`            | Full-text project search         | `?q=&limit=`   | `SearchResult[]` |

#### Budget Extended

| Method | Path                                   | Description                  | Request Body   | Response                 |
| ------ | -------------------------------------- | ---------------------------- | -------------- | ------------------------ |
| GET    | `/api/projects/:id/budget`             | Get extended budget          | —              | `BudgetExt \| null`      |
| PATCH  | `/api/projects/:id/budget`             | Upsert extended budget       | `{ totalBudget, spentAmount?, currency? }` | `BudgetExt` |

#### Resources (Project-scoped)

| Method | Path                                   | Description                     | Request Body                                  | Response                  |
| ------ | -------------------------------------- | ------------------------------- | --------------------------------------------- | ------------------------- |
| GET    | `/api/projects/:id/resources`          | List resources (cursor)         | `?cursor=&limit=`                             | `{ items, nextCursor }`   |
| POST   | `/api/projects/:id/resources`          | Add resource to project         | `{ userId, role?, allocationPercent?, startDate?, endDate? }` | `Resource` (201)  |

### Tickets (`/api/tickets/`)

#### Tickets CRUD

| Method | Path                                            | Description                                  | Request Body / Query                                                                         | Response                                          |
| ------ | ----------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| GET    | `/api/tickets`                                  | List tickets (cursor, portal mode)           | `?status=&priority=&assignedToId=&cursor=&limit=&portalMode=&accountId=`                     | `{ items: Ticket[], nextCursor }`                  |
| POST   | `/api/tickets`                                  | Create ticket                                | `{ title, description?, priority?, type?, category?, assignedToId?, projectId? }`             | `Ticket` (201)                                     |
| GET    | `/api/tickets/search`                           | Search tickets by number/title/description   | `?q=&limit=`                                                                                  | `SearchResult[]`                                   |
| GET    | `/api/tickets/:id`                              | Get ticket + comments                        | —                                                                                            | `Ticket & { comments: Comment[] }`                 |
| PUT    | `/api/tickets/:id`                              | Update ticket (with optimistic locking)      | `{ status?, priority?, assignedToId?, resolution?, ... }`                                    | `Ticket`                                           |
| PATCH  | `/api/tickets/:id`                              | Update ticket (partial)                      | Same as PUT                                                                                   | `Ticket`                                           |
| DELETE | `/api/tickets/:id`                              | Delete ticket (requires `tickets:delete` perm) | —                                                                                           | 204 No Content                                     |
| POST   | `/api/tickets/bulk`                             | Bulk action (assign, status, priority, delete) | `{ action, ticketIds, payload? }`                                                            | `{ success, updatedCount }`                        |

#### Ticket Comments

| Method | Path                                       | Description            | Request Body / Query | Response            |
| ------ | ------------------------------------------ | ---------------------- | -------------------- | ------------------- |
| GET    | `/api/tickets/:id/comments`                | List comments          | —                    | `Comment[]`         |
| POST   | `/api/tickets/:id/comments`                | Add comment            | `{ content, isInternal? }` | `Comment` (201) |
| PATCH  | `/api/tickets/:id/comments/:commentId`     | Edit comment (own)     | `{ content }`        | `Comment`           |
| DELETE | `/api/tickets/:id/comments/:commentId`     | Delete comment (own)   | —                    | 204 No Content      |

#### Escalation

| Method | Path                        | Description                | Request Body                | Response      |
| ------ | --------------------------- | -------------------------- | --------------------------- | ------------- |
| POST   | `/api/tickets/:id/escalate` | Escalate ticket (critical) | `{ escalatedToId?, reason? }` | `Ticket`    |

#### Portal

| Method | Path                                         | Description                        | Request Body / Query            | Response                         |
| ------ | -------------------------------------------- | ---------------------------------- | ------------------------------- | -------------------------------- |
| POST   | `/api/tickets/portal/:tenantSlug`            | Submit ticket via customer portal  | `{ title, description, priority?, customerEmail, name? }` | `{ ticketId, ticketNumber, portalToken }` (201) |
| GET    | `/api/tickets/portal/:tenantSlug/:token`     | Check portal ticket status         | —                               | `Ticket & { comments: Comment[] }` |
| POST   | `/api/tickets/portal/deflect`                | AI ticket deflection (suggest KB articles before submit) | `{ subject?, description?, category? }` | `AI deflections result` |
| POST   | `/api/tickets/:id/portal-reply`              | Reply via portal (non-internal)    | `{ content, authorId }`         | `Comment` (201)                  |

#### AI Endpoints

| Method | Path                                          | Description                       | Request Body | Response                         |
| ------ | --------------------------------------------- | --------------------------------- | ------------ | -------------------------------- |
| POST   | `/api/tickets/:id/auto-categorize`            | AI-suggest category & priority    | —            | `{ suggestedCategory, suggestedPriority, confidence, reasoning }` |
| PATCH  | `/api/tickets/:id/resolve-with-article`       | Resolve ticket linked to KB article | `{ articleId }` | `Ticket`                      |

#### SLA

| Method | Path                                  | Description                      | Response            |
| ------ | ------------------------------------- | -------------------------------- | ------------------- |
| GET    | `/api/tickets/sla-breaches`           | Detect & return SLA breaches     | `Ticket[]`          |
| GET    | `/api/tickets/sla-warnings`           | Detect SLA warnings (<30 min)    | `Ticket[]`          |
| GET    | `/api/tickets/sla-policies`           | List SLA policies                | `SlaPolicy[]`       |
| PATCH  | `/api/tickets/sla-policies/:id`       | Update SLA policy                | `SlaPolicy`         |
| DELETE | `/api/tickets/sla-policies/:id`       | Delete SLA policy                | 204 No Content      |

#### SLA Policies (sub-route `/sla-policies/`)

| Method | Path                                 | Description              | Request Body / Query | Response          |
| ------ | ------------------------------------ | ------------------------ | -------------------- | ----------------- |
| GET    | `/api/tickets/sla-policies`          | List SLA policies        | —                    | `SlaPolicy[]`     |
| POST   | `/api/tickets/sla-policies`          | Create SLA policy        | `SlaPolicy` body     | `SlaPolicy` (201) |
| PUT    | `/api/tickets/sla-policies`          | Bulk update SLA policies | `{ policies: [...] }` | `{ policies }`   |
| PATCH  | `/api/tickets/sla-policies/:id`      | Update SLA policy        | `Partial<SlaPolicy>` | `SlaPolicy`       |
| DELETE | `/api/tickets/sla-policies/:id`      | Delete SLA policy        | —                    | 204 No Content    |

#### Escalation Rules

| Method | Path                                       | Description            | Request Body / Query | Response             |
| ------ | ------------------------------------------ | ---------------------- | -------------------- | -------------------- |
| GET    | `/api/tickets/escalation-rules`            | List escalation rules  | —                    | `EscalationRule[]`   |
| POST   | `/api/tickets/escalation-rules`            | Create escalation rule | `{ name, isActive?, conditions?, actions? }` | `EscalationRule` (201) |
| PATCH  | `/api/tickets/escalation-rules/:ruleId`    | Update escalation rule | `Partial<EscalationRule>` | `EscalationRule`    |
| DELETE | `/api/tickets/escalation-rules/:ruleId`    | Delete escalation rule | —                    | 204 No Content      |

#### Ticket Templates

| Method | Path                                          | Description            | Request Body / Query | Response              |
| ------ | --------------------------------------------- | ---------------------- | -------------------- | --------------------- |
| GET    | `/api/tickets/templates`                      | List ticket templates  | —                    | `TicketTemplate[]`    |
| POST   | `/api/tickets/templates`                      | Create ticket template | `{ name, title, description, priority?, type?, category?, isActive? }` | `TicketTemplate` (201) |
| PATCH  | `/api/tickets/templates/:templateId`          | Update template        | `Partial<TicketTemplate>` | `TicketTemplate`   |
| DELETE | `/api/tickets/templates/:templateId`          | Delete template        | —                    | 204 No Content       |

#### Portal Config

| Method | Path                                          | Description                      | Request Body / Query | Response              |
| ------ | --------------------------------------------- | -------------------------------- | -------------------- | --------------------- |
| GET    | `/api/tickets/portal-config`                  | Get portal config                | —                    | `PortalConfig`        |
| PUT    | `/api/tickets/portal-config`                  | Upsert portal config             | `PortalConfig` body  | `PortalConfig`        |
| PATCH  | `/api/tickets/portal-config`                  | Upsert portal config (partial)   | `Partial<PortalConfig>` | `PortalConfig`     |
| GET    | `/api/tickets/portal-config/comments`         | Portal-submitted ticket comments | —                    | `Comment[]`           |

#### Canned Responses

| Method | Path                                            | Description              | Request Body / Query | Response              |
| ------ | ----------------------------------------------- | ------------------------ | -------------------- | --------------------- |
| GET    | `/api/tickets/canned-responses`                 | List canned responses    | —                    | `CannedResponse[]`    |
| POST   | `/api/tickets/canned-responses`                 | Create canned response   | `{ name, shortcut, content, category?, isActive? }` | `CannedResponse` (201) |
| PATCH  | `/api/tickets/canned-responses/:crId`           | Update canned response   | `Partial<CannedResponse>` | `CannedResponse`  |
| DELETE | `/api/tickets/canned-responses/:crId`           | Delete canned response   | —                    | 204 No Content       |

#### Email Threads

| Method | Path                                                  | Description                    | Request Body / Query | Response          |
| ------ | ----------------------------------------------------- | ------------------------------ | -------------------- | ----------------- |
| GET    | `/api/tickets/email-threads/tickets/:ticketId/email-threads` | List email threads for ticket | —              | `EmailThread[]`   |
| POST   | `/api/tickets/email-threads/tickets/:ticketId/email-threads` | Add outbound email to thread  | `{ toAddresses, subject, bodyText, fromAddress?, ccAddresses?, bodyHtml?, attachments? }` | `EmailThread` (201) |

#### Ticket Metrics & Stats

| Method | Path                                               | Description                         | Response                                    |
| ------ | -------------------------------------------------- | ----------------------------------- | ------------------------------------------- |
| GET    | `/api/tickets/metrics/agent-workload`              | Agent workload (open/in-progress)    | `{ agentId, open, inProgress, total }[]`     |
| GET    | `/api/tickets/metrics/resolution-time`             | Average resolution time in hours    | `{ avgHours, resolvedCount }`               |
| GET    | `/api/tickets/stats/trend`                        | 14-day opened/resolved trend        | `{ date, label, opened, resolved }[]`       |
| GET    | `/api/tickets/stats/by-priority`                  | Open tickets by priority            | `{ priority, count }[]`                     |
| GET    | `/api/tickets/stats/sla-compliance`               | SLA compliance rate                 | `{ complianceRate, rate, withinSla, total }` |
| GET    | `/api/tickets/stats/resolution-by-category`       | Avg resolution hours by category    | `{ category, avgHours }[]`                  |
| GET    | `/api/tickets/stats/agent-workload`               | Open tickets per agent              | `{ name, open, capacity }[]`                |
| GET    | `/api/tickets/stats/avg-resolution-time`          | Average resolution in hours         | `{ avgHours, hours }`                       |
| GET    | `/api/tickets/stats/csat`                         | Average CSAT score                  | `{ score, csat }`                           |
| GET    | `/api/tickets/stats/first-contact-resolution`     | First-contact resolution rate       | `{ rate, pct }`                             |
| GET    | `/api/tickets/stats/mttr`                         | Mean time to resolve (hours)        | `{ mttr, hours }`                           |

#### Internal Ticket Endpoints

| Method | Path                                                    | Description                              | Response                               |
| ------ | ------------------------------------------------------- | ---------------------------------------- | -------------------------------------- |
| GET    | `/api/tickets/internal/accounts/:accountId/ticket-stats` | Ticket health for CRM health score       | `{ openTickets, criticalCount, totalTickets, avgResolutionDays }` |
| GET    | `/api/tickets/internal/stats/sla`                       | SLA compliance rate (for reports)        | `{ value }`                            |

### Workflows (`/workflows/`)

#### Workflows CRUD

| Method | Path                          | Description                           | Request Body / Query                                               | Response                    |
| ------ | ----------------------------- | ------------------------------------- | ------------------------------------------------------------------ | --------------------------- |
| GET    | `/workflows`                  | List workflows (cursor, filter by module) | `?cursor=&limit=&module=`                                      | `{ items, nextCursor }`    |
| POST   | `/workflows`                  | Create workflow (with validation)     | `{ name, graph?, status?, triggerConfig?, conditions?, actions? }` | `Workflow` (201)           |
| GET    | `/workflows/stats/summary`    | Workflow stats summary                | —                                                                  | `{ activeCount, executions24h, successRate, failedCount, executionsByDay, topAutomations }` |
| GET    | `/workflows/work-items`       | Work items (failed/running executions) | `?status=&limit=`                                                | `{ items, total }`          |
| GET    | `/workflows/timeline`         | Execution + step timeline             | `?workflowId=&executionId=&limit=`                               | `{ items, total }`          |
| GET    | `/workflows/:id`              | Get workflow by ID                    | —                                                                  | `Workflow`                  |
| PATCH  | `/workflows/:id`              | Update workflow (with versioning)     | `{ name?, status?, graph?, triggerConfig?, conditions?, actions? }` | `Workflow`                |
| DELETE | `/workflows/:id`              | Delete workflow                       | —                                                                  | 204 No Content              |

#### Workflow Execution

| Method | Path                                         | Description                    | Request Body                              | Response                                                    |
| ------ | -------------------------------------------- | ------------------------------ | ----------------------------------------- | ----------------------------------------------------------- |
| POST   | `/workflows/:id/activate`                    | Activate workflow              | —                                         | `Workflow`                                                  |
| POST   | `/workflows/:id/deactivate`                  | Deactivate workflow (pause)    | —                                         | `Workflow`                                                  |
| POST   | `/workflows/:id/run`                         | Dry-run (graph preview)        | `{ ...testPayload }`                      | `WorkflowRun` (201)                                         |
| POST   | `/workflows/:id/test`                        | Test run (mock payload)        | `{ mockPayload }`                         | `WorkflowRun` + `trace` (201)                               |
| POST   | `/workflows/:id/trigger-config`              | Save trigger config            | `{ type, filters?, ... }`                 | `{ saved: true, triggerConfig }`                            |
| POST   | `/workflows/:id/actions`                     | Save action list               | `[ { type, name, config }, ... ]`         | `{ saved: true, actions }`                                  |
| POST   | `/workflows/:id/conditions`                  | Save condition list            | `[ { field, operator, value }, ... ]`     | `{ saved: true, conditions }`                               |

#### Workflow Runs & Logs

| Method | Path                                    | Description            | Response                    |
| ------ | --------------------------------------- | ---------------------- | --------------------------- |
| GET    | `/workflows/:id/runs`                   | List runs (max 50)     | `WorkflowRun[]`             |
| GET    | `/workflows/:id/runs/:runId/logs`       | Run log entries        | `WorkflowRunLog[]`          |
| GET    | `/workflows/:id/stats`                  | Per-workflow stats     | `{ totalRuns, successRate, avgExecutionMs, lastRunAt }` |

#### Workflow Executions

| Method | Path                                                 | Description                              | Response                                        |
| ------ | ---------------------------------------------------- | ---------------------------------------- | ----------------------------------------------- |
| GET    | `/workflows/:id/executions`                          | Paginated execution history              | `{ data: Execution[], page, pageSize }`          |
| GET    | `/workflows/:id/executions/:execId`                  | Execution detail + step logs             | `Execution & { steps: ExecutionStep[] }`         |
| POST   | `/workflows/:id/executions/:execId/retry`            | Retry failed execution                   | `{ retryExecutionId, originalExecutionId }` (202) |

#### Workflow Versioning

| Method | Path                                                | Description                        | Response                                      |
| ------ | --------------------------------------------------- | ---------------------------------- | --------------------------------------------- |
| GET    | `/workflows/:id/versions`                           | List versions                      | `WorkflowVersion[]`                           |
| GET    | `/workflows/:id/versions/:versionNum`               | Get specific version               | `WorkflowVersion`                             |
| POST   | `/workflows/:id/versions/:versionId/restore`        | Restore workflow from version      | `{ success, workflowId, restoredVersionId }`   |
| POST   | `/workflows/:id/rollback`                           | Rollback to target version number  | `{ targetVersion: number }` → `Workflow`      |

#### Internal Workflow Endpoints

| Method | Path                                 | Description                                  | Request Body / Query     | Response              |
| ------ | ------------------------------------ | -------------------------------------------- | ------------------------ | --------------------- |
| POST   | `/workflows/internal/rules-seed/rules/seed` | Seed automation rules from business pack | `{ tenantId, packId, rules[] }` | `{ ok, seeded, skipped, total }` |
| DELETE | `/workflows/internal/rules-seed/rules/seed` | Rollback pack-seeded rules           | `?packId=`               | `{ ok, deleted }`    |
| POST   | `/workflows/internal/events`         | Dispatch platform event to workflows         | `{ eventType\|triggerType, tenantId, payload }` | `{ workflowsEvaluated, triggered, filtered, errors }` |
| POST   | `/workflows/internal/trigger`        | Legacy trigger dispatch                      | `{ tenantId, eventType, payload }` | `{ runIds, workflowsTriggered, actionsExecuted, actionsFailed }` |

#### DLQ (Workflow)

| Method | Path                                      | Description                    | Response                       |
| ------ | ----------------------------------------- | ------------------------------ | ------------------------------ |
| GET    | `/workflows/internal/events/dlq`          | List DLQ entries               | `{ data: DlqEntry[], limit, offset }` |
| POST   | `/workflows/internal/events/dlq/:id/replay` | Replay DLQ entry              | `{ success, id, replayedAt }`  |
| POST   | `/workflows/internal/events/dlq/:id/retry`  | Retry DLQ entry                | `{ success, id, replayedAt }`  |
| DELETE | `/workflows/internal/events/dlq/:id`       | Delete DLQ entry               | `{ success, id }`              |

### MRP (`/api/mrp/`)

#### Inline Stat Endpoints (Widgets)

| Method | Path                                    | Description                      | Response                                           |
| ------ | --------------------------------------- | -------------------------------- | -------------------------------------------------- |
| GET    | `/api/mrp/stats/efficiency`             | Production efficiency %          | `{ rate, efficiency, label, value }`               |
| GET    | `/api/mrp/stats/wip`                    | Work in progress count           | `{ units, count, label, value }`                   |
| GET    | `/api/mrp/stats/on-time-delivery`       | On-time delivery rate            | `{ rate, label, value }`                           |
| GET    | `/api/mrp/stats/materials/shortages`    | Material shortages               | `{ items: [], count: 0 }` (stub)                   |
| GET    | `/api/mrp/stats/alerts/supply-chain`    | Supply chain alerts              | `{ alerts: [], count: 0 }` (stub)                  |
| GET    | `/api/mrp/stats/inventory-turns`        | Inventory turns                  | `{ turns, label, value }`                          |
| GET    | `/api/mrp/stats/capacity/utilization`   | Capacity utilization rate        | `{ utilizationRate, rate, label, value }`          |
| GET    | `/api/mrp/stats/production-schedule`    | Production schedule lines        | `{ lines: [{ name, inProgress, planned, overdue }] }` |
| GET    | `/api/mrp/stats/demand-forecast`        | Demand forecast points           | `{ points, months }`                                |

#### Work Centers

| Method | Path                               | Description                 | Request Body / Query                             | Response                     |
| ------ | ---------------------------------- | --------------------------- | ------------------------------------------------ | ---------------------------- |
| GET    | `/api/mrp/work-centers`            | List work centers (cursor)  | `?cursor=&limit=`                                | `{ items, nextCursor }`     |
| POST   | `/api/mrp/work-centers`            | Create work center          | `{ name, code, capacityPerHour, costPerHour?, currency?, calendarId?, isActive? }` | `WorkCenter` (201) |
| GET    | `/api/mrp/work-centers/:id`        | Get work center             | —                                                | `WorkCenter`                 |
| PATCH  | `/api/mrp/work-centers/:id`        | Update work center          | `Partial<WorkCenter>`                             | `WorkCenter`                 |
| DELETE | `/api/mrp/work-centers/:id`        | Delete work center          | —                                                | `{ deleted: true, id }`      |

#### Work Orders

| Method | Path                                        | Description                         | Request Body / Query                                         | Response                     |
| ------ | ------------------------------------------- | ----------------------------------- | ------------------------------------------------------------ | ---------------------------- |
| GET    | `/api/mrp/work-orders`                      | List work orders (cursor, filter by status) | `?status=&cursor=&limit=`                               | `{ items, nextCursor }`     |
| POST   | `/api/mrp/work-orders`                      | Create work order (generates operations from routing) | `{ productSkuId, bomId, routingId?, plannedQuantity, scheduledStart, scheduledEnd, workCenter?, availableHours?, scheduledHours? }` | `WorkOrder` (201) |
| GET    | `/api/mrp/work-orders/:id`                  | Get work order                    | —                                                           | `WorkOrder`                  |
| POST   | `/api/mrp/work-orders/:id/release`          | Release work order (reserve BOM components) | —                                                         | `WorkOrder`                  |
| POST   | `/api/mrp/work-orders/:id/start`            | Start production                  | —                                                           | `WorkOrder`                  |
| POST   | `/api/mrp/work-orders/:id/complete`         | Complete work order               | `{ actualQuantity }`                                        | `WorkOrder`                  |
| POST   | `/api/mrp/work-orders/:id/transitions`      | State machine transition          | `{ to, actualQuantity? }`                                   | `WorkOrder`                  |
| POST   | `/api/mrp/work-orders/:id/cancel`           | Cancel work order                 | —                                                           | `WorkOrder`                  |
| GET    | `/api/mrp/work-orders/:id/operations`       | List operations for work order    | —                                                           | `WorkOrderOperation[]`       |
| GET    | `/api/mrp/work-orders/:id/time-logs`        | List time logs for work order     | —                                                           | `TimeLog[]`                  |
| POST   | `/api/mrp/work-orders/:id/time-logs`        | Log time for work order           | `{ operationId?, operatorId?, startedAt, endedAt?, notes? }` | `TimeLog` (201)             |

#### Quality Inspections

| Method | Path                                               | Description                  | Request Body / Query                                           | Response                     |
| ------ | -------------------------------------------------- | ---------------------------- | -------------------------------------------------------------- | ---------------------------- |
| GET    | `/api/mrp/quality-inspections`                     | List inspections (cursor)    | `?workOrderId=&cursor=&limit=`                                | `{ items, nextCursor }`     |
| POST   | `/api/mrp/quality-inspections`                     | Create inspection            | `{ workOrderId?, goodsReceiptId?, inspectorId, productSkuId, sampleSize, passQuantity?, failQuantity?, outcome, notes? }` | `Inspection` (201) |
| GET    | `/api/mrp/quality-inspections/:id`                 | Get inspection + defects      | —                                                             | `Inspection & { defects: Defect[] }` |
| PATCH  | `/api/mrp/quality-inspections/:id`                 | Update inspection             | `{ outcome?, inspectorId?, sampleSize?, passQuantity?, failQuantity?, notes?, inspectedAt? }` | `Inspection` |
| DELETE | `/api/mrp/quality-inspections/:id`                 | Delete inspection             | —                                                             | 204 No Content               |
| GET    | `/api/mrp/quality-inspections/:id/defects`         | List defects for inspection   | —                                                             | `Defect[]`                   |
| POST   | `/api/mrp/quality-inspections/:id/defects`         | Add defect to inspection      | `{ description, severity }`                                   | `Defect` (201)               |

#### Defects

| Method | Path                      | Description                    | Request Body / Query                | Response       |
| ------ | ------------------------- | ------------------------------ | ----------------------------------- | -------------- |
| GET    | `/api/mrp/defects`        | List defects (filterable)      | `?productSkuId=&status=`            | `Defect[]`     |
| GET    | `/api/mrp/defects/rate`   | Defect rate for a product      | `?productSkuId=&windowDays=`        | `{ productSkuId, defectRate, totalInspected, totalFailed, windowDays }` |
| PATCH  | `/api/mrp/defects/:id`    | Update defect status/actions   | `{ status?, correctiveAction?, resolvedAt? }` | `Defect`      |

#### MRP Runs

| Method | Path                                                        | Description                        | Request Body / Query                               | Response                                         |
| ------ | ----------------------------------------------------------- | ---------------------------------- | -------------------------------------------------- | ------------------------------------------------ |
| GET    | `/api/mrp/mrp-runs`                                         | List MRP runs (most recent first)  | —                                                  | `MrpRun[]`                                       |
| POST   | `/api/mrp/mrp-runs`                                         | Trigger MRP calculation            | `{ grossRequirements?: [{ skuId, quantity }] }`    | `{ runId, status, componentCount, plannedOrderCount, capacityConflicts, forecastInputCount }` (201) |
| GET    | `/api/mrp/mrp-runs/demand-forecast-inputs`                  | List demand forecast inputs        | —                                                  | `DemandForecastInput[]`                           |
| GET    | `/api/mrp/mrp-runs/:id`                                     | Poll MRP run status                | —                                                  | `MrpRun`                                          |
| GET    | `/api/mrp/mrp-runs/:id/planned-orders`                      | Paginated planned orders for run   | `?page=`                                           | `{ data: PlannedOrder[], page, limit }`           |
| POST   | `/api/mrp/mrp-runs/:id/planned-orders/:orderId/convert`     | Convert planned order to purchase request | —                                            | `{ plannedOrder, purchaseRequestId }` (201)      |
| GET    | `/api/mrp/mrp-runs/:id/cost-summary`                        | Cost breakdown by category         | —                                                  | `{ runId, grandTotal, breakdown, hasStaleCosts }` |
| POST   | `/api/mrp/mrp-runs/internal/mrp/refresh-demand`             | Refresh demand (triggered by job)  | `{ tenantId? }`                                    | `{ refreshed, runId }`                            |

#### BOMs

| Method | Path                                | Description                      | Request Body / Query        | Response                     |
| ------ | ----------------------------------- | -------------------------------- | --------------------------- | ---------------------------- |
| GET    | `/api/mrp/boms`                     | List BOMs                        | —                           | `Bom[]`                      |
| POST   | `/api/mrp/boms`                     | Create BOM                       | `{ parentSkuId, version, description? }` | `Bom` (201)         |
| GET    | `/api/mrp/boms/:id`                 | Get BOM + items                  | —                           | `Bom & { items: BomItem[] }` |
| PATCH  | `/api/mrp/boms/:id`                 | Update BOM                       | `{ version?, description?, status? }` | `Bom`              |
| POST   | `/api/mrp/boms/:id/activate`        | Activate BOM (validates SKUs)    | —                           | `Bom`                        |
| POST   | `/api/mrp/boms/:id/items`           | Add BOM item                     | `{ componentSkuId, quantity, unit?, sequence?, childBomId? }` | `BomItem` (201) |
| POST   | `/api/mrp/boms/:id/explode`         | Explode BOM (recursive)          | `{ quantity }`               | `ExplodedItem[]`             |
| GET    | `/api/mrp/boms/:id/versions`        | List BOM versions                | —                           | `BomVersion[]`               |
| POST   | `/api/mrp/boms/:id/versions`        | Create BOM version snapshot      | `{ isActive?, changeNotes? }` | `BomVersion` (201)          |

#### Routings

| Method | Path                                            | Description                  | Request Body / Query                             | Response                     |
| ------ | ----------------------------------------------- | ---------------------------- | ------------------------------------------------ | ---------------------------- |
| GET    | `/api/mrp/routings`                              | List routings (cursor)       | `?cursor=&limit=`                                | `{ items, nextCursor }`     |
| POST   | `/api/mrp/routings`                              | Create routing               | `{ name, productSkuId, isActive? }`              | `Routing` (201)              |
| GET    | `/api/mrp/routings/:id`                          | Get routing + operations     | —                                                | `Routing & { operations: RoutingOperation[] }` |
| PATCH  | `/api/mrp/routings/:id`                          | Update routing               | `Partial<Routing>`                                | `Routing`                    |
| DELETE | `/api/mrp/routings/:id`                          | Delete routing               | —                                                | `{ deleted: true, id }`     |
| POST   | `/api/mrp/routings/:id/operations`               | Add operation to routing     | `{ sequence, operationName, workCenterId, setupTimeMinutes?, cycleTimeMinutes? }` | `RoutingOperation` (201) |
| PATCH  | `/api/mrp/routings/:id/operations/:opId`         | Update routing operation     | `Partial<RoutingOperation>`                       | `RoutingOperation`           |
| DELETE | `/api/mrp/routings/:id/operations/:opId`         | Delete routing operation     | —                                                | `{ deleted: true, id }`     |

#### Capacity Calendars

| Method | Path                                                    | Description                      | Request Body / Query | Response                     |
| ------ | ------------------------------------------------------- | -------------------------------- | -------------------- | ---------------------------- |
| GET    | `/api/mrp/capacity-calendars`                           | List calendars                   | —                    | `CapacityCalendar[]`         |
| POST   | `/api/mrp/capacity-calendars`                           | Create calendar                  | `{ name, standardStartTime, standardEndTime, workDays[], isDefault? }` | `CapacityCalendar` (201) |
| PUT    | `/api/mrp/capacity-calendars/:id`                       | Update calendar + recalculate conflicts | Full `CapacityCalendar` body | `{ calendar, capacityConflicts }` |
| POST   | `/api/mrp/capacity-calendars/:id/exceptions`            | Add calendar exception           | `{ exceptionDate, exceptionType, notes? }` | `CapacityException` (201) |
| DELETE | `/api/mrp/capacity-calendars/:id/exceptions/:exceptionId` | Remove exception               | —                    | `{ deleted: true, id }`     |

#### Capacity Utilization

| Method | Path                             | Description                        | Response                                                                     |
| ------ | -------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------- |
| GET    | `/api/mrp/capacity/utilization`  | Per-work-center utilization rates  | `{ utilizationRate, scheduledHours, availableHours, byWorkCenter[] }`        |
| GET    | `/api/mrp/capacity/shortages`    | Material shortages from open planned orders | `{ skuId, skuName, requiredQuantity, availableQuantity, shortageQuantity, dueDate }[]` |

#### DLQ (MRP)

| Method | Path                                     | Description        | Response                       |
| ------ | ---------------------------------------- | ------------------ | ------------------------------ |
| GET    | `/api/mrp/dlq`                           | List DLQ entries   | `{ data: DlqEntry[], limit, offset }` |
| POST   | `/api/mrp/dlq/:id/replay`                | Replay DLQ entry   | `{ success, id, replayedAt }`  |
| DELETE | `/api/mrp/dlq/:id`                       | Delete DLQ entry   | `{ success, id }`              |

---

## Database Schema

The operations-svc itself has no dedicated tables. All data is stored in the downstream service databases:

### Project Service Tables

#### `projects`

| Column            | Type                          | Constraints                              |
| ----------------- | ----------------------------- | ---------------------------------------- |
| id                | `uuid`                        | PK, default `gen_random_uuid()`          |
| tenant_id         | `uuid`                        | NOT NULL                                 |
| manager_id        | `uuid`                        | NOT NULL                                 |
| opportunity_id    | `uuid`                        |                                          |
| order_id          | `uuid`                        |                                          |
| quotation_id      | `uuid`                        |                                          |
| name              | `text`                        | NOT NULL                                 |
| description       | `text`                        |                                          |
| status            | `project_status` (enum)       | NOT NULL, DEFAULT `'planning'`           |
| priority          | `project_priority` (enum)     | NOT NULL, DEFAULT `'medium'`             |
| start_date        | `timestamptz`                 |                                          |
| target_end_date   | `timestamptz`                 |                                          |
| actual_end_date   | `timestamptz`                 |                                          |
| customer_name     | `text`                        |                                          |
| notes             | `text`                        |                                          |
| branch_id         | `uuid`                        |                                          |
| created_at        | `timestamptz`                 | NOT NULL, DEFAULT NOW()                  |
| updated_at        | `timestamptz`                 | NOT NULL, DEFAULT NOW()                  |

**Enums:** `project_status`: `planning | active | on_hold | completed | cancelled`
**Enums:** `project_priority`: `low | medium | high | critical`

#### `project_milestones`

| Column       | Type          | Constraints                                       |
| ------------ | ------------- | ------------------------------------------------- |
| id           | `uuid`        | PK, default `gen_random_uuid()`                   |
| project_id   | `uuid`        | NOT NULL, FK → `projects.id`                      |
| tenant_id    | `uuid`        | NOT NULL                                          |
| name         | `text`        | NOT NULL                                          |
| description  | `text`        |                                                   |
| due_date     | `timestamptz` |                                                   |
| completed_at | `timestamptz` |                                                   |
| sort_order   | `integer`     | NOT NULL, DEFAULT 0                               |
| created_at   | `timestamptz` | NOT NULL, DEFAULT NOW()                           |

#### `project_tasks`

| Column            | Type                            | Constraints                              |
| ----------------- | ------------------------------- | ---------------------------------------- |
| id                | `uuid`                          | PK, default `gen_random_uuid()`          |
| project_id        | `uuid`                          | NOT NULL, FK → `projects.id`            |
| milestone_id      | `uuid`                          | FK → `project_milestones.id`            |
| tenant_id         | `uuid`                          | NOT NULL                                |
| assignee_id       | `uuid`                          |                                          |
| created_by_id     | `uuid`                          | NOT NULL                                |
| title             | `text`                          | NOT NULL                                |
| description       | `text`                          |                                          |
| status            | `project_task_status` (enum)    | NOT NULL, DEFAULT `'todo'`              |
| priority          | `project_priority` (enum)       | NOT NULL, DEFAULT `'medium'`            |
| start_date        | `timestamptz`                   |                                          |
| due_date          | `timestamptz`                   |                                          |
| completed_at      | `timestamptz`                   |                                          |
| estimated_hours   | `integer`                       |                                          |
| logged_hours      | `integer`                       | NOT NULL, DEFAULT 0                     |
| actual_hours      | `integer`                       |                                          |
| depends_on_task_id| `uuid`                          |                                          |
| created_at        | `timestamptz`                   | NOT NULL, DEFAULT NOW()                 |
| updated_at        | `timestamptz`                   | NOT NULL, DEFAULT NOW()                 |

**Enums:** `project_task_status`: `todo | in_progress | review | done | blocked`

#### `project_team_members`

| Column     | Type          | Constraints                              |
| ---------- | ------------- | ---------------------------------------- |
| id         | `uuid`        | PK, default `gen_random_uuid()`          |
| project_id | `uuid`        | NOT NULL, FK → `projects.id`            |
| user_id    | `uuid`        | NOT NULL                                |
| role       | `text`        |                                          |
| joined_at  | `timestamptz` | NOT NULL, DEFAULT NOW()                 |

#### `project_time_logs`

| Column      | Type          | Constraints                                    |
| ----------- | ------------- | ---------------------------------------------- |
| id          | `uuid`        | PK, default `gen_random_uuid()`                |
| task_id     | `uuid`        | NOT NULL, FK → `project_tasks.id` ON DELETE CASCADE |
| project_id  | `uuid`        | NOT NULL, FK → `projects.id`                  |
| tenant_id   | `uuid`        | NOT NULL                                        |
| user_id     | `uuid`        | NOT NULL                                        |
| hours       | `integer`     | NOT NULL                                        |
| description | `text`        |                                                |
| logged_at   | `timestamptz` | NOT NULL, DEFAULT NOW()                        |
| created_at  | `timestamptz` | NOT NULL, DEFAULT NOW()                        |

#### `project_templates`

| Column        | Type          | Constraints                              |
| ------------- | ------------- | ---------------------------------------- |
| id            | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id     | `uuid`        | NOT NULL                                |
| name          | `text`        | NOT NULL                                |
| description   | `text`        |                                          |
| template_data | `text`        | NOT NULL (JSON-stringified)             |
| created_by_id | `uuid`        | NOT NULL                                |
| created_at    | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| updated_at    | `timestamptz` | NOT NULL, DEFAULT NOW()                 |

#### `project_budgets`

| Column          | Type                               | Constraints                              |
| --------------- | ---------------------------------- | ---------------------------------------- |
| id              | `uuid`                             | PK, default `gen_random_uuid()`          |
| project_id      | `uuid`                             | NOT NULL, FK → `projects.id`            |
| tenant_id       | `uuid`                             | NOT NULL                                |
| total_budget    | `numeric(20,2)`                    | NOT NULL, DEFAULT '0'                    |
| currency        | `text`                             | NOT NULL, DEFAULT 'USD'                  |
| labor_budget    | `numeric(20,2)`                    | NOT NULL, DEFAULT '0'                    |
| material_budget | `numeric(20,2)`                    | NOT NULL, DEFAULT '0'                    |
| expense_budget  | `numeric(20,2)`                    | NOT NULL, DEFAULT '0'                    |
| notes           | `text`                             |                                          |
| created_at      | `timestamptz`                      | NOT NULL, DEFAULT NOW()                 |
| updated_at      | `timestamptz`                      | NOT NULL, DEFAULT NOW()                 |

#### `project_cost_entries`

| Column         | Type                                | Constraints                              |
| -------------- | ----------------------------------- | ---------------------------------------- |
| id             | `uuid`                              | PK, default `gen_random_uuid()`          |
| project_id     | `uuid`                              | NOT NULL, FK → `projects.id`            |
| tenant_id      | `uuid`                              | NOT NULL                                |
| entry_type     | `project_cost_entry_type` (enum)    | NOT NULL, DEFAULT 'other'               |
| description    | `text`                              | NOT NULL                                |
| amount         | `numeric(20,2)`                     | NOT NULL                                |
| currency       | `text`                              | NOT NULL, DEFAULT 'USD'                  |
| reference_type | `text`                              |                                          |
| reference_id   | `text`                              |                                          |
| employee_id    | `uuid`                              |                                          |
| incurred_at    | `timestamptz`                       | NOT NULL, DEFAULT NOW()                 |
| created_at     | `timestamptz`                       | NOT NULL, DEFAULT NOW()                 |

**Enums:** `project_cost_entry_type`: `labor | material | expense | other`

#### `project_budgets_ext`

| Column       | Type              | Constraints                              |
| ------------ | ----------------- | ---------------------------------------- |
| id           | `uuid`            | PK, default `gen_random_uuid()`          |
| tenant_id    | `text`            | NOT NULL                                |
| project_id   | `uuid`            | NOT NULL, UNIQUE, FK → `projects.id`    |
| total_budget | `numeric(20,2)`   | NOT NULL, DEFAULT '0'                    |
| currency     | `text`            | NOT NULL, DEFAULT 'USD'                  |
| spent_amount | `numeric(20,2)`   | NOT NULL, DEFAULT '0'                    |
| updated_at   | `timestamptz`     | NOT NULL, DEFAULT NOW()                 |

#### `project_resources`

| Column             | Type          | Constraints                              |
| ------------------ | ------------- | ---------------------------------------- |
| id                 | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id          | `text`        | NOT NULL                                |
| project_id         | `uuid`        | NOT NULL, FK → `projects.id`            |
| user_id            | `text`        | NOT NULL                                |
| role               | `text`        |                                          |
| allocation_percent | `integer`     | NOT NULL, DEFAULT 100                   |
| start_date         | `date`        |                                          |
| end_date           | `date`        |                                          |
| created_at         | `timestamptz` | NOT NULL, DEFAULT NOW()                 |

#### `project_time_entries`

| Column      | Type              | Constraints                              |
| ----------- | ----------------- | ---------------------------------------- |
| id          | `uuid`            | PK, default `gen_random_uuid()`          |
| tenant_id   | `text`            | NOT NULL                                |
| project_id  | `uuid`            | NOT NULL, FK → `projects.id`            |
| task_id     | `uuid`            |                                          |
| user_id     | `text`            | NOT NULL                                |
| hours       | `numeric(10,2)`   | NOT NULL                                |
| description | `text`            |                                          |
| logged_date | `date`            | NOT NULL                                |
| created_at  | `timestamptz`     | NOT NULL, DEFAULT NOW()                 |

### Ticket Service Tables

#### `tickets`

| Column               | Type                          | Constraints                              |
| -------------------- | ----------------------------- | ---------------------------------------- |
| id                   | `uuid`                        | PK, default `gen_random_uuid()`          |
| tenant_id            | `uuid`                        | NOT NULL                                |
| reported_by_id       | `uuid`                        | NOT NULL                                |
| assigned_to_id       | `uuid`                        |                                          |
| project_id           | `uuid`                        |                                          |
| ticket_number        | `text`                        | NOT NULL, UNIQUE                         |
| title                | `text`                        | NOT NULL                                |
| description          | `text`                        | NOT NULL                                |
| status               | `ticket_status` (enum)        | NOT NULL, DEFAULT 'open'                |
| priority             | `ticket_priority` (enum)      | NOT NULL, DEFAULT 'medium'              |
| type                 | `ticket_type` (enum)          | NOT NULL, DEFAULT 'incident'            |
| category             | `text`                        |                                          |
| resolution           | `text`                        |                                          |
| source               | `text`                        | NOT NULL, DEFAULT 'agent'               |
| portal_token         | `text`                        |                                          |
| customer_email       | `text`                        |                                          |
| sla_deadline         | `timestamptz`                 |                                          |
| sla_breached         | `boolean`                     | NOT NULL, DEFAULT false                 |
| escalated_at         | `timestamptz`                 |                                          |
| escalated_to_id      | `uuid`                        |                                          |
| resolved_at          | `timestamptz`                 |                                          |
| closed_at            | `timestamptz`                 |                                          |
| branch_id            | `uuid`                        |                                          |
| suggested_articles   | `jsonb`                       | NOT NULL, DEFAULT '[]'                  |
| resolved_by_article_id | `uuid`                      |                                          |
| created_at           | `timestamptz`                 | NOT NULL, DEFAULT NOW()                 |
| updated_at           | `timestamptz`                 | NOT NULL, DEFAULT NOW()                 |

**Enums:**
- `ticket_status`: `open | in_progress | pending_customer | pending_vendor | resolved | closed`
- `ticket_priority`: `low | medium | high | critical`
- `ticket_type`: `incident | problem | request | question | task`

#### `ticket_comments`

| Column      | Type          | Constraints                              |
| ----------- | ------------- | ---------------------------------------- |
| id          | `uuid`        | PK, default `gen_random_uuid()`          |
| ticket_id   | `uuid`        | NOT NULL, FK → `tickets.id`             |
| tenant_id   | `uuid`        | NOT NULL                                |
| author_id   | `uuid`        | NOT NULL                                |
| content     | `text`        | NOT NULL                                |
| is_internal | `boolean`     | NOT NULL, DEFAULT false                 |
| created_at  | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| updated_at  | `timestamptz` | NOT NULL, DEFAULT NOW()                 |

#### `ticket_attachments`

| Column        | Type          | Constraints                              |
| ------------- | ------------- | ---------------------------------------- |
| id            | `uuid`        | PK, default `gen_random_uuid()`          |
| ticket_id     | `uuid`        | NOT NULL, FK → `tickets.id`             |
| uploaded_by_id| `uuid`        | NOT NULL                                |
| file_name     | `text`        | NOT NULL                                |
| file_size     | `integer`     |                                          |
| mime_type     | `text`        |                                          |
| storage_key   | `text`        | NOT NULL                                |
| created_at    | `timestamptz` | NOT NULL, DEFAULT NOW()                 |

#### `ticket_sla_policies`

| Column                   | Type          | Constraints                              |
| ------------------------ | ------------- | ---------------------------------------- |
| id                       | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id                | `uuid`        | NOT NULL                                |
| name                     | `text`        | NOT NULL                                |
| is_active                | `boolean`     | NOT NULL, DEFAULT true                  |
| low_response_hours       | `integer`     | NOT NULL, DEFAULT 72                    |
| medium_response_hours    | `integer`     | NOT NULL, DEFAULT 24                    |
| high_response_hours      | `integer`     | NOT NULL, DEFAULT 8                     |
| critical_response_hours  | `integer`     | NOT NULL, DEFAULT 2                     |
| low_resolution_hours     | `integer`     | NOT NULL, DEFAULT 168                   |
| medium_resolution_hours  | `integer`     | NOT NULL, DEFAULT 72                    |
| high_resolution_hours    | `integer`     | NOT NULL, DEFAULT 24                    |
| critical_resolution_hours| `integer`     | NOT NULL, DEFAULT 4                     |
| created_at               | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| updated_at               | `timestamptz` | NOT NULL, DEFAULT NOW()                 |

#### `ticket_escalation_rules`

| Column     | Type          | Constraints                              |
| ---------- | ------------- | ---------------------------------------- |
| id         | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id  | `uuid`        | NOT NULL                                |
| name       | `text`        | NOT NULL                                |
| is_active  | `boolean`     | NOT NULL, DEFAULT true                  |
| conditions | `jsonb`       | NOT NULL, DEFAULT '[]'                  |
| actions    | `jsonb`       | NOT NULL, DEFAULT '[]'                  |
| created_at | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| updated_at | `timestamptz` | NOT NULL, DEFAULT NOW()                 |

#### `ticket_email_threads`

| Column          | Type          | Constraints                              |
| --------------- | ------------- | ---------------------------------------- |
| id              | `uuid`        | PK, default `gen_random_uuid()`          |
| ticket_id       | `uuid`        | NOT NULL, FK → `tickets.id`             |
| tenant_id       | `uuid`        | NOT NULL                                |
| from_address    | `text`        | NOT NULL                                |
| to_addresses    | `text`        | NOT NULL                                |
| cc_addresses    | `text`        |                                          |
| subject         | `text`        | NOT NULL                                |
| body_html       | `text`        |                                          |
| body_text       | `text`        | NOT NULL                                |
| direction       | `text`        | NOT NULL, DEFAULT 'inbound'             |
| source_email_id | `text`        |                                          |
| attachments     | `jsonb`       | NOT NULL, DEFAULT '[]'                  |
| sent_at         | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| created_at      | `timestamptz` | NOT NULL, DEFAULT NOW()                 |

#### `ticket_templates`

| Column      | Type                          | Constraints                              |
| ----------- | ----------------------------- | ---------------------------------------- |
| id          | `uuid`                        | PK, default `gen_random_uuid()`          |
| tenant_id   | `uuid`                        | NOT NULL                                |
| name        | `text`                        | NOT NULL                                |
| title       | `text`                        | NOT NULL                                |
| description | `text`                        | NOT NULL                                |
| priority    | `ticket_priority` (enum)      | NOT NULL, DEFAULT 'medium'              |
| type        | `ticket_type` (enum)          | NOT NULL, DEFAULT 'incident'            |
| category    | `text`                        |                                          |
| is_active   | `boolean`                     | NOT NULL, DEFAULT true                  |
| created_at  | `timestamptz`                 | NOT NULL, DEFAULT NOW()                 |
| updated_at  | `timestamptz`                 | NOT NULL, DEFAULT NOW()                 |

#### `ticket_portal_configs`

| Column        | Type          | Constraints                              |
| ------------- | ------------- | ---------------------------------------- |
| id            | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id     | `uuid`        | NOT NULL, UNIQUE                         |
| title         | `text`        | NOT NULL, DEFAULT 'Support Portal'       |
| subtitle      | `text`        | NOT NULL, DEFAULT 'How can we help...'   |
| logo_url      | `text`        |                                          |
| primary_color | `text`        | NOT NULL, DEFAULT '#3b82f6'             |
| accent_color  | `text`        | NOT NULL, DEFAULT '#1e40af'             |
| custom_fields | `jsonb`       | NOT NULL, DEFAULT '[]'                  |
| created_at    | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| updated_at    | `timestamptz` | NOT NULL, DEFAULT NOW()                 |

#### `ticket_canned_responses`

| Column     | Type          | Constraints                              |
| ---------- | ------------- | ---------------------------------------- |
| id         | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id  | `uuid`        | NOT NULL                                |
| name       | `text`        | NOT NULL                                |
| shortcut   | `text`        | NOT NULL                                |
| content    | `text`        | NOT NULL                                |
| category   | `text`        |                                          |
| is_active  | `boolean`     | NOT NULL, DEFAULT true                  |
| created_at | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| updated_at | `timestamptz` | NOT NULL, DEFAULT NOW()                 |

### Workflow Service Tables

#### `workflow_definitions`

| Column               | Type          | Constraints                              |
| -------------------- | ------------- | ---------------------------------------- |
| id                   | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id            | `uuid`        | NOT NULL                                |
| name                 | `text`        | NOT NULL                                |
| status               | `text`        | NOT NULL, DEFAULT 'draft'               |
| graph                | `jsonb`       | NOT NULL                                |
| created_by_user_id   | `uuid`        |                                          |
| created_at           | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| updated_at           | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| active_version_number| `integer`     |                                          |
| trigger_config       | `jsonb`       |                                          |
| conditions           | `jsonb`       |                                          |
| actions              | `jsonb`       |                                          |

#### `workflow_runs`

| Column       | Type          | Constraints                              |
| ------------ | ------------- | ---------------------------------------- |
| id           | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id    | `uuid`        | NOT NULL                                |
| workflow_id  | `uuid`        | NOT NULL                                |
| status       | `text`        | NOT NULL                                |
| input_json   | `jsonb`       |                                          |
| output_json  | `jsonb`       |                                          |
| error_message| `text`        |                                          |
| is_test      | `boolean`     | NOT NULL, DEFAULT false                 |
| started_at   | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| finished_at  | `timestamptz` |                                          |

#### `workflow_run_logs`

| Column            | Type          | Constraints                              |
| ----------------- | ------------- | ---------------------------------------- |
| id                | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id         | `uuid`        | NOT NULL                                |
| run_id            | `uuid`        | NOT NULL, FK → `workflow_runs.id`       |
| trigger_event_type| `text`        |                                          |
| trigger_payload   | `jsonb`       |                                          |
| action_node_type  | `text`        |                                          |
| action_outcome    | `text`        |                                          |
| error_message     | `text`        |                                          |
| executed_at       | `timestamptz` | NOT NULL, DEFAULT NOW()                 |

#### `workflow_versions`

| Column              | Type          | Constraints                              |
| ------------------- | ------------- | ---------------------------------------- |
| id                  | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id           | `uuid`        | NOT NULL                                |
| workflow_id         | `uuid`        | NOT NULL                                |
| version_number      | `integer`     | NOT NULL                                |
| definition_snapshot | `jsonb`       | NOT NULL                                |
| graph               | `jsonb`       |                                          |
| saved_by_id         | `uuid`        |                                          |
| is_active           | `boolean`     | NOT NULL, DEFAULT false                 |
| saved_at            | `timestamptz` | NOT NULL, DEFAULT NOW()                 |

#### `workflow_executions`

| Column          | Type          | Constraints                              |
| --------------- | ------------- | ---------------------------------------- |
| id              | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id       | `uuid`        | NOT NULL                                |
| workflow_id     | `uuid`        | NOT NULL                                |
| version_number  | `integer`     | NOT NULL                                |
| status          | `text`        | NOT NULL                                |
| triggered_at    | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| completed_at    | `timestamptz` |                                          |
| duration_ms     | `integer`     |                                          |
| trigger_payload | `jsonb`       |                                          |

#### `workflow_execution_steps`

| Column          | Type          | Constraints                                    |
| --------------- | ------------- | ---------------------------------------------- |
| id              | `uuid`        | PK, default `gen_random_uuid()`                |
| tenant_id       | `uuid`        | NOT NULL                                      |
| execution_id    | `uuid`        | NOT NULL, FK → `workflow_executions.id`        |
| action_type     | `text`        | NOT NULL                                      |
| action_name     | `text`        | NOT NULL                                      |
| status          | `text`        | NOT NULL                                      |
| input_payload   | `jsonb`       |                                                |
| output_payload  | `jsonb`       |                                                |
| error_message   | `text`        |                                                |
| attempt_count   | `integer`     | NOT NULL, DEFAULT 1                           |
| executed_at     | `timestamptz` | NOT NULL, DEFAULT NOW()                       |

### MRP Service Tables

#### `mrp_boms`

| Column       | Type                        | Constraints                              |
| ------------ | --------------------------- | ---------------------------------------- |
| id           | `uuid`                      | PK, default `gen_random_uuid()`          |
| tenant_id    | `uuid`                      | NOT NULL                                |
| parent_sku_id| `uuid`                      | NOT NULL                                |
| version      | `text`                      | NOT NULL                                |
| status       | `mrp_bom_status` (enum)     | NOT NULL, DEFAULT 'draft'               |
| description  | `text`                      |                                          |
| created_at   | `timestamptz`               | NOT NULL, DEFAULT NOW()                 |
| updated_at   | `timestamptz`               | NOT NULL, DEFAULT NOW()                 |

**Enums:** `mrp_bom_status`: `draft | active | obsolete`

#### `mrp_bom_items`

| Column          | Type                | Constraints                              |
| --------------- | ------------------- | ---------------------------------------- |
| id              | `uuid`              | PK, default `gen_random_uuid()`          |
| tenant_id       | `uuid`              | NOT NULL                                |
| bom_id          | `uuid`              | NOT NULL, FK → `mrp_boms.id`            |
| component_sku_id| `uuid`              | NOT NULL                                |
| child_bom_id    | `uuid`              |                                          |
| quantity        | `numeric(15,4)`     | NOT NULL                                |
| unit            | `text`              | NOT NULL, DEFAULT 'each'                |
| sequence        | `integer`           | NOT NULL, DEFAULT 0                     |
| created_at      | `timestamptz`       | NOT NULL, DEFAULT NOW()                 |

#### `mrp_work_orders`

| Column            | Type                             | Constraints                              |
| ----------------- | -------------------------------- | ---------------------------------------- |
| id                | `uuid`                           | PK, default `gen_random_uuid()`          |
| tenant_id         | `uuid`                           | NOT NULL                                |
| product_sku_id    | `uuid`                           | NOT NULL                                |
| bom_id            | `uuid`                           | NOT NULL, FK → `mrp_boms.id`            |
| bom_version       | `text`                           | NOT NULL                                |
| planned_quantity  | `integer`                        | NOT NULL                                |
| actual_quantity   | `integer`                        | DEFAULT 0                              |
| scheduled_start   | `timestamptz`                    | NOT NULL                                |
| scheduled_end     | `timestamptz`                    | NOT NULL                                |
| actual_start      | `timestamptz`                    |                                          |
| actual_end        | `timestamptz`                    |                                          |
| work_center       | `text`                           |                                          |
| available_hours   | `numeric(8,2)`                  |                                          |
| scheduled_hours   | `numeric(8,2)`                  |                                          |
| status            | `mrp_work_order_status` (enum)  | NOT NULL, DEFAULT 'planned'             |
| released_at       | `timestamptz`                    |                                          |
| completed_at      | `timestamptz`                    |                                          |
| created_by_id     | `uuid`                           | NOT NULL                                |
| created_at        | `timestamptz`                    | NOT NULL, DEFAULT NOW()                 |
| updated_at        | `timestamptz`                    | NOT NULL, DEFAULT NOW()                 |

**Enums:** `mrp_work_order_status`: `planned | released | in_progress | completed | cancelled`

#### `mrp_quality_inspections`

| Column          | Type                               | Constraints                              |
| --------------- | ---------------------------------- | ---------------------------------------- |
| id              | `uuid`                             | PK, default `gen_random_uuid()`          |
| tenant_id       | `uuid`                             | NOT NULL                                |
| work_order_id   | `uuid`                             |                                          |
| goods_receipt_id| `uuid`                             |                                          |
| inspector_id    | `uuid`                             | NOT NULL                                |
| product_sku_id  | `uuid`                             | NOT NULL                                |
| sample_size     | `integer`                          | NOT NULL                                |
| pass_quantity   | `integer`                          | NOT NULL, DEFAULT 0                     |
| fail_quantity   | `integer`                          | NOT NULL, DEFAULT 0                     |
| outcome         | `mrp_inspection_outcome` (enum)    | NOT NULL                                |
| notes           | `text`                             |                                          |
| inspected_at    | `timestamptz`                      | NOT NULL, DEFAULT NOW()                 |
| created_at      | `timestamptz`                      | NOT NULL, DEFAULT NOW()                 |

**Enums:** `mrp_inspection_outcome`: `pass | fail | conditional_pass`

#### `mrp_defects`

| Column           | Type                            | Constraints                                    |
| ---------------- | ------------------------------- | ---------------------------------------------- |
| id               | `uuid`                          | PK, default `gen_random_uuid()`                |
| tenant_id        | `uuid`                          | NOT NULL                                      |
| inspection_id    | `uuid`                          | NOT NULL, FK → `mrp_quality_inspections.id`   |
| product_sku_id   | `uuid`                          | NOT NULL                                      |
| defect_type      | `text`                          | NOT NULL                                      |
| severity         | `mrp_defect_severity` (enum)   | NOT NULL, DEFAULT 'medium'                    |
| description      | `text`                          |                                                |
| corrective_action| `text`                          |                                                |
| status           | `mrp_defect_status` (enum)     | NOT NULL, DEFAULT 'open'                      |
| resolved_at      | `timestamptz`                   |                                                |
| created_at       | `timestamptz`                   | NOT NULL, DEFAULT NOW()                       |
| updated_at       | `timestamptz`                   | NOT NULL, DEFAULT NOW()                       |

**Enums:**
- `mrp_defect_status`: `open | under_review | resolved | closed`
- `mrp_defect_severity`: `low | medium | high | critical`

#### `mrp_capacity_calendars`

| Column             | Type          | Constraints                              |
| ------------------ | ------------- | ---------------------------------------- |
| id                 | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id          | `uuid`        | NOT NULL                                |
| name               | `text`        | NOT NULL                                |
| standard_start_time| `text`        | NOT NULL (HH:MM)                        |
| standard_end_time  | `text`        | NOT NULL (HH:MM)                        |
| work_days          | `text[]`      | NOT NULL                                |
| is_default         | `boolean`     | NOT NULL, DEFAULT false                 |
| created_at         | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| updated_at         | `timestamptz` | NOT NULL, DEFAULT NOW()                 |

#### `mrp_capacity_exceptions`

| Column         | Type          | Constraints                                      |
| -------------- | ------------- | ------------------------------------------------ |
| id             | `uuid`        | PK, default `gen_random_uuid()`                  |
| tenant_id      | `uuid`        | NOT NULL                                        |
| calendar_id    | `uuid`        | NOT NULL, FK → `mrp_capacity_calendars.id`       |
| exception_date | `date`        | NOT NULL                                        |
| exception_type | `text`        | NOT NULL                                        |
| notes          | `text`        |                                                  |

#### `mrp_calculation_runs`

| Column              | Type          | Constraints                              |
| ------------------- | ------------- | ---------------------------------------- |
| id                  | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id           | `uuid`        | NOT NULL                                |
| status              | `text`        | NOT NULL, DEFAULT 'running'             |
| triggered_by_id     | `uuid`        | NOT NULL                                |
| started_at          | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| completed_at        | `timestamptz` |                                          |
| capacity_conflicts  | `jsonb`       |                                          |

#### `mrp_planned_orders`

| Column              | Type                | Constraints                                    |
| ------------------- | ------------------- | ---------------------------------------------- |
| id                  | `uuid`              | PK, default `gen_random_uuid()`                |
| tenant_id           | `uuid`              | NOT NULL                                      |
| run_id              | `uuid`              | NOT NULL, FK → `mrp_calculation_runs.id`      |
| material_sku_id     | `uuid`              | NOT NULL                                      |
| quantity            | `numeric(10,4)`     | NOT NULL                                      |
| due_date            | `timestamptz`       | NOT NULL                                      |
| estimated_cost      | `numeric(15,2)`     |                                                |
| cost_staleness      | `boolean`           | NOT NULL, DEFAULT false                       |
| status              | `text`              | NOT NULL, DEFAULT 'open'                      |
| purchase_request_id | `uuid`              |                                                |
| created_at          | `timestamptz`       | NOT NULL, DEFAULT NOW()                       |

#### `mrp_work_centers`

| Column            | Type              | Constraints                              |
| ----------------- | ----------------- | ---------------------------------------- |
| id                | `uuid`            | PK, default `gen_random_uuid()`          |
| tenant_id         | `uuid`            | NOT NULL                                |
| name              | `text`            | NOT NULL                                |
| code              | `text`            | NOT NULL                                |
| capacity_per_hour | `numeric(8,2)`   | NOT NULL, DEFAULT '1'                    |
| cost_per_hour     | `numeric(10,2)`  |                                          |
| currency          | `text`            | NOT NULL, DEFAULT 'USD'                  |
| calendar_id       | `uuid`            |                                          |
| is_active         | `boolean`         | NOT NULL, DEFAULT true                  |
| created_at        | `timestamptz`     | NOT NULL, DEFAULT NOW()                 |
| updated_at        | `timestamptz`     | NOT NULL, DEFAULT NOW()                 |

#### `mrp_routings`

| Column       | Type          | Constraints                              |
| ------------ | ------------- | ---------------------------------------- |
| id           | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id    | `uuid`        | NOT NULL                                |
| name         | `text`        | NOT NULL                                |
| product_sku_id| `uuid`       | NOT NULL                                |
| is_active    | `boolean`     | NOT NULL, DEFAULT true                  |
| created_at   | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| updated_at   | `timestamptz` | NOT NULL, DEFAULT NOW()                 |

#### `mrp_routing_operations`

| Column             | Type          | Constraints                                      |
| ------------------ | ------------- | ------------------------------------------------ |
| id                 | `uuid`        | PK, default `gen_random_uuid()`                  |
| routing_id         | `uuid`        | NOT NULL, FK → `mrp_routings.id`                |
| tenant_id          | `uuid`        | NOT NULL                                        |
| sequence           | `integer`     | NOT NULL                                        |
| operation_name     | `text`        | NOT NULL                                        |
| work_center_id     | `uuid`        | NOT NULL, FK → `mrp_work_centers.id`            |
| setup_time_minutes | `integer`     | NOT NULL, DEFAULT 0                             |
| cycle_time_minutes | `integer`     | NOT NULL, DEFAULT 0                             |
| created_at         | `timestamptz` | NOT NULL, DEFAULT NOW()                         |
| updated_at         | `timestamptz` | NOT NULL, DEFAULT NOW()                         |

#### `mrp_work_order_operations`

| Column                | Type          | Constraints                                          |
| --------------------- | ------------- | ---------------------------------------------------- |
| id                    | `uuid`        | PK, default `gen_random_uuid()`                      |
| tenant_id             | `uuid`        | NOT NULL                                            |
| work_order_id         | `uuid`        | NOT NULL, FK → `mrp_work_orders.id`                 |
| routing_operation_id  | `uuid`        | FK → `mrp_routing_operations.id`                    |
| sequence              | `integer`     | NOT NULL                                            |
| operation_name        | `text`        | NOT NULL                                            |
| work_center_id        | `uuid`        | NOT NULL, FK → `mrp_work_centers.id`                |
| setup_time_minutes    | `integer`     | NOT NULL, DEFAULT 0                                 |
| cycle_time_minutes    | `integer`     | NOT NULL, DEFAULT 0                                 |
| scheduled_start       | `timestamptz` |                                                      |
| scheduled_end         | `timestamptz` |                                                      |
| actual_start          | `timestamptz` |                                                      |
| actual_end            | `timestamptz` |                                                      |
| status                | `text`        | NOT NULL, DEFAULT 'pending'                         |
| created_at            | `timestamptz` | NOT NULL, DEFAULT NOW()                             |
| updated_at            | `timestamptz` | NOT NULL, DEFAULT NOW()                             |

#### `mrp_work_center_capacity`

| Column          | Type              | Constraints                                        |
| --------------- | ----------------- | -------------------------------------------------- |
| id              | `uuid`            | PK, default `gen_random_uuid()`                    |
| tenant_id       | `uuid`            | NOT NULL                                          |
| work_center_id  | `uuid`            | NOT NULL, FK → `mrp_work_centers.id`              |
| work_date       | `date`            | NOT NULL                                          |
| available_hours | `numeric(8,2)`   | NOT NULL, DEFAULT '0'                             |
| created_at      | `timestamptz`     | NOT NULL, DEFAULT NOW()                           |
| updated_at      | `timestamptz`     | NOT NULL, DEFAULT NOW()                           |

**Unique constraint:** `(tenant_id, work_center_id, work_date)`

#### `mrp_inventory`

| Column            | Type                | Constraints                                        |
| ----------------- | ------------------- | -------------------------------------------------- |
| id                | `uuid`              | PK, default `gen_random_uuid()`                    |
| tenant_id         | `uuid`              | NOT NULL                                          |
| sku_id            | `uuid`              | NOT NULL                                          |
| warehouse_location| `text`              | NOT NULL                                          |
| quantity_on_hand  | `numeric(15,4)`    | NOT NULL, DEFAULT '0'                             |
| reorder_point     | `numeric(15,4)`    | NOT NULL, DEFAULT '0'                             |
| created_at        | `timestamptz`       | NOT NULL, DEFAULT NOW()                           |
| updated_at        | `timestamptz`       | NOT NULL, DEFAULT NOW()                           |

**Unique constraint:** `(tenant_id, sku_id, warehouse_location)`

#### `mrp_demand_forecast_inputs`

| Column                  | Type          | Constraints                                              |
| ----------------------- | ------------- | -------------------------------------------------------- |
| id                      | `uuid`        | PK, default `gen_random_uuid()`                          |
| tenant_id               | `uuid`        | NOT NULL                                                |
| procurement_forecast_id | `uuid`        | NOT NULL                                                |
| sku_id                  | `uuid`        | NOT NULL                                                |
| forecast_period         | `text`        | NOT NULL                                                |
| forecasted_quantity     | `integer`     | NOT NULL                                                |
| manual_override         | `integer`     |                                                          |
| effective_quantity      | `integer`     | NOT NULL                                                |
| received_at             | `timestamptz` | NOT NULL                                                |
| created_at              | `timestamptz` | NOT NULL, DEFAULT NOW()                                 |
| updated_at              | `timestamptz` | NOT NULL, DEFAULT NOW()                                 |

**Unique constraint:** `(tenant_id, sku_id, forecast_period)`

### Cross-Service Tables

#### `kafka_processed_events` (shared by workflow-service, mrp-service)

| Column       | Type          | Constraints                                    |
| ------------ | ------------- | ---------------------------------------------- |
| id           | `uuid`        | PK, default `gen_random_uuid()`                |
| event_id     | `text`        | NOT NULL, UNIQUE                               |
| source       | `text`        | NOT NULL                                      |
| topic        | `text`        | NOT NULL                                      |
| processed_at | `timestamptz` | NOT NULL, DEFAULT NOW()                       |

#### `kafka_dlq` (shared by workflow-service, mrp-service)

| Column       | Type          | Constraints                              |
| ------------ | ------------- | ---------------------------------------- |
| id           | `uuid`        | PK, default `gen_random_uuid()`          |
| tenant_id    | `uuid`        | NOT NULL                                |
| source       | `text`        | NOT NULL                                |
| topic        | `text`        | NOT NULL                                |
| key          | `text`        |                                          |
| value        | `jsonb`       |                                          |
| error_message| `text`        |                                          |
| failed_at    | `timestamptz` | NOT NULL, DEFAULT NOW()                 |
| retry_count  | `integer`     | NOT NULL, DEFAULT 0                     |
| replayed_at  | `timestamptz` |                                          |

---

## Configuration

| Environment Variable             | Required | Default                          | Description                              |
| -------------------------------- | -------- | -------------------------------- | ---------------------------------------- |
| `OPERATIONS_DATABASE_URL`        | Yes*     | —                                | PostgreSQL connection string              |
| `DATABASE_URL`                   | No       | —                                | Fallback if `OPERATIONS_DATABASE_URL` unset |
| `PORT`                           | No       | 3007                             | HTTP server port                         |
| `LOG_LEVEL`                      | No       | `info`                           | Pino log level                           |
| `KNOWLEDGE_SERVICE_URL`          | No       | `http://localhost:3022`          | Knowledge base service URL               |
| `NOTIFICATION_SERVICE_URL`       | No       | `http://localhost:3011`          | Notification service URL                 |
| `COPILOT_SERVICE_URL`            | No       | `http://localhost:3029`          | AI copilot service URL                   |
| `COMMERCE_SERVICE_URL`           | No       | `http://localhost:3021`          | Commerce service URL                     |
| `PROCUREMENT_SERVICE_URL`        | No       | `http://localhost:3017`          | Procurement service URL                  |
| `CATALOG_SERVICE_URL`            | No       | `http://localhost:3022`          | Catalog service URL                      |
| `FINANCE_SERVICE_URL`            | No       | `http://localhost:3015`          | Finance service URL                      |
| `OTEL_EXPORTER_OTLP_ENDPOINT`    | No       | —                                | OpenTelemetry OTLP endpoint              |

*\* At least one of `OPERATIONS_DATABASE_URL` or `DATABASE_URL` is required.*

---

## Authentication & Authorization

Auth is handled at the gateway level (not in this service). The service relies on reverse-proxy injected headers:

| HTTP Header       | Description                                    | Used By                              |
| ----------------- | ---------------------------------------------- | ------------------------------------ |
| `x-tenant-id`     | UUID of the current tenant (multi-tenant)      | All endpoints                        |
| `x-user-id`       | UUID of the authenticated user                 | Mutation endpoints, audit logging    |
| `x-branch-id`     | UUID of the branch filter (multi-branch)       | Projects list, tickets list         |

- Ticket DELETE requires `requirePermission("tickets", "delete")` middleware.
- All other authorization is delegated to the upstream services.
- Portal endpoints (`/api/tickets/portal/*`) use `portalToken` for customer access without auth headers.

---

## Middleware

| Middleware                          | Applied At          | Purpose                                      |
| ----------------------------------- | ------------------- | -------------------------------------------- |
| `initTracing('operations-svc')`     | Startup             | Initializes OpenTelemetry SDK                |
| `requestMetricsMiddleware(...)`     | Global              | Records HTTP request duration + count metrics |
| `requirePermission(...)`            | Ticket DELETE       | Permission guard                             |
| `errorResponse` helper              | All route handlers  | Standardised error response shape            |
| `checkOptimisticLock`               | Project/Ticket updates | Detects concurrent modification conflicts |

Standard middleware applied by `createServiceApp()`:
- JSON body parsing
- CORS
- Request logging (Pino)
- Health check endpoint (`GET /health`)

---

## Local Development

```bash
# Install dependencies (from monorepo root)
pnpm install

# Start in dev mode with live reload
pnpm --filter @Opseron/operations-svc dev

# Type check
pnpm --filter @Opseron/operations-svc typecheck

# Build (esbuild)
pnpm --filter @Opseron/operations-svc build

# Start production build
pnpm --filter @Opseron/operations-svc start
```

### Database Setup

1. Ensure a PostgreSQL instance is running.
2. Set `OPERATIONS_DATABASE_URL` environment variable.
3. Run the upstream service migrations (project-service, ticket-service, workflow-service, mrp-service) — each owns its own schema.
4. The operations-svc itself has no migrations; it reads `DATABASE_URL` via drizzle only for inline stat queries.

---

## Dependencies

### Production

| Package                                   | Purpose                                  |
| ----------------------------------------- | ---------------------------------------- |
| `express@^5`                              | HTTP framework                           |
| `pino@^9`                                 | Structured logging                       |
| `pg@^8`                                   | PostgreSQL client                        |
| `drizzle-orm@^0.45.1`                     | Type-safe SQL ORM                        |
| `zod@^3.25.76`                            | Schema validation                        |
| `drizzle-zod@^0.8.3`                      | Drizzle-to-Zod schema factory           |
| `@Opseron/shared` (workspace)             | Common utilities (tracing, errors, observability, optimistic locking) |
| `@Opseron/kafka-client` (workspace)       | Kafka producer/consumer                  |
| `@opentelemetry/api@^1.9.0`               | OpenTelemetry API                        |
| `@opentelemetry/sdk-node@^0.200.0`        | OpenTelemetry Node.js SDK                |
| `@opentelemetry/instrumentation-express`  | Express auto-instrumentation             |
| `@opentelemetry/instrumentation-http`     | HTTP auto-instrumentation                |
| `@opentelemetry/instrumentation-ioredis`  | Redis auto-instrumentation               |
| `@opentelemetry/instrumentation-kafkajs`  | Kafka auto-instrumentation               |
| `@opentelemetry/instrumentation-pg`       | PostgreSQL auto-instrumentation          |

### Dev

| Package                    | Purpose                  |
| -------------------------- | ------------------------ |
| `typescript@~5.9.2`       | TypeScript compiler      |
| `tsx@^4.21.0`             | ESM TypeScript runner    |
| `esbuild@^0.27.3`         | Bundler                  |
| `@types/express@^5`       | Express type definitions |
| `@types/pg@^8`            | pg type definitions      |

---

## Key Design Decisions

1. **Proxy-Pattern Architecture**: The operations-svc is a thin gateway that delegates all business logic to upstream services. This enables unified routing, observability, and middleware while keeping domain logic isolated.

2. **Inline Stat Endpoints**: Some widget endpoints (MRP stats, project milestones/upcoming) query the database directly from the operations-svc rather than proxying to downstream services. These are lightweight aggregate queries.

3. **Multi-Tenant via Header**: All endpoints require `x-tenant-id` header. Data isolation is enforced in every query via `WHERE tenant_id = $1`.

4. **Optimistic Locking**: Project and Ticket updates check `updatedAt` timestamps for concurrent modification detection, returning HTTP 409 on conflict.

5. **OpenTelemetry Tracing**: Full distributed tracing across HTTP, Express, PostgreSQL, Redis, and Kafka is configured at startup.
