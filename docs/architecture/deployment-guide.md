# Production Deployment Guide

Concise deployment guide for the frozen Opseron architecture. For depth, see `README.md`, `docs/secrets-management.md`, `docs/local-setup.md`, and `docs/architecture/runbooks.md`.

---

## 1. Prerequisites

- **Docker** with BuildKit (`DOCKER_BUILDKIT=1`, `COMPOSE_DOCKER_CLI_BUILD=1`)
- **pnpm 10** workspace (builds happen inside Docker; pnpm only needed for local/dev flows)
- **Node 18+** for host-side scripts (`scripts/apply-db-migrations.mjs`, seed scripts)
- **sops + age** for secret management (`secrets/age-key.txt`; see `docs/secrets-management.md` → "First-Time Setup")
- Environment: copy `.env.example` → `.env` and fill every `CHANGE_ME` value. Never commit `.env`. For committed-secret workflows, generate `.env.sops` with sops (see `docs/secrets-management.md` → "First-Time Setup") — it is encrypted and safe to commit; when it is absent, `.env` alone is the only secret source and the plaintext upload gate in `docker/backup/backup.sh` refuses S3 sync unless `BACKUP_ALLOW_PLAINTEXT=true`.

## 2. Docker Compose Stack

`docker compose up -d` brings up:

- **Infra**: PostgreSQL 16 (single instance, `vadflow`; server-side TLS on, `ssl_min_protocol_version='TLSv1.2'`, certs mounted from `docker/postgres/certs/`), Redis 7 (`noeviction`), Kafka 3.7 KRaft (single node)
- **Monitoring**: Prometheus (`127.0.0.1:9090`) + Alertmanager (`127.0.0.1:9093`, SMTP via Brevo smarthost, SMTP password materialised at container start from `${SMTP_PASSWORD}` — see `docker/prometheus/alertmanager.yml`); scrape targets are the service `/metrics` endpoints only reachable on `backend-net`/`infra-net`
- **Backend**: 9 production services — api-gateway (3000) → auth-service-go (3001), sales-svc (3003), operations-svc (3007), platform-svc (3009), people-svc (3010), finance-svc (3015), launcher-service (3027), service-service (3028); legacy fleet containers removed from the compose stack
- **Frontend**: shell SPA behind nginx (`app.opseron.local` etc., see `docs/local-setup.md`)

Three isolated networks: `infra-net` (postgres/redis/kafka ↔ backend), `backend-net` (backend ↔ gateway), `frontend-net` (gateway ↔ nginx).

**Host port exposure** (compose): only the gateway (`3000`), the shell/nginx (`80`/`443`, dev `5173`) and loopback-bound `127.0.0.1` ports are published — postgres (`5432`), redis (`6379`), prometheus (`9090`) and alertmanager (`9093`) are bound to loopback only; all internal service ports are host-unpublished.

**Kafka TLS**: the broker runs a PLAINTEXT listener on `kafka:9092` for internal traffic. Transport encryption is enabled by overriding `KAFKA_LISTENERS` / `KAFKA_ADVERTISED_LISTENERS` / `KAFKA_LISTENER_SECURITY_PROTOCOL_MAP` to add `SSL://:9094` **and** supplying `KAFKA_SSL_KEYSTORE_*`/`KAFKA_SSL_TRUSTSTORE_*` credentials (a keystore is mandatory — the broker refuses to start with an SSL listener but no keystore), then setting `KAFKA_BROKERS_SSL=kafka:9094` in compose env. Do not enable `SASL_SSL` in the same environment without a matching JAAS config for all producers/consumers.

## 3. Environment Secrets

All credentials come from `.env` (or `.env.sops` decrypted locally/CI):

