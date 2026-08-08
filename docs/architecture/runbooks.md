# Operations Runbooks

Standard operating procedures for the Opseron platform (frozen architecture per `docs/architecture/enterprise-architecture-freeze.md`).

---

## 1. Database Migration — Apply / Rollback / Status

Migrations live in `docker/postgres/migrations/` (`001_*.sql` … `006_*.sql`), numbered sequentially with a `-- DOWN` marker line separating UP and DOWN sections. The runner keeps a `schema_migrations` ledger with SHA-256 checksums; each file applies inside a single transaction.

```bash
# Show applied / pending / checksum drift (no writes)
node scripts/apply-db-migrations.mjs --status

# Apply all pending migrations (in order)
node scripts/apply-db-migrations.mjs

# Roll back one version via its DOWN section
node scripts/apply-db-migrations.mjs --down 002

# Point at a specific database
DATABASE_URL=postgresql://db_owner:...@host:5432/vadflow node scripts/apply-db-migrations.mjs
# or
node scripts/apply-db-migrations.mjs --url postgresql://db_owner:...@host:5432/vadflow
```

Rules:

- Runs as `db_owner` (owner role), never as a service role.
- `--down <version>` only rolls back that version; roll back in reverse order for multiple versions.
- A `--status` checksum drift means a file was edited after it was applied — inspect before touching anything.
- A failing file rolls back its transaction and exits non-zero naming the file.
- Migration files are owned by the migration runner; do not hand-apply them to production.

## 2. Per-Service Grants Bootstrap

Database roles are created in `docker/postgres/init.sql`; least-privilege grants live in `docker/postgres/per-service-grants.sql`. At Postgres boot the entrypoint runs, in lexical order:

1. `00-init.sql` — roles + full schema + dev grants
2. `99-per-service-grants.sql` — per-service CRUD ownership per ADR-002 (REVOKE-all + targeted GRANTs; guarded `DO` blocks make it re-runnable)

Re-apply the grants file (idempotent) after applying migration `002_branch_sharing.sql`, which creates `branch_resource_sharing`, `branch_departments`, `branch_department_members` — new tables must be granted to their owning roles:

```bash
docker compose exec -T postgres psql -U db_owner -d vadflow -f /docker-entrypoint-initdb.d/99-per-service-grants.sql
# or against a running database:
psql "$DATABASE_URL" -f docker/postgres/per-service-grants.sql
```

Note: migration `001`'s GRANTs were moved into the grants file — the grants file is the single owner of per-service privileges.

## 3. Kafka Consumer Failure / DLQ

Failed events are persisted in the `kafka_dlq` table with a failure reason; each consumer group uses a distinct group id.

Where consumers run (consolidated owners only):

| Service | Entry point | Consumers |
|---------|-------------|-----------|
| operations-svc | `src/background.ts` | workflow, hr-events, orders, inventory, procurement |
| finance-svc | `src/kafka/index.ts` | payments, payroll, invoices, work-orders, inventory |
| platform-svc | `src/scheduler.ts` | BullMQ scheduled jobs (imports, reports) |

All consumers gate on `KAFKA_BROKERS` — if unset they log a warning and skip startup (HTTP-only mode).

Inspect and replay failures (mounted per module under the owning consolidated service, e.g. finance-svc `/api/finance/*`, `/api/procurement/*`; operations-svc `/api/workflows/*`, `/api/mrp/*`; sales-svc `/api/leads/*`, `/api/marketing/*`, `/api/commerce/*`, `/api/quotations/*`):

```bash
# List DLQ entries (tenant-scoped)
curl "$BASE/api/finance/internal/events/dlq" -H "x-tenant-id: ..."

# Replay one event — runs the module's replay handler, then sets replayedAt
curl -X POST "$BASE/api/finance/internal/events/dlq/$ID/replay"

# Discard a failed event
curl -X DELETE "$BASE/api/finance/internal/events/dlq/$ID"
```

All DLQ routers come from the shared `createDlqRouter` (`services/shared/src/dlqRoutes.ts`): `GET /internal/events/dlq`, `POST /:id/replay`, `DELETE /:id`, with an optional module-specific `replayHandler`.

