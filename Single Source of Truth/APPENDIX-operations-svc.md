# Appendix — operations-svc (port 3007)

Mounts: `/api/projects`, `/api/tickets`, `/api/workflows`, `/api/mrp` (+ `/healthz`).
There is NO `/api/service` mount in this service.

## `/api/projects` — src/routes/projects/
### index.ts top-level
GET /milestones/upcoming  (also dup in vendored milestones.ts:88 — index wins)

### /search → vendored/project-service/routes/search.ts
GET /search

### /:id/time-entries · gantt · budget · resources · risks · change-requests · dependencies · burn-snapshots · task-comments
GET /:id/time-entries
GET /:id/gantt
GET /:id/budget · PUT /:id/budget · PATCH /:id/budget
GET /:id/resources · POST /:id/resources
GET /:id/risks · POST /:id/risks · PATCH /:id/risks/:riskId · DELETE /:id/risks/:riskId
GET /:id/change-requests · POST /:id/change-requests · PATCH /:id/change-requests/:crId · DELETE /:id/change-requests/:crId
GET /:id/dependencies · POST /:id/dependencies · DELETE /:id/dependencies/:dependencyId
GET /:id/burn-snapshots · POST /:id/burn-snapshots
GET /:id/task-comments/:taskId/comments · POST /:id/task-comments/:taskId/comments
PATCH /:id/task-comments/:taskId/comments/:commentId · DELETE /:id/task-comments/:taskId/comments/:commentId

### /milestones
GET /milestones · POST /milestones · GET /milestones/upcoming · GET /milestones/:id · PATCH /milestones/:id · DELETE /milestones/:id

### /tasks
GET /tasks · POST /tasks · GET /tasks/overdue · GET /tasks/:id · PATCH /tasks/:id · DELETE /tasks/:id · POST /tasks/:id/time-entries

### vendored project router (mounted at /) — vendored/project-service/routes/projects.ts
GET /tasks · PUT /:projectId/tasks/:taskId · PATCH /:projectId/tasks/:taskId · DELETE /:projectId/tasks/:taskId
GET / · POST / · GET /search
POST /:id/team · DELETE /:id/team/:memberId
POST /internal/auto-provision · POST /internal/cost-entries/labor
GET /:id/cost-entries · POST /:id/cost-entries · DELETE /:id/cost-entries/:entryId
GET /:id/profitability · GET /resources/assignments
GET /tasks/:taskId/time-logs · POST /tasks/:taskId/time-logs
GET /health-distribution · GET /templates · POST /templates · POST /from-template
GET /stats · GET /stats/by-status · GET /stats/budget-utilization · GET /stats/resource-utilization
GET /stats/task-trend · GET /stats/milestone-summary · GET /stats/hours-by-member · GET /stats/on-time-delivery
GET /events · GET /stats/status · GET /stats/completion · GET /stats/team-utilization · GET /stats/hours-trend
GET /at-risk · GET /resources/allocation · GET /export
GET /:id · PUT /:id · PATCH /:id · DELETE /:id
GET /:id/milestones · POST /:id/milestones · PATCH /:id/milestones/:milestoneId · PUT /:id/milestones/:milestoneId/complete · DELETE /:id/milestones/:milestoneId
GET /:id/tasks · POST /:id/tasks · GET /:id/team
GET /tasks/stats · GET /milestones/stats   (2-seg, safe after /:id)

