# ADR-017: Monitoring & Observability Platform

**Status**: PROPOSED  
**Date**: 2026-07-30  
**Author**: Agent 4.3 — Monitoring Architect  

## Context

Current monitoring infrastructure:
- Prometheus + Alertmanager deployed (in docker-compose)
- Every service exposes `/metrics` endpoint (HTTP request count + duration)
- Health checks via `/healthz` on every service + gateway
- Alertmanager configured but alert routing is email-only
- No Grafana dashboards
- No Kafka monitoring (consumer lag, dead letters)
- No business metric tracking
- No SLO/SLI definitions

## Decisions

### 1. Monitoring Architecture

**Decision**: Deploy the full Prometheus + Grafana stack + Loki + Tempo.

```
┌──────────────────────────────────────────────┐
│                 GRAFANA                        │
│  Dashboards │ Alerts │ Explore │ Health       │
│              │        │         │              │
│  ┌───────┐  │ ┌────┐ │ ┌────┐  │ ┌────────┐  │
│  │Infra  │  │ │Svc │ │ │Bus.│  │ │Trace   │  │
│  │Dashbrd│  │ │Dshb│ │ │Dshb│  │ │Explore │  │
│  └───┬───┘  │ └─┬──┘ │ └─┬──┘  │ └───┬────┘  │
│      │      │   │     │   │    │     │       │
├──────┼──────┼───┼─────┼───┼────┼─────┼───────┤
│      ▼      │   ▼     │   ▼    │     ▼       │
│  Prometheus │ Loki     │ Tempo  │ Alertmanager│
│  (metrics)  │ (logs)   │ (traces)│ (alerts)   │
│             │          │        │            │
│  Scrape     │ Promtail │ OTLP   │ PagerDuty  │
│  k8s-svc    │ DaemonSet│ Export │ Slack/Email│
└─────────────┴──────────┴────────┴────────────┘
```

### 2. Service-Level Metrics

**Decision**: Every service exports a standard set of metrics.

```typescript
// Standard metrics (auto-exported by @Opseron/shared/observability.ts)
const standardMetrics = {
  // HTTP metrics
  http_requests_total: Counter,              // Labels: method, path, status, service
  http_request_duration_ms: Histogram,       // Labels: method, path, service (buckets: 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000)
  http_request_in_flight: Gauge,             // Labels: service
  
  // Database metrics
  db_query_duration_ms: Histogram,           // Labels: operation, table, service
  db_connection_pool_active: Gauge,          // Labels: service
  db_connection_pool_idle: Gauge,            // Labels: service
  db_query_total: Counter,                   // Labels: operation, table, status (success/error)
  db_slow_queries_total: Counter,            // Labels: table (threshold: 500ms)
  
  // Cache metrics
  cache_hit_total: Counter,                  // Labels: service, operation
  cache_miss_total: Counter,                 // Labels: service, operation
  cache_error_total: Counter,                // Labels: service, operation
  cache_operation_duration_ms: Histogram,    // Labels: service, operation
  
  // Kafka metrics
  kafka_messages_produced_total: Counter,    // Labels: topic, service
  kafka_messages_consumed_total: Counter,    // Labels: topic, consumer_group, service
  kafka_consumer_lag: Gauge,                 // Labels: topic, partition, consumer_group
  kafka_errors_total: Counter,               // Labels: topic, operation (produce/consume)
  kafka_dlq_messages_total: Counter,         // Labels: topic, service
  
  // Business metrics (per service)
  business_operations_total: Counter,        // Labels: operation, status (success/failure)
  business_operation_duration_ms: Histogram, // Labels: operation
  
  // Workflow metrics (operations-svc)
  workflow_executions_total: Counter,        // Labels: workflow_id, status
  workflow_execution_duration_ms: Histogram, // Labels: workflow_id
  workflow_steps_total: Counter,             // Labels: workflow_id, action, status
  workflow_paused_instances: Gauge,
  
  // Error metrics
  errors_total: Counter,                     // Labels: service, category (from ADR-015)
  error_details_total: Counter,              // Labels: service, code (from ADR-015 error registry)
  
  // Resource metrics
  process_memory_bytes: Gauge,
  process_cpu_seconds_total: Counter,
  nodejs_eventloop_lag_ms: Gauge,
  nodejs_heap_size_bytes: Gauge,
};
```

