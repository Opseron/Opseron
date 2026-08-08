# ADR-018: Circuit Breaker Pattern

**Status**: ACCEPTED  
**Date**: 2026-07-30  
**Author**: Agent 0.1 — Enterprise Architecture  

## Context

Microservices depend on downstream services (databases, external APIs, caches) that can fail or degrade. Without protection:

- A single failing dependency can cascade through the entire system
- Clients waste time waiting on timeouts for already-degraded services
- Retry storms can further overload failing services
- No observability into downstream health

## Decision

Adopt the **Circuit Breaker** pattern via `@Opseron/shared/circuitBreaker.js`.

### State Machine

```
CLOSED ──(threshold failures)──▶ OPEN
OPEN ──(timeout expires)──▶ HALF_OPEN
HALF_OPEN ──(threshold successes)──▶ CLOSED
HALF_OPEN ──(failure)──▶ OPEN
```

### Configuration

| Parameter | Default | Description |
|-----------|---------|-------------|
| `failureThreshold` | 5 | Consecutive failures before opening |
| `successThreshold` | 2 | Consecutive successes in HALF_OPEN before closing |
| `timeoutMs` | 30,000 | Time in OPEN state before transitioning to HALF_OPEN |
| `monitored` | false | Whether to track Prometheus metrics |

### Usage

```typescript
import { getOrCreateBreaker } from '@Opseron/shared/circuitBreaker.js';

const breaker = getOrCreateBreaker('stripe-api', {
  failureThreshold: 3,
  timeoutMs: 15_000,
});

async function chargeCustomer() {
  return breaker.execute(() => stripe.charges.create({ amount: 1000 }));
}
```

### Monitoring

- `getAllBreakerStats()` returns a snapshot of all registered breakers
- Export as Prometheus gauge: `op_circuit_breaker_state{name="stripe-api", state="OPEN"} 1`
- Alert on any breaker OPEN for > 5 minutes

## Consequences

- +Prevents cascade failures across service boundaries
- +Provides fast-fail semantics for degraded dependencies
- +Automatic recovery via HALF_OPEN probing
- +Observability into downstream health
- -Requires per-destination breaker configuration
- -Must tune thresholds per service topology
- -Adds slight latency overhead on each call

## References

- [ADR-003: Event Ownership & Schema Registry](./ADR-003-event-ownership.md) — Kafka idempotency for event consumers
- [ADR-017: Monitoring & Observability](./ADR-017-monitoring-observability.md) — Prometheus metrics export
