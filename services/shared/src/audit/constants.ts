/**
 * Shared audit-ingest configuration.
 *
 * Every cross-service audit write (permission denials, Kafka fallback,
 * fire-and-forget mutation audits) must POST to the SAME auth-service route.
 * The auth-service exposes `POST /internal/audit` (see auth-service-go
 * server.go) — this constant is the single source of truth so no consumer
 * drifts to a 404ing legacy path again.
 */

export const AUDIT_INGEST_PATH = "/internal/audit";

/** Resolve the auth-service base URL from the environment. */
export function authServiceBaseUrl(): string {
  return process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";
}

/** Full audit ingest URL: `${base}${AUDIT_INGEST_PATH}`. */
export function auditIngestUrl(): string {
  return `${authServiceBaseUrl()}${AUDIT_INGEST_PATH}`;
}
