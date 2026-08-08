# ADR-008: Enterprise Audit System

**Status**: PROPOSED  
**Date**: 2026-07-30  
**Author**: Agent 1.3 — Audit Architect  

## Context

Current audit implementation spans two locations:
1. **auth-service-go**: Immutable SHA-256 hashed audit log for state-changing requests (middleware + audit endpoints)
2. **compliance-service**: Append-only audit log with DB triggers preventing UPDATE/DELETE

**Gaps identified**:
- Audit logs stored in the same PostgreSQL database as transactional data — DB admin can modify
- No separate immutable audit store (e.g., append-only file, separate DB, or external service)
- No centralized audit across all services (only auth-service captures all requests)
- Compliance audit and auth audit are separate systems with different schemas
- No real-time alerting on suspicious audit patterns
- No legal hold support for audit records
- Audit log retention policy not defined

## Decisions

### 1. Centralized Audit Store

**Decision**: Create a dedicated audit store separate from transactional databases.

**Architecture**:
```
Service → Internal Audit API → auth-service-go → Centralized Audit Store
                                                      ├── PostgreSQL (current — single DB)
                                                      ├── Append-only table (current — SHA-256 hashed)
                                                      └── S3-compatible Object Storage (target — immutable)
```

**Target store**: Write audit logs to Oracle S3-compatible Object Storage (already integrated for file storage) as **append-only JSON lines files** (`.auditlog`), organized by `tenant_id/year/month/day/`.

- **Format**: Newline-delimited JSON with schema-enforced fields
- **Immutable**: S3 Object Lock (Write-Once-Read-Many) for compliance-grade immutability
- **Index**: PostgreSQL table `audit_log_index` with searchable fields + pointer to S3 object
- **Retention**: 7 years (configurable per tenant tier)

### 2. Standardized Audit Event Schema

**Decision**: All services emit audit events using the same schema.

```typescript
interface AuditEvent {
  version: "1.0";
  id: string;                        // UUID v4
  timestamp: string;                 // ISO 8601
  tenantId: string;
  userId: string;
  sessionId: string;
  action: string;                    // "lead.created", "invoice.paid", "user.login"
  resourceType: string;              // "lead", "invoice", "user"
  resourceId: string;
  outcome: "success" | "failure" | "denied";
  severity: "info" | "warning" | "critical";
  changes?: {                        // before/after for mutations
    field: string;
    oldValue: unknown;
    newValue: unknown;
  }[];
  metadata: Record<string, unknown>; // IP, user-agent, request-id, etc.
  contentHash: string;               // SHA-256 of all fields above
}
```

### 3. Audit Coverage by Domain

| Domain | Actions to Audit | Current | Target |
|--------|-----------------|---------|--------|
| Auth | login, logout, register, password change, MFA enroll, SSO login | ✅ Full | ✅ Full |
| Auth | session revocation, permission changes, role changes | ⚠️ Partial | ✅ Full |
| CRM | lead/opportunity/account/contact CRUD | ❌ Missing | ✅ Full |
| CRM | stage changes, ownership reassignment | ❌ Missing | ✅ Full |
| Finance | invoice create/pay/cancel, payment received | ❌ Missing | ✅ Full |
| Finance | journal entry approval, budget override | ❌ Missing | ✅ Full |
| HR | employee create/update/terminate, payroll run | ❌ Missing | ✅ Full |
| HR | role/permission changes | ❌ Missing | ✅ Full |
| Tickets | ticket create/update/close, SLA breach | ❌ Missing | ✅ Full |
| Config | custom field changes, workflow changes, approval config | ❌ Missing | ✅ Full |
| Compliance | DSAR requests, consent changes, data erasure | ✅ Partial | ✅ Full |
| Platform | API key create/revoke, webhook config, integration config | ❌ Missing | ✅ Full |
| All | All denied access attempts (RBAC/ABAC denials) | ⚠️ Partial | ✅ Full |

### 4. Audit Event Emission

**Decision**: Every service emits audit events via Kafka topic `platform.audit`.

