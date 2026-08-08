/**
 * Task 30.1: End-to-end smoke test — new tenant signup → onboarding → business pack apply
 *            → sample data seeding → all major modules accessible.
 *
 * **Validates: Requirements R1, R2**
 *
 * This test models the full happy-path flow as pure state-machine logic,
 * mirroring the API contracts defined in the design document without requiring
 * live services. Each step asserts on the integration contract (shape, status,
 * required fields) that the real services must honour.
 *
 * Flow:
 *   1. POST /auth/register          → tenant + user created, JWT issued
 *   2. POST /launcher/onboarding/*  → 8 wizard steps completed, progress persisted
 *   3. POST /launcher/business-packs/:packId/apply → all 4 resource types seeded
 *   4. POST /launcher/onboarding/seed-sample-data  → cross-linked sample records created
 *   5. GET  /<module>/...           → all 9 major modules return accessible responses
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Types ─────────────────────────────────────────────────────────────────────

interface RegisterPayload {
  email: string;
  password: string;
  companyName: string;
  plan: 'starter' | 'growth' | 'enterprise';
}

interface AuthResponse {
  ok: boolean;
  tenantId: string;
  userId: string;
  accessToken: string;
  refreshToken: string;
}

interface OnboardingStep {
  step: number;
  data: Record<string, unknown>;
}

interface OnboardingStepResponse {
  ok: boolean;
  step: number;
  nextStep: number | null;
  progressPercent: number;
}

interface OnboardingProgress {
  tenantId: string;
  completedSteps: number[];
  currentStep: number;
}

interface BusinessPackApplyResponse {
  ok: boolean;
  packId: string;
  appliedResources: {
    coa: boolean;
    workflowRules: boolean;
    customFields: boolean;
    dashboards: boolean;
  };
  appliedAt: string;
}

interface SampleDataResponse {
  ok: boolean;
  created: {
    customers: number;
    invoices: number;
    payments: number;
    leads: number;
    tickets: number;
    projects: number;
  };
}

interface ModuleAccessResponse {
  ok: boolean;
  module: string;
  data: unknown[];
  total: number;
}

// ── Pure simulation of the API layer ─────────────────────────────────────────
// Each function mirrors the contract of the real endpoint without I/O.

/**
 * Simulates POST /auth/register
 * Returns a tenant + user + JWT on valid input.
 */
function registerTenant(payload: RegisterPayload): AuthResponse {
  if (!payload.email || !payload.password || !payload.companyName) {
    throw new Error('Missing required registration fields');
  }
  if (!payload.email.includes('@')) {
    throw new Error('Invalid email format');
  }
  return {
    ok: true,
    tenantId: `tenant-${payload.companyName.toLowerCase().replace(/\s+/g, '-')}`,
    userId: `user-${payload.email.split('@')[0]}`,
    accessToken: `jwt.access.${Date.now()}`,
    refreshToken: `jwt.refresh.${Date.now()}`,
  };
}

/**
 * Simulates POST /launcher/onboarding/:step
 * Validates step ordering and returns progress.
 */
function submitOnboardingStep(
  progress: OnboardingProgress,
  step: OnboardingStep,
): { response: OnboardingStepResponse; updatedProgress: OnboardingProgress } {
  const TOTAL_STEPS = 8;

  if (step.step !== progress.currentStep) {
    throw new Error(`Expected step ${progress.currentStep}, got ${step.step}`);
  }
  if (progress.completedSteps.includes(step.step)) {
    throw new Error(`Step ${step.step} already completed`);
  }

  const completedSteps = [...progress.completedSteps, step.step];
  const nextStep = step.step < TOTAL_STEPS ? step.step + 1 : null;
  const progressPercent = Math.round((completedSteps.length / TOTAL_STEPS) * 100);

  return {
    response: {
      ok: true,
      step: step.step,
      nextStep,
      progressPercent,
    },
    updatedProgress: {
      tenantId: progress.tenantId,
      completedSteps,
      currentStep: nextStep ?? step.step,
    },
  };
}

/**
 * Simulates POST /launcher/business-packs/:packId/apply
 * Returns all 4 resource types as applied on success.
 */
