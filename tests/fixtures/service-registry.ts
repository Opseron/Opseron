// Feature: docker-k8s-observability-cicd
// Canonical service registry — matches docker-compose.yml (consolidated services)

export interface ServiceEntry {
  name: string;
  port: number;
  /** Internal services are reachable only via the backend network (no host port). */
  internal?: boolean;
}

/**
 * Consolidated backend services with their assigned ports.
 * This is the single source of truth for property tests.
 */
export const SERVICE_REGISTRY: ServiceEntry[] = [
  // Edge — the only host-exposed entry point (api-gateway 3000).
  { name: 'api-gateway',          port: 3000 },

  // Internal — reachable only on the compose network (see docker-compose.yml
  // "SECURITY (P1)" note): they trust x-user-*/x-tenant-* headers and must
  // never be exposed to the host or the internet.
  { name: 'auth-service',         port: 3001, internal: true },
  { name: 'sales-svc',            port: 3003, internal: true },
  { name: 'operations-svc',       port: 3007, internal: true },
  { name: 'platform-svc',         port: 3009, internal: true },
  { name: 'people-svc',           port: 3010, internal: true },
  { name: 'finance-svc',          port: 3015, internal: true },
  { name: 'launcher-service',     port: 3027, internal: true },
  { name: 'service-service',      port: 3028, internal: true },
];
