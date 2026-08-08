# @Opseron/people-svc — People Service

The **People Service** is the Opseron microservice responsible for user profiles, team management, collaboration (comments, mentions, activity feeds, real-time presence), notifications (in-app, email, push), and HR operations (employees, payroll, recruitment, attendance, leave management, performance reviews, benefits, contracts, deduction rules).

---

## Tech Stack

| Category       | Technology                                                                 |
|----------------|---------------------------------------------------------------------------|
| Runtime        | Node.js (ESM, TypeScript)                                                 |
| Framework      | Express 5                                                                 |
| Database       | PostgreSQL via Drizzle ORM (node-postgres driver)                         |
| Cache          | Redis (ioredis) — presence tracking                                       |
| Message Queue  | Kafka (kafkajs) — platform events, notification events, HR events         |
| Email          | Nodemailer — Brevo (Sendinblue) SMTP or generic SMTP                      |
| Push           | FCM (Firebase Cloud Messaging) + APNs (Apple Push) — ES256 JWT auth       |
| PDF            | PDFKit — payslip PDF generation                                           |
| Auth headers   | `x-user-id`, `x-tenant-id`, `x-user-email`, `x-branch-id`, `x-user-name` |
| Tracing        | OpenTelemetry (OTLP HTTP exporter)                                        |
| Logging        | Pino                                                                      |
| Validation     | Zod + drizzle-zod                                                         |
| Templating     | Handlebars — email templates & push notification templates                |

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                        people-svc (Express)                         │
│                                                                     │
│  ┌──────────┐ ┌──────────────┐ ┌──────────────┐ ┌───────────────┐  │
│  │ /api/hr   │ │ /api/users   │ │ /api/        │ │ /api/         │  │
│  │           │ │              │ │ notifications│ │ collaboration  │  │
│  │ employees │ │ profiles     │ │              │ │               │  │
│  │ payroll   │ │ teams        │ │ notifications│ │ comments      │  │
│  │ contracts │ │ search       │ │ SSE stream   │ │ mentions      │  │
│  │ benefits  │ │ preferences  │ │ email send   │ │ presence      │  │
│  │ leave     │ │ invite       │ │ digest       │ │ activity feed │  │
│  │ attendance│ │              │ │ push sub     │ │ graph edges   │  │
│  │ deduction │ │              │ │ DLQ          │ │ DLQ           │  │
│  │ recruiting│ │              │ │              │ │               │  │
│  └────┬──────┘ └──────┬───────┘ └──────┬───────┘ └───────┬───────┘  │
│       │               │               │                  │          │
│  ┌────▼───────────────▼───────────────▼──────────────────▼──────┐   │
│  │                    Database (PostgreSQL)                      │   │
│  │  HR tables | Users tables | Notifications | Collaboration   │   │
│  └──────────────────────────────────────────────────────────────┘   │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │              Kafka Consumers (background)                     │   │
│  │  platformEventConsumer → business_graph_edges                 │   │
│  │  notificationKafkaConsumer → in-app notifications             │   │
│  └──────────────────────────────────────────────────────────────┘   │
│                                                                     │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │              Redis (presence tracking)                        │   │
│  └──────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
```

The service runs on **port 3010** and is mounted at four path prefixes:
- `/api/hr`
- `/api/users`
- `/api/notifications`
- `/api/collaboration` (and `/api/collab`)

Internal endpoints (prefixed with `/internal`) are used for cross-service communication and scheduled jobs.

---

## Folder Tree

```
services/people-svc/
├── package.json
├── tsconfig.json
├── dist/                          # Compiled output
├── src/
│   ├── server.ts                  # App bootstrap, middleware, route mounting
│   ├── db.ts                      # Drizzle + pg Pool (PEOPLE_DATABASE_URL)
│   ├── redis.ts                   # Redis client (presence key helpers)
│   ├── sse.ts                     # SSE client management (add/remove/broadcast)
│   ├── push.ts                    # FCM + APNs push notification dispatcher
│   ├── preferenceHelpers.ts       # User notification preference lookups
│   ├── email.ts                   # Nodemailer transport + programmatic email builder
│   ├── email/
│   │   ├── templating.ts          # Handlebars rendering, DB template overrides, tracking
│   │   ├── layouts/
│   │   │   └── base.hbs           # Base email layout
│   │   ├── templates/             # Email template .hbs files
│   │   │   ├── invite_user.hbs
│   │   │   ├── password_reset.hbs
│   │   │   ├── generic.hbs
│   │   │   └── sla_breach_alert.hbs
│   │   ├── partials/              # Handlebars partials
│   │   │   ├── header.hbs
│   │   │   ├── footer.hbs
│   │   │   ├── button.hbs
│   │   │   ├── section.hbs
│   │   │   └── alert.hbs
│   │   └── locales/               # i18n for emails (en, fr, ar)
│   │       ├── en.json
│   │       ├── fr.json
│   │       └── ar.json
│   ├── templates/                 # Legacy notification templates (.hbs)
│   │   ├── lead_assigned.hbs
│   │   ├── ticket_created.hbs
│   │   ├── deal_won.hbs
│   │   ├── ... (35+ template files)
│   ├── kafka/
│   │   ├── producer.ts            # Kafka event publishers (payroll, hours, leave)
│   │   └── notificationKafkaConsumer.ts  # Kafka consumer → in-app notifications
│   ├── consumers/
│   │   └── platformEventConsumer.ts  # platform.event → business graph edges
│   ├── schema/                    # Drizzle ORM table definitions
│   │   ├── users/
│   │   │   └── index.ts           # profilesTable, teamsTable, teamMembersTable
│   │   ├── notifications/
│   │   │   ├── index.ts           # notificationsTable, emailQueueTable, prefs, push subs, digests
│   │   │   ├── kafkaDlq.ts        # kafkaDlqTable
│   │   │   └── kafkaProcessedEvents.ts  # idempotency tracking
│   │   ├── collab/
│   │   │   ├── index.ts           # comments, mentions, activity logs, threads, presence, graph edges
│   │   │   └── kafkaDlq.ts        # kafkaDlqTable
│   │   └── hr/
│   │       ├── index.ts           # All HR tables (employees, compensation, leave, payroll, etc.)
│   │       └── kafkaProcessedEvents.ts  # idempotency tracking
│   └── routes/
│       ├── users/
│       │   ├── index.ts           # Router: /search, /profiles, /
│       │   ├── users.ts           # Profiles CRUD, teams CRUD, preferences, invite
│       │   └── search.ts          # User search (ilike on firstName/lastName/email)
│       ├── notifications/
│       │   ├── index.ts           # Router: stream, DLQ, stats, recent, subs, health
│       │   ├── notifications.ts   # CRUD, send, emit, email, push subs, digest, preferences
│       │   ├── stream.ts          # SSE notification stream
│       │   └── dlq.ts             # Kafka DLQ management (list, replay, delete)
│       ├── collab/
│       │   ├── index.ts           # Router: comments, stream, presence, graph, DLQ, stats
│       │   ├── comments.ts        # Comments CRUD (polymorphic), mentions, activity logs
│       │   ├── collab.ts          # Threads, presence (DB-backed), activity feed, mentions
│       │   ├── stream.ts          # SSE collab stream + Redis presence push
│       │   ├── presence.ts        # Redis-backed presence (join/leave/heartbeat)
│       │   ├── graph.ts           # Business graph edges CRUD + timeline
│       │   └── dlq.ts             # Kafka DLQ management (list, replay, delete)
│       └── hr/
│           ├── index.ts           # Router: mounts all HR sub-routers + stats + widget endpoints
│           ├── employees.ts       # Employees CRUD + stats (headcount, turnover, tenure, etc.)
│           ├── departments.ts     # Departments CRUD + tree + employees by dept
│           ├── contracts.ts       # Employee contracts CRUD + benefits CRUD + enrollment
│           ├── recruitment.ts     # Job postings CRUD + applicants CRUD + kanban board
│           ├── timeManagement.ts  # Leave requests CRUD + approval + attendance + timesheets
│           ├── performance.ts     # Performance reviews CRUD + KPIs CRUD
│           ├── payroll.ts         # Payroll runs CRUD + process + mark-paid + payslip PDF
│           ├── deductionRules.ts  # Deduction rule CRUD (percentage/fixed/tiered)
│           ├── leaveAccrual.ts    # Leave accrual rules CRUD + batch processing
│           ├── csvImport.ts       # CSV employee import (upsert by email)
│           └── search.ts          # HR employee search (ilike on multiple fields)
```

---

## API Endpoints

### Users API (`/api/users`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `GET` | `/me` | Get or auto-create current user profile | Headers: `x-user-id`, `x-tenant-id`, `x-user-email` | `Profile` |
| `PUT` | `/me` | Update current user profile | Partial `Profile` fields | Updated `Profile` |
| `PATCH` | `/me` | Same as PUT | Partial `Profile` fields | Updated `Profile` |
| `POST` | `/invite` | Send user invite (stub) | `{ email, role }` | `{ message, email, role }` |
| `POST` | `/accept-invite` | Accept invite (stub) | `{ token, password }` | `{ message }` |
| `GET` | `/teams` | List all teams for tenant | Query: — | `Team[]` |
| `POST` | `/teams` | Create team | `{ name, description?, parentTeamId?, leadUserId? }` | Created `Team` |
| `GET` | `/teams/hierarchy` | Get nested team tree | — | `{ teams: TeamNode[], flat: FlatTeam[] }` |
| `GET` | `/teams/:teamId` | Get team with members + lead | — | `Team & { lead, members }` |
| `PATCH` | `/teams/:teamId` | Update team | Partial `Team` fields | Updated `Team` |
| `POST` | `/teams/:teamId/members` | Add member to team | `{ userId, role? }` | Created `TeamMember` |
| `DELETE` | `/teams/:teamId/members/:memberId` | Remove team member | — | `204` |
| `DELETE` | `/teams/:teamId` | Delete team | — | `204` |
| `GET` | `/` | List profiles (with optional role/search filter, branchId optional) | Query: `role?`, `search?` <br/>Header: `x-branch-id?` | `Profile[]` with `role` |
| `POST` | `/` | Create profile | Profile fields | Created `Profile` |
| `GET` | `/usage` | Tenant usage stats | — | `{ activeUsers, totalUsers, storageUsedMb, storageLimitMb }` |
| `GET` | `/me/preferences` | Get my user preferences | — | `{ userId, preferences, notifications, lockScreen }` |
| `PATCH` | `/me/preferences` | Update my preferences | `Partial<UserPreferences>` | Updated preferences |
| `GET` | `/:userId/preferences` | Get user preferences | — | Preferences object |
| `PATCH` | `/:userId/preferences` | Update user preferences | `Partial<UserPreferences>` | Updated preferences |
| `GET` | `/:userId` | Get profile by userId | — | `Profile` |
| `GET` | `/:userId/teams` | List user's teams | — | `Team[]` |
| `GET` | `/:userId/activity` | Get user activity (proxied to collab) | — | `Activity[]` |
| `PUT` | `/:userId` | Update profile | Partial `Profile` | Updated `Profile` |
| `PATCH` | `/:userId` | Update profile | Partial `Profile` | Updated `Profile` |
| `DELETE` | `/:userId` | Soft-delete (deactivate) user | — | `{ message, user }` |

### Users Search (`/api/users/search`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `GET` | `/` | Search users by name/email | Query: `q` (required), `limit` (1–50, default 10) | `{ id, firstName, lastName, email, avatarUrl }[]` |

### Notifications API (`/api/notifications`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `GET` | `/stream` | SSE notification stream | Headers: `x-user-id`, `x-tenant-id` | SSE events |
| `GET` | `/internal/events/dlq` | List notification DLQ entries | Query: `limit`, `offset` | `{ data, limit, offset }` |
| `POST` | `/internal/events/dlq/:id/replay` | Replay DLQ entry | — | `{ success, id, replayedAt }` |
| `DELETE` | `/internal/events/dlq/:id` | Delete DLQ entry | — | `{ success, id }` |
| `GET` | `/stats/sent-today` | Notifications sent today count | — | `{ count, total, label, value }` |
| `GET` | `/stats/delivery-rate` | Delivery rate | — | `{ rate, label, value }` |
| `GET` | `/stats/open-rate` | Open rate | — | `{ rate, label, value }` |
| `GET` | `/stats/failed` | Failed notification count | — | `{ count, total, label, value }` |
| `GET` | `/stats/by-channel` | Notifications grouped by channel | — | `{ channels: [{ channel, count }] }` |
| `GET` | `/stats/delivery-trend` | Delivery trend over 6 months | — | `{ points: [{ day, rate, value }] }` |
| `GET` | `/recent` | Recent notifications | Query: `limit` | `Notification[]` |
| `GET` | `/failed` | Failed notifications | — | `[]` |
| `GET` | `/subscriptions` | List push subscriptions | — | `{ subscriptions, total }` |
| `GET` | `/health` | Health check | — | `{ status, service }` |
| `GET` | `/` | List notifications (paginated, filterable) | Query: `search`, `type`, `isRead`, `from`, `to`, `archived`, `page`, `pageSize` | `{ notifications, total, page, pageSize }` |
| `GET` | `/unread-count` | Unread notification count | — | `{ count }` |
| `GET` | `/count` | Alias for unread-count | — | `{ count }` |
| `POST` | `/send` | Send a notification directly | `{ tenantId, userId, type, title, message, channel?, emailTo?, ... }` | Created `Notification` |
| `PUT` | `/:id/read` | Mark notification as read | — | Updated `Notification` |
| `PUT` | `/read-all` | Mark all as read | — | `{ message }` |
| `PATCH` | `/read-all` | Same as PUT | — | `{ message }` |
| `DELETE` | `/` | Delete all user notifications | — | `{ message }` |
| `GET` | `/by-type/:type` | List by type (deprecated, redirects to `/?type=`) | Query: `page`, `pageSize` | `{ notifications, total, page, pageSize }` |
| `GET` | `/notification-preferences` | Get full preference matrix | — | `{ preferences, globalDefaults, eventTypes, channels }` |
| `PATCH` | `/notification-preferences` | Update preference matrix | `{ preferences?, globalDefaults? }` | `{ message, updated }` |
| `GET` | `/preferences` | Legacy global prefs | — | `{ emailEnabled, inAppEnabled, emailFrequency }` |
| `PUT/PATCH` | `/preferences` | Legacy global prefs upsert | — | Updated prefs |
| `GET/PUT` | `/settings` | Legacy alias for /preferences | — | Same as /preferences |
| `POST` | `/send-email` | Queue an email | `{ to, toName?, subject, templateId?, params?, htmlBody?, textBody? }` | `{ message, id }` (`202`) |
| `POST` | `/emit` | Full notification pipeline (in-app + email + push) | `{ userId, type, title, body?, channel?, emailTo?, mentions?, ... }` | Created `Notification` or `{ message }` |
| `POST` | `/internal/archive-old` | Archive notifications >30 days | `{ tenantId }` | `{ tenantId, archivedCount, ranAt }` |
| `POST` | `/internal/notify-admins` | Log admin notification | `{ event, payload }` | `{ message }` |
| `POST` | `/internal/digest/send` | Send daily digests | `{ digestDate? }` | `{ message, usersNotified, itemsProcessed, date }` |
| `GET` | `/dev/email-preview` | Render email template preview | Query: `template`, `locale` | HTML (`text/html`) |
| `GET` | `/email/open/:trackingId` | Email open tracking pixel | — | 1x1 GIF |
| `GET` | `/email/click` | Email click tracking redirect | Query: `id`, `url` | `302` redirect |
| `GET` | `/digest-schedules` | Get user digest schedule | — | Digest schedule or defaults |
| `PUT` | `/digest-schedules` | Create/update digest schedule | `{ frequency, timeOfDay, timezone, enabled, dayOfWeek? }` | Created/updated schedule |
| `POST` | `/internal/digest/run` | On-demand digest run | `{ userId, tenantId, digestDate?, frequency? }` | `{ message, itemCount, groupCount, run }` |
| `GET` | `/:id` | Get notification by ID | — | `Notification` |
| `DELETE` | `/:id` | Delete notification by ID | — | `{ message }` |
| `PATCH` | `/:id` | Mark as read (alias for PUT read) | — | Updated `Notification` |
| `POST` | `/push/subscribe` | Register push subscription | `{ userId, deviceToken, platform, deviceId }` | `{ success, subscriptionId }` |

### Collaboration API (`/api/collaboration` or `/api/collab`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `GET` | `/comments` | List comments for resource | Query: `resourceType`/`entityType`, `resourceId`/`entityId` | `Comment[]` |
| `POST` | `/comments` | Create comment (polymorphic) | `{ resourceType, resourceId, content, parentCommentId? }` | Created `Comment` |
| `PATCH` | `/comments/:id` | Update comment content | `{ content }` | Updated `Comment` |
| `PUT` | `/comments/:id` | Same as PATCH | `{ content }` | Updated `Comment` |
| `DELETE` | `/comments/:id` | Soft-delete comment (sets deletedAt) | — | `204` |
| `GET` | `/activity` | List activity logs for resource | Query: `resourceType`, `resourceId` | `ActivityLog[]` |
| `POST` | `/activity` | Create activity log | Activity fields | Created `ActivityLog` |
| `GET` | `/activity/global` | Global activity feed for tenant | Query: `limit` | `ActivityLog[]` |
| `GET` | `/mentions` | List mentions for current user | Query: `read` | `Mention[]` |
| `PATCH` | `/mentions/read-all` | Mark all mentions as read | — | `{ message }` |
| `PATCH` | `/mentions/:id` | Mark mention read/unread | `{ read }` | Updated `Mention` |
| `GET` | `/stream` | SSE collab stream (with Redis presence) | Query: `entityType`, `entityId` | SSE events |
| `POST` | `/presence` | Redis-based presence (join/leave/heartbeat) | `{ entityType, entityId, userId, userName, userColor, action }` | `{ users }` |
| `GET` | `/presence/:entityType/:entityId` | Get Redis presence users | — | `{ users }` |
| `GET` | `/threads/:entityType/:entityId` | Get thread with comments | — | `{ thread, comments }` |
| `POST` | `/threads/:entityType/:entityId/comments` | Add comment to thread | `{ content }` | Created `CollabComment` |
| `POST` | `/mentions` | Send mention notification | `{ mentionedUserId, entityType, entityId, commentId? }` | `{ message }` |
| `POST` | `/presence/:entityType/:entityId/join` | Join presence (DB) | `{ userName, userColor, userAvatar? }` | `{ users }` |
| `POST` | `/presence/:entityType/:entityId/heartbeat` | Presence heartbeat (DB) | `{ userName, userColor, userAvatar? }` | `{ users }` |
| `POST` | `/presence/:entityType/:entityId/leave` | Leave presence (DB) | — | `{ message }` |
| `GET` | `/presence/:entityType/:entityId` | Get active presence (DB) | — | `{ users }` |
| `GET` | `/feed/:entityType/:entityId` | Activity feed for entity | Query: `limit` | `CollabActivityFeedEvent[]` |
| `POST` | `/feed` | Create activity feed event | Event fields | Created event |
| `POST` | `/graph/edges` | Create business graph edge | `{ sourceType, sourceId, targetType, targetId, edgeType }` | Created/existing edge |
| `GET` | `/graph/nodes/:type/:id` | Get graph node with edges | Query: `tenantId` | `{ node, edges }` |
| `GET` | `/graph/timeline/:type/:id` | Get timeline (audit + activity feed) | Query: `tenantId` | `{ node, linkedNodeCount, events }` |
| `GET` | `/internal/events/dlq` | List collab DLQ entries | Query: `limit`, `offset` | `{ data, limit, offset }` |
| `POST` | `/internal/events/dlq/:id/replay` | Replay DLQ entry | — | `{ success, id, replayedAt }` |
| `DELETE` | `/internal/events/dlq/:id` | Delete DLQ entry | — | `{ success, id }` |
| `GET` | `/stats/active-rooms` | (stub) | — | `{ count: 0, ... }` |
| `GET` | `/stats/messages-today` | (stub) | — | `{ count: 0, ... }` |
| `GET` | `/stats/active-users` | (stub) | — | `{ count: 0, ... }` |
| `GET` | `/stats/files-shared` | (stub) | — | `{ count: 0, ... }` |
| `GET` | `/stats/unread-mentions` | (stub) | — | `{ count: 0, ... }` |
| `GET` | `/stats/message-volume-trend` | (stub) | — | `{ points: [] }` |
| `GET` | `/stats/activity-by-room` | (stub) | — | `{ rooms: [] }` |
| `GET` | `/stats/user-engagement` | (stub) | — | `{ rate: 0, ... }` |
| `GET` | `/stats/message-trend` | (stub) | — | `{ points: [] }` |
| `GET` | `/stats/engagement-breakdown` | (stub) | — | `{ types: [] }` |
| `GET` | `/rooms` | (stub) | — | `[]` |
| `GET` | `/files` | (stub) | — | `[]` |
| `GET` | `/files/recent` | (stub) | — | `[]` |
| `GET` | `/threads/unread` | (stub) | — | `[]` |

### HR API (`/api/hr`)

#### Employees (`/api/hr/employees`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `GET` | `/employees` | List employees (cursor pagination, optional branchId) | Query: `cursor`, `limit` / Header: `x-branch-id` | `{ items, nextCursor }` |
| `GET` | `/employees/stats` | Employee stats (headcount, growth) | — | `{ headcount, total, growthRate }` |
| `GET` | `/employees/:id` | Get employee by ID | — | `Employee` |
| `POST` | `/employees` | Create employee | `{ employeeNumber, firstName, lastName, email, hireDate, compensation?, ... }` | Created `Employee` (+ compensation) |
| `PATCH` | `/employees/:id` | Update employee (optimistic locking) | Partial employee fields + `updatedAt?` | Updated `Employee` |
| `GET` | `/employees/stats/headcount-trend` | 12-month headcount trend | — | `[{ month, label, headcount, hires, exits }]` |
| `GET` | `/employees/stats/by-department` | Employee count by department | — | `[{ department, count }]` |
| `GET` | `/employees/stats/recruitment-funnel` | Applicant funnel | — | `[{ stage, count }]` |
| `GET` | `/employees/stats/tenure-distribution` | Tenure buckets | — | `[{ range, count }]` |
| `GET` | `/employees/stats/satisfaction` | Employee satisfaction (from reviews) | — | `{ score, eNPS }` |
| `GET` | `/employees/stats/review-completion` | Review completion by dept | — | `[{ department, total, completed }]` |
| `GET` | `/employees/stats/turnover` | Turnover rate (12 months) | — | `{ rate, turnoverRate, terminated, total }` |

#### Departments (`/api/hr/departments`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `GET` | `/departments` | List departments | — | `Department[]` |
| `GET` | `/departments/tree` | Department hierarchy tree | — | `DepartmentNode[]` |
| `GET` | `/departments/:id/employees` | Employees in department | — | `Employee[]` |
| `POST` | `/departments` | Create department | `{ name, parentDepartmentId?, managerId?, costCenterId? }` | Created `Department` |
| `PATCH` | `/departments/:id` | Update department | Partial department fields | Updated `Department` |
| `DELETE` | `/departments/:id` | Delete department | — | `{ success: true }` |

#### Contracts & Benefits (`/api/hr`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `GET` | `/employees/:employeeId/contracts` | List employee contracts | — | `Contract[]` |
| `POST` | `/employees/:employeeId/contracts` | Create contract | `{ contractType, startDate, endDate?, wageType, wage, ... }` | Created `Contract` |
| `PATCH` | `/contracts/:id` | Update contract | Partial contract fields | Updated `Contract` |
| `DELETE` | `/contracts/:id` | Delete contract | — | `{ success: true }` |
| `GET` | `/benefits` | List benefits | — | `Benefit[]` |
| `POST` | `/benefits` | Create benefit | `{ name, type, description?, providerName?, monthlyCost?, ... }` | Created `Benefit` |
| `PATCH` | `/benefits/:id` | Update benefit | Partial benefit fields | Updated `Benefit` |
| `DELETE` | `/benefits/:id` | Delete benefit | — | `{ success: true }` |
| `GET` | `/employees/:employeeId/benefits` | List employee benefits enrollments | — | `EmployeeBenefit[]` |
| `POST` | `/employees/:employeeId/benefits` | Enroll employee in benefit | `{ benefitId, employeeContribution?, employerContribution?, ... }` | Created enrollment |
| `DELETE` | `/employees/:employeeId/benefits/:enrollmentId` | Unenroll from benefit | — | `{ success: true }` |
| `POST` | `/internal/check-expiring-contracts` | Check & emit workflow events for contracts expiring in 30 days | — | `{ checked, expiring }` |

#### Recruitment (`/api/hr`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `GET` | `/job-postings` | List job postings | — | `JobPosting[]` |
| `POST` | `/job-postings` | Create job posting | `{ title, department?, location?, employmentType?, description?, requirements?, status? }` | Created `JobPosting` |
| `GET` | `/applicants/:id` | Get applicant by ID | — | `Applicant` |
| `GET` | `/applicants` | List applicants | — | `Applicant[]` |
| `GET` | `/applicants/board` | Applicant kanban board (grouped by stage) | Query: `jobPostingId?` | `{ applied: [], screening: [], ... }` |
| `POST` | `/applicants` | Create applicant | `{ jobPostingId, name, email, resumeFileId?, stage? }` | Created `Applicant` |
| `PATCH` | `/applicants/:id/stage` | Update applicant stage | `{ stage }` | Updated `Applicant` |

#### Time Management (`/api/hr`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `GET` | `/leave-requests` | List leave requests | — | `LeaveRequest[]` |
| `POST` | `/leave-requests` | Create leave request (checks balance) | `{ employeeId, leaveType, startDate, endDate, durationDays }` | Created `LeaveRequest` |
| `PATCH` | `/leave-requests/:id` | Approve/reject leave (deducts balance) | `{ status: "approved"|"rejected"|"cancelled" }` | Updated `LeaveRequest` |
| `GET` | `/attendance` | List attendance records | — | `Attendance[]` |
| `POST` | `/attendance` | Create attendance record | `{ employeeId, date, clockIn?, clockOut?, totalHours? }` | Created `Attendance` |
| `POST` | `/timesheets/approve` | Approve timesheet (publishes Kafka event) | `{ employeeId, workCenterId, entries: [{ workDate, hours }] }` | `{ timesheetId, ... }` |

#### Performance (`/api/hr`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `GET` | `/performance-reviews` | List performance reviews | — | `PerformanceReview[]` |
| `POST` | `/performance-reviews` | Create review | `{ employeeId, reviewerId, reviewPeriod, overallRating?, status? }` | Created `PerformanceReview` |
| `PATCH` | `/performance-reviews/:id` | Update review (emits notification on submit) | `{ overallRating?, status? }` | Updated `PerformanceReview` |
| `GET` | `/kpis` | List KPIs | — | `Kpi[]` |
| `POST` | `/kpis` | Create KPI | `{ employeeId, metricName, targetValue?, actualValue?, measurementPeriod, status? }` | Created `Kpi` |

#### Payroll (`/api/hr/payroll` or `/api/hr/payroll-runs`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `GET` | `/summary` | Payroll summary for latest run | — | `{ totalAmount, currency, runDate, status, employeeCount }` |
| `GET` | `/payroll-runs` | List payroll runs (cursor paginated) | Query: `cursor`, `limit` | `{ items, nextCursor }` |
| `GET` | `/` | Same as /payroll-runs | — | `{ items, nextCursor }` |
| `POST` | `/payroll-runs` | Create payroll run (requires `hr:process_payroll`) | `{ runDate, periodStart, periodEnd }` | Created `PayrollRun` |
| `POST` | `/payroll-runs/:id/process` | Process payroll (calculate payslips, requires `hr:process_payroll`) | — | `{ run, payslips }` |
| `POST` | `/payroll-runs/:id/mark-paid` | Mark payroll as paid (requires `hr:process_payroll`) | — | Updated `PayrollRun` |
| `GET` | `/payslips` | List payslips (filterable) | Query: `employeeId?`, `payrollRunId?`, `cursor`, `limit` | `{ items, nextCursor }` |
| `GET` | `/payslips/:id/pdf` | Generate payslip PDF | — | PDF (`application/pdf`) |

#### Deduction Rules (`/api/hr`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `GET` | `/deduction-rules` | List deduction rules | Query: `isActive?` | `DeductionRule[]` |
| `POST` | `/deduction-rules` | Create deduction rule | `{ name, type, calculationMethod, value, bracketDefinition?, appliesTo?, isActive?, effectiveFrom, effectiveTo? }` | Created `DeductionRule` |
| `PATCH` | `/deduction-rules/:id` | Update deduction rule | Partial rule fields | Updated `DeductionRule` |
| `DELETE` | `/deduction-rules/:id` | Delete deduction rule | — | `{ success: true }` |

#### Leave Accrual (`/api/hr`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `GET` | `/leave-accrual-rules` | List leave accrual rules | Query: `isActive?` | `LeaveAccrualRule[]` |
| `POST` | `/leave-accrual-rules` | Create accrual rule | `{ name, leaveType, accrualMethod, accrualAmount, maxBalance?, minTenureMonths?, appliesTo?, isActive? }` | Created rule |
| `PATCH` | `/leave-accrual-rules/:id` | Update accrual rule | Partial rule fields | Updated rule |
| `DELETE` | `/leave-accrual-rules/:id` | Delete accrual rule | — | `{ success: true }` |
| `POST` | `/internal/leave-accrual/process` | Run accrual batch (monthly) | — | `{ processed, skipped, employeesChecked, rulesApplied }` |

#### CSV Import (`/api/hr/csv-import`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `POST` | `/employees` | Bulk import employees (CSV or JSON) | Content-Type: `text/csv` or `application/json` | `{ created, updated, total }` |

#### HR Search (`/api/hr/search`)

| Method | Path | Description | Request Body / Params | Response |
|--------|------|-------------|----------------------|----------|
| `GET` | `/` | Search employees (firstName, lastName, email, jobTitle, department, employeeNumber) | Query: `q`, `limit` | `{ id, type, title, subtitle, status, url }[]` |

#### HR Generic Widget Endpoints (`/api/hr`)

| Method | Path | Description | Response |
|--------|------|-------------|----------|
| `GET` | `/settings` | Get HR settings (proxied to config-service) | `{ workWeekStart, workHoursPerDay, ... }` |
| `PATCH` | `/settings` | Update HR settings (proxied to config-service) | Updated settings |
| `GET` | `/stats/headcount` | Total/active headcount | `{ total, active, label, value }` |
| `GET` | `/stats/open-positions` | Open job posting count | `{ count, label, value }` |
| `GET` | `/stats/turnover` | Turnover rate | `{ rate, terminated, total, label, value }` |
| `GET` | `/stats/departments` | Employee count by department | `{ departments: [{ name, count }] }` |
| `GET` | `/stats/hiring-trend` | Monthly hires | `[{ month, count }]` |
| `GET` | `/stats/headcount-trend` | Monthly headcount (hire - term) | `{ points: [{ month, headcount }] }` |
| `GET` | `/stats/by-department` | Department bar chart | `{ bars: [{ label, value }] }` |
| `GET` | `/stats/recruitment-funnel` | Recruitment funnel stages | `{ stages: [{ stage, count }], total }` |
| `GET` | `/stats/tenure-distribution` | Tenure buckets | `{ distribution: [{ label, value }] }` |
| `GET` | `/stats/satisfaction` | Avg satisfaction score | `{ score, rated, total, label, value }` |
| `GET` | `/stats/review-completion` | Review completion metrics | `{ completed, overdue, total, rate }` |
| `GET` | `/stats` | Shortcut to headcount | Same as `/stats/headcount` |
| `GET` | `/leave/pending` | Pending leave requests | `LeaveRequest[]` |
| `GET` | `/events` | Recent HR events (stub) | `{ events: [], limit, message }` |
| `GET` | `/stats/turnover-trend` | Monthly hire/termination trend | `{ points: [{ month, hired, terminated }] }` |
| `GET` | `/leave/distribution` | Leave request types distribution | `{ distribution: [{ type, count }] }` |
| `GET` | `/performance/upcoming-reviews` | Upcoming (draft) reviews | `PerformanceReview[]` |
| `GET` | `/positions/open` | Open positions (limited) | `JobPosting[]` |
| `GET` | `/employees/recent-hires` | Recent hires (limited) | `Employee[]` |
| `GET` | `/payroll/summary` | Payroll summary | `{ totalRuns, totalGross, totalNet, employeeCount }` |
| `GET` | `/recruitment/funnel` | Recruitment funnel | `{ stages, total }` |

---

## Database Schema

### Users Schema (`user_profiles`, `user_teams`, `user_team_members`)

#### `user_profiles`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `user_id` | `uuid` | NOT NULL, UNIQUE | |
| `tenant_id` | `uuid` | NOT NULL | |
| `first_name` | `text` | NOT NULL | |
| `last_name` | `text` | NOT NULL | |
| `email` | `varchar(320)` | NOT NULL | |
| `phone` | `varchar(50)` | nullable | |
| `job_title` | `text` | nullable | |
| `department` | `department` enum | nullable | Values: `sales`, `presales`, `project_management`, `support`, `management`, `finance`, `operations` |
| `avatar_url` | `text` | nullable | |
| `bio` | `text` | nullable | |
| `timezone` | `text` | NOT NULL, default `'UTC'` | |
| `preferred_language` | `text` | NOT NULL, default `'en'` | |
| `preferred_locale` | `text` | NOT NULL, default `'en-US'` | |
| `is_active` | `boolean` | NOT NULL, default `true` | |
| `preferences` | `jsonb` | default `{}` | Contains notification prefs, theme, lock screen settings |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `user_teams`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `tenant_id` | `uuid` | NOT NULL | |
| `parent_team_id` | `uuid` | nullable, FK → `user_teams.id` | Self-referencing for hierarchy |
| `name` | `text` | NOT NULL | |
| `description` | `text` | nullable | |
| `lead_user_id` | `uuid` | nullable | |
| `is_active` | `boolean` | NOT NULL, default `true` | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `user_team_members`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `team_id` | `uuid` | NOT NULL, FK → `user_teams.id` | |
| `user_id` | `uuid` | NOT NULL | |
| `role` | `text` | nullable | |
| `joined_at` | `timestamptz` | NOT NULL, default `now()` | |

### Notifications Schema

#### `notifications`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `tenant_id` | `uuid` | NOT NULL | |
| `user_id` | `uuid` | NOT NULL | |
| `type` | `text` | NOT NULL | One of 30+ event types |
| `title` | `text` | NOT NULL | |
| `message` | `text` | NOT NULL | |
| `resource_type` | `text` | nullable | |
| `resource_id` | `uuid` | nullable | |
| `routing_url` | `text` | nullable | Deep link |
| `mentions` | `text[]` | NOT NULL, default `[]` | |
| `tags` | `text[]` | NOT NULL, default `[]` | |
| `archived_at` | `timestamptz` | nullable | |
| `is_read` | `boolean` | NOT NULL, default `false` | |
| `read_at` | `timestamptz` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `notification_email_queue`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `tenant_id` | `uuid` | NOT NULL | |
| `to_email` | `text` | NOT NULL | |
| `to_name` | `text` | nullable | |
| `subject` | `text` | NOT NULL | |
| `html_body` | `text` | NOT NULL | |
| `text_body` | `text` | nullable | |
| `status` | `text` | NOT NULL, default `'pending'` | `pending`, `sent`, `failed` |
| `error_message` | `text` | nullable | |
| `sent_at` | `timestamptz` | nullable | |
| `retry_count` | `text` | NOT NULL, default `'0'` | |
| `digest_date` | `text` | nullable | |
| `digest_user_id` | `uuid` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `notification_preferences`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `user_id` | `uuid` | NOT NULL | |
| `tenant_id` | `uuid` | NOT NULL | |
| `event_type` | `text` | nullable | NULL = global default |
| `channel` | `text` | NOT NULL, default `'in_app'` | `in_app`, `email`, `push` |
| `enabled` | `boolean` | NOT NULL, default `true` | |
| `email_frequency` | `text` | NOT NULL, default `'instant'` | `instant`, `daily` |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `notification_digest_queue`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `user_id` | `uuid` | NOT NULL | |
| `tenant_id` | `uuid` | NOT NULL | |
| `to_email` | `text` | NOT NULL | |
| `event_type` | `text` | NOT NULL | |
| `title` | `text` | NOT NULL | |
| `message` | `text` | NOT NULL | |
| `digest_date` | `text` | NOT NULL | |
| `sent` | `boolean` | NOT NULL, default `false` | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `notification_digest_schedules`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `user_id` | `uuid` | NOT NULL | |
| `tenant_id` | `uuid` | NOT NULL | |
| `frequency` | `text` | NOT NULL, default `'daily'` | |
| `day_of_week` | `text` | nullable | |
| `time_of_day` | `text` | NOT NULL, default `'08:00'` | |
| `timezone` | `text` | NOT NULL, default `'UTC'` | |
| `enabled` | `boolean` | NOT NULL, default `true` | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `notification_digest_runs`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `user_id` | `uuid` | NOT NULL | |
| `tenant_id` | `uuid` | NOT NULL | |
| `digest_date` | `text` | NOT NULL | |
| `frequency` | `text` | NOT NULL | |
| `item_count` | `text` | NOT NULL, default `'0'` | |
| `skipped` | `boolean` | NOT NULL, default `false` | |
| `sent_at` | `timestamptz` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `notification_push_subscriptions`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `user_id` | `uuid` | NOT NULL | |
| `device_token` | `text` | NOT NULL | |
| `platform` | `text` | NOT NULL | `fcm` or `apns` |
| `device_id` | `text` | NOT NULL | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

### Collaboration Schema

#### `collab_comments` (polymorphic)
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `author_id` | `uuid` | NOT NULL | |
| `resource_type` | `commentable_type` enum | NOT NULL | `lead`, `opportunity`, `project`, `ticket`, `account`, etc. (14 values) |
| `resource_id` | `uuid` | NOT NULL | |
| `content` | `text` | NOT NULL | |
| `parent_comment_id` | `uuid` | nullable | For reply threading |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |
| `deleted_at` | `timestamptz` | nullable | Soft delete |

#### `collab_mentions`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `comment_id` | `uuid` | NOT NULL, FK → `collab_comments.id` | |
| `mentioned_user_id` | `uuid` | NOT NULL | |
| `tenant_id` | `uuid` | NOT NULL | |
| `read_at` | `timestamptz` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `collab_activity_logs`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `user_id` | `uuid` | NOT NULL | |
| `resource_type` | `commentable_type` enum | NOT NULL | |
| `resource_id` | `uuid` | NOT NULL | |
| `activity_type` | `activity_type` enum | NOT NULL | `created`, `updated`, `status_changed`, `assigned`, `commented`, `mentioned`, `escalated`, `resolved` |
| `description` | `text` | NOT NULL | |
| `metadata` | `text` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `collab_comment_threads`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `entity_type` | `text` | NOT NULL | |
| `entity_id` | `uuid` | NOT NULL | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `collab_thread_comments`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `thread_id` | `uuid` | NOT NULL, FK → `collab_comment_threads.id` ON DELETE CASCADE | |
| `author_id` | `uuid` | NOT NULL | |
| `content` | `text` | NOT NULL | |
| `parent_comment_id` | `uuid` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |
| `deleted_at` | `timestamptz` | nullable | |

#### `collab_thread_mentions`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `comment_id` | `uuid` | NOT NULL, FK → `collab_thread_comments.id` ON DELETE CASCADE | |
| `mentioned_user_id` | `uuid` | NOT NULL | |
| `read_at` | `timestamptz` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `collab_presence_sessions`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `entity_type` | `text` | NOT NULL | |
| `entity_id` | `uuid` | NOT NULL | |
| `user_id` | `uuid` | NOT NULL | |
| `user_name` | `text` | NOT NULL | |
| `user_color` | `text` | NOT NULL, default `'#6366f1'` | |
| `user_avatar` | `text` | nullable | |
| `joined_at` | `timestamptz` | NOT NULL, default `now()` | |
| `last_seen_at` | `timestamptz` | NOT NULL, default `now()` | |
| `expires_at` | `timestamptz` | NOT NULL | TTL = 5 min |

#### `collab_activity_feed_events`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `entity_type` | `text` | NOT NULL | |
| `entity_id` | `uuid` | NOT NULL | |
| `actor_id` | `uuid` | NOT NULL | |
| `actor_name` | `text` | NOT NULL | |
| `event_type` | `text` | NOT NULL | |
| `summary` | `text` | NOT NULL | |
| `payload` | `text` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `business_graph_edges`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `source_type` | `text` | NOT NULL | |
| `source_id` | `uuid` | NOT NULL | |
| `target_type` | `text` | NOT NULL | |
| `target_id` | `uuid` | NOT NULL | |
| `edge_type` | `text` | NOT NULL | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

**Indexes:**
- `bge_source_idx` on `(tenant_id, source_type, source_id)`
- `bge_target_idx` on `(tenant_id, target_type, target_id)`
- `bge_unique_edge` UNIQUE on `(tenant_id, source_type, source_id, target_type, target_id, edge_type)`

### HR Schema

#### Enums
| Enum Name | Values |
|-----------|--------|
| `hr_employment_type` | `full_time`, `part_time`, `contractor` |
| `hr_employment_status` | `active`, `on_leave`, `terminated` |
| `hr_leave_type` | `annual`, `sick`, `unpaid`, `parental` |
| `hr_leave_status` | `pending`, `approved`, `rejected`, `cancelled` |
| `hr_applicant_stage` | `applied`, `screening`, `interview`, `offer`, `hired`, `rejected` |
| `hr_payroll_status` | `draft`, `processed`, `paid` |
| `hr_review_status` | `draft`, `submitted`, `acknowledged` |

#### `hr_employees`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `user_id` | `uuid` | nullable | Link to user profile |
| `employee_number` | `text` | NOT NULL | |
| `first_name` | `text` | NOT NULL | |
| `last_name` | `text` | NOT NULL | |
| `email` | `text` | NOT NULL | |
| `hire_date` | `timestamptz` | NOT NULL | |
| `employment_type` | `hr_employment_type` | NOT NULL, default `'full_time'` | |
| `department` | `text` | nullable | |
| `department_id` | `uuid` | nullable | FK → `hr_departments.id` |
| `job_title` | `text` | nullable | |
| `manager_id` | `uuid` | nullable | |
| `status` | `hr_employment_status` | NOT NULL, default `'active'` | |
| `terminated_at` | `timestamptz` | nullable | |
| `termination_reason` | `text` | nullable | |
| `branch_id` | `uuid` | nullable | Branch affiliation |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `hr_compensation`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `employee_id` | `uuid` | NOT NULL, FK → `hr_employees.id` | |
| `salary` | `numeric(15,2)` | NOT NULL | |
| `currency` | `text` | NOT NULL, default `'USD'` | |
| `pay_frequency` | `text` | NOT NULL, default `'monthly'` | |
| `effective_date` | `timestamptz` | NOT NULL | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `hr_leave_balances`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `employee_id` | `uuid` | NOT NULL, FK → `hr_employees.id` | |
| `leave_type` | `hr_leave_type` | NOT NULL | |
| `balance_days` | `numeric(6,2)` | NOT NULL, default `'0'` | |
| `year` | `integer` | NOT NULL | |

#### `hr_leave_requests`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `employee_id` | `uuid` | NOT NULL, FK → `hr_employees.id` | |
| `leave_type` | `hr_leave_type` | NOT NULL | |
| `start_date` | `timestamptz` | NOT NULL | |
| `end_date` | `timestamptz` | NOT NULL | |
| `duration_days` | `numeric(6,2)` | NOT NULL | |
| `status` | `hr_leave_status` | NOT NULL, default `'pending'` | |
| `approved_by_id` | `uuid` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `hr_attendance`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `employee_id` | `uuid` | NOT NULL, FK → `hr_employees.id` | |
| `date` | `timestamptz` | NOT NULL | |
| `clock_in` | `timestamptz` | nullable | |
| `clock_out` | `timestamptz` | nullable | |
| `total_hours` | `numeric(5,2)` | nullable | |

#### `hr_job_postings`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `title` | `text` | NOT NULL | |
| `department` | `text` | nullable | |
| `location` | `text` | nullable | |
| `employment_type` | `hr_employment_type` | NOT NULL, default `'full_time'` | |
| `description` | `text` | nullable | |
| `requirements` | `text` | nullable | |
| `status` | `text` | NOT NULL, default `'draft'` | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `hr_applicants`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `job_posting_id` | `uuid` | NOT NULL, FK → `hr_job_postings.id` | |
| `name` | `text` | NOT NULL | |
| `email` | `text` | NOT NULL | |
| `resume_file_id` | `uuid` | nullable | |
| `application_date` | `timestamptz` | NOT NULL, default `now()` | |
| `stage` | `hr_applicant_stage` | NOT NULL, default `'applied'` | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `hr_applicant_stage_history`
| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `tenant_id` | `uuid` | NOT NULL |
| `applicant_id` | `uuid` | NOT NULL, FK → `hr_applicants.id` |
| `from_stage` | `hr_applicant_stage` | nullable |
| `to_stage` | `hr_applicant_stage` | NOT NULL |
| `changed_by_id` | `uuid` | NOT NULL |
| `changed_at` | `timestamptz` | NOT NULL, default `now()` |

#### `hr_payroll_runs`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `run_date` | `timestamptz` | NOT NULL | |
| `period_start` | `timestamptz` | NOT NULL | |
| `period_end` | `timestamptz` | NOT NULL | |
| `status` | `hr_payroll_status` | NOT NULL, default `'draft'` | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `hr_payslips`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `payroll_run_id` | `uuid` | NOT NULL, FK → `hr_payroll_runs.id` | |
| `employee_id` | `uuid` | NOT NULL, FK → `hr_employees.id` | |
| `gross_pay` | `numeric(15,2)` | NOT NULL | |
| `deductions` | `numeric(15,2)` | NOT NULL, default `'0'` | |
| `net_pay` | `numeric(15,2)` | NOT NULL | |
| `currency` | `text` | NOT NULL, default `'USD'` | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `hr_performance_reviews`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `employee_id` | `uuid` | NOT NULL, FK → `hr_employees.id` | |
| `reviewer_id` | `uuid` | NOT NULL | |
| `review_period` | `text` | NOT NULL | |
| `overall_rating` | `integer` | nullable | 1–5 |
| `status` | `hr_review_status` | NOT NULL, default `'draft'` | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `hr_kpis`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `employee_id` | `uuid` | NOT NULL, FK → `hr_employees.id` | |
| `metric_name` | `text` | NOT NULL | |
| `target_value` | `numeric(15,4)` | nullable | |
| `actual_value` | `numeric(15,4)` | nullable | |
| `measurement_period` | `text` | NOT NULL | |
| `status` | `text` | NOT NULL, default `'active'` | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `hr_deduction_rules`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `name` | `text` | NOT NULL | |
| `type` | `text` | NOT NULL | `tax`, `pension`, `health_insurance`, `social_security`, `custom` |
| `calculation_method` | `text` | NOT NULL | `percentage`, `fixed_amount`, `tiered_bracket` |
| `value` | `numeric(10,4)` | NOT NULL, default `'0'` | |
| `bracket_definition` | `jsonb` | nullable | `[{ upTo: number, rate: number }]` |
| `applies_to` | `text` | NOT NULL, default `'all'` | `all`, `full_time`, `part_time`, `contractor` |
| `is_active` | `boolean` | NOT NULL, default `true` | |
| `effective_from` | `timestamptz` | NOT NULL | |
| `effective_to` | `timestamptz` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `hr_payslip_deductions`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `payslip_id` | `uuid` | NOT NULL, FK → `hr_payslips.id` | |
| `rule_id` | `uuid` | nullable, FK → `hr_deduction_rules.id` | |
| `rule_name` | `text` | NOT NULL | |
| `amount` | `numeric(15,2)` | NOT NULL | |
| `currency` | `text` | NOT NULL, default `'USD'` | |

#### `hr_departments`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `name` | `text` | NOT NULL | |
| `parent_department_id` | `uuid` | nullable | Self-referencing |
| `manager_id` | `uuid` | nullable | |
| `cost_center_id` | `uuid` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `hr_employee_contracts`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `employee_id` | `uuid` | NOT NULL, FK → `hr_employees.id` | |
| `contract_type` | `text` | NOT NULL, default `'permanent'` | `permanent`, `fixed_term`, `probation`, `freelance` |
| `start_date` | `timestamptz` | NOT NULL | |
| `end_date` | `timestamptz` | nullable | |
| `wage_type` | `text` | NOT NULL, default `'monthly'` | `monthly`, `hourly`, `annual` |
| `wage` | `numeric(15,2)` | NOT NULL | |
| `currency` | `text` | NOT NULL, default `'USD'` | |
| `trial_end_date` | `timestamptz` | nullable | |
| `status` | `text` | NOT NULL, default `'draft'` | `draft`, `active`, `expired`, `terminated` |
| `notes` | `text` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `hr_benefits`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `name` | `text` | NOT NULL | |
| `type` | `text` | NOT NULL | `health`, `dental`, `vision`, `life_insurance`, `retirement`, `other` |
| `description` | `text` | nullable | |
| `provider_name` | `text` | nullable | |
| `monthly_cost` | `numeric(10,2)` | nullable | |
| `currency` | `text` | NOT NULL, default `'USD'` | |
| `is_active` | `boolean` | NOT NULL, default `true` | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `hr_employee_benefits`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `employee_id` | `uuid` | NOT NULL, FK → `hr_employees.id` | |
| `benefit_id` | `uuid` | NOT NULL, FK → `hr_benefits.id` | |
| `enrolled_at` | `timestamptz` | NOT NULL, default `now()` | |
| `unenrolled_at` | `timestamptz` | nullable | |
| `employee_contribution` | `numeric(10,2)` | nullable | |
| `employer_contribution` | `numeric(10,2)` | nullable | |
| `currency` | `text` | NOT NULL, default `'USD'` | |
| `notes` | `text` | nullable | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |

#### `hr_leave_accrual_rules`
| Column | Type | Constraints | Notes |
|--------|------|-------------|-------|
| `id` | `uuid` | PK | |
| `tenant_id` | `uuid` | NOT NULL | |
| `name` | `text` | NOT NULL | |
| `leave_type` | `hr_leave_type` | NOT NULL | |
| `accrual_method` | `text` | NOT NULL, default `'monthly'` | `monthly`, `annual` |
| `accrual_amount` | `numeric(6,2)` | NOT NULL | |
| `max_balance` | `numeric(6,2)` | nullable | |
| `min_tenure_months` | `integer` | NOT NULL, default `0` | |
| `applies_to` | `text` | NOT NULL, default `'all'` | |
| `is_active` | `boolean` | NOT NULL, default `true` | |
| `created_at` | `timestamptz` | NOT NULL, default `now()` | |
| `updated_at` | `timestamptz` | NOT NULL, default `now()` | |

### Kafka Tables (used across schemas)

#### `kafka_dlq`
| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `tenant_id` | `uuid` | NOT NULL |
| `topic` | `text` | NOT NULL |
| `event_id` | `text` | NOT NULL |
| `payload` | `text` | NOT NULL |
| `error_message` | `text` | nullable |
| `retry_count` | `integer` | NOT NULL, default `0` |
| `failed_at` | `timestamptz` | NOT NULL, default `now()` |
| `replayed_at` | `timestamptz` | nullable |

#### `kafka_processed_events` (idempotency)
| Column | Type | Constraints |
|--------|------|-------------|
| `id` | `uuid` | PK |
| `event_id` | `text` | NOT NULL |
| `consumer_id` | `text` | NOT NULL |
| `processed_at` | `timestamptz` | NOT NULL, default `now()` |

---

## Configuration (Environment Variables)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `PEOPLE_DATABASE_URL` | Yes* | — | PostgreSQL connection string (falls back to `DATABASE_URL`) |
| `DATABASE_URL` | Yes* | — | Fallback database URL |
| `PORT` | No | `3016` | Server port (but app hardcodes 3010 via `startService`) |
| `REDIS_URL` | No | `redis://localhost:6379` | Redis connection string |
| `KAFKA_BROKERS` | No | `localhost:9092` | Comma-separated Kafka broker list |
| `BREVO_API_KEY` | No | — | Brevo (Sendinblue) SMTP API key |
| `BREVO_SMTP_LOGIN` | No | — | Brevo SMTP login |
| `BREVO_EMAIL` | No | — | Brevo sender email |
| `SMTP_HOST` | No | — | Generic SMTP host (alternative to Brevo) |
| `SMTP_PORT` | No | `587` | Generic SMTP port |
| `SMTP_SECURE` | No | `false` | Use TLS for SMTP |
| `SMTP_USER` | No | — | SMTP username |
| `SMTP_PASS` | No | — | SMTP password |
| `EMAIL_FROM` | No | `noreply@Opseron.io` | Sender email address |
| `EMAIL_FROM_NAME` | No | `Opseron` | Sender display name |
| `EMAIL_LOGO_URL` | No | `https://app.opseron.com/Logo.png` | Email template logo |
| `PUBLIC_API_BASE_URL` | No | `https://app.opseron.com` | Base URL for tracking links |
| `FCM_SERVER_KEY` | No | — | Firebase Cloud Messaging server key |
| `APNS_KEY_ID` | No | — | Apple Push Notification key ID |
| `APNS_TEAM_ID` | No | — | Apple Team ID |
| `APNS_BUNDLE_ID` | No | — | iOS bundle identifier |
| `APNS_PRIVATE_KEY` | No | — | APNs private key (PEM, `\n` for newlines) |
| `APNS_PRODUCTION` | No | `false` | Use APNs production environment |
| `NOTIFICATION_SERVICE_URL` | No | `http://localhost:3011` | Internal notification service URL |
| `COLLAB_SERVICE_URL` | No | `http://localhost:3010` | Internal collab service URL |
| `USER_SERVICE_URL` | No | `http://localhost:3002` | User service URL for mention resolution |
| `WORKFLOW_SERVICE_URL` | No | `http://localhost:3012` | Workflow service URL for events |
| `FINANCE_SERVICE_URL` | No | `http://localhost:3015` | Finance service for journal entries |
| `PROJECT_SERVICE_URL` | No | `http://localhost:3007` | Project service for labor costs |
| `CONFIG_SERVICE_URL` | No | `http://config-service:3026` | Config service for HR settings |
| `COMPLIANCE_SERVICE_URL` | No | `http://localhost:3025` | Compliance service for audit logs |

