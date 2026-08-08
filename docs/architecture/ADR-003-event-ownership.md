# ADR-003: Event Ownership & Schema Registry

**Status**: ACCEPTED (Frozen)  
**Date**: 2026-07-30  
**Author**: Agent 0.1 — Enterprise Architecture  

## Context

Kafka is used for async communication, but:
- Event topics are auto-created with no schema enforcement
- Event contracts are not versioned
- Multiple producers can write to the same topic with different schemas
- No dead letter queue monitoring is centralized
- Consumers have no visibility into which events are available

## Decision

### Event Ownership

Each event topic is owned by exactly **one producer service**. Consumers subscribe via the topic name. The schema registry (`@Opseron/schema-registry`) validates every produced event against a registered schema.

### Event Topics & Ownership

| Topic | Producer | Consumers | Schema Version | Event Type |
|-------|----------|-----------|----------------|------------|
| `lead.converted` | sales-svc | crm, notification | v1 | Business |
| `lead.qualified` | sales-svc | notification, marketing | v1 | Business |
| `lead.assigned` | sales-svc | notification | v1 | Business |
| `opportunity.stage_changed` | sales-svc | notification, workflow | v1 | Business |
| `opportunity.forecast_override` | sales-svc | reports | v1 | Business |
| `opportunity.converted_to_project` | sales-svc | operations-svc | v1 | Business |
| `crm.account.created` | sales-svc | notification, workflow | v1 | Business |
| `crm.account.updated` | sales-svc | notification, workflow | v1 | Business |
| `crm.activity.logged` | sales-svc | collab, notification | v1 | Business |
| `invoice.created` | finance-svc | crm, notification, commerce | v1 | Business |
| `invoice.paid` | finance-svc | crm, notification | v1 | Business |
| `payment.received` | finance-svc | crm, notification, dunning | v1 | Business |
| `purchase_order.created` | finance-svc | mrp, notification | v1 | Business |
| `purchase_order.received` | finance-svc | mrp, notification | v1 | Business |
| `inventory.adjusted` | finance-svc | mrp, procurement | v1 | Business |
| `project.status_changed` | operations-svc | notification, reports | v1 | Business |
| `ticket.created` | operations-svc | notification, crm | v1 | Business |
| `ticket.status_changed` | operations-svc | notification, sla | v1 | Business |
| `ticket.sla_breached` | operations-svc | notification | v1 | Alert |
| `ticket.sla_warning` | operations-svc | notification | v1 | Alert |
| `workflow.triggered` | operations-svc | workflow-engine | v1 | System |
| `workflow.completed` | operations-svc | notification, reports | v1 | System |
| `workflow.failed` | operations-svc | notification, dlq | v1 | System |
| `work_order.created` | operations-svc | procurement | v1 | Business |
| `work_order.completed` | operations-svc | procurement, finance | v1 | Business |
| `mrp.run_completed` | operations-svc | procurement | v1 | System |
| `hr.employee.created` | people-svc | notification, auth | v1 | Business |
| `hr.employee.onboarded` | people-svc | notification, auth | v1 | Business |
| `hr.employee.terminated` | people-svc | auth, notification | v1 | Business |
| `notify.send` | people-svc | notification-service | v1 | System |
| `collab.activity` | people-svc | notification, feed | v1 | System |
| `platform.event` | platform-svc | collab (graph) | v1 | System |
| `webhook.delivered` | platform-svc | developer | v1 | System |
| `webhook.failed` | platform-svc | developer, dlq | v1 | Alert |
| `compliance.dsar.requested` | platform-svc | notification | v1 | Business |
| `config.field.updated` | platform-svc | config (formula recalc) | v1 | System |
| `contract.renewal_due` | sales-svc | notification, commerce | v1 | Business |
| `subscription.renewed` | sales-svc | finance, notification | v1 | Business |
| `subscription.expiring` | sales-svc | notification | v1 | Business |
| `contract.expiring` | sales-svc | notification | v1 | Business |
| `platform_events` | auth-service-go | collab (graph edges) | v1 | System |

### Schema Requirements

1. Every event must have a registered schema in `@Opseron/schema-registry` before production deployment
2. Schemas must be versioned (semver)
3. Breaking schema changes require a new topic or new major version
4. Each event envelope must include: `eventId`, `eventType`, `eventVersion`, `producer`, `timestamp`, `tenantId`, `payload`
5. The `@Opseron/kafka-client` must validate every produced event against its registered schema before publishing

### Dead Letter Queue (DLQ)

Every service that consumes Kafka events must:
1. Have a `kafka_dlq` table
2. Implement DLQ GET/POST replay/DELETE discard routes (via `shared/dlqRoutes.ts`)
3. Monitor DLQ size via Prometheus metrics
4. Alert when DLQ exceeds threshold (default: 100 messages)

### Kafka Idempotency

Every service that consumes Kafka events must guard against duplicate processing by using the shared idempotency module (`@Opseron/shared/kafkaIdempotency.js`):

1. **Dedup table**: Service must ensure a `kafka_processed_events` table exists (call `ensureIdempotencyTable()` at startup)
2. **Pre-process check**: Before executing the handler, call `isDuplicate(eventId, consumerGroup, topic)`. If `true`, skip processing (event already handled)
3. **Post-process mark**: After successful processing, call `markProcessed(eventId, consumerGroup, topic)` to record completion
4. **TTL**: Records expire after 24 hours (configurable). Use `cleanExpiredEntries()` in a scheduled job (e.g., hourly) to prevent table bloat
5. **Integration with DLQ**: The idempotency check runs *before* the DLQ retry loop. If an event is a duplicate, skip it entirely — do not waste retries on already-processed events

This prevents double-processing when:
- The same event arrives after a consumer rebalance
- Events are replayed from the DLQ
- Kafka retries delivery due to a transient consumer failure

### Circuit Breaker Pattern

Every service that makes outbound HTTP calls to external services or databases should wrap calls in a circuit breaker from `@Opseron/shared/circuitBreaker.js`:

1. **Per-destination breakers**: One breaker per downstream service/resource (e.g., `stripe-api`, `postgres-primary`, `redis-cache`)
2. **Failure threshold**: Open after 5 consecutive failures (configurable)
3. **Retry timeout**: After 30 seconds in OPEN state, transition to HALF_OPEN to probe recovery
4. **Half-open recovery**: After 2 consecutive successes in HALF_OPEN, close the breaker
5. **Monitoring**: Use `getAllBreakerStats()` for Prometheus metrics and dashboards

This prevents:
- Cascade failures when a downstream service is degraded
- Request pile-up against an unresponsive service
- Wasteful retries that further degrade system health

## Consequences

- +Clear event contracts reduce integration failures
- +Schema validation catches breaking changes early
- +DLQ monitoring prevents silent data loss
- +Idempotency guards prevent duplicate event processing
- +Circuit breakers prevent cascade failures
- -Requires schema registry deployment and maintenance
- -All existing consumers must be updated to validate schemas
- -Idempotency table requires periodic cleanup
- -Circuit breaker tuning per service topology
