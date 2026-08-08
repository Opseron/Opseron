import { describe, it, expect } from "vitest";

// db.ts throws at import time when no DATABASE_URL is configured. These helpers
// never touch the DB, so a placeholder URL is sufficient to load the module.
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { parseModuleRoles, isEligibleToSeeSalary, sanitizeEmployeeRow, SALARY_SENSITIVE_FIELDS } =
  await import("./hrSecurity.js");

describe("parseModuleRoles", () => {
  it("returns {} for an undefined header", () => {
    expect(parseModuleRoles(undefined)).toEqual({});
  });

  it("parses a valid JSON object header", () => {
    expect(parseModuleRoles('{"hr":"admin","finance":"viewer"}')).toEqual({ hr: "admin", finance: "viewer" });
  });

  it("returns {} for malformed JSON (fail closed)", () => {
    expect(parseModuleRoles("not-json")).toEqual({});
    expect(parseModuleRoles('{"hr":')).toEqual({});
  });

  it("returns {} for non-object JSON (arrays)", () => {
    expect(parseModuleRoles('["a","b"]')).toEqual({});
    expect(parseModuleRoles("42")).toEqual({});
  });
});

describe("isEligibleToSeeSalary", () => {
  it("always allows the salary-privileged roles", () => {
    expect(isEligibleToSeeSalary("admin", undefined)).toBe(true);
    expect(isEligibleToSeeSalary("super_admin", undefined)).toBe(true);
    expect(isEligibleToSeeSalary("hr_manager", undefined)).toBe(true);
  });

  it("fails closed when the role is missing", () => {
    expect(isEligibleToSeeSalary(undefined, undefined)).toBe(false);
  });

  it("allows a per-module hr role of admin / * / all / hr_manager", () => {
    expect(isEligibleToSeeSalary("viewer", '{"hr":"admin"}')).toBe(true);
    expect(isEligibleToSeeSalary("viewer", '{"hr":"*"}')).toBe(true);
    expect(isEligibleToSeeSalary("viewer", '{"hr":"all"}')).toBe(true);
    expect(isEligibleToSeeSalary("viewer", '{"hr":"hr_manager"}')).toBe(true);
  });

  it("denies a per-module hr role of viewer", () => {
    expect(isEligibleToSeeSalary("viewer", '{"hr":"viewer"}')).toBe(false);
  });

  it("denies viewer and unknown roles without overrides", () => {
    expect(isEligibleToSeeSalary("viewer", undefined)).toBe(false);
    expect(isEligibleToSeeSalary("bogus_role", undefined)).toBe(false);
  });

  it("allows a role with all-module write via the hr:process_payroll action", () => {
    // manager maps to all-module write, which satisfies hr:process_payroll (hr/write).
    expect(isEligibleToSeeSalary("manager", undefined)).toBe(true);
  });
});

describe("sanitizeEmployeeRow", () => {
  const sensitiveRow = {
    firstName: "Ada",
    salary: "120000",
    compensation: "120000",
    hrCompensation: "120000",
    bankAccounts: '{"iban":"xx"}',
    nationalId: "12345678",
    passportNumber: "AB123",
    taxIdentifier: "TIN-1",
  };

  it("returns the row untouched for salary-eligible callers", () => {
    const row = { ...sensitiveRow };
    const out = sanitizeEmployeeRow(row, "admin", undefined);
    expect(out).toBe(row);
    expect(out["salary"]).toBe("120000");
    expect(out["salaryVisible"]).toBeUndefined();
  });

  it("strips every sensitive field and marks salaryVisible:false for viewers", () => {
    const out = sanitizeEmployeeRow({ ...sensitiveRow }, "viewer", undefined) as Record<string, unknown>;
    expect(out["salaryVisible"]).toBe(false);
    expect(out["firstName"]).toBe("Ada");
    for (const key of SALARY_SENSITIVE_FIELDS) {
      expect(Object.prototype.hasOwnProperty.call(out, key)).toBe(false);
    }
  });

  it("adds salaryVisible:false even when no sensitive fields are present", () => {
    const out = sanitizeEmployeeRow({ firstName: "Ada" }, "viewer", undefined) as Record<string, unknown>;
    expect(out).toEqual({ firstName: "Ada", salaryVisible: false });
  });

  it("does not mutate the input row", () => {
    const row = { ...sensitiveRow };
    sanitizeEmployeeRow(row, "viewer", undefined);
    expect(row["salary"]).toBe("120000");
  });
});
