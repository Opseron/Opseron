import { describe, it, expect } from "vitest";

// db.ts throws at import time when no DATABASE_URL is configured. A placeholder
// URL allows the module graph to load; the tests only exercise the exported
// schema / pure helpers, never the DB.
process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { creditNoteSchema, evaluateReverseRequest } = await import("./internal.js");

describe("creditNoteSchema amount coercion (P3.6.1 gap 6 — returnOrders sends a number)", () => {
  it("accepts a numeric amount and coerces it to a numeric string", () => {
    const parsed = creditNoteSchema.safeParse({
      amount: 123.45,
      referenceType: "return_order",
      referenceId: "00000000-0000-0000-0000-000000000001",
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.amount).toBe("123.45");
  });

  it("still accepts a string amount (legacy callers)", () => {
    const parsed = creditNoteSchema.safeParse({ amount: "99.00" });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.amount).toBe("99.00");
  });

  it("accepts an integer number amount", () => {
    const parsed = creditNoteSchema.safeParse({ amount: 100 });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.amount).toBe("100");
  });

  it("rejects a non-numeric amount", () => {
    const parsed = creditNoteSchema.safeParse({ amount: "abc" });
    expect(parsed.success).toBe(false);
  });
});

describe("evaluateReverseRequest — internal journal reverse idempotency (P3.6.1 gap 8)", () => {
  it("reverses a posted entry", () => {
    expect(evaluateReverseRequest("posted")).toEqual({ action: "reverse", status: "posted" });
  });

  it("is idempotent for an already-reversed entry (no double reversal)", () => {
    expect(evaluateReverseRequest("reversed")).toEqual({ action: "idempotent", status: "reversed" });
  });

  it("is idempotent for an already-voided entry", () => {
    expect(evaluateReverseRequest("voided")).toEqual({ action: "idempotent", status: "voided" });
  });

  it("rejects reversing a draft/pending entry (must be posted first)", () => {
    expect(evaluateReverseRequest("draft")).toEqual({ action: "conflict", status: "draft" });
    expect(evaluateReverseRequest("pending_approval")).toEqual({ action: "conflict", status: "pending_approval" });
  });
});
