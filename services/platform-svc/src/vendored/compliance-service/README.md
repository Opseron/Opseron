# vendored/compliance-service

Absorbed from compliance-service per ADR-001, freeze owner: platform-svc, decommissioned 2026-08-01.

- Source: `services/compliance-service/src` (formerly imported into platform-svc via
  relative path `../../../../compliance-service/src/...` — P0 tracker R02).
- Mounted by `src/routes/compliance/index.ts` at `/api/compliance/*`
  (dsar, erasure, consent, risk-assessments, checklists, audit-log, internal).
- Removed from this snapshot: `app.ts`, `index.ts` (superseded by
  platform-svc `server.ts`).
- Frozen snapshot — do not edit in place; fix in platform-svc proper and re-vendor.
