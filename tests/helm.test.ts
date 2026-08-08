// Feature: docker-k8s-observability-cicd, Property 3: Helm generates all required Kubernetes resources per service
// Feature: docker-k8s-observability-cicd, Property 4: Deployment spec is correctly configured
// Feature: docker-k8s-observability-cicd, Property 5: Probe configuration is correct on all Deployments
// Feature: docker-k8s-observability-cicd, Property 6: imagePullPolicy follows tag convention
// Feature: docker-k8s-observability-cicd, Property 7: Init containers present for DB-backed services
// Feature: docker-k8s-observability-cicd, Property 8: Kubernetes Services expose the correct port

import { describe, it, expect, beforeAll } from 'vitest';
import { execSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import * as fc from 'fast-check';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const CHART_PATH = resolve(ROOT, 'infra/helm/revocharts');

// ── Types ────────────────────────────────────────────────────────────────────

interface K8sResource {
  apiVersion: string;
  kind: string;
  metadata: { name: string; labels?: Record<string, string> };
  spec: Record<string, unknown>;
}

interface Deployment extends K8sResource {
  spec: {
    replicas: number;
    template: {
      metadata: { annotations?: Record<string, string> };
      spec: {
        initContainers?: Container[];
        containers: Container[];
      };
    };
  };
}

interface Container {
  name: string;
  image: string;
  imagePullPolicy: string;
  envFrom?: EnvFrom[];
  readinessProbe?: Probe;
  livenessProbe?: Probe;
  resources?: Resources;
  command?: string[];
  ports?: { containerPort: number }[];
}

interface EnvFrom {
  configMapRef?: { name: string };
  secretRef?: { name: string };
}

interface Probe {
  httpGet?: { path: string; port: number };
  initialDelaySeconds?: number;
  periodSeconds?: number;
}

interface Resources {
  requests?: { cpu: string; memory: string };
  limits?: { cpu: string; memory: string };
}

interface K8sService extends K8sResource {
  spec: {
    type: string;
    ports: { port: number; targetPort: number }[];
    selector: Record<string, string>;
  };
}

interface HPA extends K8sResource {
  spec: {
    minReplicas: number;
    maxReplicas: number;
    metrics: HpaMetric[];
  };
}

interface HpaMetric {
  type: string;
  resource: { name: string; target: { type: string; averageUtilization: number } };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Run helm template and return all parsed YAML documents */
function helmTemplate(extraArgs = ''): K8sResource[] {
  const cmd = `helm template test-release "${CHART_PATH}" --skip-tests ${extraArgs}`;
  const output = execSync(cmd, { encoding: 'utf8' });
  const docs = yaml.loadAll(output) as (K8sResource | null)[];
  return docs.filter((d): d is K8sResource => d != null && typeof d === 'object');
}

function byKindAndName(docs: K8sResource[], kind: string): Map<string, K8sResource> {
  const map = new Map<string, K8sResource>();
  for (const doc of docs) {
    if (doc.kind === kind) map.set(doc.metadata.name, doc);
  }
  return map;
}

// ── Load values.yaml to drive assertions ─────────────────────────────────────

import { readFileSync } from 'node:fs';

interface ServiceValues {
  port: number;
  hasDb?: boolean;
  hasRedis?: boolean;
  replicas: number;
}

interface ValuesYaml {
  image: { registry: string; tag: string };
  github: { org: string };
  services: Record<string, ServiceValues>;
  resources: { requests: { cpu: string; memory: string }; limits: { cpu: string; memory: string } };
  hpa: { minReplicas: number; maxReplicas: number; cpuTargetUtilization: number };
}

const valuesRaw = readFileSync(resolve(CHART_PATH, 'values.yaml'), 'utf8');
const VALUES = yaml.load(valuesRaw) as ValuesYaml;
const SERVICE_NAMES = Object.keys(VALUES.services);

// ── Shared rendered output (default values) ───────────────────────────────────

let docs: K8sResource[];
let deployments: Map<string, Deployment>;
let services: Map<string, K8sService>;
let configMaps: Map<string, K8sResource>;
let secrets: Map<string, K8sResource>;
let hpas: Map<string, HPA>;

beforeAll(() => {
  docs = helmTemplate();
  deployments = byKindAndName(docs, 'Deployment') as Map<string, Deployment>;
  services = byKindAndName(docs, 'Service') as Map<string, K8sService>;
  configMaps = byKindAndName(docs, 'ConfigMap') as Map<string, K8sResource>;
  secrets = byKindAndName(docs, 'Secret') as Map<string, K8sResource>;
  hpas = byKindAndName(docs, 'HorizontalPodAutoscaler') as Map<string, HPA>;
});

// ── Property 3: Helm generates all required Kubernetes resources per service ──

describe('Property 3: Helm generates all required Kubernetes resources per service', () => {
  // Validates: Requirements 5.1, 7.1, 8.1, 9.1, 9.2

  it('generates a Deployment for every service', () => {
    for (const name of SERVICE_NAMES) {
      expect(deployments.has(name), `Missing Deployment for ${name}`).toBe(true);
    }
  });

  it('generates a ClusterIP Service for every service', () => {
    for (const name of SERVICE_NAMES) {
      expect(services.has(name), `Missing Service for ${name}`).toBe(true);
      const svc = services.get(name)!;
      expect(svc.spec.type, `${name} Service should be ClusterIP`).toBe('ClusterIP');
    }
  });

  it('generates a ConfigMap for every service', () => {
    for (const name of SERVICE_NAMES) {
      expect(configMaps.has(`${name}-config`), `Missing ConfigMap for ${name}`).toBe(true);
    }
  });

  it('generates a Secret for every service', () => {
    for (const name of SERVICE_NAMES) {
      expect(secrets.has(`${name}-secret`), `Missing Secret for ${name}`).toBe(true);
    }
  });

  it('generates an HPA for every service', () => {
    for (const name of SERVICE_NAMES) {
      expect(hpas.has(`${name}-hpa`), `Missing HPA for ${name}`).toBe(true);
    }
  });
});

// ── Property 4: Deployment spec is correctly configured ──────────────────────

describe('Property 4: Deployment spec is correctly configured', () => {
  // Validates: Requirements 5.2, 5.5, 5.6

  it('container image matches ghcr.io/<org>/<name>:<tag> for every Deployment', () => {
    const { registry, tag } = VALUES.image;
    const { org } = VALUES.github;

    for (const name of SERVICE_NAMES) {
      const dep = deployments.get(name)!;
      const container = dep.spec.template.spec.containers[0];
      const expectedImage = `${registry}/${org}/${name}:${tag}`;
      expect(container.image, `${name} image mismatch`).toBe(expectedImage);
    }
  });

  it('envFrom references both ConfigMap and Secret for every Deployment', () => {
    for (const name of SERVICE_NAMES) {
      const dep = deployments.get(name)!;
      const container = dep.spec.template.spec.containers[0];
      const envFrom = container.envFrom ?? [];

      const hasConfigMap = envFrom.some(e => e.configMapRef?.name === `${name}-config`);
      const hasSecret = envFrom.some(e => e.secretRef?.name === `${name}-secret`);

      expect(hasConfigMap, `${name} container missing configMapRef to ${name}-config`).toBe(true);
      expect(hasSecret, `${name} container missing secretRef to ${name}-secret`).toBe(true);
    }
  });

  it('resource requests and limits match values.yaml defaults for every Deployment', () => {
    const { requests, limits } = VALUES.resources;

    for (const name of SERVICE_NAMES) {
      const dep = deployments.get(name)!;
      const resources = dep.spec.template.spec.containers[0].resources;

      expect(resources, `${name} missing resources`).toBeDefined();
      expect(resources!.requests?.cpu, `${name} cpu request`).toBe(requests.cpu);
      expect(resources!.requests?.memory, `${name} memory request`).toBe(requests.memory);
      expect(resources!.limits?.cpu, `${name} cpu limit`).toBe(limits.cpu);
      expect(resources!.limits?.memory, `${name} memory limit`).toBe(limits.memory);
    }
  });
});

// ── Property 5: Probe configuration is correct on all Deployments ────────────

describe('Property 5: Probe configuration is correct on all Deployments', () => {
  // Validates: Requirements 5.3, 5.4

  it('readinessProbe uses httpGet /healthz on correct port with initialDelaySeconds: 10', () => {
    for (const name of SERVICE_NAMES) {
      const dep = deployments.get(name)!;
      const container = dep.spec.template.spec.containers[0];
      const probe = container.readinessProbe;
      const port = VALUES.services[name].port;

      expect(probe, `${name} missing readinessProbe`).toBeDefined();
      expect(probe!.httpGet?.path, `${name} readinessProbe path`).toBe('/healthz');
      expect(probe!.httpGet?.port, `${name} readinessProbe port`).toBe(port);
      expect(probe!.initialDelaySeconds, `${name} readinessProbe initialDelaySeconds`).toBe(10);
    }
  });

  it('livenessProbe uses httpGet /healthz on correct port with initialDelaySeconds: 30', () => {
    for (const name of SERVICE_NAMES) {
      const dep = deployments.get(name)!;
      const container = dep.spec.template.spec.containers[0];
      const probe = container.livenessProbe;
      const port = VALUES.services[name].port;

      expect(probe, `${name} missing livenessProbe`).toBeDefined();
      expect(probe!.httpGet?.path, `${name} livenessProbe path`).toBe('/healthz');
      expect(probe!.httpGet?.port, `${name} livenessProbe port`).toBe(port);
      expect(probe!.initialDelaySeconds, `${name} livenessProbe initialDelaySeconds`).toBe(30);
    }
  });
});

// ── Property 6: imagePullPolicy follows tag convention ───────────────────────

describe('Property 6: imagePullPolicy follows tag convention', () => {
  // Validates: Requirements 5.7

  it('imagePullPolicy is Always when tag is "latest"', () => {
    // Default values.yaml has tag: latest
    for (const name of SERVICE_NAMES) {
      const dep = deployments.get(name)!;
      const container = dep.spec.template.spec.containers[0];
      expect(container.imagePullPolicy, `${name} imagePullPolicy with latest tag`).toBe('Always');
    }
  });

  it('imagePullPolicy is IfNotPresent for any non-latest tag (property-based)', () => {
    fc.assert(
      fc.property(
        // Generate alphanumeric strings (like git SHAs) that are not "latest"
        // and are safe to pass as --set values without shell escaping issues
        fc.stringMatching(/^[a-z][a-z0-9]{1,39}$/).filter(s => s !== 'latest'),
        (tag) => {
          // Quote the tag value to prevent Helm from parsing numeric strings as int64
          const rendered = helmTemplate(`--set image.tag="${tag}"`);
          const deps = byKindAndName(rendered, 'Deployment') as Map<string, Deployment>;

          for (const name of SERVICE_NAMES) {
            const dep = deps.get(name);
            if (!dep) return false;
            const container = dep.spec.template.spec.containers[0];
            if (container.imagePullPolicy !== 'IfNotPresent') return false;
          }
          return true;
        }
      ),
      { numRuns: 5 } // limited runs since each invokes helm CLI
    );
  });
});

// ── Property 7: Init containers present for DB-backed services ───────────────

describe('Property 7: Init containers present for DB-backed services', () => {
  // Validates: Requirements 6.1, 6.2, 6.3, 6.4

  const dbServices = SERVICE_NAMES.filter(n => VALUES.services[n].hasDb);
  const nonDbServices = SERVICE_NAMES.filter(n => !VALUES.services[n].hasDb);

  it('every hasDb service has an init container', () => {
    for (const name of dbServices) {
      const dep = deployments.get(name)!;
      const initContainers = dep.spec.template.spec.initContainers ?? [];
      expect(initContainers.length, `${name} should have at least one init container`).toBeGreaterThan(0);
    }
  });

  it('init container uses the same image as the main container', () => {
    const { registry, tag } = VALUES.image;
    const { org } = VALUES.github;

    for (const name of dbServices) {
      const dep = deployments.get(name)!;
      const initContainers = dep.spec.template.spec.initContainers ?? [];
      const initContainer = initContainers[0];
      const expectedImage = `${registry}/${org}/${name}:${tag}`;

      expect(initContainer.image, `${name} init container image mismatch`).toBe(expectedImage);
    }
  });

  it('init container runs the db:push command', () => {
    for (const name of dbServices) {
      const dep = deployments.get(name)!;
      const initContainers = dep.spec.template.spec.initContainers ?? [];
      const initContainer = initContainers[0];
      const cmd = (initContainer.command ?? []).join(' ');

      expect(cmd, `${name} init container should run db:push`).toContain('db:push');
    }
  });

  it('init container receives env from the service Secret', () => {
    for (const name of dbServices) {
      const dep = deployments.get(name)!;
      const initContainers = dep.spec.template.spec.initContainers ?? [];
      const initContainer = initContainers[0];
      const envFrom = initContainer.envFrom ?? [];

      const hasSecret = envFrom.some(e => e.secretRef?.name === `${name}-secret`);
      expect(hasSecret, `${name} init container missing secretRef to ${name}-secret`).toBe(true);
    }
  });

  it('non-DB services have no init containers', () => {
    for (const name of nonDbServices) {
      const dep = deployments.get(name)!;
      const initContainers = dep.spec.template.spec.initContainers ?? [];
      expect(initContainers.length, `${name} should not have init containers`).toBe(0);
    }
  });
});

// ── Property 8: Kubernetes Services expose the correct port ──────────────────

describe('Property 8: Kubernetes Services expose the correct port', () => {
  // Validates: Requirements 7.2

  it('port and targetPort match values.yaml for every Service', () => {
    for (const name of SERVICE_NAMES) {
      const svc = services.get(name)!;
      const expectedPort = VALUES.services[name].port;
      const portEntry = svc.spec.ports[0];

      expect(portEntry.port, `${name} Service port mismatch`).toBe(expectedPort);
      expect(portEntry.targetPort, `${name} Service targetPort mismatch`).toBe(expectedPort);
    }
  });
});

// Feature: docker-k8s-observability-cicd, Property 9: TLS configuration is conditional on values
// Feature: docker-k8s-observability-cicd, Property 10: HPA configuration matches values
// Feature: docker-k8s-observability-cicd, Property 11: ConfigMaps contain no sensitive values
// Feature: docker-k8s-observability-cicd, Property 12: Secret values are base64-encoded
// Feature: docker-k8s-observability-cicd, Property 13: Secrets isolation — sensitive vars come only from Secrets
// Feature: docker-k8s-observability-cicd, Property 17: Prometheus scrape config covers all services

// ── Property 9: TLS configuration is conditional on values ───────────────────

describe('Property 9: TLS configuration is conditional on values', () => {
  // Validates: Requirements 7.5

  it('Ingress has no tls block when tls.enabled=false (default)', () => {
    const ingresses = byKindAndName(docs, 'Ingress');
    expect(ingresses.size, 'Expected exactly one Ingress').toBeGreaterThan(0);

    for (const [, ingress] of ingresses) {
      const spec = ingress.spec as { tls?: unknown; rules: unknown[] };
      expect(spec.tls, 'Ingress should not have tls block when tls.enabled=false').toBeUndefined();
    }
  });

  it('Ingress has tls block when tls.enabled=true', () => {
    const tlsDocs = helmTemplate('--set ingress.tls.enabled=true --set ingress.tls.secretName=opseron-tls');
    const ingresses = byKindAndName(tlsDocs, 'Ingress');
    expect(ingresses.size, 'Expected at least one Ingress').toBeGreaterThan(0);

    for (const [, ingress] of ingresses) {
      const spec = ingress.spec as { tls?: { hosts: string[]; secretName: string }[]; rules: unknown[] };
      expect(spec.tls, 'Ingress should have tls block when tls.enabled=true').toBeDefined();
      expect(Array.isArray(spec.tls), 'tls should be an array').toBe(true);
      expect(spec.tls!.length, 'tls array should have one entry').toBeGreaterThan(0);
      expect(spec.tls![0].secretName, 'tls secretName should match configured value').toBe('opseron-tls');
    }
  });

  it('Ingress tls block references the configured host', () => {
    const host = 'test.example.com';
    const tlsDocs = helmTemplate(`--set ingress.tls.enabled=true --set ingress.host=${host}`);
    const ingresses = byKindAndName(tlsDocs, 'Ingress');

    for (const [, ingress] of ingresses) {
      const spec = ingress.spec as { tls?: { hosts: string[]; secretName: string }[] };
      expect(spec.tls![0].hosts).toContain(host);
    }
  });
});

// ── Property 10: HPA configuration matches values ────────────────────────────

describe('Property 10: HPA configuration matches values', () => {
  // Validates: Requirements 8.2, 8.3, 8.4

  it('every HPA has minReplicas and maxReplicas matching values.yaml defaults', () => {
    const { minReplicas, maxReplicas } = VALUES.hpa;

    for (const name of SERVICE_NAMES) {
      const hpa = hpas.get(`${name}-hpa`)!;
      expect(hpa, `Missing HPA for ${name}`).toBeDefined();
      expect(hpa.spec.minReplicas, `${name} HPA minReplicas`).toBe(minReplicas);
      expect(hpa.spec.maxReplicas, `${name} HPA maxReplicas`).toBe(maxReplicas);
    }
  });

  it('every HPA has a CPU metric with 70% target utilization', () => {
    const { cpuTargetUtilization } = VALUES.hpa;

    for (const name of SERVICE_NAMES) {
      const hpa = hpas.get(`${name}-hpa`)!;
      const cpuMetric = hpa.spec.metrics.find(
        m => m.type === 'Resource' && m.resource?.name === 'cpu'
      );
      expect(cpuMetric, `${name} HPA missing CPU metric`).toBeDefined();
      expect(
        cpuMetric!.resource.target.averageUtilization,
        `${name} HPA CPU target utilization`
      ).toBe(cpuTargetUtilization);
    }
  });

  it('HPA has no memory metric by default (memoryEnabled not set)', () => {
    for (const name of SERVICE_NAMES) {
      const hpa = hpas.get(`${name}-hpa`)!;
      const memMetric = hpa.spec.metrics.find(
        m => m.type === 'Resource' && m.resource?.name === 'memory'
      );
      expect(memMetric, `${name} HPA should not have memory metric by default`).toBeUndefined();
    }
  });

  it('HPA includes memory metric at 80% when memoryEnabled=true for a service', () => {
    const testService = SERVICE_NAMES[0]; // use first service as test subject
    const memDocs = helmTemplate(`--set services.${testService}.hpa.memoryEnabled=true`);
    const memHpas = byKindAndName(memDocs, 'HorizontalPodAutoscaler') as Map<string, HPA>;

    const hpa = memHpas.get(`${testService}-hpa`)!;
    expect(hpa, `Missing HPA for ${testService}`).toBeDefined();

    const memMetric = hpa.spec.metrics.find(
      m => m.type === 'Resource' && m.resource?.name === 'memory'
    );
    expect(memMetric, `${testService} HPA should have memory metric when enabled`).toBeDefined();
    expect(
      memMetric!.resource.target.averageUtilization,
      `${testService} HPA memory target utilization should be 80`
    ).toBe(80);
  });

  it('per-service HPA overrides take precedence over global defaults', () => {
    const testService = SERVICE_NAMES[0];
    const overrideDocs = helmTemplate(
      `--set services.${testService}.hpa.minReplicas=2 --set services.${testService}.hpa.maxReplicas=10`
    );
    const overrideHpas = byKindAndName(overrideDocs, 'HorizontalPodAutoscaler') as Map<string, HPA>;

    const hpa = overrideHpas.get(`${testService}-hpa`)!;
    expect(hpa.spec.minReplicas, `${testService} HPA minReplicas override`).toBe(2);
    expect(hpa.spec.maxReplicas, `${testService} HPA maxReplicas override`).toBe(10);
  });
});

// ── Property 11: ConfigMaps contain no sensitive values ──────────────────────

describe('Property 11: ConfigMaps contain no sensitive values', () => {
  // Validates: Requirements 9.5

  const SENSITIVE_KEYS = [
    'DATABASE_URL',
    'JWT_SECRET',
    'S3_SECRET_ACCESS_KEY',
    'S3_ACCESS_KEY_ID',
    'SMTP_PASS',
    'REDIS_URL',
    'API_KEY',
  ];

  it('no ConfigMap contains a key from the sensitive blocklist', () => {
    // Only check our service ConfigMaps (those named <service-name>-config)
    const serviceConfigMaps = new Map(
      [...configMaps].filter(([name]) => SERVICE_NAMES.some(svc => name === `${svc}-config`))
    );
    for (const [cmName, cm] of serviceConfigMaps) {
      const data = (cm as K8sResource & { data?: Record<string, string> }).data ?? {};
      for (const sensitiveKey of SENSITIVE_KEYS) {
        expect(
          Object.keys(data).includes(sensitiveKey),
          `ConfigMap ${cmName} must not contain sensitive key "${sensitiveKey}"`
        ).toBe(false);
      }
    }
  });

  it('ConfigMaps only contain expected non-sensitive keys', () => {
    const ALLOWED_KEY_PATTERNS = [
      /^NODE_ENV$/,
      /^LOG_LEVEL$/,
      /^PORT$/,
      /_SERVICE_URL$/,
      /^API_GATEWAY_URL$/,
      /^API_GATEWAY_SERVICE_URL$/,
    ];

    // Only check our service ConfigMaps (those named <service-name>-config)
    const serviceConfigMaps = new Map(
      [...configMaps].filter(([name]) => SERVICE_NAMES.some(svc => name === `${svc}-config`))
    );
    for (const [cmName, cm] of serviceConfigMaps) {
      const data = (cm as K8sResource & { data?: Record<string, string> }).data ?? {};
      for (const key of Object.keys(data)) {
        const isAllowed = ALLOWED_KEY_PATTERNS.some(pattern => pattern.test(key));
        expect(isAllowed, `ConfigMap ${cmName} has unexpected key "${key}"`).toBe(true);
      }
    }
  });
});

// ── Property 12: Secret values are base64-encoded ────────────────────────────

describe('Property 12: Secret values are base64-encoded', () => {
  // Validates: Requirements 9.3

  const BASE64_REGEX = /^[A-Za-z0-9+/]*={0,2}$/;

  it('all non-empty Secret data values are valid base64', () => {
    // Render with actual secret values to test encoding
    const secretDocs = helmTemplate(
      '--set secrets.auth-service.databaseUrl=postgresql://user:pass@host/db ' +
      '--set secrets.auth-service.jwtSecret=supersecretjwtvalue123 ' +
      '--set secrets.operations-svc.redisUrl=redis://redis:6379'
    );
    const renderedSecrets = byKindAndName(secretDocs, 'Secret');

    for (const [secretName, secret] of renderedSecrets) {
      const data = (secret as K8sResource & { data?: Record<string, string> }).data ?? {};
      for (const [key, value] of Object.entries(data)) {
        if (value && value.trim() !== '') {
          expect(
            BASE64_REGEX.test(value),
            `Secret ${secretName} key "${key}" value is not valid base64: "${value}"`
          ).toBe(true);
        }
      }
    }
  });

  it('base64-decoded Secret values round-trip correctly', () => {
    const testValue = 'postgresql://user:password@neon.tech/mydb';
    const secretDocs = helmTemplate(`--set secrets.auth-service.databaseUrl=${testValue}`);
    const renderedSecrets = byKindAndName(secretDocs, 'Secret');

    const authSecret = renderedSecrets.get('auth-service-secret');
    expect(authSecret, 'auth-service-secret should exist').toBeDefined();

    const data = (authSecret as K8sResource & { data?: Record<string, string> }).data ?? {};
    const encodedValue = data['DATABASE_URL'];
    expect(encodedValue, 'DATABASE_URL should be present in auth-service-secret').toBeDefined();

    const decoded = Buffer.from(encodedValue, 'base64').toString('utf8');
    expect(decoded, 'Decoded DATABASE_URL should match original value').toBe(testValue);
  });
});

// ── Property 13: Secrets isolation — sensitive vars come only from Secrets ────

describe('Property 13: Secrets isolation — sensitive vars come only from Secrets', () => {
  // Validates: Requirements 18.1, 18.5

  const SENSITIVE_KEYS = [
    'DATABASE_URL',
    'JWT_SECRET',
    'S3_SECRET_ACCESS_KEY',
    'S3_ACCESS_KEY_ID',
    'SMTP_PASS',
    'REDIS_URL',
    'API_KEY',
  ];

  interface EnvVar {
    name: string;
    value?: string;
    valueFrom?: {
      configMapKeyRef?: { name: string; key: string };
      secretKeyRef?: { name: string; key: string };
    };
  }

  it('no Deployment container has sensitive env vars as hardcoded values', () => {
    for (const name of SERVICE_NAMES) {
      const dep = deployments.get(name)!;
      const container = dep.spec.template.spec.containers[0] as Container & { env?: EnvVar[] };
      const envVars = container.env ?? [];

      for (const envVar of envVars) {
        if (SENSITIVE_KEYS.includes(envVar.name)) {
          expect(
            envVar.value,
            `${name}: sensitive env var "${envVar.name}" must not be a hardcoded value`
          ).toBeUndefined();
        }
      }
    }
  });

  it('no Deployment container has sensitive env vars sourced from a ConfigMap', () => {
    for (const name of SERVICE_NAMES) {
      const dep = deployments.get(name)!;
      const container = dep.spec.template.spec.containers[0] as Container & { env?: EnvVar[] };
      const envVars = container.env ?? [];

      for (const envVar of envVars) {
        if (SENSITIVE_KEYS.includes(envVar.name)) {
          expect(
            envVar.valueFrom?.configMapKeyRef,
            `${name}: sensitive env var "${envVar.name}" must not use configMapKeyRef`
          ).toBeUndefined();
        }
      }
    }
  });

  it('sensitive env vars are sourced via secretRef in envFrom (not configMapRef)', () => {
    for (const name of SERVICE_NAMES) {
      const dep = deployments.get(name)!;
      const container = dep.spec.template.spec.containers[0];
      const envFrom = container.envFrom ?? [];

      // The secret ref must be present
      const hasSecretRef = envFrom.some(e => e.secretRef?.name === `${name}-secret`);
      expect(hasSecretRef, `${name}: container must have secretRef envFrom for ${name}-secret`).toBe(true);

      // Sensitive keys must NOT appear in the ConfigMap
      const cm = configMaps.get(`${name}-config`);
      if (cm) {
        const data = (cm as K8sResource & { data?: Record<string, string> }).data ?? {};
        for (const sensitiveKey of SENSITIVE_KEYS) {
          expect(
            Object.keys(data).includes(sensitiveKey),
            `${name}: ConfigMap must not contain sensitive key "${sensitiveKey}"`
          ).toBe(false);
        }
      }
    }
  });

  it('Secret template references .Values.secrets (not hardcoded values)', () => {
    // Verify that when no secrets are set in values, Secret data is empty
    // (proving the template reads from .Values.secrets, not hardcoded strings)
    // Only check our service Secrets (ending in -secret), not loki-stack ones
    const serviceSecrets = new Map(
      [...secrets].filter(([name]) => name.endsWith('-secret'))
    );
    for (const [secretName, secret] of serviceSecrets) {
      const data = (secret as K8sResource & { data?: Record<string, string> }).data ?? {};
      // With default empty-string values, no data keys should be present
      // (the template uses {{- if $secretValues.key }} guards)
      for (const [key, value] of Object.entries(data)) {
        expect(
          value,
          `Secret ${secretName} key "${key}" should not have a hardcoded non-empty value`
        ).toBe('');
      }
    }
  });
});

// ── Property 17: Prometheus scrape config covers all services ─────────────────

describe('Property 17: Prometheus scrape config covers all services', () => {
  // Validates: Requirements 12.1

  it('prometheus-config ConfigMap is present in helm template output', () => {
    const prometheusConfig = configMaps.get('prometheus-config');
    expect(prometheusConfig, 'prometheus-config ConfigMap should exist').toBeDefined();
  });

  it('prometheus-config contains a prometheus.yml key', () => {
    const prometheusConfig = configMaps.get('prometheus-config') as K8sResource & { data?: Record<string, string> };
    expect(prometheusConfig, 'prometheus-config ConfigMap should exist').toBeDefined();
    const data = prometheusConfig.data ?? {};
    expect(data['prometheus.yml'], 'prometheus-config should have prometheus.yml key').toBeDefined();
  });

  it('prometheus.yml sets global scrape_interval to 15s', () => {
    const prometheusConfig = configMaps.get('prometheus-config') as K8sResource & { data?: Record<string, string> };
    const promYml = prometheusConfig.data?.['prometheus.yml'] ?? '';
    const parsed = yaml.load(promYml) as { global?: { scrape_interval?: string } };
    expect(parsed.global?.scrape_interval, 'global scrape_interval should be 15s').toBe('15s');
  });

  it('prometheus.yml uses kubernetes_sd_configs with pod role', () => {
    const prometheusConfig = configMaps.get('prometheus-config') as K8sResource & { data?: Record<string, string> };
    const promYml = prometheusConfig.data?.['prometheus.yml'] ?? '';
    const parsed = yaml.load(promYml) as {
      scrape_configs?: Array<{
        job_name: string;
        kubernetes_sd_configs?: Array<{ role: string }>;
      }>;
    };

    const scrapeConfigs = parsed.scrape_configs ?? [];
    expect(scrapeConfigs.length, 'should have at least one scrape config').toBeGreaterThan(0);

    const hasPodRole = scrapeConfigs.some(cfg =>
      cfg.kubernetes_sd_configs?.some(sd => sd.role === 'pod')
    );
    expect(hasPodRole, 'at least one scrape config should use kubernetes_sd_configs with role: pod').toBe(true);
  });

  it('prometheus.yml relabel rules keep pods with prometheus.io/scrape: "true" annotation', () => {
    const prometheusConfig = configMaps.get('prometheus-config') as K8sResource & { data?: Record<string, string> };
    const promYml = prometheusConfig.data?.['prometheus.yml'] ?? '';
    const parsed = yaml.load(promYml) as {
      scrape_configs?: Array<{
        relabel_configs?: Array<{
          source_labels?: string[];
          action?: string;
          regex?: string;
        }>;
      }>;
    };

    const scrapeConfigs = parsed.scrape_configs ?? [];
    const hasScrapeAnnotationRule = scrapeConfigs.some(cfg =>
      cfg.relabel_configs?.some(rule =>
        rule.source_labels?.includes('__meta_kubernetes_pod_annotation_prometheus_io_scrape') &&
        rule.action === 'keep' &&
        rule.regex === 'true'
      )
    );
    expect(
      hasScrapeAnnotationRule,
      'relabel_configs should keep pods with prometheus.io/scrape: "true"'
    ).toBe(true);
  });

  it('prometheus.yml relabel rules use prometheus.io/port annotation to set scrape port', () => {
    const prometheusConfig = configMaps.get('prometheus-config') as K8sResource & { data?: Record<string, string> };
    const promYml = prometheusConfig.data?.['prometheus.yml'] ?? '';
    const parsed = yaml.load(promYml) as {
      scrape_configs?: Array<{
        relabel_configs?: Array<{
          source_labels?: string[];
          target_label?: string;
        }>;
      }>;
    };

    const scrapeConfigs = parsed.scrape_configs ?? [];
    const hasPortAnnotationRule = scrapeConfigs.some(cfg =>
      cfg.relabel_configs?.some(rule =>
        rule.source_labels?.includes('__meta_kubernetes_pod_annotation_prometheus_io_port') &&
        rule.target_label === '__address__'
      )
    );
    expect(
      hasPortAnnotationRule,
      'relabel_configs should use prometheus.io/port annotation to set __address__'
    ).toBe(true);
  });

  it('every service Deployment has prometheus.io/scrape: "true" pod annotation', () => {
    for (const name of SERVICE_NAMES) {
      const dep = deployments.get(name)!;
      const annotations = dep.spec.template.metadata.annotations ?? {};
      expect(
        annotations['prometheus.io/scrape'],
        `${name} pod template should have prometheus.io/scrape: "true"`
      ).toBe('true');
    }
  });

  it('every service Deployment has prometheus.io/port pod annotation matching its port', () => {
    for (const name of SERVICE_NAMES) {
      const dep = deployments.get(name)!;
      const annotations = dep.spec.template.metadata.annotations ?? {};
      const expectedPort = String(VALUES.services[name].port);
      expect(
        annotations['prometheus.io/port'],
        `${name} pod template should have prometheus.io/port: "${expectedPort}"`
      ).toBe(expectedPort);
    }
  });

  it('every service Deployment has prometheus.io/path: "/metrics" pod annotation', () => {
    for (const name of SERVICE_NAMES) {
      const dep = deployments.get(name)!;
      const annotations = dep.spec.template.metadata.annotations ?? {};
      expect(
        annotations['prometheus.io/path'],
        `${name} pod template should have prometheus.io/path: "/metrics"`
      ).toBe('/metrics');
    }
  });
});
