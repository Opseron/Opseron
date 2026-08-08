#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# build-changed.sh — Build only Docker services affected by git changes
#
# Usage:
#   ./scripts/build-changed.sh                    # diff against HEAD~1
#   ./scripts/build-changed.sh main               # diff against main branch
#   ./scripts/build-changed.sh HEAD~3             # diff against 3 commits ago
#   PUSH=true ./scripts/build-changed.sh main     # build + push images
#
# How it works:
#   1. Runs `git diff --name-only` against the given base ref
#   2. Maps changed paths to Compose service names using a path→service table
#   3. Calls `docker compose build` only for the affected services
#   4. Shared changes (pnpm-lock.yaml, services/shared, packages/*) trigger
#      a full rebuild of all backend services since the deps layer is shared.
#
# Requirements: git, docker (with BuildKit), bash ≥ 4
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

BASE_REF="${1:-HEAD~1}"
PUSH="${PUSH:-false}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml}"

# Activate BuildKit
export DOCKER_BUILDKIT=1
export COMPOSE_DOCKER_CLI_BUILD=1

# ── Path → service mapping ────────────────────────────────────────────────────
# Format: "path_prefix:compose_service_name"
# Order matters: more specific prefixes first.
declare -a PATH_MAP=(
  "services/api-gateway:api-gateway"
  "services/auth-service-go:auth-service"
  "services/sales-svc:sales-svc"
  "services/operations-svc:operations-svc"
  "services/platform-svc:platform-svc"
  "services/people-svc:people-svc"
  "services/finance-svc:finance-svc"
  "services/launcher-service:launcher-service"
  "services/service-service:service-service"
  "frontend/shell:shell"
)

# ── Paths that trigger a full backend rebuild ─────────────────────────────────
declare -a GLOBAL_BACKEND_TRIGGERS=(
  "pnpm-lock.yaml"
  "pnpm-workspace.yaml"
  "package.json"
  "tsconfig.base.json"
  "services/shared/"
  "packages/kafka-client/"
  "packages/schema-registry/"
  "lib/db/"
  "lib/api-client-react/"
  "lib/api-spec/"
  "lib/api-zod/"
  "docker/service.Dockerfile"
  "docker/base/Dockerfile.node-base"
)

declare -a GLOBAL_FRONTEND_TRIGGERS=(
  "pnpm-lock.yaml"
  "pnpm-workspace.yaml"
  "package.json"
  "frontend/shared/"
  "lib/api-client-react/"
  "docker/frontend.Dockerfile"
  "docker/nginx/"
  "docker/base/Dockerfile.node-base"
)

ALL_BACKEND_SERVICES=(
  api-gateway auth-service sales-svc operations-svc
  platform-svc people-svc finance-svc
  launcher-service service-service
)

ALL_FRONTEND_SERVICES=(
  shell
)

# ── Collect changed files ─────────────────────────────────────────────────────
echo "🔍 Diffing against ${BASE_REF}..."
CHANGED_FILES=$(git diff --name-only "${BASE_REF}" HEAD 2>/dev/null || git diff --name-only "${BASE_REF}" 2>/dev/null)

if [[ -z "$CHANGED_FILES" ]]; then
  echo "✅ No changes detected against ${BASE_REF}. Nothing to build."
  exit 0
fi

echo "📝 Changed files:"
echo "$CHANGED_FILES" | sed 's/^/   /'

# ── Check for global triggers ─────────────────────────────────────────────────
REBUILD_ALL_BACKEND=false
REBUILD_ALL_FRONTEND=false

for trigger in "${GLOBAL_BACKEND_TRIGGERS[@]}"; do
  if echo "$CHANGED_FILES" | grep -q "^${trigger}"; then
    echo "⚡ Global backend trigger matched: ${trigger}"
    REBUILD_ALL_BACKEND=true
    break
  fi
done

for trigger in "${GLOBAL_FRONTEND_TRIGGERS[@]}"; do
  if echo "$CHANGED_FILES" | grep -q "^${trigger}"; then
    echo "⚡ Global frontend trigger matched: ${trigger}"
    REBUILD_ALL_FRONTEND=true
    break
  fi
done

# ── Collect targeted services ─────────────────────────────────────────────────
declare -A SERVICES_TO_BUILD

if [[ "$REBUILD_ALL_BACKEND" == "true" ]]; then
  for svc in "${ALL_BACKEND_SERVICES[@]}"; do
    SERVICES_TO_BUILD[$svc]=1
  done
fi

if [[ "$REBUILD_ALL_FRONTEND" == "true" ]]; then
  for svc in "${ALL_FRONTEND_SERVICES[@]}"; do
    SERVICES_TO_BUILD[$svc]=1
  done
fi

# Map individual file changes to services
for entry in "${PATH_MAP[@]}"; do
  path="${entry%%:*}"
  service="${entry##*:}"
  if echo "$CHANGED_FILES" | grep -q "^${path}"; then
    SERVICES_TO_BUILD[$service]=1
  fi
done

if [[ ${#SERVICES_TO_BUILD[@]} -eq 0 ]]; then
  echo "✅ No service-affecting changes detected. Nothing to build."
  exit 0
fi

# ── Build ─────────────────────────────────────────────────────────────────────
SERVICE_LIST="${!SERVICES_TO_BUILD[*]}"
echo ""
echo "🏗️  Building ${#SERVICES_TO_BUILD[@]} service(s): ${SERVICE_LIST}"
echo ""

# BuildKit parallelises builds automatically; --parallel is implicit with BuildKit
docker compose -f "${COMPOSE_FILE}" build \
  --build-arg BUILDKIT_INLINE_CACHE=1 \
  ${SERVICE_LIST}

if [[ "$PUSH" == "true" ]]; then
  echo ""
  echo "📤 Pushing images..."
  docker compose -f "${COMPOSE_FILE}" push ${SERVICE_LIST}
fi

echo ""
echo "✅ Done. Built: ${SERVICE_LIST}"
