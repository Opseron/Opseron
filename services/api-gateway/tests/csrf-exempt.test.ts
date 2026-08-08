import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { isExemptPath } from "../src/middleware/csrf.js";

describe("CSRF exemption consistency (middleware/csrf.ts)", () => {
  test("/auth/oauth/* and /auth/passwordless/* are NOT exempt — they remain CSRF-protected", () => {
    assert.equal(isExemptPath("/auth/oauth/callback", "POST"), false);
    assert.equal(isExemptPath("/auth/oauth/initiate", "POST"), false);
    assert.equal(isExemptPath("/auth/passwordless/request", "POST"), false);
    assert.equal(isExemptPath("/auth/passwordless/verify", "POST"), false);
  });

  test("public login/register/refresh flows stay exempt (they need no session)", () => {
    assert.equal(isExemptPath("/auth/login", "POST"), true);
    assert.equal(isExemptPath("/auth/register", "POST"), true);
    assert.equal(isExemptPath("/auth/refresh", "POST"), true);
    assert.equal(isExemptPath("/auth/forgot-password", "POST"), true);
    assert.equal(isExemptPath("/auth/reset-password", "POST"), true);
    assert.equal(isExemptPath("/auth/validate", "GET"), true);
    assert.equal(isExemptPath("/healthz", "GET"), true);
  });

  test("dev seeds / tenant availability / webhooks remain exempt as designed", () => {
    assert.equal(isExemptPath("/auth/dev/seed", "POST"), true);
    assert.equal(isExemptPath("/auth/tenants/available", "GET"), true);
    assert.equal(isExemptPath("/webhooks/stripe", "POST"), true);
    assert.equal(isExemptPath("/invites/accept", "POST"), true);
  });

  test("state-changing non-exempt paths are protected", () => {
    assert.equal(isExemptPath("/leads", "POST"), false);
    assert.equal(isExemptPath("/tickets/123", "PATCH"), false);
    assert.equal(isExemptPath("/auth/mfa/authenticate", "POST"), false);
  });
});
