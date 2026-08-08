// Feature: docker-k8s-observability-cicd, Property 18 (CI): CI workflow assertions

import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

// ── Types ────────────────────────────────────────────────────────────────────

interface WorkflowStep {
  name?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  id?: string;
}

interface WorkflowJob {
  'runs-on': string;
  steps: WorkflowStep[];
}

interface CiWorkflow {
  name?: string;
  on: {
    pull_request?: {
      branches?: string[];
    };
    push?: {
      branches?: string[];
    };
  };
  jobs: Record<string, WorkflowJob>;
}

// ── Load CI workflow ──────────────────────────────────────────────────────────

let ci: CiWorkflow;

beforeAll(() => {
  const raw = readFileSync(resolve(ROOT, '.github/workflows/ci.yml'), 'utf8');
  ci = yaml.load(raw) as CiWorkflow;
});

// ── Requirement 15.1: Trigger is pull_request targeting main ─────────────────

describe('Requirement 15.1: CI trigger', () => {
  it('triggers on pull_request', () => {
    expect(ci.on.pull_request, 'CI workflow must have pull_request trigger').toBeDefined();
  });

  it('targets the main branch', () => {
    const branches = ci.on.pull_request?.branches ?? [];
    expect(branches, 'pull_request trigger must target main').toContain('main');
  });
});

// ── Requirements 15.2–15.5: Required run steps are present ───────────────────

describe('Requirements 15.2–15.5: Required CI steps', () => {
  let steps: WorkflowStep[];

  beforeAll(() => {
    const jobs = Object.values(ci.jobs);
    expect(jobs.length, 'CI workflow must have at least one job').toBeGreaterThan(0);
    steps = jobs[0].steps;
  });

  it('has a pnpm install --frozen-lockfile step (Req 15.2)', () => {
    const found = steps.some(s => s.run?.includes('pnpm install --frozen-lockfile'));
    expect(found, 'Missing step: pnpm install --frozen-lockfile').toBe(true);
  });

  it('has a typecheck step (Req 15.3)', () => {
    const found = steps.some(s => s.run?.includes('pnpm run typecheck'));
    expect(found, 'Missing step: pnpm run typecheck').toBe(true);
  });

  it('has a lint step (Req 15.4)', () => {
    const found = steps.some(s => s.run?.includes('pnpm run lint'));
    expect(found, 'Missing step: pnpm run lint').toBe(true);
  });

  it('has a build step (Req 15.5)', () => {
    const found = steps.some(s => s.run?.includes('pnpm -r --if-present run build'));
    expect(found, 'Missing step: pnpm -r --if-present run build').toBe(true);
  });
});

// ── Requirement 15.7: actions/cache step keyed on pnpm-lock.yaml ─────────────

describe('Requirement 15.7: pnpm cache step', () => {
  let steps: WorkflowStep[];

  beforeAll(() => {
    const jobs = Object.values(ci.jobs);
    steps = jobs[0].steps;
  });

  it('has an actions/cache step', () => {
    const found = steps.some(s => s.uses?.startsWith('actions/cache'));
    expect(found, 'Missing actions/cache step').toBe(true);
  });

  it('actions/cache key references pnpm-lock.yaml', () => {
    const cacheStep = steps.find(s => s.uses?.startsWith('actions/cache'));
    expect(cacheStep, 'actions/cache step must exist').toBeDefined();
    const key = cacheStep!.with?.key as string | undefined;
    expect(key, 'actions/cache key must reference pnpm-lock.yaml').toMatch(/pnpm-lock\.yaml/);
  });
});

// ── CD Workflow Tests ─────────────────────────────────────────────────────────
// Feature: docker-k8s-observability-cicd, Property 18: CD pipeline builds and pushes images for all services

import { SERVICE_REGISTRY } from './fixtures/service-registry.js';

interface MatrixEntry {
  service: string;
  dockerfile?: string;
}

interface CdJob {
  'runs-on': string;
  needs?: string | string[];
  environment?: string | { name: string };
  strategy?: {
    matrix?: {
      include?: MatrixEntry[];
    };
  };
  steps: WorkflowStep[];
}

