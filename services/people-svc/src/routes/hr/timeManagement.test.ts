import { describe, it, expect } from "vitest";

// db.ts throws at import time when no DATABASE_URL is configured. The helpers
// under test are pure and never touch the DB, so a placeholder is sufficient.
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { VALID_LEAVE_TYPES, isLeaveTypeValue, countWorkingDays, utcDateStr } = await import("./timeManagement.js");

// Use fixed UTC dates (2026-08-03 is a Monday; 2026-08-07 is a Friday).
const MON = new Date("2026-08-03T00:00:00.000Z");
const WED = new Date("2026-08-05T00:00:00.000Z");
const FRI = new Date("2026-08-07T00:00:00.000Z");
const SAT = new Date("2026-08-08T00:00:00.000Z");
const NEXT_MON = new Date("2026-08-10T00:00:00.000Z");

describe("VALID_LEAVE_TYPES", () => {
  it("matches the hr_leave_type DB enum values exactly", () => {
    expect([...VALID_LEAVE_TYPES]).toEqual(["annual", "sick", "maternity", "paternity", "unpaid", "custom"]);
  });
});

describe("isLeaveTypeValue", () => {
  it("accepts every valid leave type", () => {
    for (const t of VALID_LEAVE_TYPES) expect(isLeaveTypeValue(t)).toBe(true);
  });

  it("rejects unknown leave types", () => {
    expect(isLeaveTypeValue("bogus")).toBe(false);
    expect(isLeaveTypeValue("")).toBe(false);
  });
});

describe("utcDateStr", () => {
  it("formats a Date as YYYY-MM-DD", () => {
    expect(utcDateStr(MON)).toBe("2026-08-03");
  });

  it("formats an ISO string as YYYY-MM-DD", () => {
    expect(utcDateStr("2026-08-03T10:00:00.000Z")).toBe("2026-08-03");
  });
});

describe("countWorkingDays", () => {
  it("counts a full Mon-Fri week as 5 working days", () => {
    expect(countWorkingDays(MON, FRI)).toBe(5);
  });

  it("excludes weekends from a Fri-Mon span", () => {
    expect(countWorkingDays(FRI, NEXT_MON)).toBe(2);
  });

  it("excludes holidays passed in the holiday set", () => {
    const holidays = new Set([utcDateStr(WED)!]);
    expect(countWorkingDays(MON, FRI, holidays)).toBe(4);
  });

  it("returns 0 for a weekend-only span", () => {
    expect(countWorkingDays(SAT, SAT)).toBe(0);
  });

  it("returns 0 for a reversed (end before start) span", () => {
    expect(countWorkingDays(FRI, MON)).toBe(0);
  });
});
