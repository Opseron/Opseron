import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";
import { authMiddleware } from "../src/middleware/auth.js";
import { requireModuleRole } from "../src/routes/proxy.js";

// P3.6.8 — regression tests for x-module-roles / identity-header forgery.
// A client must NEVER be able to fabricate module roles or identity headers;
// every value is recomputed from the verified JWT in authMiddleware.

const ORIGINAL_ENV: Record<string, string | undefined> = {
  JWT_SECRET: process.env["JWT_SECRET"],
  JWT_SIGNING_METHOD: process.env["JWT_SIGNING_METHOD"],
  JWT_ISSUER: process.env["JWT_ISSUER"],
  JWT_AUDIENCE: process.env["JWT_AUDIENCE"],
  JWT_CLOCK_SKEW_SECONDS: process.env["JWT_CLOCK_SKEW_SECONDS"],
  AUTH_SERVICE_URL: process.env["AUTH_SERVICE_URL"],
};

function signToken(payload: Record<string, unknown>, secret = "test-secret"): string {
  return jwt.sign(payload, secret, {
    issuer: "opseron-auth",
    audience: "opseron-api",
    expiresIn: "1h",
  });
}

function makeReq(headers: Record<string, string>): Request {
  return {
    path: "/api/hr",
    method: "GET",
    query: {},
    cookies: {},
    headers: { ...headers },
  } as unknown as Request;
}

function makeRes(): { res: Response; status: () => number; body: unknown } {
  const out = { statusCode: 200, body: undefined as unknown };
  const res = {
    status(code: number) {
      out.statusCode = code;
      return { json: (body: unknown) => { out.body = body; } };
    },
    json: (body: unknown) => { out.body = body; },
  } as unknown as Response;
  return { res, status: () => out.statusCode, body: out.body };
}

function makeNext(): { next: NextFunction; called: boolean } {
  const out = { called: false };
  return { next: (() => { out.called = true; }) as NextFunction, called: () => out.called };
}

before(() => {
  process.env["JWT_SIGNING_METHOD"] = "HS256";
  process.env["JWT_SECRET"] = "test-secret";
  process.env["JWT_ISSUER"] = "opseron-auth";
  process.env["JWT_AUDIENCE"] = "opseron-api";
  process.env["JWT_CLOCK_SKEW_SECONDS"] = "30";
  // Point the user-context fetch at a dead port so it fails fast (caught).
  process.env["AUTH_SERVICE_URL"] = "http://127.0.0.1:1";
});

after(() => {
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("authMiddleware — identity header forgery (P3.6.8)", () => {
  test("strips a forged x-module-roles header when the JWT has no moduleRoles claim", async () => {
    const token = signToken({
      sub: "user-1",
      tenantId: "tenant-a",
      role: "viewer",
      email: "u@example.com",
    });
    const req = makeReq({
      authorization: `Bearer ${token}`,
      "x-module-roles": JSON.stringify({ hr: "admin" }),
      "x-user-id": "attacker-id",
      "x-user-role": "admin",
    });
    const { res, status } = makeRes();
    const { next, called } = makeNext();

    await authMiddleware(req, res, next);

    assert.equal(status(), 200, "authenticated request must not be rejected");
    assert.ok(called(), "next() must be invoked");
    assert.equal(req.headers["x-module-roles"], undefined, "forged x-module-roles must be removed");
    assert.equal(req.headers["x-user-id"], "user-1", "x-user-id must come from the JWT");
    assert.equal(req.headers["x-user-role"], "viewer", "x-user-role must come from the JWT, not the client");
  });

  test("replaces a forged x-module-roles header with the JWT moduleRoles claim", async () => {
    const token = signToken({
      sub: "user-1",
      tenantId: "tenant-a",
      role: "viewer",
      email: "u@example.com",
      moduleRoles: { crm: "admin" },
    });
    const req = makeReq({
      authorization: `Bearer ${token}`,
      "x-module-roles": JSON.stringify({ hr: "admin" }),
    });
    const { res, status } = makeRes();
    const { next, called } = makeNext();

    await authMiddleware(req, res, next);

    assert.equal(status(), 200);
    assert.ok(called());
    assert.equal(req.headers["x-module-roles"], JSON.stringify({ crm: "admin" }), "header must reflect the JWT claim only");
  });
});

describe("requireModuleRole — x-selected-modules gate (P3.6.8)", () => {
  test("denies a forged module role when the module is not in the user's selected modules", () => {
    const req = makeReq({
      "x-user-role": "viewer",
      "x-selected-modules": "crm,leads",
      "x-module-roles": JSON.stringify({ hr: "admin" }),
    });
    const { res, status } = makeRes();
    const { next, called } = makeNext();

    requireModuleRole("hr")(req, res, next);

    assert.equal(status(), 403, "a non-selected module must be denied even with a forged role map");
    assert.equal(called(), false);
  });

  test("fails closed for a non-admin when x-module-roles is absent", () => {
    const req = makeReq({
      "x-user-role": "viewer",
      "x-selected-modules": "hr",
    });
    const { res, status } = makeRes();
    const { next, called } = makeNext();

    requireModuleRole("hr")(req, res, next);

    assert.equal(status(), 403, "an absent module-roles map must not grant access");
    assert.equal(called(), false);
  });

  test("denies when x-selected-modules is absent but no module role grants access", () => {
    const req = makeReq({
      "x-user-role": "viewer",
      "x-module-roles": JSON.stringify({ crm: "admin" }),
    });
    const { res, status } = makeRes();
    const { next, called } = makeNext();

    requireModuleRole("hr")(req, res, next);

    assert.equal(status(), 403);
    assert.equal(called(), false);
  });

  test("allows a selected module whose JWT role map grants it", () => {
    const req = makeReq({
      "x-user-role": "viewer",
      "x-selected-modules": "hr,crm",
      "x-module-roles": JSON.stringify({ hr: "admin" }),
    });
    const { res, status } = makeRes();
    const { next, called } = makeNext();

    requireModuleRole("hr")(req, res, next);

    assert.equal(status(), 200);
    assert.ok(called());
  });

  test("allows admin wildcards without a role map", () => {
    const req = makeReq({ "x-user-role": "admin", "x-selected-modules": "" });
    const { res, status } = makeRes();
    const { next, called } = makeNext();

    requireModuleRole("hr")(req, res, next);

    assert.equal(status(), 200);
    assert.ok(called());
  });
});