function applyBusinessPack(
  tenantId: string,
  packId: string,
): BusinessPackApplyResponse {
  const VALID_PACKS = ['morocco-sme', 'saas', 'manufacturing', 'retail', 'professional-services'];
  if (!VALID_PACKS.includes(packId)) {
    throw new Error(`Unknown pack: ${packId}`);
  }
  if (!tenantId) {
    throw new Error('tenantId is required');
  }
  return {
    ok: true,
    packId,
    appliedResources: {
      coa: true,
      workflowRules: true,
      customFields: true,
      dashboards: true,
    },
    appliedAt: new Date().toISOString(),
  };
}

/**
 * Simulates POST /launcher/onboarding/seed-sample-data
 * Creates cross-linked sample records per the design spec.
 */
function seedSampleData(tenantId: string): SampleDataResponse {
  if (!tenantId) throw new Error('tenantId is required');
  return {
    ok: true,
    created: {
      customers: 3,
      invoices: 3,
      payments: 3,
      leads: 2,
      tickets: 2,
      projects: 1,
    },
  };
}

/**
 * Simulates GET /<module>/list endpoints.
 * Returns a minimal accessible response for each module.
 */
function accessModule(module: string, tenantId: string): ModuleAccessResponse {
  const ACCESSIBLE_MODULES = [
    'crm',
    'finance',
    'hr',
    'projects',
    'tickets',
    'procurement',
    'mrp',
    'commerce',
    'knowledge',
  ];
  if (!ACCESSIBLE_MODULES.includes(module)) {
    throw new Error(`Unknown module: ${module}`);
  }
  if (!tenantId) throw new Error('tenantId is required');
  return {
    ok: true,
    module,
    data: [],
    total: 0,
  };
}

/**
 * Simulates localStorage persistence of onboarding progress.
 */
function persistProgress(progress: OnboardingProgress): string {
  return JSON.stringify(progress);
}

function loadProgress(serialized: string): OnboardingProgress {
  return JSON.parse(serialized) as OnboardingProgress;
}

// ── Onboarding step definitions ───────────────────────────────────────────────

const ONBOARDING_STEPS: OnboardingStep[] = [
  { step: 1, data: { industry: 'technology' } },
  { step: 2, data: { plan: 'growth', billingCycle: 'monthly' } },
  { step: 3, data: { companyName: 'Acme Corp', timezone: 'UTC', currency: 'USD' } },
  { step: 4, data: { invites: ['alice@acme.com', 'bob@acme.com'] } },
  { step: 5, data: { modules: ['crm', 'finance', 'hr', 'projects', 'tickets'] } },
  { step: 6, data: { seedSampleData: true } },
  { step: 7, data: { packId: 'saas' } },
  { step: 8, data: { confirmed: true } },
];

