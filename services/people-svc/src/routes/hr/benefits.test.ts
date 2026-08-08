import { describe, it, expect } from "vitest";

// db.ts throws at import time when no DATABASE_URL is configured. The helpers
// under test are pure and never touch the DB, so a placeholder is sufficient.
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { isEmployeeEligible, benefitNeedsApproval, resolveJobLevelFromPosition } = await import("./benefits.js");

describe("isEmployeeEligible", () => {
  it("rejects inactive benefits regardless of rule", () => {
    expect(isEmployeeEligible({}, { isActive: false, eligibilityRule: "all" })).toBe(false);
    expect(isEmployeeEligible({ branchId: "b1" }, { isActive: false, eligibilityRule: "branch", branchId: "b1" })).toBe(false);
  });

  it("defaults to the 'all' rule when eligibilityRule is null/undefined", () => {
    expect(isEmployeeEligible({}, { isActive: true })).toBe(true);
    expect(isEmployeeEligible({}, { isActive: true, eligibilityRule: null })).toBe(true);
  });

  it("treats a benefit with no branchId as tenant-global for the branch rule", () => {
    expect(isEmployeeEligible({ branchId: "b1" }, { eligibilityRule: "branch" })).toBe(true);
    expect(isEmployeeEligible({}, { eligibilityRule: "branch" })).toBe(true);
  });

  it("matches the employee branch for the branch rule", () => {
    const benefit = { eligibilityRule: "branch", branchId: "b1" };
    expect(isEmployeeEligible({ branchId: "b1" }, benefit)).toBe(true);
    expect(isEmployeeEligible({ branchId: "b2" }, benefit)).toBe(false);
    expect(isEmployeeEligible({}, benefit)).toBe(false);
  });

  it("matches the job_level rule against the employee job level", () => {
    const benefit = { eligibilityRule: "job_level", eligibilityJobLevels: ["A", "B"] };
    expect(isEmployeeEligible({ jobLevel: "A" }, benefit)).toBe(true);
    expect(isEmployeeEligible({ jobLevel: "B" }, benefit)).toBe(true);
    expect(isEmployeeEligible({ jobLevel: "C" }, benefit)).toBe(false);
    expect(isEmployeeEligible({}, benefit)).toBe(false);
  });

  it("rejects the job_level rule when no levels are configured", () => {
    expect(isEmployeeEligible({ jobLevel: "A" }, { eligibilityRule: "job_level", eligibilityJobLevels: [] })).toBe(false);
  });
});

describe("benefitNeedsApproval", () => {
  it("does not require approval for an 'all' rule with auto-enroll", () => {
    expect(benefitNeedsApproval({ eligibilityRule: "all", autoEnroll: true })).toBe(false);
    expect(benefitNeedsApproval({})).toBe(false);
  });

  it("requires approval for any scoped rule", () => {
    expect(benefitNeedsApproval({ eligibilityRule: "branch", autoEnroll: true })).toBe(true);
    expect(benefitNeedsApproval({ eligibilityRule: "job_level", autoEnroll: true })).toBe(true);
  });

  it("requires approval when autoEnroll is false even for an 'all' rule", () => {
    expect(benefitNeedsApproval({ eligibilityRule: "all", autoEnroll: false })).toBe(true);
  });
});

describe("resolveJobLevelFromPosition", () => {
  it("prefers the position grade over the salary grade", () => {
    expect(resolveJobLevelFromPosition("A", "L2")).toBe("A");
    expect(resolveJobLevelFromPosition("A", null)).toBe("A");
  });

  it("falls back to the salary grade when no position grade exists", () => {
    expect(resolveJobLevelFromPosition(null, "L3")).toBe("L3");
    expect(resolveJobLevelFromPosition(undefined, "L3")).toBe("L3");
    expect(resolveJobLevelFromPosition("", "L3")).toBe("L3");
  });

  it("returns null when neither a position grade nor a salary grade is set", () => {
    expect(resolveJobLevelFromPosition(null, null)).toBeNull();
    expect(resolveJobLevelFromPosition(undefined, undefined)).toBeNull();
    expect(resolveJobLevelFromPosition(null, undefined)).toBeNull();
  });
});
