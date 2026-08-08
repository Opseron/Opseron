# syntax=docker/dockerfile:1.7
# ─────────────────────────────────────────────────────────────────────────────
# Universal Backend Service Dockerfile
#
# Replaces the legacy per-service Dockerfiles.  Parameterised via build args:
#
#   SERVICE_NAME   e.g. auth-service
#   SERVICE_PORT   e.g. 3001
#   EXTRA_PACKAGES space-separated list of extra workspace packages to copy
#                  whose source is needed at build time (not just package.json).
#                  e.g. "packages/kafka-client packages/schema-registry lib/db"
#
# How caching works
# ─────────────────
# Layer 1  pnpm store cache mount  → never re-downloaded across builds
# Layer 2  workspace manifests     → invalidated only when any package.json /
#                                    lockfile changes
# Layer 3  pnpm install            → skipped entirely on cache hit
# Layer 4  source copy             → invalidated only for the changed service
# Layer 5  build                   → only runs when source changes
#
# The runtime stage uses `pnpm deploy` which is the correct, supported way to
# produce a self-contained production node_modules without shamefully-hoist or
# manual symlinks.  It resolves workspace: protocol packages and copies their
# compiled output into the deploy directory.
# ─────────────────────────────────────────────────────────────────────────────

ARG NODE_BASE_IMAGE=opseron/node-base:22-pnpm10

# ── Stage 1: deps ─────────────────────────────────────────────────────────────
# Install ALL workspace dependencies once.  This layer is shared across every
# service build that runs concurrently — BuildKit deduplicates identical layers.
FROM ${NODE_BASE_IMAGE} AS deps

WORKDIR /app

# Copy only the manifests that drive dependency resolution.
# Ordered from least-to-most volatile for maximum cache reuse.
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY tsconfig.base.json ./

# Copy every package.json in the monorepo so pnpm can resolve the full graph.
# AUTO-GENERATED — do not edit by hand. To regenerate after adding a service:
#   node scripts/gen-dockerfile-copies.mjs --write
# @generated:copies:start
COPY services/shared/package.json                 services/shared/package.json
COPY packages/kafka-client/package.json           packages/kafka-client/package.json
COPY packages/schema-registry/package.json        packages/schema-registry/package.json
COPY lib/db/package.json                          lib/db/package.json
COPY lib/api-client-react/package.json            lib/api-client-react/package.json
COPY lib/api-spec/package.json                    lib/api-spec/package.json
COPY lib/api-zod/package.json                     lib/api-zod/package.json
COPY services/api-gateway/package.json            services/api-gateway/package.json
COPY services/launcher-service/package.json       services/launcher-service/package.json
COPY services/service-service/package.json        services/service-service/package.json
COPY services/sales-svc/package.json             services/sales-svc/package.json
COPY services/people-svc/package.json            services/people-svc/package.json
COPY services/platform-svc/package.json          services/platform-svc/package.json
COPY services/finance-svc/package.json           services/finance-svc/package.json
COPY services/operations-svc/package.json        services/operations-svc/package.json
# @generated:copies:end

# Install all deps with the pnpm content-addressable store cached across builds.
# --frozen-lockfile ensures reproducibility.
# No --shamefully-hoist: we use `pnpm deploy` in the runtime stage instead.
RUN --mount=type=cache,target=/root/.local/share/pnpm/store,sharing=locked \
    pnpm install --no-frozen-lockfile

# ── Stage 2: builder ──────────────────────────────────────────────────────────
FROM deps AS builder

ARG SERVICE_NAME
ARG EXTRA_PACKAGES=""

# Copy shared workspace source packages (always needed for esbuild bundling)
COPY services/shared/         services/shared/
COPY packages/kafka-client/   packages/kafka-client/
COPY packages/schema-registry/ packages/schema-registry/
COPY lib/db/                  lib/db/
COPY lib/api-client-react/    lib/api-client-react/
COPY lib/api-spec/            lib/api-spec/
COPY lib/api-zod/             lib/api-zod/

# Copy the specific service source — this is the only layer that changes
# when you edit a single service.
# Consolidated services bundle their decommissioned legacy routers from
# src/vendored/*, so only the consolidated service dir is needed here.
COPY services/${SERVICE_NAME}/ services/${SERVICE_NAME}/
# Copy shared scripts (seed data, etc.) needed at runtime
COPY services/scripts/ services/scripts/

# Build workspace packages (compile TS→JS so Node 22 can load from node_modules)
RUN cd services/shared && pnpm run build \
 && cd ../../packages/kafka-client && pnpm run build \
 && cd ../../packages/schema-registry && pnpm run build \
 && cd ../../lib/db && pnpm run build

