import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { AUTH_SCHEMAS } from "../src/middleware/validate.js";

function expectValid(path: string, body: unknown): void {
  const schema = AUTH_SCHEMAS[path];
  assert.ok(schema, `schema exists for ${path}`);
  const result = schema.safeParse(body);
  assert.equal(result.success, true, `expected valid body for ${path}: ${JSON.stringify(body)}`);
}

function expectInvalid(path: string, body: unknown): void {
  const schema = AUTH_SCHEMAS[path];
  assert.ok(schema, `schema exists for ${path}`);
  const result = schema.safeParse(body);
  assert.equal(result.success, false, `expected invalid body for ${path}: ${JSON.stringify(body)}`);
}

describe("auth validation schemas (middleware/validate.ts)", () => {
  test("login: valid shape passes", () => {
    expectValid("/login", { email: "user@example.com", password: "s3cret!", tenantSlug: "acme" });
  });

  test("login: invalid email rejected", () => {
    expectInvalid("/login", { email: "not-an-email", password: "s3cret!", tenantSlug: "acme" });
  });

  test("login: missing tenantSlug rejected", () => {
    expectInvalid("/login", { email: "user@example.com", password: "s3cret!" });
  });

  test("login: unknown key rejected (strict)", () => {
    expectInvalid("/login", { email: "user@example.com", password: "s3cret!", tenantSlug: "acme", admin: true });
  });

  test("login: over-long password rejected (max length)", () => {
    expectInvalid("/login", { email: "user@example.com", password: "x".repeat(300), tenantSlug: "acme" });
  });

  test("register: requires min-8 password + names", () => {
    expectValid("/register", { email: "u@example.com", password: "longenough", firstName: "A", lastName: "B", tenantSlug: "acme" });
    expectInvalid("/register", { email: "u@example.com", password: "short", firstName: "A", lastName: "B", tenantSlug: "acme" });
    expectInvalid("/register", { email: "u@example.com", password: "longenough", tenantSlug: "acme" });
  });

  test("refresh: refreshToken required", () => {
    expectValid("/refresh", { refreshToken: "opaque-token" });
    expectInvalid("/refresh", {});
    expectInvalid("/refresh", { token: "opaque-token" });
  });

  test("forgot-password: email + tenantSlug", () => {
    expectValid("/forgot-password", { email: "user@example.com", tenantSlug: "acme" });
    expectInvalid("/forgot-password", { email: "user@example.com" });
  });

  test("reset-password: token + newPassword", () => {
    expectValid("/reset-password", { token: "t", newPassword: "newpass123" });
    expectInvalid("/reset-password", { token: "t", newPassword: "short" });
    expectInvalid("/reset-password", { newPassword: "newpass123" });
  });

  test("mfa/challenge: mirrors login shape", () => {
    expectValid("/mfa/challenge", { email: "user@example.com", password: "s3cret!", tenantSlug: "acme" });
    expectInvalid("/mfa/challenge", { email: "user@example.com", tenantSlug: "acme" });
  });

  test("mfa/authenticate: mfaToken + code, optional trustDevice boolean", () => {
    expectValid("/mfa/authenticate", { mfaToken: "challenge-token", code: "123456" });
    expectValid("/mfa/authenticate", { mfaToken: "challenge-token", code: "123456", trustDevice: true });
    expectInvalid("/mfa/authenticate", { code: "123456" });
    expectInvalid("/mfa/authenticate", { mfaToken: "challenge-token", code: "123456", trustDevice: "yes" });
  });

  test("passwordless/request + verify", () => {
    expectValid("/passwordless/request", { email: "user@example.com", tenantSlug: "acme" });
    expectInvalid("/passwordless/request", { email: "user@example.com" });
    expectValid("/passwordless/verify", { token: "magic-link-token" });
    expectInvalid("/passwordless/verify", {});
  });

  test("oauth/callback: state + code", () => {
    expectValid("/oauth/callback", { state: "state-abc", code: "auth-code" });
    expectValid("/oauth/callback", { state: "state-abc", code: "auth-code", redirectUri: "https://app.opseron.com/oauth/return" });
    expectInvalid("/oauth/callback", { state: "state-abc" });
    expectInvalid("/oauth/callback", { state: "", code: "auth-code" });
    expectInvalid("/oauth/callback", { state: "state-abc", code: "auth-code", redirectUri: "javascript:alert(1)" });
  });

  test("change-expired-password: newPassword required, token/currentPassword optional", () => {
    expectValid("/change-expired-password", { newPassword: "newpass123" });
    expectValid("/change-expired-password", { newPassword: "newpass123", token: "reset-token" });
    expectInvalid("/change-expired-password", {});
    expectInvalid("/change-expired-password", { newPassword: "short" });
  });
});
