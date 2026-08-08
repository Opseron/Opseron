# Service Dependency Map

**Date**: 2026-07-30 | **Author**: Agent 0.1

## Network Topology

```
┌─────────────────────────────────────────────────────────────────┐
│                        FRONTEND-NET                             │
│  Browser ──► nginx:80 ──► shell:8080 ──► api-gateway:3000      │
│                                      └──► subdomain proxy       │
└───────────────┬─────────────────────────────────────────────────┘
                │
┌───────────────▼─────────────────────────────────────────────────┐
│                        BACKEND-NET                              │
│                                                                │
│  api-gateway:3000                                               │
│    │    │    │    │    │    │    │    │    │    │    │    │      │
│    ▼    ▼    ▼    ▼    ▼    ▼    ▼    ▼    ▼    ▼    ▼    ▼    │
│  auth  sales ops  plat  people fin  launch service            │
│  :3001 :3003 :3007 :3009 :3010 :3015 :3027  :3028             │
└───────────────┬─────────────────────────────────────────────────┘
                │
┌───────────────▼─────────────────────────────────────────────────┐
│                        INFRA-NET (internal)                     │
│                                                                │
│  PostgreSQL:5432 ── Redis:6379 ── Kafka:9093                   │
│                                                                │
│  All services connect to infra-net for DB/cache/event bus      │
└─────────────────────────────────────────────────────────────────┘
```

## Synchronous Dependencies (API Calls)

```
auth-service-go ───► notification-service  (email on invite/register)
auth-service-go ───► user-service           (preferences)
auth-service-go ───► Stripe API             (billing)

lead-service ──────► marketing-service      (lead scoring)
lead-service ──────► file-service           (attachment count)
lead-service ──────► copilot-service        (AI analysis)
lead-service ──────► project-service        (auto-provision project)

ticket-service ────► collab-service         (activity feed)
ticket-service ────► knowledge-service      (article suggestions)
ticket-service ────► notification-service   (SLA alerts)

project-service ───► copilot-service        (AI analysis)

job-service ───────► lead-service           (scheduled AI analysis)
job-service ───────► commerce-service       (contract renewal)
job-service ───────► reports-service        (report generation)
job-service ───────► mrp-service            (MRP runs)
job-service ───────► developer-service      (webhook delivery)
job-service ───────► copilot-service        (AI chat jobs)

api-gateway ───────► ALL services           (proxied requests)
```

## Asynchronous Dependencies (Kafka Events)

```
sales-svc ──────► crm: invoice created/paid events
sales-svc ──────► ops: order events → MRP
sales-svc ──────► notification: lead/opportunity events
sales-svc ──────► workflow: business events

finance-svc ────► crm: invoice events
finance-svc ────► notification: payment events
finance-svc ────► ops: purchase order events

people-svc ─────► auth: employee lifecycle events
people-svc ─────► notification: all notification events

operations-svc ─► notification: project/ticket/workflow events
operations-svc ─► procurement: work order events
operations-svc ─► crm: ticket events (customer context)

platform-svc ───► collab: platform events (graph edges)
```

## Frontend Dependencies

```
shell ──────────► ALL frontend modules (lazy imports via Vite aliases)
shell ──────────► api-gateway (all API calls)

Module frontends ──► shell contexts (AuthContext, ThemeContext, etc.)
Module frontends ──► shared components (ui-kit)
Module frontends ──► @workspace/api-client-react (TanStack Query hooks)
```

## Infrastructure Dependencies

| Service | PostgreSQL | Redis | Kafka |
|---------|-----------|-------|-------|
| api-gateway | ❌ | ✅ (token cache, rate limit) | ❌ |
| auth-service-go | ✅ | ✅ | ✅ (platform_events) |
| sales-svc | ✅ | ❌ | ✅ (producer + consumer) |
| operations-svc | ✅ | ✅ (BullMQ) | ✅ (producer + consumer) |
| platform-svc | ✅ | ✅ (BullMQ) | ✅ (producer + consumer) |
| people-svc | ✅ | ✅ (pub/sub) | ✅ (producer + consumer) |
| finance-svc | ✅ | ❌ | ✅ (producer + consumer) |
| launcher-service | ✅ | ❌ | ❌ |
| service-service | ✅ | ❌ | ❌ |
