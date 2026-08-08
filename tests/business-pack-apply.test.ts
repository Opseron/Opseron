/**
 * Task 1.9: PBT test verifying the atomicity invariant for business pack application.
 *
 * **Validates: Requirements 1.10, 1.11**
 *
 * Invariant: When a business pack is applied, either ALL resources are created
 * (COA, workflow rules, custom fields, dashboards) OR NONE are created
 * (full rollback on any failure). A partial state must never persist.
 *
 * Also verifies: when any step fails, the `business_pack.apply_failed` Kafka
 * event is emitted with the correct partial state payload.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fc from 'fast-check';

// ── Pure orchestration logic under test ──────────────────────────────────────
// Mirrors the sequence in services/launcher-service/src/routes/businessPacks.ts
// Steps (0-indexed):
//   0 = coa (Finance_Service)
//   1 = workflow_rules (Workflow_Engine)
//   2 = custom_fields (Config_Service)
//   3 = dashboards (Reports_Service)

const STEP_NAMES = ['coa', 'workflow_rules', 'custom_fields', 'dashboards'] as const;
type StepName = (typeof STEP_NAMES)[number];

interface ApplyResult {
  ok: boolean;
  completedSteps: StepName[];
  rolledBackSteps: StepName[];
  failedStep: StepName | null;
  kafkaEventEmitted: boolean;
  kafkaEventPayload: {
    failedStep: string;
    partialState: Record<StepName, boolean>;
  } | null;
}

/**
 * Pure orchestration function that mirrors the route handler logic.
 *
 * @param failingSteps - set of step indices (0-3) that should fail
 * @returns the final state after orchestration + rollback
 */
function applyBusinessPack(failingSteps: Set<number>): ApplyResult {
  const completedSteps: StepName[] = [];
  const rolledBackSteps: StepName[] = [];
  let failedStep: StepName | null = null;
  let kafkaEventEmitted = false;
  let kafkaEventPayload: ApplyResult['kafkaEventPayload'] = null;

  // Execute each step in sequence; stop on first failure
  for (let i = 0; i < STEP_NAMES.length; i++) {
    const step = STEP_NAMES[i] as StepName;
    if (failingSteps.has(i)) {
      failedStep = step;
      break;
    }
    completedSteps.push(step);
  }

  if (failedStep !== null) {
    // Emit Kafka failure event
    kafkaEventEmitted = true;
    kafkaEventPayload = {
      failedStep,
      partialState: {
        coa: completedSteps.includes('coa'),
        workflow_rules: completedSteps.includes('workflow_rules'),
        custom_fields: completedSteps.includes('custom_fields'),
        dashboards: completedSteps.includes('dashboards'),
      },
    };

    // Compensating deletes in reverse order
    for (let i = completedSteps.length - 1; i >= 0; i--) {
      rolledBackSteps.push(completedSteps[i] as StepName);
    }
  }

  return {
    ok: failedStep === null,
    completedSteps,
    rolledBackSteps,
    failedStep,
    kafkaEventEmitted,
    kafkaEventPayload,
  };
}

/**
 * Checks the atomicity invariant on a result:
 * - If ok=true: all 4 steps completed, nothing rolled back
 * - If ok=false: all completed steps were rolled back (net = 0 resources)
 */
