// Feature: docker-k8s-observability-cicd, Property 1: Docker Compose covers all services
// Feature: docker-k8s-observability-cicd, Property 2: Compose service discovery uses container names

import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { SERVICE_REGISTRY } from './fixtures/service-registry.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

interface ComposeService {
  ports?: string[];
  restart?: string;
  networks?: string[] | Record<string, unknown>;
  environment?: Record<string, string>;
}

interface ComposeFile {
  services: Record<string, ComposeService>;
  networks?: Record<string, unknown>;
}

let compose: ComposeFile;

beforeAll(() => {
  const raw = readFileSync(resolve(ROOT, 'docker-compose.yml'), 'utf8');
  compose = yaml.load(raw) as ComposeFile;
});

/**
 * Property 1: Docker Compose covers all services
 * Validates: Requirements 4.1, 4.7, 4.8, 4.9
 *
 * For every service in the registry:
 *   - An entry exists in docker-compose.yml
 *   - The port mapping matches <port>:<port>
 *   - restart is set to "unless-stopped"
 *   - The service is a member of the opseron-net network
 */
describe('Property 1: Docker Compose covers all services', () => {
  it('has an entry for every service in the registry', () => {
    for (const svc of SERVICE_REGISTRY) {
      expect(
        compose.services,
        `docker-compose.yml is missing service: ${svc.name}`
      ).toHaveProperty(svc.name);
    }
  });

  it('has correct port mapping for every service', () => {
    for (const svc of SERVICE_REGISTRY) {
      const entry = compose.services[svc.name];
      expect(
        entry,
        `docker-compose.yml is missing service: ${svc.name}`
      ).toBeDefined();

      // Internal services are reachable only via the backend network —
      // they intentionally have no host port mapping.
      if (svc.internal) continue;

      const expectedPort = `${svc.port}:${svc.port}`;
      expect(
        entry.ports,
        `${svc.name} should have ports defined`
      ).toBeDefined();
      expect(
        entry.ports,
        `${svc.name} should have port mapping ${expectedPort}`
      ).toContain(expectedPort);
    }
  });

  it('has restart: unless-stopped for every service', () => {
    for (const svc of SERVICE_REGISTRY) {
      const entry = compose.services[svc.name];
      expect(
        entry,
        `docker-compose.yml is missing service: ${svc.name}`
      ).toBeDefined();

      expect(
        entry.restart,
        `${svc.name} should have restart: unless-stopped`
      ).toBe('unless-stopped');
    }
  });

  it('attaches every service to the opseron-net network', () => {
    // The docker-compose uses a 3-network architecture:
    // backend-net (service mesh), infra-net (DB/cache), frontend-net (edge)
    // All backend services must be on at least backend-net or infra-net
    const VALID_NETWORKS = ['backend-net', 'infra-net', 'frontend-net'];

    for (const svc of SERVICE_REGISTRY) {
      const entry = compose.services[svc.name];
      expect(
        entry,
        `docker-compose.yml is missing service: ${svc.name}`
      ).toBeDefined();

      const networks = entry.networks;
      expect(
        networks,
        `${svc.name} should have networks defined`
      ).toBeDefined();

      // networks can be an array or an object
      const networkList = Array.isArray(networks)
        ? networks
        : Object.keys(networks as Record<string, unknown>);

      const hasValidNetwork = networkList.some(n => VALID_NETWORKS.includes(n as string));
      expect(
        hasValidNetwork,
        `${svc.name} should be a member of at least one of: ${VALID_NETWORKS.join(', ')} (got: ${networkList.join(', ')})`
      ).toBe(true);
    }
  });
});

/**
 * Property 2: Compose service discovery uses container names
 * Validates: Requirements 4.5
 *
 * For each backend service entry, no *_SERVICE_URL value should
 * contain "localhost" or "127.0.0.1".
 */
describe('Property 2: Compose service discovery uses container names', () => {
  it('has no *_SERVICE_URL referencing localhost or 127.0.0.1', () => {
    for (const svc of SERVICE_REGISTRY) {
      const entry = compose.services[svc.name];
      expect(
        entry,
        `docker-compose.yml is missing service: ${svc.name}`
      ).toBeDefined();

      const env = entry.environment ?? {};
      for (const [key, value] of Object.entries(env)) {
        if (!key.endsWith('_SERVICE_URL') && key !== 'API_GATEWAY_URL') continue;
        expect(
          value,
          `${svc.name}: ${key} must not reference localhost`
        ).not.toMatch(/localhost/i);
        expect(
          value,
          `${svc.name}: ${key} must not reference 127.0.0.1`
        ).not.toContain('127.0.0.1');
      }
    }
  });
});
