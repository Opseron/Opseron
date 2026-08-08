# vendored/copilot-service

Absorbed from copilot-service per ADR-001, freeze owner: platform-svc, decommissioned 2026-08-01.

- Source: `services/copilot-service/src` (formerly imported into platform-svc via
  relative path `../../../../copilot-service/src/...` — P0 tracker R02).
- Mounted by `src/routes/copilot/index.ts` at `/api/copilot/*`
  (chat, agents, crm agents, erp agents) + skill prompts (`skills/*.md`).
- Removed from this snapshot: `app.ts`, `index.ts` (superseded by
  platform-svc `server.ts`).
- The platform-svc copies at `src/actions`, `src/agents`, `src/crmAgents`,
  `src/erpAgents`, `src/skills` and `src/routes/copilot/context.ts` were dead
  duplicates and were deleted — this vendored tree is now the single copy.
- Frozen snapshot — do not edit in place; fix in platform-svc proper and re-vendor.
