import { logger } from "./logger.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

/**
 * Call an internal service HTTP endpoint.
 * Throws on non-2xx responses so BullMQ can retry.
 *
 * P3.6.8 GAP-B: this vendored copy must attach internalAuthHeaders() just like
 * the active top-level `platform-svc/src/serviceCall.ts`, otherwise any
 * /internal/* call routed through it (e.g. getActiveTenantIds →
 * /internal/tenants/active) fails closed once INTERNAL_SERVICE_TOKEN is set.
 * The header is harmless on user-configured external webhook callbacks.
 */
export async function serviceCall(
  url: string,
  method: "GET" | "POST" | "PUT" | "PATCH" = "POST",
  body?: unknown,
  extraHeaders?: Record<string, string>,
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", ...internalAuthHeaders(), ...extraHeaders },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status} from ${url}: ${text}`);
    }

    return await res.json().catch(() => null);
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fetch all active tenant IDs from the Auth_Service.
 */
export async function getActiveTenantIds(): Promise<string[]> {
  const authUrl = process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";
  try {
    const data = (await serviceCall(`${authUrl}/internal/tenants/active`, "GET")) as
      | { tenantIds: string[] }
      | null;
    return data?.tenantIds ?? [];
  } catch (err) {
    logger.warn({ err }, "Failed to fetch active tenant IDs — skipping job run");
    return [];
  }
}
