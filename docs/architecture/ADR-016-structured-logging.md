# ADR-016: Structured Logging & Tracing

**Status**: PROPOSED  
**Date**: 2026-07-30  
**Author**: Agent 4.2 — Logging Architect  

## Context

Current logging uses Pino for structured JSON logs, which is good. OpenTelemetry is configured for distributed tracing but may not cover all services completely. Gaps identified:

- Logs go to stdout only — no centralized log aggregation
- No correlation between logs across services (distributed tracing is partial)
- No Kafka consumer log correlation
- No workflow execution logs with correlation
- No user-action correlation across service boundaries
- No log retention policy
- No sensitive data redaction in logs

## Decisions

### 1. Log Correlation

**Decision**: Every log entry MUST include correlation IDs that link related events across services.

```typescript
interface LogContext {
  // Required — set at every entry point
  requestId: string;            // UUID, generated at API gateway
  traceId: string;              // OpenTelemetry trace ID
  spanId: string;               // OpenTelemetry span ID
  
  // Service context (set automatically)
  service: string;              // "sales-svc"
  serviceVersion: string;       // package.json version
  environment: string;          // "production" | "staging" | "development"
  
  // Request context (set by middleware)
  tenantId: string;
  userId: string;
  sessionId: string;
  branchId?: string;
  
  // Business context (set by business logic)
  entityType?: string;          // "lead"
  entityId?: string;            // UUID
  workflowId?: string;
  jobId?: string;
  
  // Correlation for async flows
  correlationId?: string;       // Links related async operations
  parentCorrelationId?: string; // Parent in the correlation chain
}
```

**Correlation propagation**:
```
HTTP Request:    requestId = X, traceId = T
  ↓
API Gateway:     requestId = X, traceId = T (propagated)
  ↓
Auth Service:    requestId = X, traceId = T (propagated via headers)
  ↓
Kafka Event:     requestId = X, correlationId = new UUID, parentCorrelationId = X
  ↓
Consumer Service: correlationId = from event, traceId = new trace (new span)
  ↓
Workflow Engine: correlationId = from event, workflowId = W-123
  ↓
Action Execution: correlationId = from event, stepId = S-1
```

### 2. Log Levels

**Decision**: Standardize log levels across all services.

| Level | Color | Purpose | Examples | Alert? |
|-------|-------|---------|----------|--------|
| `fatal` | Red | Service cannot continue | DB connection lost, port conflict, fatal error | 🔴 Yes |
| `error` | Orange | Operation failed, needs human attention | Query timeout, external API failure, security violation | 🔴 Yes |
| `warn` | Yellow | Something unexpected but recoverable | Retry attempt, deprecated endpoint called, slow query | 🟡 Conditional |
| `info` | Blue | Normal operation events | Request start/completion, entity created, job completed | ❌ No |
| `debug` | Gray | Detailed debugging info | Query parameters, intermediate values, cache decisions | ❌ No |
| `trace` | White | Very detailed (dev only) | Function entry/exit, loop iterations | ❌ No |

**Production defaults**: `info` level. `debug` enabled per-service via env var.

### 3. Log Categories

**Decision**: Logs are categorized for easier filtering.

| Category | Description | Level | Retention |
|----------|-------------|-------|-----------|
| `http` | HTTP request/response logs | info | 30 days |
| `db` | Database queries (slow only in production) | warn (slow) | 30 days |
| `cache` | Cache hit/miss/error | debug | 7 days |
| `kafka` | Kafka produce/consume/error | info | 30 days |
| `workflow` | Workflow execution steps | info | 90 days |
| `job` | Scheduled job execution | info | 30 days |
| `auth` | Authentication events | info | 90 days |
| `security` | Security-related events (denials, suspicious) | warn | 1 year |
| `audit` | Audit trail entries | info | 7 years |
| `integration` | External API calls | info | 30 days |
| `business` | Business operation details | info | 90 days |

### 4. Centralized Log Aggregation

**Decision**: Deploy Grafana Loki for centralized log aggregation.

