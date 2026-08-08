# vendored/config-service

Absorbed from config-service per ADR-001, freeze owner: platform-svc, decommissioned 2026-08-01.

- Source: `services/config-service/src` (formerly imported into platform-svc via
  relative path `../../../../config-service/src/...` — P0 tracker R02).
- Mounted by `src/routes/config/index.ts` at `/api/config/*` and by
  `src/routes/dynamic-objects/index.ts` (formula evaluator).
- Removed from this snapshot: `app.ts`, `index.ts` (superseded by
  platform-svc `server.ts`), `consumers/fieldUpdateConsumer.ts` (platform-svc
  has its own copy in `src/consumers/fieldUpdateConsumer.ts` — the legacy copy
  was deleted to prevent double Kafka consumption).
- Frozen snapshot — do not edit in place; fix in platform-svc proper and re-vendor.