---

## Auth / Authorization

The service uses **header-based authentication** propagated from the API gateway. No JWT verification is performed inside this service.

### Required Headers
- `x-tenant-id` — Tenant UUID (required on most endpoints)
- `x-user-id` — User UUID (required on user-specific endpoints)
- `x-user-email` — User email (used in `/me` auto-creation)
- `x-user-name` — User display name (used in collaboration mentions)
- `x-branch-id` — Branch UUID (optional, for multi-branch filtering)

### Authorization
- `/api/hr/payroll/payroll-runs` POST requires `requirePermission("hr:process_payroll")` middleware from `@Opseron/shared`.
- All other endpoints rely on the gateway to enforce access control based on tenant scoping — data is always filtered by `x-tenant-id`.

---

## Middleware

| Middleware | Source | Applied To | Purpose |
|------------|--------|------------|---------|
| `initTracing('people-svc')` | `@Opseron/shared/tracing` | Global (top of server.ts) | OpenTelemetry instrumentation |
| `createServiceApp('people-svc')` | `@Opseron/shared/createService` | Global | Express app creation with standard middleware (CORS, JSON parsing, error handling) |
| `requestMetricsMiddleware('people-svc')` | `@Opseron/shared/observability` | Global | HTTP request metrics |
| `requirePermission('hr:process_payroll')` | `@Opseron/shared/middleware/requirePermission` | Payroll write endpoints | Permission guard |
| SSE ping interval | Internal | `/stream` endpoints | 30-second keep-alive |
| Email queue poller | Internal | Background interval | Polls `notification_email_queue` every 30s |
| Presence session cleanup | Internal | Background interval | Deletes expired `collab_presence_sessions` every 60s |

