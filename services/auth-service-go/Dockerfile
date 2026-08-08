# syntax=docker/dockerfile:1.7
# ─────────────────────────────────────────────────────────────────────────────
# Auth Service — Go
# Multi-stage build: compile → minimal distroless runtime
# go.sum is generated inside the build stage so no local Go install is needed.
# ─────────────────────────────────────────────────────────────────────────────

# ── Stage 1: build ────────────────────────────────────────────────────────────
FROM golang:1.25-bookworm AS builder

WORKDIR /app

# Copy all source first so go mod tidy can resolve imports.
COPY . .

# Generate go.sum from the actual source, download all modules, then compile.
# Cache mounts keep downloaded modules across rebuilds.
RUN --mount=type=cache,target=/root/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    go mod tidy && \
    CGO_ENABLED=0 GOOS=linux GOARCH=arm64 \
    go build -ldflags="-s -w" -trimpath \
    -o /auth-service ./cmd/server

# ── Stage 2: runtime ──────────────────────────────────────────────────────────
# distroless/static: no shell, no package manager — minimal attack surface.
# Runs as nonroot by default.
FROM gcr.io/distroless/static-debian12:nonroot AS runtime

COPY --from=builder /auth-service /auth-service

EXPOSE 3001

ENTRYPOINT ["/auth-service"]
