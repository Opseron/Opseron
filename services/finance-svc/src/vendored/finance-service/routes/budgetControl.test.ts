import { describe, it, expect } from "vitest";

// db.ts throws at import time when no DATABASE_URL is configured. The pure
// isOverrideActive function never touches the DB, so a placeholder URL is
// sufficient to allow the module graph to load.
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { isOverrideActive } = await import("./budgetControl.js");

const DAY_MS = 24 * 60 * 60 * 1000;
const now = new Date("2026-08-02T12:00:00Z");

describe("isOverrideActive", () => {
  it("is true within the 30-day validity window", () => {
    expect(isOverrideActive(new Date(now.getTime() - 29 * DAY_MS), now)).toBe(true);
  });

  it("is true exactly at the 30-day boundary", () => {
    expect(isOverrideActive(new Date(now.getTime() - 30 * DAY_MS), now)).toBe(true);
  });

  it("is false beyond the 30-day validity window", () => {
    expect(isOverrideActive(new Date(now.getTime() - 31 * DAY_MS), now)).toBe(false);
  });

  it("is true for future-dated overrides", () => {
    expect(isOverrideActive(new Date(now.getTime() + 60_000), now)).toBe(true);
  });

  it("honors a custom validity window", () => {
    const week = 7 * DAY_MS;
    expect(isOverrideActive(new Date(now.getTime() - week), now, 7)).toBe(true);
    expect(isOverrideActive(new Date(now.getTime() - (week + DAY_MS)), now, 7)).toBe(false);
  });
});
