# ─────────────────────────────────────────────────────────────────────────────
# Opseron — Docker Bake Configuration
#
# Build all services in parallel (respecting base image dependency):
#   docker buildx bake -f docker/bake.hcl --push
#
# Build a single service:
#   docker buildx bake -f docker/bake.hcl --push api-gateway
#
# Environment variables:
#   REGISTRY   Container registry (default: ghcr.io/opseron)
#   TAG        Image tag (default: latest)
# ─────────────────────────────────────────────────────────────────────────────

variable "REGISTRY" {
  default = "ghcr.io/opseron"
}

variable "TAG" {
  default = "latest"
}

# ── Service port map ───────────────────────────────────────────────────────
# Consolidated backend services only (legacy microservices merged into
# sales-svc / operations-svc / platform-svc / people-svc / finance-svc).
locals {
  service_ports = {
    api-gateway       = "3000"
    sales-svc         = "3003"
    operations-svc    = "3007"
    platform-svc      = "3009"
    people-svc        = "3010"
    finance-svc       = "3015"
    launcher-service  = "3027"
    service-service   = "3028"
  }
}

# ── Target groups ───────────────────────────────────────────────────────────

group "default" {
  targets = concat(
    ["node-base", "auth-service-go", "shell", "subdomain-proxy"],
    keys(local.service_ports),
  )
}

# ── Node Base Image ──────────────────────────────────────────────────────────
# Foundation image used by all Node.js services and frontends.
# Rebuild only when Node or pnpm version changes.
target "node-base" {
  dockerfile = "docker/base/Dockerfile.node-base"
  context    = "."
  tags       = ["${REGISTRY}/node-base:22-pnpm10"]
  cache-from = ["type=registry,ref=${REGISTRY}/cache:node-base"]
  cache-to   = ["type=registry,mode=max,ref=${REGISTRY}/cache:node-base"]
}

# ── Go Auth Service ──────────────────────────────────────────────────────────
target "auth-service-go" {
  dockerfile = "services/auth-service-go/Dockerfile"
  context    = "services/auth-service-go"
  tags       = ["${REGISTRY}/auth-service-go:${TAG}", "${REGISTRY}/auth-service-go:latest"]
  cache-from = ["type=registry,ref=${REGISTRY}/cache:auth-service-go"]
  cache-to   = ["type=registry,mode=max,ref=${REGISTRY}/cache:auth-service-go"]
}

# ── Node.js Backend Services ──────────────────────────────────────────────────
# 8 consolidated services sharing docker/service.Dockerfile parameterised by
# build args (auth-service-go uses its own Go Dockerfile).
# BuildKit deduplicates identical layers (pnpm install) across concurrent builds.
target "node-service" {
  for_each   = toset(keys(local.service_ports))
  name       = each.value
  dockerfile = "docker/service.Dockerfile"
  context    = "."
  args = {
    SERVICE_NAME    = each.value
    SERVICE_PORT    = lookup(local.service_ports, each.value, "3000")
    NODE_BASE_IMAGE = "${REGISTRY}/node-base:22-pnpm10"
  }
  tags = [
    "${REGISTRY}/${each.value}:${TAG}",
    "${REGISTRY}/${each.value}:latest",
  ]
  cache-from = ["type=registry,ref=${REGISTRY}/cache:${each.value}"]
  cache-to   = ["type=registry,mode=max,ref=${REGISTRY}/cache:${each.value}"]
}

# ── Frontend Shell ────────────────────────────────────────────────────────────
target "shell" {
  dockerfile = "docker/frontend.Dockerfile"
  context    = "."
  args = {
    APP_NAME        = "shell"
    FILTER_NAME     = "@Opseron/frontend-shell"
    IS_SHELL        = "true"
    NODE_BASE_IMAGE = "${REGISTRY}/node-base:22-pnpm10"
  }
  tags = [
    "${REGISTRY}/shell:${TAG}",
    "${REGISTRY}/shell:latest",
  ]
  cache-from = ["type=registry,ref=${REGISTRY}/cache:shell"]
  cache-to   = ["type=registry,mode=max,ref=${REGISTRY}/cache:shell"]
}

# ── Subdomain Proxy (nginx) ───────────────────────────────────────────────────
target "subdomain-proxy" {
  dockerfile = "docker/nginx/Dockerfile"
  context    = "."
  tags = [
    "${REGISTRY}/subdomain-proxy:${TAG}",
    "${REGISTRY}/subdomain-proxy:latest",
  ]
  cache-from = ["type=registry,ref=${REGISTRY}/cache:subdomain-proxy"]
  cache-to   = ["type=registry,mode=max,ref=${REGISTRY}/cache:subdomain-proxy"]
}
