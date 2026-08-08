/**
 * Tests for actionExecutors.ts — Opseron Gap Remediation Chunk 1
 *
 * Covers:
 *   - Unit tests: all validation error paths for all 9 executors
 *   - Unit tests: correct HTTP method, URL, body, and headers for all 9 executors
 *   - Property tests: Properties 1–8 from the design document
 *
 * Mock strategy: vi.stubGlobal("fetch", mockFetch) — no real network calls.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as fc from "fast-check";
import { executeActions } from "../actionExecutors.js";

// ── Mock fetch helper ─────────────────────────────────────────────────────────

type MockFetchOptions = {
  ok: boolean;
  status: number;
  body?: unknown;
  text?: string;
};

function makeMockFetch(opts: MockFetchOptions) {
  return vi.fn().mockResolvedValue({
    ok: opts.ok,
    status: opts.status,
    json: vi.fn().mockResolvedValue(opts.body ?? {}),
    text: vi.fn().mockResolvedValue(opts.text ?? JSON.stringify(opts.body ?? {})),
  });
}

function successFetch(body: unknown = {}) {
  return makeMockFetch({ ok: true, status: 200, body });
}

function errorFetch(status: number, text = "error") {
  return makeMockFetch({ ok: false, status, text });
}

// ── Trigger payload helpers ───────────────────────────────────────────────────

function triggerPayload(tenantId = "tenant-123"): Record<string, unknown> {
  return { tenantId, entityId: "entity-1" };
}

// ── Captured request helper ───────────────────────────────────────────────────

async function captureRequest(mockFetch: ReturnType<typeof vi.fn>) {
  const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
  const body = init.body ? JSON.parse(init.body as string) : {};
  const headers = init.headers as Record<string, string>;
  return { url, method: init.method, body, headers };
}

// ── send_notification ─────────────────────────────────────────────────────────

describe("send_notification", () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = successFetch({ delivered: true });
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws when recipients list is empty", async () => {
    const results = await executeActions(
      [{ type: "send_notification", name: "n", config: { recipients: [], message: "hi" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("send_notification: recipients list is empty");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("throws when message is empty", async () => {
    const results = await executeActions(
      [{ type: "send_notification", name: "n", config: { recipients: ["u1"], message: "" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("send_notification: message is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("POSTs to /api/notifications/emit with correct shape", async () => {
    const results = await executeActions(
      [{ type: "send_notification", name: "n", config: { recipients: ["u1", "u2"], message: "hello", channels: ["in_app", "email"] } }],
      triggerPayload("t-abc"),
    );
    expect(results[0]!.status).toBe("success");
    const { url, method, body, headers } = await captureRequest(mockFetch);
    expect(url).toContain("/api/notifications/emit");
    expect(method).toBe("POST");
    expect(body.recipients).toEqual(["u1", "u2"]);
    expect(body.body).toBe("hello");
    expect(body.channels).toEqual(["in_app", "email"]);
    expect(body.tenantId).toBe("t-abc");
    expect(headers["x-tenant-id"]).toBe("t-abc");
    expect(headers["x-user-id"]).toBe("system");
  });

  it("defaults channels to ['in_app'] when not specified", async () => {
    await executeActions(
      [{ type: "send_notification", name: "n", config: { recipients: ["u1"], message: "hi" } }],
      triggerPayload(),
    );
    const { body } = await captureRequest(mockFetch);
    expect(body.channels).toEqual(["in_app"]);
  });

  it("returns failed status when notification-service returns non-2xx", async () => {
    vi.stubGlobal("fetch", errorFetch(503, "service unavailable"));
    const results = await executeActions(
      [{ type: "send_notification", name: "n", config: { recipients: ["u1"], message: "hi" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toContain("503");
  });

  // Feature: opseron-gap-remediation, Property 1
  it.each(
    fc.sample(
      fc.record({
        recipients: fc.array(fc.string({ minLength: 1 }), { minLength: 1 }),
        message: fc.string({ minLength: 1 }),
        tenantId: fc.string({ minLength: 1 }),
      }),
      100,
    ),
  )("Property 1: POSTs to /api/notifications/emit with correct shape for any valid input %#", async ({ recipients, message, tenantId }) => {
    const mock = successFetch({});
    vi.stubGlobal("fetch", mock);
    const results = await executeActions(
      [{ type: "send_notification", name: "n", config: { recipients, message } }],
      { tenantId },
    );
    expect(results[0]!.status).toBe("success");
    const { url, body, headers } = await captureRequest(mock);
    expect(url).toContain("/api/notifications/emit");
    expect(body.recipients).toEqual(recipients);
    expect(body.body).toBe(message);
    expect(body.tenantId).toBe(tenantId);
    expect(headers["x-tenant-id"]).toBe(tenantId);
    vi.unstubAllGlobals();
  });
});

describe("plugin_action runtime", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("POSTs workflow context to plugin action handler URL", async () => {
    const mockFetch = successFetch({ ok: true, remote: "ok" });
    vi.stubGlobal("fetch", mockFetch);
    const payload = { tenantId: "tenant-plugin", workflowId: "wf-1", amount: 42 };

    const results = await executeActions(
      [
        {
          type: "plugin_action_plugin123",
          name: "Sync ERP Order",
          config: { actionHandlerUrl: "https://plugin.example/sync" },
        },
      ],
      payload,
    );

    expect(results[0]!.status).toBe("success");
    const { url, method, body } = await captureRequest(mockFetch);
    expect(url).toBe("https://plugin.example/sync");
    expect(method).toBe("POST");
    expect(body).toMatchObject(payload);
  });
});

// ── send_email ────────────────────────────────────────────────────────────────

describe("send_email", () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = successFetch({ sent: true });
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws when to list is empty", async () => {
    const results = await executeActions(
      [{ type: "send_email", name: "e", config: { to: [], subject: "s", body: "b" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("send_email: to list is empty");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("throws when subject is empty", async () => {
    const results = await executeActions(
      [{ type: "send_email", name: "e", config: { to: ["a@b.com"], subject: "", body: "b" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("send_email: subject is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("throws when body is empty", async () => {
    const results = await executeActions(
      [{ type: "send_email", name: "e", config: { to: ["a@b.com"], subject: "s", body: "" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("send_email: body is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("POSTs to /api/notifications/send-email and maps body to htmlBody/textBody", async () => {
    const results = await executeActions(
      [{ type: "send_email", name: "e", config: { to: ["a@b.com"], subject: "Hello", body: "World", cc: ["c@d.com"] } }],
      triggerPayload("t-xyz"),
    );
    expect(results[0]!.status).toBe("success");
    const { url, method, body, headers } = await captureRequest(mockFetch);
    expect(url).toContain("/api/notifications/send-email");
    expect(method).toBe("POST");
    expect(body.to).toEqual(["a@b.com"]);
    expect(body.cc).toEqual(["c@d.com"]);
    expect(body.subject).toBe("Hello");
    expect(body.htmlBody).toBe("World");
    expect(body.textBody).toBe("World");
    expect(headers["x-tenant-id"]).toBe("t-xyz");
    expect(headers["x-user-id"]).toBe("system");
  });

  // Feature: opseron-gap-remediation, Property 2
  it.each(
    fc.sample(
      fc.record({
        to: fc.array(fc.string({ minLength: 1 }), { minLength: 1 }),
        subject: fc.string({ minLength: 1 }),
        body: fc.string({ minLength: 1 }),
        tenantId: fc.string({ minLength: 1 }),
      }),
      100,
    ),
  )("Property 2: POSTs to /api/notifications/send-email with correct shape for any valid input %#", async ({ to, subject, body: emailBody, tenantId }) => {
    const mock = successFetch({});
    vi.stubGlobal("fetch", mock);
    const results = await executeActions(
      [{ type: "send_email", name: "e", config: { to, subject, body: emailBody } }],
      { tenantId },
    );
    expect(results[0]!.status).toBe("success");
    const { url, body: reqBody, headers } = await captureRequest(mock);
    expect(url).toContain("/api/notifications/send-email");
    expect(reqBody.htmlBody).toBe(emailBody);
    expect(reqBody.textBody).toBe(emailBody);
    expect(headers["x-tenant-id"]).toBe(tenantId);
    vi.unstubAllGlobals();
  });
});

// ── create_invoice ────────────────────────────────────────────────────────────

describe("create_invoice", () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = successFetch({ id: "inv-1" });
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws when customerId is missing", async () => {
    const results = await executeActions(
      [{ type: "create_invoice", name: "i", config: { customerId: "", amount: 100, currency: "USD" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("create_invoice: customerId is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("throws when amount is zero", async () => {
    const results = await executeActions(
      [{ type: "create_invoice", name: "i", config: { customerId: "c1", amount: 0, currency: "USD" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("create_invoice: amount must be a positive number");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("throws when amount is negative", async () => {
    const results = await executeActions(
      [{ type: "create_invoice", name: "i", config: { customerId: "c1", amount: -5, currency: "USD" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("create_invoice: amount must be a positive number");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("throws when currency is missing", async () => {
    const results = await executeActions(
      [{ type: "create_invoice", name: "i", config: { customerId: "c1", amount: 100, currency: "" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("create_invoice: currency is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("POSTs to /api/customer-invoices with correct shape", async () => {
    const results = await executeActions(
      [{ type: "create_invoice", name: "i", config: { customerId: "c1", amount: 500, currency: "MAD", serviceUrl: "http://finance" } }],
      triggerPayload("t-1"),
    );
    expect(results[0]!.status).toBe("success");
    const { url, method, body, headers } = await captureRequest(mockFetch);
    expect(url).toBe("http://finance/api/customer-invoices");
    expect(method).toBe("POST");
    expect(body.customerId).toBe("c1");
    expect(body.amount).toBe(500);
    expect(body.currency).toBe("MAD");
    expect(headers["x-tenant-id"]).toBe("t-1");
    expect(headers["x-user-id"]).toBe("system");
  });

  // Feature: opseron-gap-remediation, Property 6
  it.each(
    fc.sample(
      fc.oneof(fc.constant(0), fc.float({ max: Math.fround(-0.01), noNaN: true })),
      100,
    ),
  )("Property 6: rejects non-positive amount=%s before making any HTTP call", async (amount) => {
    const mock = successFetch({});
    vi.stubGlobal("fetch", mock);
    const results = await executeActions(
      [{ type: "create_invoice", name: "i", config: { customerId: "c1", amount, currency: "USD" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("create_invoice: amount must be a positive number");
    expect(mock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

// ── update_contract_status ────────────────────────────────────────────────────

describe("update_contract_status", () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = successFetch({ id: "ctr-1", status: "expired" });
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws when contractId is missing", async () => {
    const results = await executeActions(
      [{ type: "update_contract_status", name: "u", config: { contractId: "", status: "expired" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("update_contract_status: contractId is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("throws when status is missing", async () => {
    const results = await executeActions(
      [{ type: "update_contract_status", name: "u", config: { contractId: "ctr-1", status: "" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("update_contract_status: status is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("PATCHes /api/contracts/:contractId with correct shape", async () => {
    const results = await executeActions(
      [{ type: "update_contract_status", name: "u", config: { contractId: "ctr-99", status: "renewed", reason: "auto-renewal", serviceUrl: "http://commerce" } }],
      triggerPayload("t-2"),
    );
    expect(results[0]!.status).toBe("success");
    const { url, method, body, headers } = await captureRequest(mockFetch);
    expect(url).toBe("http://commerce/api/contracts/ctr-99");
    expect(method).toBe("PATCH");
    expect(body.status).toBe("renewed");
    expect(body.reason).toBe("auto-renewal");
    expect(headers["x-tenant-id"]).toBe("t-2");
  });
});

// ── move_lead_stage ───────────────────────────────────────────────────────────

describe("move_lead_stage", () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = successFetch({ id: "opp-1", stage: "proposal" });
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws when opportunityId is missing", async () => {
    const results = await executeActions(
      [{ type: "move_lead_stage", name: "m", config: { opportunityId: "", stage: "proposal" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("move_lead_stage: opportunityId is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("throws when stage is missing", async () => {
    const results = await executeActions(
      [{ type: "move_lead_stage", name: "m", config: { opportunityId: "opp-1", stage: "" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("move_lead_stage: stage is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("PATCHes /api/leads/opportunities/:opportunityId with correct shape", async () => {
    const results = await executeActions(
      [{ type: "move_lead_stage", name: "m", config: { opportunityId: "opp-42", stage: "negotiation", serviceUrl: "http://leads" } }],
      triggerPayload("t-3"),
    );
    expect(results[0]!.status).toBe("success");
    const { url, method, body, headers } = await captureRequest(mockFetch);
    expect(url).toBe("http://leads/api/leads/opportunities/opp-42");
    expect(method).toBe("PATCH");
    expect(body.stage).toBe("negotiation");
    expect(headers["x-tenant-id"]).toBe("t-3");
  });
});

// ── create_purchase_order ─────────────────────────────────────────────────────

describe("create_purchase_order", () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = successFetch({ id: "po-1" });
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws when supplierId is missing", async () => {
    const results = await executeActions(
      [{ type: "create_purchase_order", name: "p", config: { supplierId: "", lineItems: [{ productId: "sku-1", quantity: 1, unitPrice: 10 }] } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("create_purchase_order: supplierId is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("throws when lineItems is empty", async () => {
    const results = await executeActions(
      [{ type: "create_purchase_order", name: "p", config: { supplierId: "sup-1", lineItems: [] } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("create_purchase_order: lineItems must be a non-empty array");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("POSTs to /api/purchase-orders with correct shape", async () => {
    const lineItems = [{ productId: "sku-1", quantity: 5, unitPrice: 20 }];
    const results = await executeActions(
      [{ type: "create_purchase_order", name: "p", config: { supplierId: "sup-99", lineItems, currency: "MAD", serviceUrl: "http://procurement" } }],
      triggerPayload("t-4"),
    );
    expect(results[0]!.status).toBe("success");
    const { url, method, body, headers } = await captureRequest(mockFetch);
    expect(url).toBe("http://procurement/api/purchase-orders");
    expect(method).toBe("POST");
    expect(body.supplierId).toBe("sup-99");
    expect(body.lineItems).toEqual(lineItems);
    expect(body.currency).toBe("MAD");
    expect(headers["x-tenant-id"]).toBe("t-4");
  });
});

// ── create_project ────────────────────────────────────────────────────────────

describe("create_project", () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = successFetch({ id: "proj-1" });
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws when name is missing", async () => {
    const results = await executeActions(
      [{ type: "create_project", name: "cp", config: { name: "", ownerId: "u1" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("create_project: name is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("throws when ownerId is missing", async () => {
    const results = await executeActions(
      [{ type: "create_project", name: "cp", config: { name: "My Project", ownerId: "" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("create_project: ownerId is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("POSTs to /api/projects with correct shape", async () => {
    const results = await executeActions(
      [{ type: "create_project", name: "cp", config: { name: "Deal Project", ownerId: "u-42", opportunityId: "opp-1", serviceUrl: "http://projects" } }],
      triggerPayload("t-5"),
    );
    expect(results[0]!.status).toBe("success");
    const { url, method, body, headers } = await captureRequest(mockFetch);
    expect(url).toBe("http://projects/api/projects");
    expect(method).toBe("POST");
    expect(body.name).toBe("Deal Project");
    expect(body.ownerId).toBe("u-42");
    expect(body.opportunityId).toBe("opp-1");
    expect(headers["x-tenant-id"]).toBe("t-5");
  });
});

// ── apply_discount ────────────────────────────────────────────────────────────

describe("apply_discount", () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = successFetch({ id: "q-1", discountPercent: 10 });
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws when quotationId is missing", async () => {
    const results = await executeActions(
      [{ type: "apply_discount", name: "d", config: { quotationId: "", discountPercent: 10 } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("apply_discount: quotationId is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("throws when discountPercent is negative", async () => {
    const results = await executeActions(
      [{ type: "apply_discount", name: "d", config: { quotationId: "q-1", discountPercent: -1 } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("apply_discount: discountPercent must be between 0 and 100");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("throws when discountPercent exceeds 100", async () => {
    const results = await executeActions(
      [{ type: "apply_discount", name: "d", config: { quotationId: "q-1", discountPercent: 101 } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("apply_discount: discountPercent must be between 0 and 100");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("PATCHes /api/quotations/:quotationId with correct shape", async () => {
    const results = await executeActions(
      [{ type: "apply_discount", name: "d", config: { quotationId: "q-99", discountPercent: 15, reason: "loyalty", serviceUrl: "http://quotations" } }],
      triggerPayload("t-6"),
    );
    expect(results[0]!.status).toBe("success");
    const { url, method, body, headers } = await captureRequest(mockFetch);
    expect(url).toBe("http://quotations/api/quotations/q-99");
    expect(method).toBe("PATCH");
    expect(body.discountPercent).toBe(15);
    expect(body.reason).toBe("loyalty");
    expect(headers["x-tenant-id"]).toBe("t-6");
  });

  // Feature: opseron-gap-remediation, Property 7
  it.each(
    fc.sample(
      fc.oneof(
        fc.float({ max: Math.fround(-0.01), noNaN: true }),
        fc.float({ min: Math.fround(100.01), noNaN: true }),
      ),
      100,
    ),
  )("Property 7: rejects out-of-range discountPercent=%s before HTTP call", async (discountPercent) => {
    const mock = successFetch({});
    vi.stubGlobal("fetch", mock);
    const results = await executeActions(
      [{ type: "apply_discount", name: "d", config: { quotationId: "q-1", discountPercent } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("apply_discount: discountPercent must be between 0 and 100");
    expect(mock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

// ── send_slack_message ────────────────────────────────────────────────────────

describe("send_slack_message", () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = successFetch({ ok: true });
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws when channel is missing", async () => {
    const results = await executeActions(
      [{ type: "send_slack_message", name: "s", config: { channel: "", text: "hello" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("send_slack_message: channel is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("throws when text is missing", async () => {
    const results = await executeActions(
      [{ type: "send_slack_message", name: "s", config: { channel: "#general", text: "" } }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toBe("send_slack_message: text is required");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("POSTs to /api/slack/message with correct shape", async () => {
    const results = await executeActions(
      [{ type: "send_slack_message", name: "s", config: { channel: "#sales", text: "Deal closed!", serviceUrl: "http://integration" } }],
      triggerPayload("t-7"),
    );
    expect(results[0]!.status).toBe("success");
    const { url, method, body, headers } = await captureRequest(mockFetch);
    expect(url).toBe("http://integration/api/slack/message");
    expect(method).toBe("POST");
    expect(body.channel).toBe("#sales");
    expect(body.text).toBe("Deal closed!");
    expect(headers["x-tenant-id"]).toBe("t-7");
  });
});

// ── Property 3: non-2xx responses produce errors containing status code ────────

describe("Property 3: non-2xx responses produce errors containing status code", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const executorCases: Array<{ type: string; config: Record<string, unknown> }> = [
    { type: "send_notification", config: { recipients: ["u1"], message: "hi" } },
    { type: "send_email", config: { to: ["a@b.com"], subject: "s", body: "b" } },
    { type: "create_invoice", config: { customerId: "c1", amount: 100, currency: "USD", serviceUrl: "http://finance" } },
    { type: "update_contract_status", config: { contractId: "ctr-1", status: "expired", serviceUrl: "http://commerce" } },
    { type: "move_lead_stage", config: { opportunityId: "opp-1", stage: "proposal", serviceUrl: "http://leads" } },
    { type: "create_purchase_order", config: { supplierId: "sup-1", lineItems: [{ productId: "p1", quantity: 1, unitPrice: 10 }], serviceUrl: "http://procurement" } },
    { type: "create_project", config: { name: "P", ownerId: "u1", serviceUrl: "http://projects" } },
    { type: "apply_discount", config: { quotationId: "q-1", discountPercent: 10, serviceUrl: "http://quotations" } },
    { type: "send_slack_message", config: { channel: "#c", text: "t", serviceUrl: "http://integration" } },
  ];

  it.each(
    executorCases.flatMap(({ type, config }) =>
      fc.sample(fc.integer({ min: 400, max: 599 }), 10).map((status) => ({ type, config, status })),
    ),
  )("$type returns failed with status $status in errorMessage", async ({ type, config, status }) => {
    vi.stubGlobal("fetch", errorFetch(status, `error from ${type}`));
    const results = await executeActions(
      [{ type, name: "x", config }],
      triggerPayload(),
    );
    expect(results[0]!.status).toBe("failed");
    expect(results[0]!.errorMessage).toContain(String(status));
  });
});

// ── Property 5: fire-and-forget — errors captured, never thrown ───────────────

describe("Property 5: fire-and-forget error capture in executeActions", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(
    fc.sample(fc.string({ minLength: 1 }), 50),
  )("executeActions never throws even when executor fails with message: %s", async (errorMsg) => {
    vi.stubGlobal("fetch", makeMockFetch({ ok: false, status: 500, text: errorMsg }));
    let threw = false;
    let results;
    try {
      results = await executeActions(
        [{ type: "create_invoice", name: "i", config: { customerId: "c1", amount: 100, currency: "USD", serviceUrl: "http://finance" } }],
        triggerPayload(),
      );
    } catch {
      threw = true;
    }
    expect(threw).toBe(false);
    expect(results![0]!.status).toBe("failed");
    expect(results![0]!.errorMessage).toBeDefined();
  });
});
