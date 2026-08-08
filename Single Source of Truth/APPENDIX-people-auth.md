# Appendix — people-svc (port 3010) · auth-service-go (port 3001)

## people-svc — mounts: `/api/collaboration`, `/api/collab`, `/api/notifications`, `/api/hr`, `/api/users`

### `/api/users` (also mirrored at `/api/users/profiles`) — src/routes/users/
GET /me · PUT /me · PATCH /me · POST /invite · POST /accept-invite
GET /teams · POST /teams · GET /teams/hierarchy · GET /teams/:teamId · PATCH /teams/:teamId
POST /teams/:teamId/members · DELETE /teams/:teamId/members/:memberId · DELETE /teams/:teamId
GET / · POST / · GET /usage
GET /me/preferences · PATCH /me/preferences · GET /:userId/preferences · PATCH /:userId/preferences
GET /:userId · GET /:userId/teams · GET /:userId/activity · PUT /:userId · PATCH /:userId · DELETE /:userId
GET /search  (gateway search fan-out, module "hr")

### `/api/hr` — src/routes/hr/
Inline named routes (before sub-routers):
GET /positions/open · GET /employees/recent-hires · GET /settings · PATCH /settings
GET /stats/headcount · GET /stats/open-positions · GET /stats/turnover · GET /stats/departments
GET /stats/hiring-trend · GET /stats/headcount-trend · GET /stats/by-department
GET /stats/recruitment-funnel · GET /stats/tenure-distribution · GET /stats/satisfaction
GET /stats/review-completion · GET /stats · GET /leave/pending · GET /events (stub)
GET /stats/turnover-trend · GET /leave/distribution · GET /performance/upcoming-reviews
GET /recruitment/funnel · GET /stats/attendance · GET /stats/leave/usage · GET /stats/training · GET /stats/assets
GET /employees/:id/lifecycle · GET /internal/deleted-employees · GET /internal/audit/employee/:employeeId
Sub-routers:
- **employees**: GET /employees · GET /employees/stats · GET /employees/:id · POST /employees · PATCH /employees/:id
  GET /employees/stats/headcount-trend · /stats/by-department · /stats/recruitment-funnel · /stats/tenure-distribution
  /stats/satisfaction · /stats/review-completion · /stats/turnover
- **employeeDetails**: GET/POST /employees/:employeeId/emergency-contacts · PATCH /emergency-contacts/:id · DELETE /emergency-contacts/:id
  GET/POST /employees/:employeeId/professional · PATCH /professional/:id · DELETE /professional/:id
  GET/POST /employees/:employeeId/bank-accounts · PATCH /bank-accounts/:id · DELETE /bank-accounts/:id
  POST /employees/:id/transfer · DELETE /employees/:id · POST /employees/:id/restore
- **recruitment**: GET/PATCH/DELETE /job-postings/:id · POST /job-postings · POST /job-postings/:id/approve|reject
  GET/POST /job-templates · GET /job-templates/:id · PATCH/DELETE /job-templates/:id
  GET /applicants · GET /applicants/board · GET /applicants/:id · POST /applicants · PATCH /applicants/:id/stage
- **timeManagement**: GET/POST /leave-requests · GET /employees/:employeeId/leave-requests · GET /employees/:employeeId/leave-balances
  POST /employees/:employeeId/leave-balances/override · GET /leave-balances · PATCH /leave-requests/:id
  GET /leave-requests/:id/approvals · POST /leave-requests/:id/cancel
  GET/POST/GET /:id/PATCH/DELETE /attendance · POST /attendance/clock-in|clock-out
  GET/POST/PATCH /timesheets/:id · POST /timesheets/:id/submit|approve|reject
- **performance**: GET /performance-reviews · GET /employees/:employeeId/performance-reviews · POST /performance-reviews
  PATCH /performance-reviews/:id · GET/POST /review-templates · GET/PATCH/DELETE /review-templates/:id
  GET/POST /performance-reviews/:id/assignments · PATCH /performance-reviews/:id/assignments/:assignmentId
  POST /performance-reviews/:id/submit · POST /performance-reviews/:id/promotion
  GET/POST /goals · GET/PATCH/DELETE /goals/:id · GET/POST /one-on-ones · GET/PATCH/DELETE /one-on-ones/:id
  GET/POST /kpis · PATCH/DELETE /kpis/:id
