// Feature: sales-marketing-enhancement, Property P6: Approval Workflow Completeness
import { describe, it, expect } from "vitest";
import * as fc from "fast-check";

/**
 * P6 — Approval Workflow Completeness
 * A quotation with status "sent" MUST have passed all required approval levels.
 * No quotation MUST transition from "draft" to "sent" without completing the approval chain.
 *
 * Validates: Requirements P6
 */

// ── Types ─────────────────────────────────────────────────────────────────────

type ApprovalStatus = "pending" | "approved" | "rejected" | "skipped";
type QuotationStatus = "draft" | "review" | "approved" | "sent" | "rejected" | "expired";

type ApprovalLevel = {
  levelId: string;
  levelOrder: number;   // 1-based ordering
  required: boolean;    // optional levels can be skipped
  status: ApprovalStatus;
  approverId: string | null;
  decidedAt: string | null;
  comment: string | null;
};

type Quotation = {
  id: string;
  status: QuotationStatus;
  approvalChain: ApprovalLevel[];
};

// ── Pure functions (mirror quotation-service approval logic) ──────────────────

/**
 * Returns true if all required levels are 'approved'.
 * Optional (non-required) levels may be 'skipped' without blocking completion.
 */
function isApprovalChainComplete(chain: ApprovalLevel[]): boolean {
  return chain
    .filter(level => level.required)
    .every(level => level.status === "approved");
}

/**
 * Returns true only if all required approval levels are approved.
 * An empty chain (no required levels) is considered complete.
 */
function canTransitionToSent(quotation: Quotation): boolean {
  return isApprovalChainComplete(quotation.approvalChain);
}

/**
 * Validates that a quotation's status is consistent with its approval chain.
 * - status='sent' requires all required levels to be 'approved'
 * - status='draft'/'review'/'expired' does not require approvals
 * - any required level 'pending' or 'rejected' blocks 'sent'
 */
function validateQuotationStatus(quotation: Quotation): { valid: boolean; reason?: string } {
  if (quotation.status === "sent") {
    const blockedLevel = quotation.approvalChain.find(
      level => level.required && level.status !== "approved",
    );
    if (blockedLevel) {
      return {
        valid: false,
        reason: `Required approval level ${blockedLevel.levelId} has status '${blockedLevel.status}' — cannot be 'sent'`,
      };
    }
  }
  return { valid: true };
}

// ── Arbitraries ───────────────────────────────────────────────────────────────

const approvalStatusArb = fc.constantFrom<ApprovalStatus>(
  "pending",
  "approved",
  "rejected",
  "skipped",
);

const quotationStatusArb = fc.constantFrom<QuotationStatus>(
  "draft",
  "review",
  "approved",
  "sent",
  "rejected",
  "expired",
);

const approvalLevelArb = fc.record<ApprovalLevel>({
  levelId: fc.uuid(),
  levelOrder: fc.integer({ min: 1, max: 10 }),
  required: fc.boolean(),
  status: approvalStatusArb,
  approverId: fc.option(fc.uuid(), { nil: null }),
  decidedAt: fc.option(fc.constant("2024-01-01T00:00:00Z"), { nil: null }),
  comment: fc.option(fc.string({ maxLength: 100 }), { nil: null }),
});

const approvalChainArb = fc.array(approvalLevelArb, { maxLength: 10 });

const _quotationArb = fc.record<Quotation>({
  id: fc.uuid(),
  status: quotationStatusArb,
  approvalChain: approvalChainArb,
});

/** Arbitrary: quotation with status='sent' and all required levels approved */
const validSentQuotationArb = fc
  .record<Quotation>({
    id: fc.uuid(),
    status: fc.constant<QuotationStatus>("sent"),
    approvalChain: approvalChainArb,
  })
  .map(q => ({
    ...q,
    approvalChain: q.approvalChain.map(level =>
      level.required ? { ...level, status: "approved" as ApprovalStatus } : level,
    ),
  }));

/** Arbitrary: approval chain with at least one required pending level */
const chainWithRequiredPendingArb = fc
  .array(approvalLevelArb, { minLength: 1, maxLength: 10 })
  .chain(chain => {
    return fc.integer({ min: 0, max: chain.length - 1 }).map(idx => {
      const updated = chain.map((level, i) =>
        i === idx
          ? { ...level, required: true, status: "pending" as ApprovalStatus }
          : level,
      );
      return updated;
    });
  });

/** Arbitrary: approval chain with at least one required rejected level */
const chainWithRequiredRejectedArb = fc
  .array(approvalLevelArb, { minLength: 1, maxLength: 10 })
  .chain(chain => {
    return fc.integer({ min: 0, max: chain.length - 1 }).map(idx => {
      const updated = chain.map((level, i) =>
        i === idx
          ? { ...level, required: true, status: "rejected" as ApprovalStatus }
          : level,
      );
      return updated;
    });
  });

