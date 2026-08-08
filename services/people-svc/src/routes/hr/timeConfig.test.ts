import { describe, it, expect } from "vitest";

// db.ts throws at import time when no DATABASE_URL is configured. The helpers
// under test are pure and never touch the DB, so a placeholder is sufficient.
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { validateShiftTiming, toDateOnly } = await import("./timeConfig.js");

describe("validateShiftTiming", () => {
  it("accepts a normal non-overnight shift (end after start)", () => {
    expect(validateShiftTiming({ startTime: "09:00", endTime: "17:00", isOvernight: false })).toBeNull();
  });

  it("rejects a non-overnight shift whose end is not later than start", () => {
    const err = validateShiftTiming({ startTime: "17:00", endTime: "09:00", isOvernight: false });
    expect(err).toMatch(/later than startTime/);
  });

  it("rejects equal start/end for a non-overnight shift", () => {
    expect(validateShiftTiming({ startTime: "09:00", endTime: "09:00", isOvernight: false })).toMatch(/later than startTime/);
  });

  it("accepts an overnight shift that crosses midnight (end before start)", () => {
    expect(validateShiftTiming({ startTime: "22:00", endTime: "06:00", isOvernight: true })).toBeNull();
  });

  it("rejects an overnight shift that does not cross midnight", () => {
    const err = validateShiftTiming({ startTime: "06:00", endTime: "22:00", isOvernight: true });
    expect(err).toMatch(/earlier than startTime/);
  });

  it("rejects equal start/end for an overnight shift", () => {
    expect(validateShiftTiming({ startTime: "22:00", endTime: "22:00", isOvernight: true })).toMatch(/earlier than startTime/);
  });
});

describe("toDateOnly", () => {
  it("formats an ISO timestamp as YYYY-MM-DD (UTC)", () => {
    expect(toDateOnly("2026-08-02T12:00:00.000Z")).toBe("2026-08-02");
    expect(toDateOnly("2026-01-05T23:59:59.000Z")).toBe("2026-01-05");
  });

  it("returns null for nullish input", () => {
    expect(toDateOnly(null)).toBeNull();
    expect(toDateOnly(undefined)).toBeNull();
  });

  it("passes through unparseable strings", () => {
    expect(toDateOnly("not-a-date")).toBe("not-a-date");
  });
});