- **payroll** (also `/payroll-runs` alias): GET /payroll/summary · GET /payroll/payroll-runs · GET /payroll · POST /payroll/payroll-runs
  GET /payroll/payroll-runs/:id · GET /payroll/payroll-runs/:id/versions
  POST /payroll/payroll-runs/:id/submit|approve|reject|void|lock|unlock|reprocess · GET /payroll/payroll-runs/:id/bank-file
  POST /payroll/payroll-runs/:id/process · POST /payroll/payroll-runs/:id/mark-paid
  GET /payroll/payslips · GET /payroll/payslips/:id · GET /payroll/payslips/:id/pdf
  GET /payslips · GET /payslips/:id · GET /payslips/:id/pdf
- **deductionRules**: GET/POST /deduction-rules · PATCH/DELETE /deduction-rules/:id
- **departments**: GET/POST /departments · GET /departments/tree · GET /departments/:id/history · GET /departments/:id/employees · PATCH/DELETE /departments/:id
- **contracts**: GET/POST /employees/:employeeId/contracts · PATCH/DELETE /contracts/:id · GET/POST /benefits
  PATCH/DELETE /benefits/:id · GET/POST /employees/:employeeId/benefits · DELETE /employees/:employeeId/benefits/:enrollmentId
  POST /internal/check-expiring-contracts
- **leaveAccrual**: GET/POST /leave-accrual-rules · PATCH/DELETE /leave-accrual-rules/:id · POST /internal/leave-accrual/process
- **csvImport**: POST /csv-import/employees
- **documents**: GET/POST /employees/:employeeId/documents · PATCH/DELETE /documents/:id · GET /internal/documents-expiring
- **interviews**: POST/GET /interviews · GET/PATCH/DELETE /interviews/:id · POST|GET /interviews/:id/feedback
- **offers**: POST/GET /offers · GET/PATCH/DELETE /offers/:id · POST /offers/:id/submit|approve|send|accept|reject|withdraw|letter
- **orgStructure**: /business-units GET/tree/GET :id/PATCH :id/DELETE :id · /positions GET/tree/GET :id/PATCH :id/DELETE :id
  /reporting-lines GET/POST/PATCH :id · /cost-centers GET/POST/GET :id/PATCH :id/DELETE :id
- **timeConfig**: /shifts · /holidays (+ /upcoming) · /overtime-requests · /attendance-corrections (+ approve|reject)
- **leaveConfig**: /leave-types · /leave-blackout-periods (GET/POST + :id PATCH/DELETE)
- **benefits**: GET/POST /benefits · GET /benefits/eligible · GET/PATCH/DELETE /benefits/:id
  GET/POST /employees/:employeeId/benefits · POST /employees/:employeeId/benefits/:enrollmentId/cancel|approve
- **learning**: /training-courses CRUD + :id/enrollments + :id/done · /learning-paths CRUD · /certifications CRUD + :id/renew
  GET /certifications/expiring · GET /employees/:id/skill-matrix
- **salaryComponents**: GET/POST /salary-components · :id GET/PATCH/DELETE
- **payrollAdjustments**: GET/POST /payroll-adjustments · :id GET/PATCH/DELETE
- **assets**: /employee-assets CRUD + :id/history|transfer|return|damage · GET /employees/:employeeId/assets
  POST /employees/:employeeId/offboarding/recover-assets
- **selfService** (`/api/hr/me`): GET /me/profile · GET/POST /me/leave-requests · GET /me/attendance · POST /me/clock-in|clock-out
  GET /me/payslips(+:id/pdf) · GET /me/trainings · GET /me/certifications · GET /me/assets · GET /me/documents
  GET /me/performance-reviews · GET /me/data
- **hrReports**: GET /reports/headcount.csv · GET /reports/leave.csv · GET /reports/turnover.csv
- **search**: GET /search

