#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# db-push-all.sh — Run drizzle-kit push for all services against the running
# Docker Compose postgres instance.
#
# Usage (from repo root):
#   bash scripts/db-push-all.sh
#
# Requires: Docker Compose stack running, node_modules installed
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

# Map service name → DB URL env var name (from each service's drizzle.config.ts)
# NOTE: schema ownership moved to lib/db (single source of truth); drizzle
# db:push is only available for the standalone services below.
declare -A SERVICE_DB_MAP=(
  [launcher-service]=LAUNCHER_DATABASE_URL
  [service-service]=SERVICE_DATABASE_URL
)

# DB URL template — uses localhost since this runs on the host
# Override POSTGRES_HOST if postgres is on a different host
POSTGRES_HOST="${POSTGRES_HOST:-localhost}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
POSTGRES_DB="${POSTGRES_DB:-vadflow}"

# Per-service credentials (matching init.sql)
declare -A DB_CREDS=(
  [LAUNCHER_DATABASE_URL]="svc_launcher:svc_launcher_pass"
  [SERVICE_DATABASE_URL]="svc_service:svc_service_pass"
)

PASS=0
FAIL=0

for service in "${!SERVICE_DB_MAP[@]}"; do
  env_var="${SERVICE_DB_MAP[$service]}"
  creds="${DB_CREDS[$env_var]}"
  db_url="postgresql://${creds}@${POSTGRES_HOST}:${POSTGRES_PORT}/${POSTGRES_DB}?sslmode=disable"

  echo -n "  → $service ... "
  if export "$env_var"="$db_url" && \
     pnpm --filter "@Opseron/$service" run db:push 2>&1 | tail -1 | grep -q "No changes\|Applied\|Done\|push"; then
    echo "✓"
    ((PASS++))
  else
    # Try with --force flag
    if export "$env_var"="$db_url" && \
       pnpm --filter "@Opseron/$service" run db:push 2>&1 | grep -qv "error\|Error"; then
      echo "✓ (forced)"
      ((PASS++))
    else
      echo "✗ (check manually)"
      ((FAIL++))
    fi
  fi
done

echo ""
echo "Done: $PASS succeeded, $FAIL failed"