## `/api/tickets` — src/routes/tickets/
### apiRouter (root, vendored/ticket-service/routes/api.ts)
GET /settings · PATCH /settings
GET /stats · GET /stats/resolution · GET /stats/csat · GET /stats/by-priority · GET /stats/critical-alerts
GET /stats/pending · GET /stats/network-uptime · GET /stats/mttr · GET /stats/sla-compliance
GET /stats/incidents-by-severity · GET /stats/system-status · GET /stats/agent-performance
GET /agent-workload · GET /recent · GET /metrics/uptime · GET /metrics/system-status
GET /metrics/resolution-time · GET /metrics/agent-workload · GET /metrics/security-vulnerabilities
GET /sla/compliance-rate
POST /:id/csat · GET /:id/csat · GET /search
### ticketsRouter root (vendored/ticket-service/routes/tickets.ts)
GET /sla-breaches · GET /sla-warnings · GET / · POST / · POST /portal/:tenantSlug · GET /portal/:tenantSlug/:token
DELETE /sla-policies/:id · GET /sla-policies · PUT /sla-policies · PATCH /sla-policies/:id
GET /escalation-rules · POST /escalation-rules · PATCH /escalation-rules/:ruleId · DELETE /escalation-rules/:ruleId
GET /templates · POST /templates · PATCH /templates/:templateId · DELETE /templates/:templateId
GET /portal-config · PUT /portal-config · PATCH /portal-config · GET /portal-config/comments
POST /bulk · PATCH /:id/resolve-with-article
GET /canned-responses · POST /canned-responses · PATCH /canned-responses/:crId · DELETE /canned-responses/:crId
GET /export · GET /:id · PUT /:id · PATCH /:id · DELETE /:id
POST /:id/escalate · GET /:id/revisions · GET /:id/comments · POST /:id/comments
PATCH /:id/comments/:commentId · DELETE /:id/comments/:commentId · POST /:id/portal-reply
POST /portal/deflect · POST /:id/auto-categorize
GET /stats/trend · GET /stats/resolution-by-category · GET /stats/avg-resolution-time · GET /stats/first-contact-resolution
### /sla-policies (dedicated router) · /search · /internal · /email-threads
GET /sla-policies · POST /sla-policies · PUT /sla-policies · PATCH /sla-policies/:id · DELETE /sla-policies/:id  (same paths as above — apiRouter wins)
GET /search
GET /internal/accounts/:accountId/ticket-stats · GET /internal/stats/sla
GET /email-threads/:ticketId/email-threads · POST /email-threads/:ticketId/email-threads

### Tickets notes (support domain fix wave 2026-08-05)
- **Strict-uuid create fix**: drizzle-zod renders `uuid()` with a strict RFC-4122 regex
  (version `[1-8]` / variant `[89abAB]`). The default tenant id
  `00000000-0000-0000-0000-000000000001` has version/variant 0, so every
  `createInsertSchema()` parse that included `tenantId` failed with
  "Invalid UUID" (HTTP 400). The 6 insert schemas (`insertTicketSchema`,
  `insertCommentSchema`, `insertSlaPolicySchema`, `insertEscalationRuleSchema`,
  `insertTicketTemplateSchema`, `insertCannedResponseSchema`) now OMIT
  `tenantId` (and `reportedById` for tickets); handlers re-inject it from the
  trusted `x-tenant-id` header at insert time. `POST /` (ticket create)
  requires `x-user-id` (400 otherwise).
- **Portal reply now works**: `POST /:id/portal-reply` is a public path; the
  portal sends `authorId: "customer"`, which the old `author_id UUID NOT NULL`
  rejected (22P02 → 500). `author_id` is now nullable (migration
  `043_ops_ticket_comments_author_nullable.sql`, init.sql + lib/db parity); the
  route coerces a non-UUID `authorId` to NULL.
- **requireAudit crash fix** (`@Opseron/shared` `requireAudit.ts`): the global
  auto-audit wrapper read `req.params["id"]` which is `undefined` on routes
  without `:id` (e.g. `POST /`) on the error/final-handler path → uncaught
  TypeError crashed operations-svc (container crash-loop → gateway 503).
  Now `(req.params ?? {})["id"]`.
- **Role unification** (migration `042_ops_svc_user_profiles_grant.sql`): all
  vendored db.ts resolve `OPERATIONS_DATABASE_URL || DATABASE_URL` (single
  `svc_operations` role); grant added for the mrp `user_profiles` join.

## `/api/workflows` — src/routes/workflows/
### root — vendored/workflow-service/routes/workflows.ts
GET / · GET /stats/summary · GET /work-items · GET /timeline · POST /
GET /:id/runs · GET /:id/stats · GET /:id/runs/:runId/logs · POST /:id/run · POST /:id/test
GET /instances/:instanceId · POST /instances/:instanceId/pause · POST /instances/:instanceId/resume
POST /instances/:instanceId/cancel · POST /approvals/:pendingId/approve · POST /approvals/:pendingId/reject
POST /:id/execute · GET /:id/instances · GET /:id · PATCH /:id · DELETE /:id
GET /:id/versions · GET /:id/versions/:versionNum · POST /:id/versions/:versionId/restore · POST /:id/rollback
GET /:id/executions · GET /:id/executions/:execId · POST /:id/executions/:execId/retry
PUT /:id/trigger-config · PUT /:id/actions · PUT /:id/conditions · POST /:id/activate · POST /:id/deactivate
### internal (internal gate)
POST /internal/rules-seed/rules/seed · DELETE /internal/rules-seed/rules/seed
POST /internal/events/events · POST /internal/trigger
GET /internal/events/dlq · POST /internal/events/dlq/:id/replay · POST /internal/events/dlq/:id/retry · DELETE /internal/events/dlq/:id