- `finance-svc` has a dedicated replay handler (`vendored/finance-service/consumers/dlqReplayHandler.ts`); other modules re-deliver via their module DLQ router and mark `replayedAt`.
- Consumers are started once from the consolidated service `server.ts` — restarting the consolidated service restarts all of its consumers.
- On repeated failure, check `replayedAt IS NULL` entries, fix the payload/consumer, then replay.

## 4. Service Down / Restart

```bash
# Full stack
docker compose up -d
docker compose ps

# Restart one consolidated service (all its consumers restart with it)
docker compose restart operations-svc

# View logs
docker compose logs -f --tail=200 operations-svc
```

Health verification:

- Gateway: `GET /api/healthz` → `{ status: "ok", service: "api-gateway" }`
- Every backend service: `GET /healthz` (DB connectivity) + `GET /metrics` (Prometheus) via the shared observability router
- Swagger: `GET /docs` (OpenAPI at `lib/api-spec/openapi.yaml`)

Gateway failure behavior:

- Upstream service unreachable → proxy returns 502 with a retry hint (circuit breaker opens after repeated failures).
- Tenant isolation middleware fails **closed** (503) when tenant context cannot be resolved — do not silence this as an upstream failure.
- The BFF caches responses keyed by tenant+branch; after a service restore, invalidate stale cache entries if data looks stale.

Order of operations after an outage: bring up Postgres → Redis → Kafka (infra-net) → backend services → gateway → frontend (nginx).

## 5. Tenant / Branch Restore

### Recycle bin (deleted records)

Soft deletes snapshot rows into `recycle_bin` (30-day retention, auto-purge). Snapshots are taken inside the caller's transaction, so a failed delete leaves no orphan snapshot.

```bash
# List
GET  /api/lifecycle/recycle-bin?entityType=leads&tenantId=...
# Restore (atomic: re-insert + restored_at + deletedAt=null in one transaction)
POST /api/lifecycle/recycle-bin/restore  { "id": "...", "entityType": "leads" }
# Permanent delete / purge
POST /api/lifecycle/recycle-bin/permanent-delete
```

### Branch tables

Branch structure lives in `branch_resource_sharing`, `branch_departments`, `branch_department_members` (migration `002_branch_sharing.sql`) plus the `tenant_branches` seed data. If branch rows are lost:

1. Restore from backup (below) or re-apply branch rows from a tenant export.
2. Re-run the grants file so branch tables are granted to owning roles (see §2).
3. Branch-scoped reads filter `branch_id = X OR branch_id IS NULL`; restoring a branch row alone will not restore scoped business rows — those must be restored per-entity via the recycle bin or backup.

## 6. Seed Data

Full reference: `services/scripts/README.md` (all scripts connect via `DATABASE_URL`, default `postgresql://db_owner:owner_password@postgres:5432/vadflow`).

```bash
# Complete self-contained demo tenant (WIPES all existing data first!)
node services/scripts/opseron-demo.mjs
```

Credentials: demo tenant users `Demo@1234`.

## 7. Backup / Restore

Current practice is full-database `pg_dump` (per the freeze doc: "Backup/restore: Full DB only"; per-tenant restore is a tracked target in ADR-009 §Decision).

```bash
# Backup
docker compose exec -T postgres pg_dump -U db_owner -d vadflow -Fc -f /backups/vadflow_$(date +%F).dump

# Restore (target DB must be empty or use --clean)
docker compose exec -T postgres pg_restore -U db_owner -d vadflow --clean --if-exists /backups/vadflow_YYYY-MM-DD.dump

# Restore a single table (e.g. a branch table or recycle_bin)
docker compose exec -T postgres pg_restore -U db_owner -d vadflow --clean -t branch_resource_sharing /backups/vadflow_YYYY-MM-DD.dump
```

After a restore, run `node scripts/apply-db-migrations.mjs --status` — if the backup predates migration `00X`, apply the remaining migrations, then re-run the grants file (§2) to ensure `schema_migrations` and per-service privileges match the restored schema.

Secrets/certificates and production connection-string requirements: `docs/secrets-management.md` → "Database credentials" / "Boot-time enforcement" / "Rotating Secrets".

## 8. Security Operations