- **Producer**: Each service publishes `AuditEvent` to `platform.audit` topic
- **Consumer**: auth-service-go consumes `platform.audit` and writes to the centralized audit store
- **No direct DB writes**: Services never write audit logs directly to the database
- **Validation**: Schema registry validates all audit events before acceptance
- **Backup**: If Kafka is unavailable, services buffer audit events in-memory (max 1000) and flush when Kafka returns

### 5. Tamper Detection & Verification

**Current**: SHA-256 content hash per entry, `/audit/verify` endpoint recomputes hashes.

**Decision**: Extend to **Merkle-tree based** tamper detection.

- Every audit entry has a SHA-256 `contentHash` of its own content
- Every batch (1000 entries) has a parent hash: `SHA256(prevBatchHash + SHA256(contentHash[0] + ... + contentHash[999]))`
- Root hash published to a smart contract or S3 with signed checkpoint
- Verification endpoint checks the full Merkle chain
- On detected tampering: alert, isolate affected entries, generate compliance report

### 6. Audit Query & Export

**Endpoints**:
- `GET /api/audit` — Search with filters: `tenantId`, `userId`, `resourceType`, `resourceId`, `action`, `dateFrom`, `dateTo`, `severity`, `outcome`, cursor-based pagination
- `GET /api/audit/:id` — Single entry detail (including S3 object location)
- `GET /api/audit/export` — Export filtered results as CSV/JSON/PDF
- `GET /api/audit/verify` — Tamper detection report
- `GET /api/audit/stats` — Aggregated stats (actions per day, top users, top resources)

**Special queries**:
- "Who accessed this customer?" → `resourceType=crm_account&resourceId={id}`
- "Who changed this invoice?" → `resourceType=finance_invoice&resourceId={id}`
- "Who approved this purchase?" → `action=procurement_po.approved&resourceId={id}`
- "Reconstruct an attack" → filter by `userId` + `dateRange` + list all actions chronologically

### 7. Retention & Archival

| Tier | Retention | Storage | Archival |
|------|-----------|---------|----------|
| Free | 90 days | PostgreSQL only | No archival |
| Starter | 1 year | PostgreSQL + S3 | After 90 days → S3 |
| Growth | 3 years | PostgreSQL + S3 | After 6 months → S3 |
| Enterprise | 7 years (or custom) | S3 with Object Lock | After 90 days → S3 with WORM |

### 8. Alerting on Suspicious Patterns

Real-time detection (via Kafka stream processing):

| Pattern | Severity | Action |
|---------|----------|--------|
| 5+ denied accesses in 1 minute | Warning | Notify user, log |
| 10+ denied accesses in 5 minutes | Critical | Notify admin, temporary lock |
| Login from new device + location | Info | Notify user |
| Bulk export of records (>100 in 1 min) | Warning | Notify admin |
| Permission change by non-admin (denied) | Info | Log |
| Audit log verification failure | Critical | Notify CISO, isolate affected |
| Access outside business hours (midnight–5am) | Info | Log for review |

## Implementation Plan

| Step | Time | Dependencies |
|------|------|-------------|
| 1. Unified audit event schema + registry | 2 days | ADR-003 schema registry |
| 2. Kafka topic `platform.audit` + consumer in auth-service-go | 2 days | Kafka |
| 3. Audit event emission from all services (shared library) | 5 days | Step 1-2 |
| 4. S3 immutable store + Object Lock config | 3 days | Oracle S3 access |
| 5. Merkle-tree tamper detection | 3 days | Step 1 |
| 6. Retention policy enforcement job | 2 days | Step 4 |
| 7. Alerting engine (Kafka stream + Prometheus alerts) | 4 days | Step 1-2 |
| 8. Audit dashboard (frontend) | 3 days | Step 3 |

## Consequences

- +Immutable audit store that satisfies SOC 2, ISO 27001, and GDPR requirements
- +Single query interface for all audit events across services
- +Suspicious activity detection enables proactive security
- -S3 Object Lock adds storage cost (mitigated by tier-based retention)
- -Kafka dependency for audit means events are at-least-once (not exactly-once)
- -All services must be instrumented to emit audit events (migration effort)
