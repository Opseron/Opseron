/**
 * authFetch — drop-in replacement for fetch() that attaches the Bearer token,
 * x-tenant-id, and x-branch-id headers automatically.
 */
import { getToken, getTenantId, getCsrfToken, ensureCsrfToken } from "./apiClient";

export { setTenantId } from "./apiClient";

// Mirror of the in-memory branch ID from apiClient — kept in sync via
// setActiveBranchHeader() which is called by BranchContext on every change.
let _branchId: string | null = null;
export function setBranchIdForFetch(id: string | null): void {
  _branchId = id;
}

/** Attach bearer/tenant/branch + double-submit CSRF token for state-changing fetches. */
async function buildHeaders(
  init: RequestInit | undefined,
  includeCsrf: boolean,
): Promise<Headers> {
  const token = getToken();
  const tenantId = getTenantId();
  const headers = new Headers(init?.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (tenantId) headers.set("x-tenant-id", tenantId);
  if (_branchId) headers.set("x-branch-id", _branchId);
  if (includeCsrf) {
    const csrf = (await ensureCsrfToken()) ?? getCsrfToken();
    if (csrf) headers.set("x-csrf-token", csrf);
  }
  return headers;
}

const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export async function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();
  const headers = await buildHeaders(init, STATE_CHANGING.has(method));
  return fetch(input, { ...init, headers });
}

/**
 * widgetFetch — like authFetch but also injects x-tenant-id header.
 * Use this in all widget fetchFn implementations.
 */
export async function widgetFetch(
  url: string,
  tenantId: string,
  init?: RequestInit,
): Promise<Response> {
  const token = getToken();
  const headers = new Headers(init?.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (tenantId) headers.set("x-tenant-id", tenantId);
  if (_branchId) headers.set("x-branch-id", _branchId);
  const method = (init?.method ?? "GET").toUpperCase();
  if (STATE_CHANGING.has(method)) {
    headers.set("x-csrf-token", (await ensureCsrfToken()) ?? "");
  }
  return fetch(url, { ...init, headers });
}