## `/api/mrp` — src/routes/mrp/
### index.ts direct
GET /search · GET /stats/efficiency · GET /stats/wip · GET /stats/on-time-delivery
GET /stats/materials/shortages · GET /stats/alerts/supply-chain · GET /stats/inventory-turns
GET /stats/capacity/utilization · GET /stats/production-schedule · GET /stats/demand-forecast
GET /quality-metrics · GET /defects-pareto · GET /capacity-planning
(write guard on PATCH/POST for mrp_work_orders; DELETE needs delete perm)
### /work-centers (+ /routings) — vendored/mrp-service/routes/workCenters.ts
GET /work-centers · POST /work-centers · GET /work-centers/:id · PATCH /work-centers/:id · DELETE /work-centers/:id
GET /routings · POST /routings · GET /routings/:id · PATCH /routings/:id · DELETE /routings/:id
POST /routings/:id/operations · PATCH /routings/:id/operations/:opId · DELETE /routings/:id/operations/:opId
### /work-orders
GET /work-orders · POST /work-orders · PATCH /work-orders/:id · GET /work-orders/:id/operations
GET /work-orders/:id/time-logs · POST /work-orders/:id/time-logs · GET /work-orders/:id
POST /work-orders/:id/approve · /release · /cancel · /complete · /pause · /resume · /block · /unblock · /close · /transitions
GET /work-orders/:id/materials · POST /work-orders/:id/materials/issue · POST /work-orders/:id/materials/backflush
POST /work-orders/:id/outputs · GET /work-orders/:id/outputs · GET /work-orders/:id/status-history
### /quality-inspections · /defects · /ncrs · /capa · /inspection-plans
GET /quality-inspections · POST /quality-inspections · GET /quality-inspections/:id
GET /quality-inspections/:id/defects · POST /quality-inspections/:id/defects · PATCH /quality-inspections/:id · DELETE /quality-inspections/:id
GET /defects · GET /defects/rate · PATCH /defects/:id
GET /ncrs · POST /ncrs · GET /ncrs/:id · PATCH /ncrs/:id · POST /ncrs/:id/status · DELETE /ncrs/:id
GET /capa · POST /capa · GET /capa/:id · PATCH /capa/:id · POST /capa/:id/status
GET /inspection-plans · POST /inspection-plans · PATCH /inspection-plans/:id · DELETE /inspection-plans/:id
### /mrp-runs · /capacity + /materials · /boms · /capacity-calendars · /costing + /analytics · /dlq
GET /mrp-runs · GET /mrp-runs/demand-forecast-inputs · POST /mrp-runs · GET /mrp-runs/:id
GET /mrp-runs/:id/planned-orders · POST /mrp-runs/:id/planned-orders/:orderId/convert
GET /mrp-runs/:id/cost-summary · POST /internal/mrp/refresh-demand (internal)
GET /capacity/utilization · GET /capacity/shortages · GET /materials/utilization · GET /materials/shortages
GET /boms · POST /boms · GET /boms/by-product/:skuId · GET /boms/:id/versions · POST /boms/:id/versions
GET /boms/:id/full · GET /boms/:id/substitutes · POST /boms/:id/substitutes · DELETE /boms/:id/substitutes/:subId
GET /boms/:id/approvals · POST /boms/:id/approvals · PATCH /boms/:id/approvals/:approvalId
GET /boms/:id · PATCH /boms/:id · POST /boms/:id/activate · POST /boms/:id/clone · POST /boms/:id/items
PATCH /boms/:id/items/:itemId · DELETE /boms/:id/items/:itemId · POST /boms/:id/explode
GET /capacity-calendars · POST /capacity-calendars · PUT /capacity-calendars/:id
POST /capacity-calendars/:id/exceptions · DELETE /capacity-calendars/:id/exceptions/:exceptionId
GET /costing/work-orders/:id · GET /costing/analytics · GET /costing/variance · GET /costing/cost-trend
GET /costing/production · GET /costing/scrap
GET /analytics/work-orders/:id · GET /analytics/analytics · GET /analytics/variance · GET /analytics/cost-trend
GET /analytics/production · GET /analytics/scrap
GET /dlq · POST /dlq/:id/replay · DELETE /dlq/:id