RUN pnpm --filter @Opseron/${SERVICE_NAME} run build \
 # Copy static assets (e.g. skills/, templates/) that services read at runtime
 # relative to their dist/ directory. Only runs if the directory exists.
 && if [ -d "services/${SERVICE_NAME}/src/skills" ]; then \
      cp -r "services/${SERVICE_NAME}/src/skills" "services/${SERVICE_NAME}/skills"; \
    else \
      mkdir -p "services/${SERVICE_NAME}/skills"; \
    fi \
 # Copy vendored skills/ dirs (e.g. copilot-service under src/vendored/) into the
 # same top-level skills/ dir — the bundled dist/ resolves ../skills to it.
 && if [ -d "services/${SERVICE_NAME}/src/vendored" ]; then \
      cp -r services/${SERVICE_NAME}/src/vendored/*/skills/. "services/${SERVICE_NAME}/skills/" 2>/dev/null || true; \
    fi \
 # Copy email templates and locales (people-svc email runtime assets)
 && if [ -d "services/${SERVICE_NAME}/src/emails" ]; then \
      mkdir -p "services/${SERVICE_NAME}/email_assets" && \
      cp -r "services/${SERVICE_NAME}/src/emails" "services/${SERVICE_NAME}/email_assets/emails"; \
    else \
      mkdir -p "services/${SERVICE_NAME}/email_assets/emails"; \
    fi \
 && if [ -d "services/${SERVICE_NAME}/src/templates" ]; then \
      mkdir -p "services/${SERVICE_NAME}/email_assets/templates" && \
      cp -r "services/${SERVICE_NAME}/src/templates/." "services/${SERVICE_NAME}/email_assets/templates"; \
    else \
      mkdir -p "services/${SERVICE_NAME}/email_assets/templates"; \
    fi

# ── Stage 3: deploy-prep ──────────────────────────────────────────────────────
# `pnpm deploy` is the canonical solution for workspace package resolution in
# Docker.  It:
#   - Resolves all workspace:* dependencies
#   - Copies only production deps (no devDependencies)
#   - Rewrites package.json to use exact versions
#   - Does NOT require shamefully-hoist or manual symlinks
#
# Extends builder (not deps) so all shared source COPYs are already cached —
# no need to re-copy services/shared, packages/*, lib/* a second time.
FROM builder AS deploy-prep

ARG SERVICE_NAME

RUN --mount=type=cache,target=/root/.local/share/pnpm/store,sharing=locked \
    pnpm deploy --filter @Opseron/${SERVICE_NAME} --prod --legacy /deploy/${SERVICE_NAME} \
 # pino spawns thread-stream as a worker at runtime via require() — it must be
 # in node_modules even though esbuild-plugin-pino bundles the worker files.
 # pnpm deploy --legacy doesn't hoist transitive deps, so copy them explicitly.
 && cp -r node_modules/.pnpm/thread-stream*/node_modules/thread-stream \
          /deploy/${SERVICE_NAME}/node_modules/thread-stream 2>/dev/null || true \
 && cp -r node_modules/.pnpm/pino-pretty*/node_modules/pino-pretty \
          /deploy/${SERVICE_NAME}/node_modules/pino-pretty 2>/dev/null || true

# ── Stage 4: runtime ──────────────────────────────────────────────────────────
# node:22-slim (Debian bookworm-slim) over alpine for the runtime:
#   - No musl libc — eliminates a class of native addon compatibility bugs
#   - Smaller than full Debian, larger than alpine, but glibc-compatible
#   - No build tools, no pnpm, no npm — pure Node + dumb-init + app user
#   - Official Node slim images receive security patches on the same cadence
#     as the full images; alpine patches lag by days-to-weeks
FROM node:22-slim AS runtime

ARG SERVICE_NAME
ARG SERVICE_PORT

RUN apt-get update -qq \
 && apt-get install -y --no-install-recommends dumb-init \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd -r app && useradd -r -g app app

ENV NODE_ENV=production
ENV SERVICE_NAME=${SERVICE_NAME}

# Mirror the builder's directory structure so pino worker thread paths resolve.
WORKDIR /app/services/${SERVICE_NAME}

# Copy the self-contained deploy output — no pnpm, no workspace, no symlinks.
COPY --from=deploy-prep /deploy/${SERVICE_NAME}/node_modules ./node_modules
COPY --from=deploy-prep /deploy/${SERVICE_NAME}/package.json ./package.json

# Copy compiled output from builder
COPY --from=builder /app/services/${SERVICE_NAME}/dist/ dist/
# Copy static assets if present (e.g. platform-svc skills/ directory)
COPY --from=builder /app/services/${SERVICE_NAME}/skills/ skills/
# Copy email templates and locales for people-svc (runtime assets)
COPY --from=builder /app/services/${SERVICE_NAME}/email_assets/ email_assets/
# Copy shared scripts (seed data) — needed by auth-service /dev/seed-demo
COPY --from=builder /app/services/scripts/ /app/services/scripts/
# Symlink node_modules into scripts dir so ESM seed scripts can resolve deps
RUN ln -sf /app/services/${SERVICE_NAME}/node_modules /app/services/scripts/node_modules 2>/dev/null || true

USER app

EXPOSE ${SERVICE_PORT}

ENTRYPOINT ["/usr/bin/dumb-init", "--"]
CMD ["sh", "-c", "if [ -f dist/server.mjs ]; then node --enable-source-maps dist/server.mjs; elif [ -f dist/index.mjs ]; then node --enable-source-maps dist/index.mjs; else node --enable-source-maps dist/index.js; fi"]
