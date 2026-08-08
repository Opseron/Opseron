import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { evaluateTenantBinding } from "../src/middleware/tenant.js";

describe("evaluateTenantBinding — tenant binding enforcement (R03/tenant.ts)", () => {
  test("no header and no JWT claim → fail-closed TENANT_REQUIRED", () => {
    assert.deepEqual(evaluateTenantBinding(undefined, undefined, "admin"), {
      ok: false,
      error: "TENANT_REQUIRED",
    });
  });

  test("matching header and JWT claim → allowed, effective = JWT tenant", () => {
    assert.deepEqual(evaluateTenantBinding("tenant-a", "tenant-a", "viewer"), {
      ok: true,
      effectiveTenantId: "tenant-a",
    });
  });

  test("header tenant B + JWT tenant A (regular role) → 403 TENANT_MISMATCH", () => {
    assert.deepEqual(evaluateTenantBinding("tenant-b", "tenant-a", "viewer"), {
      ok: false,
      error: "TENANT_MISMATCH",
    });
  });

  test("manager role with mismatched tenant → still TENANT_MISMATCH", () => {
    assert.deepEqual(evaluateTenantBinding("tenant-b", "tenant-a", "manager"), {
      ok: false,
      error: "TENANT_MISMATCH",
    });
  });

  test("super_admin with explicit different header → allowed cross-tenant, effective = header", () => {
    assert.deepEqual(evaluateTenantBinding("tenant-b", "tenant-a", "super_admin"), {
      ok: true,
      effectiveTenantId: "tenant-b",
    });
  });

  test("super_admin with no header → effective = JWT claim", () => {
    assert.deepEqual(evaluateTenantBinding(undefined, "tenant-a", "super_admin"), {
      ok: true,
      effectiveTenantId: "tenant-a",
    });
  });

  test("header only, no JWT claim (public/legacy path) → effective = header", () => {
    assert.deepEqual(evaluateTenantBinding("tenant-a", undefined, "admin"), {
      ok: true,
      effectiveTenantId: "tenant-a",
    });
  });
});