### 3. Service Health Endpoints

**Decision**: Standardize `/healthz` and add `/readyz` for liveness/readiness probes.

```typescript
// GET /healthz — Liveness probe (is the process alive?)
interface HealthzResponse {
  status: 'ok';
  service: string;
  version: string;
  uptime: number;              // seconds
}

// GET /readyz — Readiness probe (is the service ready to serve?)
interface ReadyzResponse {
  status: 'ok' | 'degraded' | 'unhealthy';
  service: string;
  checks: {
    database: HealthCheckResult;
    cache?: HealthCheckResult;     // If Redis is configured
    kafka?: HealthCheckResult;     // If Kafka is configured
    s3?: HealthCheckResult;        // If S3 is configured
    internalDependencies: HealthCheckResult[];  // Upstream service health
  };
}

interface HealthCheckResult {
  status: 'healthy' | 'degraded' | 'unhealthy';
  latency: number;               // ms
  message?: string;
  lastError?: string;
}
```

**Kubernetes probes**:
- `livenessProbe`: `GET /healthz` — restart if fails 3 times
- `readinessProbe`: `GET /readyz` — remove from service if degraded
- `startupProbe`: `GET /readyz` with 30s initial delay

### 4. Alerting

**Decision**: Define tiered alert rules with clear severity levels.

#### Infrastructure Alerts

| Alert | Condition | Severity | Channel | Response Time |
|-------|-----------|----------|---------|---------------|
| Service Down | `up == 0` for 1m | 🔴 Critical | PagerDuty + Slack | 5 min |
| High Error Rate | `errors_total > 5%` of requests for 5m | 🟠 High | Slack | 15 min |
| High Latency p99 > 2s | `http_request_duration_ms` for 5m | 🟠 High | Slack | 15 min |
| DB Connection Pool Exhausted | `db_connection_pool_active == max` | 🔴 Critical | PagerDuty + Slack | 5 min |
| DB Slow Queries Spike | `db_slow_queries_total > 10/min` for 5m | 🟡 Medium | Slack | 30 min |
| Memory Leak | `process_memory_bytes` increasing for 1h | 🟠 High | Slack | 15 min |
| High CPU | `process_cpu_seconds_total > 80%` for 5m | 🟡 Medium | Slack | 30 min |
| Disk Full | `disk_usage > 85%` | 🟠 High | PagerDuty + Slack | 15 min |
| Certificate Expiring | TLS cert expires < 30 days | 🟡 Medium | Slack | 1 week |

#### Kafka Alerts

| Alert | Condition | Severity | Channel |
|-------|-----------|----------|---------|
| Consumer Lag > 1000 | `kafka_consumer_lag > 1000` for 5m | 🟠 High | Slack |
| Consumer Lag > 10000 | `kafka_consumer_lag > 10000` for 2m | 🔴 Critical | PagerDuty + Slack |
| DLQ Messages Accumulating | `kafka_dlq_messages_total > 100` | 🟡 Medium | Slack |
| Kafka Down | `kafka_up == 0` | 🔴 Critical | PagerDuty + Slack |

#### Business Alerts

| Alert | Condition | Severity | Channel |
|-------|-----------|----------|---------|
| Workflow Failure Rate > 10% | `workflow_executions_total{status="failed"}` / total > 10% for 5m | 🟠 High | Slack |
| Approval Pending > 48h | `workflow_paused_instances` with pause_time > 48h | 🟡 Medium | Slack |
| Lead Volume Drop > 50% | `business_operations_total{operation="lead.created"}` week-over-week | 🟡 Medium | Slack |
| Invoice Payment Rate Drop | `business_operations_total{operation="invoice.paid"}` week-over-week | 🟡 Medium | Slack |

#### Security Alerts

| Alert | Condition | Severity | Channel |
|-------|-----------|----------|---------|
| Auth Failure Spike | `errors_total{code="AUTH_INVALID_CREDENTIALS"}` > 10/min for 5m | 🟠 High | Slack + Security channel |
| Suspicious Access Pattern | `errors_total{category="SECURITY"}` > 0 | 🔴 Critical | PagerDuty + Security |
| API Key Abuse | `errors_total{code="AUTH_INSUFFICIENT_PERMISSIONS"}` from same key | 🟡 Medium | Slack |

