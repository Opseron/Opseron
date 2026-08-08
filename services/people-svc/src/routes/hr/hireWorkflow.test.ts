import { describe, it, expect } from "vitest";

// db.ts throws at import time when no DATABASE_URL is configured. The helper
// under test is pure and never touches the DB, so a placeholder is sufficient.
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { splitApplicantName } = await import("./hireWorkflow.js");

describe("splitApplicantName", () => {
  it("splits a single-token name into first name and a dash placeholder", () => {
    expect(splitApplicantName("John")).toEqual({ firstName: "John", lastName: "-" });
  });

  it("splits a multi-token name into first name and the remainder", () => {
    expect(splitApplicantName("John Paul Smith")).toEqual({ firstName: "John", lastName: "Paul Smith" });
  });

  it("trims surrounding whitespace", () => {
    expect(splitApplicantName("  Alice   Wonderland  ")).toEqual({ firstName: "Alice", lastName: "Wonderland" });
  });

  it("handles empty / missing names without crashing", () => {
    expect(splitApplicantName("")).toEqual({ firstName: "", lastName: "-" });
    expect(splitApplicantName(null)).toEqual({ firstName: "", lastName: "-" });
    expect(splitApplicantName(undefined)).toEqual({ firstName: "", lastName: "-" });
  });
});