---

## How to Run Locally

### Prerequisites
- Node.js >= 20
- PostgreSQL (or Docker instance)
- Redis (optional, for presence)
- Kafka (optional, for event consumers)

### Setup

```bash
# 1. Install dependencies (from workspace root)
pnpm install

# 2. Set environment variables
export PEOPLE_DATABASE_URL="postgresql://user:pass@localhost:5432/people_svc"

# 3. Run database migrations (if using Drizzle Kit)
#    (Migrations are managed at workspace level — check root package.json)
# cd ../.. && pnpm exec drizzle-kit push --config services/people-svc/drizzle.config.ts

# 4. Start in dev mode
pnpm --filter @Opseron/people-svc dev

# 5. Verify
curl http://localhost:3010/api/notifications/health
# → { "status": "ok", "service": "people-svc" }
```

### Running Tests

```bash
# Type check
pnpm --filter @Opseron/people-svc typecheck

# Build
pnpm --filter @Opseron/people-svc build
```

---

## Dependencies

### Production Dependencies
| Package | Purpose |
|---------|---------|
| `@Opseron/kafka-client` | Kafka producer/consumer abstractions |
| `@Opseron/shared` | Shared utilities (tracing, createService, observability, errorResponse, middleware) |
| `@opentelemetry/api` | OpenTelemetry tracing API |
| `@opentelemetry/exporter-trace-otlp-http` | OTLP HTTP trace exporter |
| `@opentelemetry/instrumentation-express` | Express auto-instrumentation |
| `@opentelemetry/instrumentation-http` | HTTP auto-instrumentation |
| `@opentelemetry/instrumentation-ioredis` | Redis auto-instrumentation |
| `@opentelemetry/instrumentation-kafkajs` | Kafka auto-instrumentation |
| `@opentelemetry/instrumentation-pg` | PostgreSQL auto-instrumentation |
| `@opentelemetry/resources` | Resource detection |
| `@opentelemetry/sdk-node` | Node.js SDK |
| `@opentelemetry/sdk-trace-base` | Base trace SDK |
| `@opentelemetry/semantic-conventions` | Semantic conventions |
| `drizzle-orm` | PostgreSQL ORM |
| `drizzle-zod` | Zod schema generation from Drizzle |
| `express` | HTTP framework (v5) |
| `handlebars` | Email template rendering |
| `ioredis` | Redis client |
| `kafkajs` | Kafka client |
| `nodemailer` | Email sending |
| `pdfkit` | PDF generation (payslips) |
| `pg` | PostgreSQL driver |
| `pino` | Logging |
| `zod` | Schema validation |

### Dev Dependencies
| Package | Purpose |
|---------|---------|
| `@types/express` | Express type definitions |
| `@types/node` | Node.js type definitions |
| `@types/nodemailer` | Nodemailer type definitions |
| `@types/pdfkit` | PDFKit type definitions |
| `@types/pg` | pg type definitions |
| `esbuild` | Bundler |
| `tsx` | TypeScript execution (dev mode) |
| `typescript` | TypeScript compiler |
