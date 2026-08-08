import axios, { type AxiosInstance, type InternalAxiosRequestConfig } from "axios";
import { redirectToLogin as domainRedirectToLogin } from "./domain";

let accessToken: string | null = null;
/** In-memory tenant (set on login /me); falls back to storage for legacy paths */
let currentTenantId: string | null = null;

/**
 * Double-submit CSRF token issued by GET /api/auth/csrf-token and bound to the
 * rc_rt session cookie. The gateway requires it in the X-CSRF-Token header on
 * every state-changing request. The token rotates whenever the rc_rt session
 * cookie changes (i.e. after login/logout), so callers must refresh it then.
 */
let csrfToken: string | null = null;
let csrfFetchPromise: Promise<string | null> | null = null;
let csrfRefreshPromise: Promise<string | null> | null = null;

async function fetchCsrfToken(): Promise<string | null> {
  try {
    const res = await axios.get("/api/auth/csrf-token", { withCredentials: true });
    const token: string = res.data?.token ?? "";
    csrfToken = token || null;
    return csrfToken;
  } catch {
    csrfToken = null;
    return null;
  }
}

/** Current CSRF token (may be stale). Consumed by the generated API client. */
export function getCsrfToken(): string | null {
  return csrfToken;
}

/** Ensure a CSRF token is available, fetching one if missing (deduped). */
export function ensureCsrfToken(): Promise<string | null> {
  if (csrfToken) return Promise.resolve(csrfToken);
  if (csrfFetchPromise) return csrfFetchPromise;
  csrfFetchPromise = fetchCsrfToken().finally(() => { csrfFetchPromise = null; });
  return csrfFetchPromise;
}

/** Force a fresh CSRF token (after the rc_rt session cookie rotates). */
export function refreshCsrfToken(): Promise<string | null> {
  csrfToken = null;
  if (!csrfRefreshPromise) {
    csrfRefreshPromise = fetchCsrfToken().finally(() => { csrfRefreshPromise = null; });
  }
  return csrfRefreshPromise;
}

/** Warm the CSRF token as early as possible so the first POST has it ready. */
if (typeof window !== "undefined") {
  void ensureCsrfToken();
}

export function setTenantId(id: string | null): void {
  currentTenantId = id;
}

/** Active branch for multi-branch filtering (R27). Set via BranchContext. */
let currentBranchId: string | null = null;

export function setActiveBranchHeader(id: string | null): void {
  currentBranchId = id;
}

export function getTenantId(): string | null {
  if (currentTenantId) return currentTenantId;
  if (typeof window === "undefined") return null;
  return sessionStorage.getItem("tenantId") ?? localStorage.getItem("tenantId");
}
let isRefreshing = false;
let refreshQueue: Array<(token: string | null) => void> = [];

export function getToken(): string | null { return accessToken; }
export function setToken(token: string | null): void { accessToken = token; }
export function clearAuth(): void {
  accessToken = null;
  try { localStorage.removeItem("op:lock-screen:locked"); } catch { /* ignore */ }
  // refreshToken is now an HttpOnly cookie managed by the server — nothing to clear here
}
export function setRefreshToken(_token: string): void {
  // No-op: refresh token is now stored as an HttpOnly cookie by the auth service.
  // Kept for any legacy call sites during migration.
}

/** Redirect to auth subdomain /login, preserving the base domain. */
function redirectToLogin(): void {
  domainRedirectToLogin();
}

async function tryRefresh(): Promise<string | null> {
  // With server-side token injection, nginx handles refresh automatically.
  // This function is kept as a no-op fallback — if nginx auth_request fails,
  // the 401 will propagate and redirectToLogin() will handle it.
  return null;
}

const api: AxiosInstance = axios.create({ baseURL: "", withCredentials: true });

api.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  const tid = getTenantId();
  if (tid) config.headers["x-tenant-id"] = tid;
  if (currentBranchId) config.headers["x-branch-id"] = currentBranchId;
  const method = (config.method ?? "get").toUpperCase();
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    const csrf = await ensureCsrfToken();
    if (csrf) config.headers["X-CSRF-Token"] = csrf;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const url: string = original?.url ?? "";

    // The CSRF token is bound to the rc_rt session cookie, which rotates on
    // login/logout. If the gateway rejects with EBADCSRFTOKEN, fetch a fresh
    // token and transparently retry the request once before surfacing the 403.
    if (
      error.response?.status === 403 &&
      error.response?.data?.error === "Invalid CSRF token" &&
      !original._csrfRetried
    ) {
      original._csrfRetried = true;
      const fresh = await refreshCsrfToken();
      if (fresh) {
        original.headers["X-CSRF-Token"] = fresh;
        return api(original);
      }
      return Promise.reject(error);
    }

    // Never session-redirect or refresh-retry for these — caller shows UI (login form, hydrate, etc.)
    const skipSessionRecovery =
      url.includes("/api/auth/validate") ||
      url.includes("/api/auth/me") ||
      url.includes("/api/auth/login") ||
      url.includes("/api/auth/register") ||
      url.includes("/api/auth/forgot-password") ||
      url.includes("/api/auth/reset-password") ||
      url.includes("/api/auth/dev/seed-demo");
    if (skipSessionRecovery) {
      return Promise.reject(error);
    }

    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          refreshQueue.push((token) => {
            if (token) { original.headers.Authorization = `Bearer ${token}`; resolve(api(original)); }
            else reject(error);
          });
        });
      }
      isRefreshing = true;
      const newToken = await tryRefresh();
      isRefreshing = false;
      refreshQueue.forEach((cb) => cb(newToken));
      refreshQueue = [];
      if (newToken) { original.headers.Authorization = `Bearer ${newToken}`; return api(original); }
      redirectToLogin();
    }
    return Promise.reject(error);
  }
);

export default api;