interface CdWorkflow {
  name?: string;
  on: {
    push?: { branches?: string[] };
  };
  jobs: Record<string, CdJob>;
}

let cd: CdWorkflow;

beforeAll(() => {
  const raw = readFileSync(resolve(ROOT, '.github/workflows/cd.yml'), 'utf8');
  cd = yaml.load(raw) as CdWorkflow;
});

// ── Property 18: CD pipeline builds and pushes images for all services ────────

describe('Property 18: CD pipeline covers all services (Req 16.2, 16.4)', () => {
  let matrixEntries: MatrixEntry[];

  beforeAll(() => {
    matrixEntries = cd.jobs['build-push']?.strategy?.matrix?.include ?? [];
  });

  it('build-push job has a matrix strategy', () => {
    expect(matrixEntries.length, 'build-push matrix must have entries').toBeGreaterThan(0);
  });

  it('matrix includes all backend services', () => {
    const matrixServices = matrixEntries.map(e => e.service);
    for (const { name } of SERVICE_REGISTRY) {
      expect(matrixServices, `Matrix must include backend service: ${name}`).toContain(name);
    }
  });

  it('matrix includes the shell frontend', () => {
    const matrixServices = matrixEntries.map(e => e.service);
    expect(matrixServices, 'Matrix must include shell frontend').toContain('shell');
  });

  it('build-push step tags each image with both SHA and latest', () => {
    const buildStep = cd.jobs['build-push']?.steps.find(
      s => s.uses?.startsWith('docker/build-push-action'),
    );
    expect(buildStep, 'docker/build-push-action step must exist').toBeDefined();
    const tags = buildStep!.with?.tags as string | undefined;
    expect(tags, 'tags must include github.sha').toMatch(/github\.sha/);
    expect(tags, 'tags must include :latest tag').toMatch(/:latest/);
  });
});

// ── Requirement 17.1: deploy-staging has no environment gate ─────────────────

describe('Requirement 17.1: deploy-staging auto-deploys (no environment gate)', () => {
  it('deploy-staging job exists', () => {
    expect(cd.jobs['deploy-staging'], 'deploy-staging job must exist').toBeDefined();
  });

  it('deploy-staging has no environment gate', () => {
    const env = cd.jobs['deploy-staging']?.environment;
    expect(env, 'deploy-staging must NOT have an environment gate').toBeUndefined();
  });

  it('deploy-staging needs build-push', () => {
    const needs = cd.jobs['deploy-staging']?.needs;
    const needsArr = Array.isArray(needs) ? needs : [needs];
    expect(needsArr, 'deploy-staging must depend on build-push').toContain('build-push');
  });
});

// ── Requirement 17.2: deploy-production requires manual approval ──────────────

describe('Requirement 17.2: deploy-production requires environment gate', () => {
  it('deploy-production job exists', () => {
    expect(cd.jobs['deploy-production'], 'deploy-production job must exist').toBeDefined();
  });

  it('deploy-production has environment: production', () => {
    const env = cd.jobs['deploy-production']?.environment;
    const envName = typeof env === 'string' ? env : (env as { name: string })?.name;
    expect(envName, 'deploy-production must have environment: production').toBe('production');
  });

  it('deploy-production needs deploy-staging', () => {
    const needs = cd.jobs['deploy-production']?.needs;
    const needsArr = Array.isArray(needs) ? needs : [needs];
    expect(needsArr, 'deploy-production must depend on deploy-staging').toContain('deploy-staging');
  });
});

// ── Requirement 17.5: rollback step present in both deploy jobs ───────────────

describe('Requirement 17.5: rollback step present in deploy jobs', () => {
  function hasRollbackStep(steps: WorkflowStep[]): boolean {
    return steps.some(s => s.run?.includes('helm rollback'));
  }

  it('deploy-staging has a helm rollback step', () => {
    const steps = cd.jobs['deploy-staging']?.steps ?? [];
    expect(hasRollbackStep(steps), 'deploy-staging must have a helm rollback step').toBe(true);
  });

  it('deploy-production has a helm rollback step', () => {
    const steps = cd.jobs['deploy-production']?.steps ?? [];
    expect(hasRollbackStep(steps), 'deploy-production must have a helm rollback step').toBe(true);
  });
});