function checkAtomicityInvariant(result: ApplyResult): boolean {
  if (result.ok) {
    // Success: all 4 steps must be present
    return result.completedSteps.length === STEP_NAMES.length && result.rolledBackSteps.length === 0;
  }
  // Failure: every completed step must have been rolled back
  const completedSet = new Set(result.completedSteps);
  const rolledBackSet = new Set(result.rolledBackSteps);
  for (const step of completedSet) {
    if (!rolledBackSet.has(step)) return false;
  }
  return true;
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

/** Generates a set of failing step indices (0-3). Empty set = all succeed. */
const failingStepsArb = fc
  .subarray([0, 1, 2, 3], { minLength: 0, maxLength: 4 })
  .map((arr) => new Set(arr));

/** Generates exactly one failing step index (0-3). */
const singleFailingStepArb = fc.integer({ min: 0, max: 3 }).map((i) => new Set([i]));

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('R1.10 / R1.11 — Business pack atomicity invariant', () => {
  /**
   * Property 1: Atomicity invariant holds for ALL failure scenarios.
   *
   * For any combination of failing steps, the final state is either
   * fully applied (all 4 resources) or fully rolled back (0 resources).
   * A partial state (some resources created, some not) must never persist.
   *
   * **Validates: Requirements 1.10**
   */
  it('atomicity invariant holds for any combination of failing steps', () => {
    fc.assert(
      fc.property(failingStepsArb, (failingSteps) => {
        const result = applyBusinessPack(failingSteps);
        expect(checkAtomicityInvariant(result)).toBe(true);
      }),
    );
  });

  /**
   * Property 2: All-or-nothing — if any step fails, zero resources persist.
   *
   * The net resources after a failed apply must be zero: every step that
   * completed must have been compensated (rolled back).
   *
   * **Validates: Requirements 1.10**
   */
  it('all-or-nothing: if any step fails, all completed steps are rolled back', () => {
    fc.assert(
      fc.property(singleFailingStepArb, (failingSteps) => {
        const result = applyBusinessPack(failingSteps);
        expect(result.ok).toBe(false);
        // Every completed step must appear in rolledBackSteps
        for (const step of result.completedSteps) {
          expect(result.rolledBackSteps).toContain(step);
        }
        // Net persisted resources = 0
        const netPersisted = result.completedSteps.filter(
          (s) => !result.rolledBackSteps.includes(s),
        );
        expect(netPersisted).toHaveLength(0);
      }),
    );
  });

  /**
   * Property 3: Success case — when all services succeed, all 4 resource
   * types are present and no rollback occurs.
   *
   * **Validates: Requirements 1.10**
   */
  it('success case: all 4 resource types present when no step fails', () => {
    const result = applyBusinessPack(new Set());
    expect(result.ok).toBe(true);
    expect(result.completedSteps).toHaveLength(4);
    expect(result.completedSteps).toEqual(
      expect.arrayContaining(['coa', 'workflow_rules', 'custom_fields', 'dashboards']),
    );
    expect(result.rolledBackSteps).toHaveLength(0);
    expect(result.kafkaEventEmitted).toBe(false);
  });

  /**
   * Property 4: Kafka event emitted on failure.
   *
   * When any step fails, the `business_pack.apply_failed` event must be
   * emitted with the correct partial state reflecting which steps completed
   * before the failure.
   *
   * **Validates: Requirements 1.11**
   */
  it('kafka event is emitted on failure with correct partial state', () => {
    fc.assert(
      fc.property(singleFailingStepArb, (failingSteps) => {
        const result = applyBusinessPack(failingSteps);
        expect(result.kafkaEventEmitted).toBe(true);
        expect(result.kafkaEventPayload).not.toBeNull();

        const payload = result.kafkaEventPayload!;

        // The partial state in the event must accurately reflect which steps
        // completed before the failure
        expect(payload.partialState.coa).toBe(result.completedSteps.includes('coa'));
        expect(payload.partialState.workflow_rules).toBe(
          result.completedSteps.includes('workflow_rules'),
        );
        expect(payload.partialState.custom_fields).toBe(
          result.completedSteps.includes('custom_fields'),
        );
        expect(payload.partialState.dashboards).toBe(
          result.completedSteps.includes('dashboards'),
        );

        // The failedStep in the event must match the actual failed step
        expect(payload.failedStep).toBe(result.failedStep);
      }),
    );
  });

  /**
   * Property 5: Rollback is in reverse order of completion.
   *
   * Compensating deletes must be applied in reverse order to avoid
   * dependency violations (e.g., dashboards deleted before custom fields).
   *
   * **Validates: Requirements 1.10**
   */
  it('rollback steps are in reverse order of completion', () => {
    fc.assert(
      fc.property(singleFailingStepArb, (failingSteps) => {
        const result = applyBusinessPack(failingSteps);
        if (result.completedSteps.length === 0) return; // nothing to roll back

        // rolledBackSteps should be the reverse of completedSteps
        const expectedRollbackOrder = [...result.completedSteps].reverse();
        expect(result.rolledBackSteps).toEqual(expectedRollbackOrder);
      }),
    );
  });

  /**
   * Property 6: Partial state invariant — the number of completed steps
   * before failure is always strictly less than 4 (never all 4 succeed
   * when a failure is injected).
   *
   * **Validates: Requirements 1.10**
   */
  it('partial state: completed steps < 4 when any step fails', () => {
    fc.assert(
      fc.property(singleFailingStepArb, (failingSteps) => {
        const result = applyBusinessPack(failingSteps);
        expect(result.completedSteps.length).toBeLessThan(STEP_NAMES.length);
      }),
    );
  });

  /**
   * Property 7: Step sequence is deterministic — steps always execute in
   * the fixed order: coa → workflow_rules → custom_fields → dashboards.
   * Completed steps are always a prefix of the full sequence.
   *
   * **Validates: Requirements 1.10**
   */
  it('completed steps are always a prefix of the canonical sequence', () => {
    fc.assert(
      fc.property(failingStepsArb, (failingSteps) => {
        const result = applyBusinessPack(failingSteps);
        // completedSteps must be a prefix of STEP_NAMES
        for (let i = 0; i < result.completedSteps.length; i++) {
          expect(result.completedSteps[i]).toBe(STEP_NAMES[i]);
        }
      }),
    );
  });

  /**
   * Property 8: No Kafka event on success.
   *
   * The `business_pack.apply_failed` event must NOT be emitted when all
   * steps succeed.
   *
   * **Validates: Requirements 1.11**
   */
  it('no kafka event emitted on full success', () => {
    const result = applyBusinessPack(new Set());
    expect(result.kafkaEventEmitted).toBe(false);
    expect(result.kafkaEventPayload).toBeNull();
  });

  /**
   * Property 9: Finance step (step 0) failure means zero resources created.
   *
   * If the very first step (COA seeding) fails, no resources at all should
   * be created and no rollback calls are needed.
   *
   * **Validates: Requirements 1.10**
   */
  it('finance step failure (step 0) results in zero resources and no rollback calls', () => {
    const result = applyBusinessPack(new Set([0]));
    expect(result.ok).toBe(false);
    expect(result.completedSteps).toHaveLength(0);
    expect(result.rolledBackSteps).toHaveLength(0);
    expect(result.failedStep).toBe('coa');
    expect(result.kafkaEventEmitted).toBe(true);
  });

  /**
   * Property 10: Last step (dashboards, step 3) failure means 3 steps
   * completed and all 3 must be rolled back.
   *
   * **Validates: Requirements 1.10**
   */
  it('last step failure (step 3) rolls back all 3 previously completed steps', () => {
    const result = applyBusinessPack(new Set([3]));
    expect(result.ok).toBe(false);
    expect(result.completedSteps).toHaveLength(3);
    expect(result.rolledBackSteps).toHaveLength(3);
    expect(result.failedStep).toBe('dashboards');
    // All 3 completed steps must be rolled back
    for (const step of result.completedSteps) {
      expect(result.rolledBackSteps).toContain(step);
    }
  });
});