### `/api/notifications` — src/routes/notifications/
GET /stream (SSE) · GET /internal/events/dlq · POST /internal/events/dlq/:id/replay
GET /email/open/:trackingId · GET /email/click
GET /stats/sent-today · GET /stats/delivery-rate · GET /stats/open-rate · GET /stats/failed
GET /stats/by-channel · GET /stats/delivery-trend · GET /recent · GET /failed (stub)
GET /subscriptions · GET /health · GET /unsubscribe · POST /unsubscribe
GET / · GET /unread-count · GET /count · POST /send · PUT /:id/read · PUT /read-all · PATCH /read-all · DELETE /
GET /by-type/:type · GET /notification-preferences · PATCH /notification-preferences
GET /preferences · PUT /preferences · GET /settings · PATCH|PUT /settings · POST /send-email · POST /emit
POST /internal/archive-old · POST /internal/notify-admins · POST /internal/digest/send · GET /dev/email-preview
GET /digest-schedules · PUT /digest-schedules · POST /internal/digest/run
GET /:id · DELETE /:id · PATCH /:id · POST /push/subscribe

### `/api/collaboration` (+ `/api/collab` alias) — src/routes/collab/
GET /stats/active-rooms · ... /stats/engagement-breakdown (stub zeros) · GET /rooms · GET /files · GET /files/recent · GET /threads/unread (stub)
GET /stream (SSE) · POST /presence · GET /presence/:entityType/:entityId
GET/POST /comments · PATCH/PUT/DELETE /comments/:id · GET/POST /activity · GET /activity/global
GET /mentions · PATCH /mentions/read-all · PATCH /mentions/:id
GET /threads/:entityType/:entityId · POST /threads/:entityType/:entityId/comments · POST /mentions
POST /presence/:entityType/:entityId/join|heartbeat|leave · GET /presence/:entityType/:entityId
GET /feed/:entityType/:entityId · POST /feed · POST /graph/edges · GET /graph/nodes/:type/:id · GET /graph/timeline/:type/:id
GET /internal/events/dlq · POST /internal/events/dlq/:id/replay

