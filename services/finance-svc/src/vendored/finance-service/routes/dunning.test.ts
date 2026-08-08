import { describe, it, expect } from "vitest";

// db.ts throws at import time when no DATABASE_URL is configured. The pure
// getDunningLevel function never touches the DB, so a placeholder URL is
// sufficient to allow the module graph to load.
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { getDunningLevel } = await import("./dunning.js");

describe("getDunningLevel", () => {
  it("maps 1-14 days overdue to reminder", () => {
    expect(getDunningLevel(0)).toBe("reminder");
    expect(getDunningLevel(1)).toBe("reminder");
    expect(getDunningLevel(7)).toBe("reminder");
    expect(getDunningLevel(14)).toBe("reminder");
  });

  it("maps 15-30 days overdue to warning", () => {
    expect(getDunningLevel(15)).toBe("warning");
    expect(getDunningLevel(30)).toBe("warning");
  });

  it("maps 31-60 days overdue to final_notice", () => {
    expect(getDunningLevel(31)).toBe("final_notice");
    expect(getDunningLevel(60)).toBe("final_notice");
  });

  it("maps 61+ days overdue to collections", () => {
    expect(getDunningLevel(61)).toBe("collections");
    expect(getDunningLevel(1000)).toBe("collections");
  });

  it("falls back to reminder for non-positive overdue days", () => {
    expect(getDunningLevel(-5)).toBe("reminder");
  });
});