**Architecture**:
```
Service → Pino (stdout JSON) → Promtail (daemonset) → Loki → Grafana
```

- **Promtail**: Deployed as a DaemonSet on k3s, reads container stdout logs
- **Loki**: Horizontally scalable log store (30-day retention, 7-year for audit/security)
- **Grafana**: Log exploration, dashboards, alerts

**Implementation priority**:
1. Deploy Loki + Promtail to k3s (Phase 4.1)
2. Configure log shipping from all services (Phase 4.1)
3. Create Grafana datasource + Explore views (Phase 4.2)
4. Create log-based dashboards and alerts (Phase 4.3)

### 5. Sensitive Data Redaction

**Decision**: Automatically redact sensitive fields from logs.

```typescript
const SENSITIVE_FIELDS = [
  'password', 'passwordHash', 'secret', 'token', 'jwt',
  'creditCard', 'cvv', 'ssn', 'taxId', 'iban',
  'accessKey', 'secretKey', 'apiKey', 'privateKey',
  'sessionToken', 'refreshToken',
];

function redactSensitive(obj: Record<string, unknown>, depth = 0): Record<string, unknown> {
  if (depth > 5) return obj;
  
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_FIELDS.includes(key.toLowerCase())) {
      result[key] = '[REDACTED]';
    } else if (value && typeof value === 'object') {
      result[key] = redactSensitive(value as Record<string, unknown>, depth + 1);
    } else {
      result[key] = value;
    }
  }
  return result;
}
```

- Pino serializers redact sensitive fields automatically
- Request/response body logging excludes sensitive payloads
- Query parameter logging redacts tokens and secrets
- Kafka message logging redacts sensitive fields in payload

### 6. Tracing Improvements

**Decision**: Complete OpenTelemetry instrumentation across ALL services.

**Current coverage**:
- Shared library: OpenTelemetry SDK bootstrap (OTLP HTTP)
- Individual services: May not all instrument Express/HTTP/pg/ioredis/kafkajs properly

**Required instrumentation**:
| Library/Middleware | Instrumentation Package | Status |
|-------------------|------------------------|--------|
| Express | `@opentelemetry/instrumentation-express` | ⚠️ Partial |
| HTTP | `@opentelemetry/instrumentation-http` | ⚠️ Partial |
| pg | `@opentelemetry/instrumentation-pg` | ⚠️ Partial |
| ioredis | `@opentelemetry/instrumentation-ioredis` | ⚠️ Partial |
| kafkajs | `@opentelemetry/instrumentation-kafkajs` | ⚠️ Partial |
| BullMQ | Manual span creation | ❌ Missing |
| Drizzle ORM | Manual span creation | ❌ Missing |

**Trace sampling**:
- Production: 10% sampling (head-based) for general traffic
- Production: 100% sampling for errors (tail-based)
- Development: 100% sampling
- Enterprise tenants: configurable sampling rate

### 7. Log Retention Policy

**Decision**: Tier-based log retention.

| Log Type | Free | Starter | Growth | Enterprise |
|----------|------|---------|--------|------------|
| HTTP Request logs | 7 days | 14 days | 30 days | 90 days |
| Error logs | 30 days | 60 days | 90 days | 1 year |
| Audit logs | 90 days | 1 year | 3 years | 7 years |
| Security logs | 90 days | 1 year | 3 years | 7 years |
| Workflow logs | 7 days | 14 days | 30 days | 90 days |
| Debug/Trace logs | 1 day | 1 day | 3 days | 7 days |

## Consequences

- +Complete traceability from user request through service mesh to database
- +Correlation IDs make debugging async flows tractable
- +Centralized log aggregation enables search, dashboards, and alerts
- +Sensitive data redaction prevents credential leakage in logs
- -Loki deployment adds infrastructure complexity
- -Full OpenTelemetry instrumentation requires changes in every service
- -Log retention at Enterprise tier requires significant storage (7 years of audit logs)
- -Trace sampling means some production issues may not have traces (mitigated by error sampling)