## auth-service-go — 199 routes (Gin radix tree; no ordering hazards)
### health/infra
GET /healthz · GET /metrics · GET /.well-known/jwks.json · POST /test-case-insensitive
### tenants & branches
POST /tenants · POST /tenants/sandbox · GET /tenants/available · GET /tenants/current · PATCH /tenants/current
GET /tenants/resolve-by-host · GET /tenants/onboarding · PATCH /tenants/onboarding
GET /tenants/domains · POST /tenants/domains · PATCH /tenants/domains/:id · DELETE /tenants/domains/:id
POST /tenants/domains/:id/reverify · POST /tenants/domains/:id/verify
GET /tenants/branches · GET /tenants/branches/tree · POST /tenants/branches · PATCH /tenants/branches/:id · DELETE /tenants/branches/:id
GET /tenants/branches/:id/users · POST /tenants/branches/:id/users · DELETE /tenants/branches/:id/users/:userId
GET /tenants/branches/:id/subtree · GET /tenants/branches/:id/ancestors · GET /tenants/branches/:id/effective-users
GET /branches · GET /branches/tree · POST /branches · PATCH /branches/:id · DELETE /branches/:id
GET /branches/:id/users · POST /branches/:id/users · DELETE /branches/:id/users/:userId
GET /branches/:id/subtree · GET /branches/:id/ancestors · GET /branches/:id/effective-users · GET /tenants/:slug
### auth core
POST /register · POST /login · GET /refresh · POST /verify · DELETE /logout · POST /forgot-password
GET /reset-password/validate · POST /reset-password · POST /change-password · POST /change-expired-password
POST /resend-verification · POST /verify-email · POST /password-strength
POST /lock-screen/set-pin · verify-pin · forgot-pin · clear-pin
POST /passwordless/request · POST /passwordless/verify
### SSO / OAuth2
POST/GET/DELETE /sso/configure · GET /sso/metadata · GET /sso/login · POST /sso/callback
GET /oauth/authorize · GET /oauth/callback
### user / session / module roles
GET /me · GET /me/branches · GET /users/:userId/context · PATCH /users/:userId/role
GET /users/me/preferences · PATCH /users/me/preferences · PATCH /users/me/language
GET /users/module-roles · GET /users/:userId/module-roles · PUT /users/:userId/module-roles/:moduleId
DELETE /users/:userId/module-roles/:moduleId · GET /sessions · DELETE /sessions/:id · POST /sessions/revoke-others
### MFA
POST /mfa/enroll · /mfa/verify · /mfa/disable · /mfa/recovery-codes · /mfa/challenge · /mfa/authenticate
### admin / custom roles
POST /admin/users/:userId/revoke-sessions · POST /admin/tenants/:tenantId/revoke-all-sessions
GET/POST /admin/roles · PATCH/DELETE /admin/roles/:roleName
POST /admin/roles/:roleName/assign|unassign|inherit · POST /admin/role-hierarchy
### favorites / security
GET/POST /favorites · DELETE /favorites/:itemId · GET /security-settings · PATCH /security-settings
### invites
POST/GET /invites · DELETE /invites/:id · POST /invites/accept
### ABAC / permissions / field-security
POST /abac/evaluate · GET/POST /abac/policies · PATCH/DELETE /abac/policies/:id
GET /abac/user-attributes/:userId · PUT/DELETE /abac/user-attributes/:userId/:key
POST /permissions/check · GET/POST /permissions/policies · PATCH/DELETE /permissions/policies/:id
GET/POST /permission-policies · PATCH/DELETE /permission-policies/:id  (alias)
POST /field-security/evaluate · GET/POST /field-security/policies · PATCH/DELETE /field-security/policies/:id
### audit
GET /audit · /audit/verify · /audit/export · /audit/s3-index · /audit/merkle/proof · /audit/merkle/roots
GET /audit/alerts · POST /audit/alerts/:id/acknowledge
POST /internal/audit · POST /api/v1/auth/audit/internal · POST /api/v1/auth/internal/audit
POST /internal/audit/enforce-retention · POST /internal/audit/run-alert-detection
GET /audit/legal-hold · PUT /audit/legal-hold
### events / dashboard / billing
POST /internal/events/publish · GET /internal/events · GET /internal/events/:id
GET /dashboard/layout · PUT /dashboard/layout
GET /billing/plans · POST /billing/setup-intent · POST /billing/create-subscription · GET /billing/subscription
POST /billing/update-seats · POST /billing/upgrade-plan · GET /billing/invoices · POST /billing/update-payment-method
POST /billing/cancel-subscription · POST /billing/webhook
### grants / cross-branch
POST/GET /grants · GET/DELETE /grants/:id · POST /grants/check · POST /grants/cleanup
POST/GET /grants/cross-branch · GET/DELETE /grants/cross-branch/:id · POST /grants/cross-branch/check · POST /grants/cross-branch/effective
### resource sharing / departments
POST /api/v1/branches/:branchID/share · DELETE /api/v1/branches/:branchID/share/:shareID
GET /api/v1/branches/:branchID/shared-to-me · GET /api/v1/resources/shared
GET/POST /api/v1/branches/:branchID/departments · GET/PATCH/DELETE /api/v1/branches/:branchID/departments/:deptID
GET/POST /api/v1/branches/:branchID/departments/:deptID/members · PATCH/DELETE /api/v1/branches/:branchID/departments/:deptID/members/:userID
### provisioning / impersonation / internal
POST /api/v1/tenants (provision) · GET /api/v1/tenants/resolve · GET /api/v1/tenants/:id/backup · POST /api/v1/tenants/:id/backup
POST /api/v1/admin/impersonate/start · POST /api/v1/admin/impersonate/stop
GET /internal/tenants/active · POST /internal/tenants/provision · POST /internal/tenants/:id/deprovision · GET /internal/tenants/:id/provision-status
POST /internal/admin/users · DELETE /internal/admin/users/:userId · POST /internal/admin/users/:userId/revoke-sessions