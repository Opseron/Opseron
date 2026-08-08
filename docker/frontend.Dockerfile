# syntax=docker/dockerfile:1.7
# ─────────────────────────────────────────────────────────────────────────────
# Universal Frontend Dockerfile
#
# Replaces all 24 per-frontend Dockerfiles.  Parameterised via build args:
#
#   APP_NAME       e.g. catalog  (maps to frontend/catalog/)
#   FILTER_NAME    e.g. @Opseron/frontend-catalog
#
# For the shell app (which bundles all micro-frontends), pass:
#   APP_NAME=shell
#   FILTER_NAME=@Opseron/frontend-shell
#   IS_SHELL=true
# ─────────────────────────────────────────────────────────────────────────────

ARG NODE_BASE_IMAGE=opseron/node-base:22-pnpm10

# ── Stage 1: deps ─────────────────────────────────────────────────────────────
FROM ${NODE_BASE_IMAGE} AS deps

WORKDIR /app

COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY tsconfig.base.json ./

# AUTO-GENERATED — do not edit by hand. To regenerate after adding a frontend:
#   node scripts/gen-dockerfile-copies.mjs --write
# @generated:copies:start
COPY lib/api-client-react/package.json lib/api-client-react/package.json
COPY lib/api-spec/package.json         lib/api-spec/package.json
COPY lib/api-zod/package.json          lib/api-zod/package.json
COPY frontend/shared/package.json      frontend/shared/package.json

# All frontend package manifests — pnpm needs the full graph to resolve catalog:
COPY frontend/auth/package.json          frontend/auth/package.json
COPY frontend/catalog/package.json       frontend/catalog/package.json
COPY frontend/collaboration/package.json frontend/collaboration/package.json
COPY frontend/commerce/package.json      frontend/commerce/package.json
COPY frontend/compliance/package.json    frontend/compliance/package.json
COPY frontend/config/package.json        frontend/config/package.json
COPY frontend/crm/package.json           frontend/crm/package.json
COPY frontend/developer/package.json     frontend/developer/package.json
COPY frontend/finance/package.json       frontend/finance/package.json
COPY frontend/hr/package.json            frontend/hr/package.json
COPY frontend/knowledge/package.json     frontend/knowledge/package.json
COPY frontend/leads/package.json         frontend/leads/package.json
COPY frontend/marketing/package.json     frontend/marketing/package.json
COPY frontend/mrp/package.json           frontend/mrp/package.json
COPY frontend/notifications/package.json frontend/notifications/package.json
COPY frontend/presales/package.json      frontend/presales/package.json
COPY frontend/procurement/package.json   frontend/procurement/package.json
COPY frontend/projects/package.json      frontend/projects/package.json
COPY frontend/quotations/package.json    frontend/quotations/package.json
COPY frontend/reports/package.json       frontend/reports/package.json
COPY frontend/service/package.json       frontend/service/package.json
COPY frontend/shell/package.json         frontend/shell/package.json
COPY frontend/tickets/package.json       frontend/tickets/package.json
COPY frontend/vendors/package.json       frontend/vendors/package.json
COPY frontend/website/package.json       frontend/website/package.json
# @generated:copies:end

RUN --mount=type=cache,target=/root/.local/share/pnpm/store,sharing=locked \
    pnpm install --frozen-lockfile \
    && ([ "$(uname -m)" = "aarch64" ] && pnpm add -w --ignore-scripts @rollup/rollup-linux-arm64-musl lightningcss-linux-arm64-musl || true)

# ── Stage 2: builder ──────────────────────────────────────────────────────────
FROM deps AS builder

ARG APP_NAME
ARG FILTER_NAME
ARG IS_SHELL=false

# Always copy shared lib source
COPY lib/api-client-react/ lib/api-client-react/
COPY lib/api-spec/         lib/api-spec/
COPY lib/api-zod/          lib/api-zod/
COPY frontend/shared/      frontend/shared/

# Shell needs all frontends' source (its vite.config imports them all).
# Individual apps only need their own directory — copy everything once here;
# non-shell vite configs only reference their own directory so extras are inert.
COPY frontend/ frontend/

RUN pnpm --filter ${FILTER_NAME} run build

# ── Stage 3: runtime ──────────────────────────────────────────────────────────
FROM nginx:1.27-alpine AS runtime

ARG APP_NAME

# Run nginx as non-root.
# Pre-create every directory nginx needs at runtime so it never has to mkdir
# as root. The "user" directive is intentionally absent from nginx.conf —
# nginx warns and ignores it when the master process is already non-root.
RUN addgroup -S nginx-app && adduser -S -G nginx-app nginx-app \
 && mkdir -p \
      /var/cache/nginx/client_temp \
      /var/cache/nginx/proxy_temp \
      /var/cache/nginx/fastcgi_temp \
      /var/cache/nginx/uwsgi_temp \
      /var/cache/nginx/scgi_temp \
 && chown -R nginx-app:nginx-app \
      /var/cache/nginx \
      /usr/share/nginx/html \
      /etc/nginx/conf.d \
 && touch /var/run/nginx.pid \
 && chown nginx-app:nginx-app /var/run/nginx.pid

COPY --from=builder /app/frontend/${APP_NAME}/dist/ /usr/share/nginx/html/
COPY docker/nginx/nginx.conf /etc/nginx/nginx.conf
COPY frontend/${APP_NAME}/nginx.conf /etc/nginx/conf.d/default.conf

USER nginx-app

EXPOSE 80