- Every `*_DATABASE_URL` uses `${VAR:-default}` in compose — the defaults are **dev-only placeholders** (`svc_<service>_pass` matching init.sql's local role bootstrap) and MUST be overridden in production. Consolidated roles: `SALES/OPERATIONS/FINANCE/PEOPLE/PLATFORM/AUTH/LAUNCHER/SERVICE_DATABASE_URL`; legacy per-service role URLs are kept as aliases during transition.
- `POSTGRES_PASSWORD` (owner role), `REDIS_PASSWORD`, Kafka SSL (`KAFKA_BROKERS_SSL`), `JWT_SECRET`, `SESSION_SECRET`, `DB_SSL_MODE` (default `verify-full` in production — individual URLs must NOT hardcode `sslmode`), external provider keys (Stripe, Brevo, Oracle S3, Gemini/OpenAI/Anthropic).
- Service-to-service wiring uses the compose `x-svc` anchor: `REDIS_URL` is always constructed as `redis://:${REDIS_PASSWORD}@redis:6379` (never a bare `redis://redis:6379`, which would bypass auth), and `JWT_SIGNING_METHOD` defaults to `HS256` (override to `RS256` only when the gateway has `JWT_JWKS_URL`/`JWT_PUBLIC_KEY` configured and services are given `JWT_PRIVATE_KEY`/`JWT_PUBLIC_KEY` or a keys dir — see `docs/secrets-management.md` → "JWT Signing").
- See `docs/secrets-management.md` → "Required Env Variables (Non-Secret)" / "Required Secrets (Must Be Protected)" / "Database credentials" and "Boot-time enforcement".

## 4. Database Bootstrap Ordering

First boot of a fresh database (entrypoint runs in lexical order):

1. `00-init.sql` (`docker/postgres/init.sql`) — roles, full schema, dev grants
2. `99-per-service-grants.sql` (`docker/postgres/per-service-grants.sql`) — per-service least-privilege (ADR-002), supersedes init.sql grants via REVOKE block

Subsequent schema changes go through the migration runner only (never hand-editing init.sql for running environments):

```bash
node scripts/apply-db-migrations.mjs --status   # ledger + checksum drift check
node scripts/apply-db-migrations.mjs            # apply pending (docker/postgres/migrations/001..006)
```

After migration `002_branch_sharing.sql`, re-run the grants file (see `docs/architecture/runbooks.md` §2). At deploy time, apply migrations before starting new service replicas.

## 5. Building Images

Single parameterised Dockerfile for all Node services (`docker/service.Dockerfile`, `SERVICE_NAME`/`SERVICE_PORT` args); auth-service-go uses its own Dockerfile.

```bash
# Build + push all (parallel, respects base image dependency)
docker buildx bake -f docker/bake.hcl --push

# Single service
docker buildx bake -f docker/bake.hcl --push api-gateway

# Env overrides: REGISTRY=ghcr.io/<org> TAG=<version>
```

`docker/bake.hcl` builds only the consolidated services (api-gateway, sales-svc, operations-svc, platform-svc, people-svc, finance-svc, auth-service-go, launcher-service, service-service) plus frontend shell.

## 6. CI/CD

- **CI** (`.github/workflows/ci.yml`): lint/typecheck/build gates — includes `enterprise-checks.yml` (token guard, shared build, codegen drift, frontend tsc via `scripts/typecheck-frontend.mjs`, init.sql index-name uniqueness).
- **Security scans** (`.github/workflows/security-scans.yml`): on push to `main`/`develop` and PRs — Trivy filesystem scan (CRITICAL/HIGH, fails on findings, `ignore-unfixed`), `pnpm audit --prod --audit-level high`, tracked-secrets scan (`vitest run secrets-scan.test.ts`, Property 19), and `govulncheck` for auth-service-go.
- **CD** (`.github/workflows/cd.yml`): on push to `main`, matrix build+push to GHCR (service name/port per matrix entry; consolidated services via `docker/service.Dockerfile`).
- **Deploy** (`.github/workflows/deploy.yml`): deploys the built images (k3s / Helm, see below).

## 7. Kubernetes / Helm (k3s)

Helm chart at `infra/helm/revocharts/`:

- `values.yaml` / `values-staging.yaml` / `values-production.yaml` — per-environment overrides (never put real secret values here; production secrets live in a SOPS-encrypted `values-prod.sops.yaml` decrypted at deploy time — see `infra/helm/revocharts/README.md`)
- Templates: deployment, service, ingress, secret (SOPS-encrypted), configmap, HPA; bundled redis + monitoring (prometheus-config, grafana-dashboards), loki-stack chart for logs

```bash
sops --decrypt infra/helm/revocharts/values-prod.sops.yaml > /tmp/values-prod.yaml
helm upgrade --install opseron infra/helm/revocharts -f /tmp/values-prod.yaml --namespace opseron
rm /tmp/values-prod.yaml
```

Rollback: `kubectl rollout undo deployment/<service> -n opseron`.

## 8. Post-Deploy Verification

- Gateway: `GET /api/healthz` → `{ "status": "ok", "service": "api-gateway" }`
- Per service: `GET /healthz` (DB connectivity) and `GET /metrics` (Prometheus scrape) via the shared observability router
- Swagger: `GET /docs` (OpenAPI at `lib/api-spec/openapi.yaml`)
- Smoke: login → list view per module (leads, projects, finance) → confirm tenant-scoped rows and branch filtering
- Check `schema_migrations` ledger matches expected version; watch `kafka_dlq` for a quiet first hour

For incident response, see `docs/architecture/runbooks.md` (§4 service down/restart, §3 Kafka/DLQ).