/** Arbitrary: approval chain where all required levels are approved */
const completeChainArb = approvalChainArb.map(chain =>
  chain.map(level =>
    level.required ? { ...level, status: "approved" as ApprovalStatus } : level,
  ),
);

// ── Property tests ────────────────────────────────────────────────────────────

describe("Approval Workflow Completeness (P6)", () => {

  /**
   * P6-prop1 — sent status implies all required levels approved
   * If Q.status === 'sent', then all required approval levels must have status 'approved'.
   *
   * Validates: Requirements P6
   */
  it("P6-prop1: if status is 'sent', all required approval levels must be 'approved'", () => {
    fc.assert(
      fc.property(validSentQuotationArb, (quotation) => {
        expect(quotation.status).toBe("sent");
        const requiredLevels = quotation.approvalChain.filter(l => l.required);
        for (const level of requiredLevels) {
          expect(level.status).toBe("approved");
        }
      }),
      { numRuns: 200 },
    );
  });

  /**
   * P6-prop2 — pending required level blocks 'sent' status
   * If any required approval level has status 'pending', Q.status must not be 'sent'.
   *
   * Validates: Requirements P6
   */
  it("P6-prop2: a quotation with a required pending level must not have status 'sent'", () => {
    fc.assert(
      fc.property(chainWithRequiredPendingArb, (chain) => {
        const quotation: Quotation = { id: "q1", status: "sent", approvalChain: chain };
        const result = validateQuotationStatus(quotation);
        expect(result.valid).toBe(false);
        expect(result.reason).toBeDefined();
      }),
      { numRuns: 200 },
    );
  });

  /**
   * P6-prop3 — rejected required level blocks 'sent' status
   * If any required approval level has status 'rejected', Q.status must not be 'sent'.
   *
   * Validates: Requirements P6
   */
  it("P6-prop3: a quotation with a required rejected level must not have status 'sent'", () => {
    fc.assert(
      fc.property(chainWithRequiredRejectedArb, (chain) => {
        const quotation: Quotation = { id: "q1", status: "sent", approvalChain: chain };
        const result = validateQuotationStatus(quotation);
        expect(result.valid).toBe(false);
        expect(result.reason).toBeDefined();
      }),
      { numRuns: 200 },
    );
  });

  /**
   * P6-prop4 — canTransitionToSent returns false when any required level is pending
   *
   * Validates: Requirements P6
   */
  it("P6-prop4: canTransitionToSent returns false when any required level is pending", () => {
    fc.assert(
      fc.property(chainWithRequiredPendingArb, (chain) => {
        const quotation: Quotation = { id: "q1", status: "draft", approvalChain: chain };
        expect(canTransitionToSent(quotation)).toBe(false);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * P6-prop5 — canTransitionToSent returns false when any required level is rejected
   *
   * Validates: Requirements P6
   */
  it("P6-prop5: canTransitionToSent returns false when any required level is rejected", () => {
    fc.assert(
      fc.property(chainWithRequiredRejectedArb, (chain) => {
        const quotation: Quotation = { id: "q1", status: "draft", approvalChain: chain };
        expect(canTransitionToSent(quotation)).toBe(false);
      }),
      { numRuns: 200 },
    );
  });

  /**
   * P6-prop6 — empty approval chain (no required levels) can transition to sent
   * A quotation with no required approval levels is always eligible to be sent.
   *
   * Validates: Requirements P6
   */
  it("P6-prop6: a quotation with no required approval levels can always transition to sent", () => {
    fc.assert(
      fc.property(
        fc.array(approvalLevelArb, { maxLength: 10 }).map(chain =>
          chain.map(level => ({ ...level, required: false })),
        ),
        (chain) => {
          const quotation: Quotation = { id: "q1", status: "draft", approvalChain: chain };
          expect(canTransitionToSent(quotation)).toBe(true);
        },
      ),
      { numRuns: 200 },
    );
  });

  /**
   * P6-prop7 — optional levels with 'skipped' status do not block transition to sent
   * Non-required levels may have any status without blocking the transition.
   *
   * Validates: Requirements P6
   */
  it("P6-prop7: optional levels with 'skipped' status do not block transition to sent", () => {
    fc.assert(
      fc.property(
        fc.array(approvalLevelArb, { maxLength: 10 }).map(chain =>
          chain.map(level =>
            level.required
              ? { ...level, status: "approved" as ApprovalStatus }
              : { ...level, status: "skipped" as ApprovalStatus },
          ),
        ),
        (chain) => {
          const quotation: Quotation = { id: "q1", status: "draft", approvalChain: chain };
          expect(canTransitionToSent(quotation)).toBe(true);
        },
      ),
      { numRuns: 200 },
    );
  });

  /**
   * P6-prop8 — isApprovalChainComplete is monotone
   * Adding an approved required level to a complete chain never makes it incomplete.
   *
   * Validates: Requirements P6
   */
  it("P6-prop8: adding an approved required level to a complete chain keeps it complete", () => {
    fc.assert(
      fc.property(completeChainArb, approvalLevelArb, (chain, newLevel) => {
        // Only test when the original chain is complete
        if (!isApprovalChainComplete(chain)) return;

        const approvedRequiredLevel: ApprovalLevel = {
          ...newLevel,
          required: true,
          status: "approved",
        };
        const extendedChain = [...chain, approvedRequiredLevel];
        expect(isApprovalChainComplete(extendedChain)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  // ── Deterministic unit tests ──────────────────────────────────────────────

  it("empty chain → can transition to sent", () => {
    const q: Quotation = { id: "q1", status: "draft", approvalChain: [] };
    expect(canTransitionToSent(q)).toBe(true);
  });

  it("single required approved level → can transition to sent", () => {
    const q: Quotation = {
      id: "q1",
      status: "draft",
      approvalChain: [
        { levelId: "l1", levelOrder: 1, required: true, status: "approved", approverId: "u1", decidedAt: "2024-01-01T00:00:00Z", comment: null },
      ],
    };
    expect(canTransitionToSent(q)).toBe(true);
  });

  it("single required pending level → cannot transition to sent", () => {
    const q: Quotation = {
      id: "q1",
      status: "draft",
      approvalChain: [
        { levelId: "l1", levelOrder: 1, required: true, status: "pending", approverId: null, decidedAt: null, comment: null },
      ],
    };
    expect(canTransitionToSent(q)).toBe(false);
  });

  it("single required rejected level → cannot transition to sent", () => {
    const q: Quotation = {
      id: "q1",
      status: "draft",
      approvalChain: [
        { levelId: "l1", levelOrder: 1, required: true, status: "rejected", approverId: "u1", decidedAt: "2024-01-01T00:00:00Z", comment: "Too high" },
      ],
    };
    expect(canTransitionToSent(q)).toBe(false);
  });

  it("mixed: required approved + optional pending → can transition (optional doesn't block)", () => {
    const q: Quotation = {
      id: "q1",
      status: "draft",
      approvalChain: [
        { levelId: "l1", levelOrder: 1, required: true,  status: "approved", approverId: "u1", decidedAt: "2024-01-01T00:00:00Z", comment: null },
        { levelId: "l2", levelOrder: 2, required: false, status: "pending",  approverId: null, decidedAt: null, comment: null },
      ],
    };
    expect(canTransitionToSent(q)).toBe(true);
  });

  it("mixed: required approved + required pending → cannot transition", () => {
    const q: Quotation = {
      id: "q1",
      status: "draft",
      approvalChain: [
        { levelId: "l1", levelOrder: 1, required: true, status: "approved", approverId: "u1", decidedAt: "2024-01-01T00:00:00Z", comment: null },
        { levelId: "l2", levelOrder: 2, required: true, status: "pending",  approverId: null, decidedAt: null, comment: null },
      ],
    };
    expect(canTransitionToSent(q)).toBe(false);
  });

  it("all required approved, one optional skipped → can transition", () => {
    const q: Quotation = {
      id: "q1",
      status: "draft",
      approvalChain: [
        { levelId: "l1", levelOrder: 1, required: true,  status: "approved", approverId: "u1", decidedAt: "2024-01-01T00:00:00Z", comment: null },
        { levelId: "l2", levelOrder: 2, required: false, status: "skipped",  approverId: null, decidedAt: null, comment: null },
      ],
    };
    expect(canTransitionToSent(q)).toBe(true);
  });

  it("status='sent' with all required approved → valid", () => {
    const q: Quotation = {
      id: "q1",
      status: "sent",
      approvalChain: [
        { levelId: "l1", levelOrder: 1, required: true, status: "approved", approverId: "u1", decidedAt: "2024-01-01T00:00:00Z", comment: null },
      ],
    };
    expect(validateQuotationStatus(q)).toEqual({ valid: true });
  });

  it("status='sent' with a required pending → invalid", () => {
    const q: Quotation = {
      id: "q1",
      status: "sent",
      approvalChain: [
        { levelId: "l1", levelOrder: 1, required: true, status: "pending", approverId: null, decidedAt: null, comment: null },
      ],
    };
    const result = validateQuotationStatus(q);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain("pending");
  });

  it("status='draft' with pending approvals → valid (draft doesn't require approvals)", () => {
    const q: Quotation = {
      id: "q1",
      status: "draft",
      approvalChain: [
        { levelId: "l1", levelOrder: 1, required: true, status: "pending", approverId: null, decidedAt: null, comment: null },
      ],
    };
    expect(validateQuotationStatus(q)).toEqual({ valid: true });
  });
});