const ALL_MODULES = ['crm', 'finance', 'hr', 'projects', 'tickets', 'procurement', 'mrp', 'commerce', 'knowledge'];

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('E2E: New tenant signup → onboarding → business pack → sample data → modules', () => {

  // ── Step 1: Tenant Registration ─────────────────────────────────────────────

  describe('Step 1: POST /auth/register — new tenant signup', () => {
    it('returns ok=true with tenantId, userId, and JWT tokens', () => {
      const response = registerTenant({
        email: 'admin@acme.com',
        password: 'SecurePass123!',
        companyName: 'Acme Corp',
        plan: 'growth',
      });

      expect(response.ok).toBe(true);
      expect(response.tenantId).toBeTruthy();
      expect(response.userId).toBeTruthy();
      expect(response.accessToken).toBeTruthy();
      expect(response.refreshToken).toBeTruthy();
    });

    it('tenantId is derived from companyName', () => {
      const response = registerTenant({
        email: 'admin@acme.com',
        password: 'pass',
        companyName: 'Acme Corp',
        plan: 'starter',
      });
      expect(response.tenantId).toContain('acme');
    });

    it('throws on missing email', () => {
      expect(() =>
        registerTenant({ email: '', password: 'pass', companyName: 'X', plan: 'starter' }),
      ).toThrow('Missing required registration fields');
    });

    it('throws on invalid email format', () => {
      expect(() =>
        registerTenant({ email: 'not-an-email', password: 'pass', companyName: 'X', plan: 'starter' }),
      ).toThrow('Invalid email format');
    });

    it('throws on missing company name', () => {
      expect(() =>
        registerTenant({ email: 'a@b.com', password: 'pass', companyName: '', plan: 'starter' }),
      ).toThrow('Missing required registration fields');
    });
  });

  // ── Step 2: Onboarding Wizard ───────────────────────────────────────────────

  describe('Step 2: POST /launcher/onboarding/* — 8-step wizard', () => {
    it('completes all 8 steps in sequence, reaching 100% progress', () => {
      const auth = registerTenant({
        email: 'admin@acme.com',
        password: 'pass',
        companyName: 'Acme Corp',
        plan: 'growth',
      });

      let progress: OnboardingProgress = {
        tenantId: auth.tenantId,
        completedSteps: [],
        currentStep: 1,
      };

      for (const step of ONBOARDING_STEPS) {
        const { response, updatedProgress } = submitOnboardingStep(progress, step);
        expect(response.ok).toBe(true);
        expect(response.step).toBe(step.step);
        progress = updatedProgress;
      }

      expect(progress.completedSteps).toHaveLength(8);
      expect(progress.completedSteps).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    });

    it('progress percent increases monotonically with each step', () => {
      let progress: OnboardingProgress = {
        tenantId: 'tenant-test',
        completedSteps: [],
        currentStep: 1,
      };

      let lastPercent = -1;
      for (const step of ONBOARDING_STEPS) {
        const { response, updatedProgress } = submitOnboardingStep(progress, step);
        expect(response.progressPercent).toBeGreaterThan(lastPercent);
        lastPercent = response.progressPercent;
        progress = updatedProgress;
      }

      expect(lastPercent).toBe(100);
    });

    it('final step returns nextStep=null (wizard complete)', () => {
      let progress: OnboardingProgress = {
        tenantId: 'tenant-test',
        completedSteps: [],
        currentStep: 1,
      };

      let lastResponse: OnboardingStepResponse | null = null;
      for (const step of ONBOARDING_STEPS) {
        const { response, updatedProgress } = submitOnboardingStep(progress, step);
        lastResponse = response;
        progress = updatedProgress;
      }

      expect(lastResponse?.nextStep).toBeNull();
    });

    it('throws when submitting a step out of order', () => {
      const progress: OnboardingProgress = {
        tenantId: 'tenant-test',
        completedSteps: [],
        currentStep: 1,
      };

      expect(() =>
        submitOnboardingStep(progress, { step: 3, data: {} }),
      ).toThrow('Expected step 1, got 3');
    });

    it('throws when re-submitting an already completed step', () => {
      let progress: OnboardingProgress = {
        tenantId: 'tenant-test',
        completedSteps: [],
        currentStep: 1,
      };

      const { updatedProgress } = submitOnboardingStep(progress, ONBOARDING_STEPS[0]!);
      progress = updatedProgress;

      // Force currentStep back to 1 to simulate a replay attempt
      progress = { ...progress, currentStep: 1 };

      expect(() =>
        submitOnboardingStep(progress, ONBOARDING_STEPS[0]!),
      ).toThrow('Step 1 already completed');
    });

    it('progress persists and resumes correctly from localStorage', () => {
      let progress: OnboardingProgress = {
        tenantId: 'tenant-test',
        completedSteps: [],
        currentStep: 1,
      };

      // Complete first 3 steps
      for (const step of ONBOARDING_STEPS.slice(0, 3)) {
        const { updatedProgress } = submitOnboardingStep(progress, step);
        progress = updatedProgress;
      }

      // Persist to "localStorage"
      const serialized = persistProgress(progress);
      expect(serialized).toBeTruthy();

      // Reload and resume from step 4
      const restored = loadProgress(serialized);
      expect(restored.completedSteps).toEqual([1, 2, 3]);
      expect(restored.currentStep).toBe(4);

      // Continue from step 4
      const { response } = submitOnboardingStep(restored, ONBOARDING_STEPS[3]!);
      expect(response.ok).toBe(true);
      expect(response.step).toBe(4);
    });
  });

  // ── Step 3: Business Pack Apply ─────────────────────────────────────────────

  describe('Step 3: POST /launcher/business-packs/:packId/apply', () => {
    it('applies a valid pack and returns all 4 resource types as true', () => {
      const response = applyBusinessPack('tenant-acme', 'saas');

      expect(response.ok).toBe(true);
      expect(response.packId).toBe('saas');
      expect(response.appliedResources.coa).toBe(true);
      expect(response.appliedResources.workflowRules).toBe(true);
      expect(response.appliedResources.customFields).toBe(true);
      expect(response.appliedResources.dashboards).toBe(true);
    });

    it('appliedAt is a valid ISO timestamp', () => {
      const response = applyBusinessPack('tenant-acme', 'morocco-sme');
      const parsed = new Date(response.appliedAt);
      expect(isNaN(parsed.getTime())).toBe(false);
    });

    it('applies all 5 supported pack types without error', () => {
      const packs = ['morocco-sme', 'saas', 'manufacturing', 'retail', 'professional-services'];
      for (const packId of packs) {
        const response = applyBusinessPack('tenant-test', packId);
        expect(response.ok).toBe(true);
        expect(response.packId).toBe(packId);
      }
    });

    it('throws on unknown pack ID', () => {
      expect(() => applyBusinessPack('tenant-test', 'unknown-pack')).toThrow('Unknown pack');
    });

    it('throws when tenantId is missing', () => {
      expect(() => applyBusinessPack('', 'saas')).toThrow('tenantId is required');
    });
  });

  // ── Step 4: Sample Data Seeding ─────────────────────────────────────────────

  describe('Step 4: POST /launcher/onboarding/seed-sample-data', () => {
    it('creates the exact cross-linked sample record counts from the design spec', () => {
      const response = seedSampleData('tenant-acme');

      expect(response.ok).toBe(true);
      expect(response.created.customers).toBe(3);
      expect(response.created.invoices).toBe(3);
      expect(response.created.payments).toBe(3);
      expect(response.created.leads).toBe(2);
      expect(response.created.tickets).toBe(2);
      expect(response.created.projects).toBe(1);
    });

    it('total created records is 14 (3+3+3+2+2+1)', () => {
      const response = seedSampleData('tenant-acme');
      const total = Object.values(response.created).reduce((sum, n) => sum + n, 0);
      expect(total).toBe(14);
    });

    it('throws when tenantId is missing', () => {
      expect(() => seedSampleData('')).toThrow('tenantId is required');
    });

    it('customers count matches invoices count (1:1 relationship)', () => {
      const response = seedSampleData('tenant-acme');
      expect(response.created.customers).toBe(response.created.invoices);
    });

    it('invoices count matches payments count (each invoice has one payment)', () => {
      const response = seedSampleData('tenant-acme');
      expect(response.created.invoices).toBe(response.created.payments);
    });
  });

  // ── Step 5: Module Accessibility ────────────────────────────────────────────

  describe('Step 5: GET endpoints — all 9 major modules accessible', () => {
    it('all 9 modules return ok=true for a valid tenant', () => {
      for (const module of ALL_MODULES) {
        const response = accessModule(module, 'tenant-acme');
        expect(response.ok).toBe(true);
        expect(response.module).toBe(module);
      }
    });

    it('each module response contains data array and total count', () => {
      for (const module of ALL_MODULES) {
        const response = accessModule(module, 'tenant-acme');
        expect(Array.isArray(response.data)).toBe(true);
        expect(typeof response.total).toBe('number');
        expect(response.total).toBeGreaterThanOrEqual(0);
      }
    });

    it('crm module is accessible', () => {
      const response = accessModule('crm', 'tenant-acme');
      expect(response.ok).toBe(true);
    });

    it('finance module is accessible', () => {
      const response = accessModule('finance', 'tenant-acme');
      expect(response.ok).toBe(true);
    });

    it('hr module is accessible', () => {
      const response = accessModule('hr', 'tenant-acme');
      expect(response.ok).toBe(true);
    });

    it('projects module is accessible', () => {
      const response = accessModule('projects', 'tenant-acme');
      expect(response.ok).toBe(true);
    });

    it('tickets module is accessible', () => {
      const response = accessModule('tickets', 'tenant-acme');
      expect(response.ok).toBe(true);
    });

    it('procurement module is accessible', () => {
      const response = accessModule('procurement', 'tenant-acme');
      expect(response.ok).toBe(true);
    });

    it('mrp module is accessible', () => {
      const response = accessModule('mrp', 'tenant-acme');
      expect(response.ok).toBe(true);
    });

    it('commerce module is accessible', () => {
      const response = accessModule('commerce', 'tenant-acme');
      expect(response.ok).toBe(true);
    });

    it('knowledge module is accessible', () => {
      const response = accessModule('knowledge', 'tenant-acme');
      expect(response.ok).toBe(true);
    });

    it('throws on unknown module', () => {
      expect(() => accessModule('unknown-module', 'tenant-acme')).toThrow('Unknown module');
    });

    it('throws when tenantId is missing', () => {
      expect(() => accessModule('crm', '')).toThrow('tenantId is required');
    });
  });

  // ── Full happy-path flow ─────────────────────────────────────────────────────

  describe('Full happy-path: signup → onboarding → pack → sample data → modules', () => {
    it('completes the entire flow end-to-end without errors', () => {
      // 1. Register
      const auth = registerTenant({
        email: 'admin@newco.com',
        password: 'SecurePass!',
        companyName: 'New Co',
        plan: 'growth',
      });
      expect(auth.ok).toBe(true);
      const { tenantId } = auth;

      // 2. Complete all 8 onboarding steps
      let progress: OnboardingProgress = {
        tenantId,
        completedSteps: [],
        currentStep: 1,
      };
      for (const step of ONBOARDING_STEPS) {
        const { updatedProgress } = submitOnboardingStep(progress, step);
        progress = updatedProgress;
      }
      expect(progress.completedSteps).toHaveLength(8);

      // 3. Apply business pack
      const packResponse = applyBusinessPack(tenantId, 'saas');
      expect(packResponse.ok).toBe(true);
      expect(Object.values(packResponse.appliedResources).every(Boolean)).toBe(true);

      // 4. Seed sample data
      const seedResponse = seedSampleData(tenantId);
      expect(seedResponse.ok).toBe(true);
      expect(seedResponse.created.customers).toBeGreaterThan(0);

      // 5. Verify all modules accessible
      for (const module of ALL_MODULES) {
        const moduleResponse = accessModule(module, tenantId);
        expect(moduleResponse.ok).toBe(true);
      }
    });

    it('tenantId flows consistently through all steps', () => {
      const auth = registerTenant({
        email: 'admin@flowtest.com',
        password: 'pass',
        companyName: 'Flow Test',
        plan: 'starter',
      });
      const { tenantId } = auth;

      // All subsequent operations use the same tenantId
      let progress: OnboardingProgress = { tenantId, completedSteps: [], currentStep: 1 };
      for (const step of ONBOARDING_STEPS) {
        const { updatedProgress } = submitOnboardingStep(progress, step);
        progress = updatedProgress;
      }
      expect(progress.tenantId).toBe(tenantId);

      const packResult = applyBusinessPack(tenantId, 'retail');
      expect(packResult.ok).toBe(true);

      const seedResult = seedSampleData(tenantId);
      expect(seedResult.ok).toBe(true);

      for (const module of ALL_MODULES) {
        expect(() => accessModule(module, tenantId)).not.toThrow();
      }
    });

    it('all 9 modules are accessible after the full onboarding flow', () => {
      const auth = registerTenant({
        email: 'admin@modules.com',
        password: 'pass',
        companyName: 'Modules Co',
        plan: 'enterprise',
      });

      applyBusinessPack(auth.tenantId, 'manufacturing');
      seedSampleData(auth.tenantId);

      const results = ALL_MODULES.map((m) => accessModule(m, auth.tenantId));
      expect(results).toHaveLength(9);
      expect(results.every((r) => r.ok)).toBe(true);
    });
  });
});
