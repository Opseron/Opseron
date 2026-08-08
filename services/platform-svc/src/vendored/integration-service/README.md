# vendored/integration-service

Absorbed from integration-service per ADR-001, freeze owner: platform-svc, decommissioned 2026-08-01.

- Source: `services/integration-service/src` (formerly imported into platform-svc via
  relative path `../../../../integration-service/src/...` — P0 tracker R02).
- Mounted by `src/routes/integrations/index.ts` at `/api/integrations/*`
  (connectors, microsoft365, salesforce, ai, pipelines, stripe, discord,
  telegram, whatsapp, gmail).
- Includes all unique connectors: salesforce, microsoft365, gmail, discord,
  telegram, whatsapp, stripe, slack (`connectors/slack.ts`, kept as-is).
- Removed from this snapshot: `app.ts`, `index.ts` (superseded by
  platform-svc `server.ts`).
- Frozen snapshot — do not edit in place; fix in platform-svc proper and re-vendor.
