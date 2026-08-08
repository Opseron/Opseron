import { describe, it, expect } from "vitest";

process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { validateEmitPayload } = await import("./emitPayload.js");

const KNOWN = ["applicant_hired", "approval_escalated", "workflow_notification"];

describe("validateEmitPayload", () => {
  it("accepts a valid single-recipient payload with a title", () => {
    const result = validateEmitPayload({ type: "deal_won", userId: "u-1", title: "Deal won!" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.normalized.userId).toBe("u-1");
      expect(result.normalized.recipients).toEqual([]);
      expect(result.normalized.type).toBe("deal_won");
    }
  });

  it("accepts a broadcast payload via recipients[]", () => {
    const result = validateEmitPayload({ type: "workflow_notification", recipients: ["u-1", "u-2"], title: "Reminder" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.normalized.userId).toBeNull();
      expect(result.normalized.recipients).toEqual(["u-1", "u-2"]);
    }
  });

  it("rejects when type is missing", () => {
    const result = validateEmitPayload({ userId: "u-1", title: "No type" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toContain("type is required");
  });

  it("rejects when neither userId nor recipients[] is present", () => {
    const result = validateEmitPayload({ type: "deal_won", title: "Nobody" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toContain("userId or recipients[] is required");
  });

  it("requires a title when the type is not a known template", () => {
    const result = validateEmitPayload({ type: "deal_won", userId: "u-1" }, { knownTemplates: KNOWN });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((e) => e.startsWith("title is required"))).toBe(true);
  });

  it("exempts title for known email templates", () => {
    const result = validateEmitPayload({ type: "applicant_hired", userId: "u-1", emailTo: "h@x.io" }, { knownTemplates: KNOWN });
    expect(result.ok).toBe(true);
  });

  it("normalises emailParams from payload or params", () => {
    const result = validateEmitPayload({ type: "workflow_notification", userId: "u-1", title: "t", payload: { a: 1, b: "x" } });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.normalized.emailParams).toEqual({ a: "1", b: "x" });
  });

  it("uses the fallback tenant id when absent from the body", () => {
    const result = validateEmitPayload({ type: "deal_won", userId: "u-1", title: "t" }, { fallbackTenantId: "tenant-9" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.normalized.tenantId).toBe("tenant-9");
  });

  it("defaults locale to en and trims whitespace", () => {
    const result = validateEmitPayload({ type: "deal_won", userId: "  u-1  ", title: "  t  ", locale: "fr" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.normalized.userId).toBe("u-1");
      expect(result.normalized.locale).toBe("fr");
      expect(result.normalized.body).toBeNull();
    }
  });
});
