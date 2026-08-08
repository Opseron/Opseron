import { describe, it, expect } from "vitest";

// db.ts throws at import time when no DATABASE_URL is configured. A placeholder
// URL allows the module graph to load; the tests only exercise exported pure
// helpers, never the DB.
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { computeRelease } = await import("./internal.js");

describe("computeRelease — unreserve idempotency (P3.6.1 gap 6)", () => {
  it("releases the requested quantity when fully reserved", () => {
    expect(computeRelease(10, 10)).toBe(10);
  });

  it("clamps to the reserved quantity when over-released (idempotent retry)", () => {
    expect(computeRelease(5, 10)).toBe(5);
  });

  it("releases 0 when nothing is reserved (repeated compensation run)", () => {
    expect(computeRelease(0, 10)).toBe(0);
    expect(computeRelease(-1, 10)).toBe(0);
  });

  it("releases 0 for a zero/negative request", () => {
    expect(computeRelease(10, 0)).toBe(0);
    expect(computeRelease(10, -3)).toBe(0);
  });
});
