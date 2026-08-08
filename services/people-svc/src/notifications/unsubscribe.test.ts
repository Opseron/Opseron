import { describe, it, expect } from "vitest";

process.env.DATABASE_URL = "postgres://localhost:5432/vitest";

const { generateUnsubscribeToken, buildUnsubscribeUrl } = await import("./unsubscribe.js");

describe("generateUnsubscribeToken", () => {
  it("returns a 48-character hex token (24 random bytes)", () => {
    const token = generateUnsubscribeToken();
    expect(token).toMatch(/^[0-9a-f]{48}$/);
  });

  it("produces distinct tokens on consecutive calls", () => {
    expect(generateUnsubscribeToken()).not.toBe(generateUnsubscribeToken());
  });
});

describe("buildUnsubscribeUrl", () => {
  it("builds a URL against the default public API base", () => {
    const url = buildUnsubscribeUrl("abc123", "https://app.opseron.com");
    expect(url).toBe("https://app.opseron.com/api/notifications/unsubscribe?token=abc123");
  });

  it("strips a trailing slash from a custom base", () => {
    const url = buildUnsubscribeUrl("abc123", "https://api.example.com/");
    expect(url).toBe("https://api.example.com/api/notifications/unsubscribe?token=abc123");
  });

  it("URL-encodes the token", () => {
    const url = buildUnsubscribeUrl("a b&c", "https://app.opseron.com");
    expect(url).toContain("token=a%20b%26c");
  });
});