### 5. Service Dashboards

**Decision**: Create Grafana dashboards for each level of the organization.

#### Executive Dashboard (CEO/CTO)
- Platform health score (combination of all SLOs)
- Total active users (by tier)
- Top 5 services by error rate
- Revenue-influencing metrics (deals closed, invoices paid)
- Weekly trend: new tenants, active users, error rate

#### Service Dashboard (Engineering)
**Per-service dashboard** (auto-generated from standard metrics):
- Request rate (RPS) by endpoint
- Error rate by endpoint and error code
- Latency (p50, p95, p99) by endpoint
- Database: query rate, slow queries, connection pool
- Cache: hit rate, operation latency
- Kafka: produce/consume rate, consumer lag
- Resource: CPU, memory, event loop lag
- Health: uptime, last deployment, version
- Top 5 errors by count

#### Business Dashboard (Product/Operations)
- Daily active users (by module)
- Conversion funnel (lead → opportunity → quote → invoice → paid)
- Average deal cycle time
- Ticket volume by status
- SLA compliance rate
- Workflow execution success rate

#### Infrastructure Dashboard (DevOps)
- Cluster resource utilization (CPU, memory, disk)
- Pod restarts and rollouts
- Network traffic
- Database size and growth
- Kafka broker health and partition distribution
- Redis memory usage and hit rate
- Certificate expiry timeline

### 6. SLO/SLI Definitions

**Decision**: Define Service Level Objectives for each service tier.

| Service | SLI | SLO (Free/Starter) | SLO (Growth) | SLO (Enterprise) |
|---------|-----|--------------------|--------------|------------------|
| API Gateway | Availability | 99.0% | 99.5% | 99.9% |
| API Gateway | Latency p99 | < 500ms | < 200ms | < 100ms |
| Auth Service | Availability | 99.0% | 99.9% | 99.99% |
| Auth Service | Latency p99 | < 500ms | < 300ms | < 200ms |
| Core Services | Availability | 98.0% | 99.0% | 99.5% |
| Core Services | Latency p99 | < 2s | < 1s | < 500ms |
| Database | Availability | 99.0% | 99.5% | 99.9% |
| Database | Query Latency p99 | < 1s | < 500ms | < 200ms |
| Event Bus | Availability | 99.0% | 99.5% | 99.9% |
| Event Bus | Consumer Lag | < 10,000 | < 1,000 | < 100 |
| File Storage | Availability | 99.0% | 99.5% | 99.9% |
| File Storage | Upload Latency | < 5s | < 2s | < 1s |

### 7. Error Budget

**Decision**: Implement error budget-based deployment gating.

- Monthly error budget = `(1 - SLO) × total requests`
- Example (99.5% SLO, 1M requests/month): Error budget = 5,000 errors/month
- If error budget is exhausted (errors > 5,000): deployments are blocked
- Error budget resets monthly
- Error budget burn rate alerts: if 50% consumed in first week → warning

## Implementation Plan

| Step | Time | Description |
|------|------|-------------|
| 1. Deploy Loki + Promtail | 2 days | Centralized log aggregation |
| 2. Deploy Tempo | 1 day | Trace storage |
| 3. Standard metrics in @Opseron/shared | 3 days | All services get standard metrics |
| 4. Grafana dashboards (service + infra) | 3 days | Template dashboards |
| 5. Grafana dashboards (business) | 2 days | Domain-specific dashboards |
| 6. Alert rules in Prometheus/Alertmanager | 2 days | All alerts from ADR-017 |
| 7. SLO monitoring | 2 days | Error budget calculation, burn rate |
| 8. PagerDuty integration | 1 day | Critical alert routing |
| 9. Health endpoint standardization | 2 days | /healthz + /readyz across all services |

## Consequences

- +Full observability stack enables proactive incident response
- +Business dashboards give product/ops teams visibility into platform health
- +SLOs with error budgets create accountability and deployment safety
- -Full stack (Prometheus + Loki + Tempo + Grafana) adds significant infrastructure cost
- -Alert fatigue if rules are too sensitive (mitigated by tiered severity)
- -Error budget gating can slow deployment velocity (mitigated by monthly reset)
- -Standard metrics require updating all services (automated via shared library)
