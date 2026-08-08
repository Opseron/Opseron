import { describe, it, expect } from "vitest";

// db.ts throws at import time when no SALES_DATABASE_URL / DATABASE_URL is
// configured. A placeholder URL allows the module graph to load; the tests only
// exercise the exported pure helper, never the DB.
process.env.SALES_DATABASE_URL = "postgres://localhost:5432/vitest";
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { isSkuDescriptionMatch } = await import("./orders.js");

describe("isSkuDescriptionMatch — quote line skuId backfill (P3.6.1 gap 10)", () => {
  it("matches an exact description to a product name case-insensitively", () => {
    expect(isSkuDescriptionMatch("Premium Widget", "premium widget")).toBe(true);
    expect(isSkuDescriptionMatch("PREMIUM WIDGET", "Premium Widget")).toBe(true);
  });

  it("is tolerant of surrounding whitespace", () => {
    expect(isSkuDescriptionMatch("  Widget X  ", "widget x")).toBe(true);
  });

  it("does not match unrelated descriptions", () => {
    expect(isSkuDescriptionMatch("Widget X", "Widget Y")).toBe(false);
  });

  it("does not partial-match a substring (exact product equality only)", () => {
    expect(isSkuDescriptionMatch("Widget", "Premium Widget")).toBe(false);
    expect(isSkuDescriptionMatch("Premium", "Premium Widget")).toBe(false);
  });
});
