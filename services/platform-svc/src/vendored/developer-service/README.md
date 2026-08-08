# vendored/developer-service

Absorbed from developer-service per ADR-001, freeze owner: platform-svc, decommissioned 2026-08-01.

- Source: `services/developer-service/src` — ORPHAN routes with no platform-svc
  counterpart (api-keys/webhooks/plugins/events/oauth/extensions were already
  inlined in `src/routes/developer/*`; these two were not).
- Mounted by `src/routes/developer/index.ts` at `/api/developer/connectors` and
  `/api/developer/etl-pipelines` (rate-limited by the same `rateLimitApiKey`
  middleware applied to the whole developer router).
- Removed from this snapshot: `app.ts`, `index.ts` (superseded by
  platform-svc `server.ts`).
- Frozen snapshot — do not edit in place; fix in platform-svc proper and re-vendor.