### 8.1 Rotate a secret (JWT_SECRET, REDIS_PASSWORD, DB passwords, provider keys)

1. Generate a new value (e.g. `openssl rand -base64 48` for JWT_SECRET).
2. Update the source of truth — `.env` in dev; for committed-secret workflows re-encrypt: `sops set .env.sops '["JWT_SECRET"]' '"<new>"'` (or `sops edit`); for Helm, `sops edit infra/helm/revocharts/values-prod.sops.yaml`.
3. Redeploy: `docker compose up -d --force-recreate` (or Helm upgrade). Auth-service-go + api-gateway pick the new signing key on restart — sessions minted before the rotation become invalid, so announce the rotation.
4. Verify: `GET /api/healthz` per service, a fresh login, and that a pre-rotation token now 401s.
5. Update backup encryption: the S3 upload gate in `docker/backup/backup.sh` refuses to upload unless `BACKUP_ENCRYPTION_PASSWORD` is set (or `BACKUP_ALLOW_PLAINTEXT=true` is explicit) — rotate that password and re-encrypt subsequent backups.

### 8.2 Renew PostgreSQL server TLS certificate (dev certs)

`docker/postgres/certs/` holds the dev CA (`root.crt`) + server cert (`server.crt`) with SAN `DNS:postgres, IP:127.0.0.1`, mounted read-only and chowned by the compose entrypoint wrapper. Renew:

```bash
cd docker/postgres/certs
openssl req -new -x509 -days 825 -nodes -key root.key -out root.crt \
  -subj "/CN=Opseron Dev Root CA"
openssl req -new -key server.key -out server.csr -subj "/CN=postgres" \
  -addext "subjectAltName=DNS:postgres,IP:127.0.0.1"
openssl x509 -req -days 825 -in server.csr -CA root.crt -CAkey root.key \
  -CAcreateserial -out server.crt -copy_extensions copy
docker compose up -d postgres   # postgres:16-alpine picks up the new certs on restart
psql "postgresql://db_owner@127.0.0.1:5432/vadflow?sslmode=verify-full" -c "SELECT 1"
```

Note: the existing `root.key`/`server.key` files are generated once and kept out of git (`.gitignore`); if they are locked by another process (e.g. OneDrive sync), regenerate the key files in a fresh location, restart, and re-verify. Production replaces the dev CA with a real CA chain (`docs/secrets-management.md` → "PostgreSQL TLS").

### 8.3 Alertmanager / Prometheus changes

- Config files are mounted read-only from `docker/prometheus/`; after editing, `docker compose restart prometheus alertmanager` (config is validated at startup; check `docker compose logs prometheus | grep -i error`).
- SMTP password: set `SMTP_PASSWORD` in `.env` (or `.env.sops`); the alertmanager entrypoint writes it to `/tmp/am-secrets/smtp_password` at container start — no config-file edit needed. `smtp_auth_username` is literal in `alertmanager.yml` (Alertmanager has no env interpolation).
- Silence an alert: open Alertmanager UI at `http://127.0.0.1:9093`.

### 8.4 Incident: suspected cross-tenant read or RLS misconfiguration

1. Confirm the connection GUC: `SELECT current_setting('app.tenant_id');` — pooled service connections must default to `''` (permissive); transactional writes run under `SET LOCAL app.tenant_id = $1` (`withTenantRlsContext` / `Repository.transaction`).
2. If a policy is accidentally set tenant-scoped for background/global rows, check migrations `001_rls_tenant_isolation` / `003_rls_enforcement` — policies must treat `''`/unset as permissive and gate enforcement behind the GUC.
3. Audit trail: `auth_audit_logs` (Merkle-rooted, tamper-evident) and `kafka_processed_events` idempotency rows give the write path; branch reads are enforced at the gateway (`branchAccess.ts`, fail-closed 503).

### 8.5 CI security gates

`.github/workflows/security-scans.yml` runs on push to `main`/`develop` and PRs: Trivy filesystem (CRITICAL/HIGH, `ignore-unfixed`, fail on findings), `pnpm audit --prod --audit-level high`, the tracked-secrets scan (`vitest run secrets-scan.test.ts`, Property 19) and `govulncheck` for auth-service-go. A failure blocks merge — reproduce locally with the same commands.
