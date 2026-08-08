#!/usr/bin/env bash
# apply-schemas.sh — Apply schema.sql for all services via psql
# Usage: ./scripts/apply-schemas.sh
# Requires: DATABASE_URL env var (owner connection with CREATE TABLE privileges)
# Loads .env from repo root if DATABASE_URL is not already set.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# Load .env if DATABASE_URL not already set
if [[ -z "${DATABASE_URL:-}" && -f "${REPO_ROOT}/.env" ]]; then
  set -o allexport
  # shellcheck disable=SC1091
  source "${REPO_ROOT}/.env"
  set +o allexport
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL is not set. Set it in .env or export it before running this script." >&2
  exit 1
fi

# Map service directory name → env var name for per-service DB URL
# Falls back to DATABASE_URL (owner connection) if per-service var is not set.
declare -A SERVICE_DB_VAR=(
  [api-gateway]="DATABASE_URL"
  [auth-service]="AUTH_DATABASE_URL"
  [sales-svc]="SALES_DATABASE_URL"
  [operations-svc]="OPERATIONS_DATABASE_URL"
  [platform-svc]="PLATFORM_DATABASE_URL"
  [people-svc]="PEOPLE_DATABASE_URL"
  [finance-svc]="FINANCE_DATABASE_URL"
  [launcher-service]="DATABASE_URL"
  [service-service]="SERVICE_DATABASE_URL"
)

PASS=0
FAIL=0
SKIP=0
FAILED_SERVICES=()

echo "=== Applying schemas for all services ==="
echo ""

for service_dir in "${REPO_ROOT}/services"/*/; do
  service=$(basename "${service_dir}")
  schema_file="${service_dir}schema.sql"

  # Skip services without a schema.sql
  if [[ ! -f "${schema_file}" ]]; then
    echo "  SKIP  ${service} (no schema.sql)"
    ((SKIP++)) || true
    continue
  fi

  # Resolve DB URL for this service
  db_var="${SERVICE_DB_VAR[${service}]:-DATABASE_URL}"
  db_url="${!db_var:-${DATABASE_URL}}"

  if [[ -z "${db_url}" ]]; then
    echo "  FAIL  ${service} (${db_var} not set and DATABASE_URL is empty)"
    FAILED_SERVICES+=("${service}")
    ((FAIL++)) || true
    continue
  fi

  # Apply schema
  if psql "${db_url}" -f "${schema_file}" --quiet 2>&1; then
    echo "  OK    ${service}"
    ((PASS++)) || true
  else
    echo "  FAIL  ${service} (psql exited non-zero)"
    FAILED_SERVICES+=("${service}")
    ((FAIL++)) || true
  fi
done

echo ""
echo "=== Results: ${PASS} OK, ${FAIL} FAILED, ${SKIP} SKIPPED ==="

if [[ ${FAIL} -gt 0 ]]; then
  echo ""
  echo "Failed services:"
  for svc in "${FAILED_SERVICES[@]}"; do
    echo "  - ${svc}"
  done
  exit 1
fi

exit 0
