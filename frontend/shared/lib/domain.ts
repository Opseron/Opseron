/**
 * Runtime domain resolution.
 *
 * Priority:
 *  1. window.__ENV__.BASE_DOMAIN — injected by nginx at runtime via /env.js
 *  2. Derived from window.location.hostname — works in Vite dev server
 *
 * This means the same Docker image works on any domain without a rebuild.
 * Never hardcode "localhost" or "opseron.local" in application code.
 */

declare global {
  interface Window {
    __ENV__?: { BASE_DOMAIN?: string };
  }
}

/**
 * Returns the base domain without a leading dot.
 * e.g. "opseron.local", "opseron.com", "localhost"
 */
export function getBaseDomain(): string {
  // 1. Runtime injection from nginx
  if (typeof window !== "undefined" && window.__ENV__?.BASE_DOMAIN) {
    return window.__ENV__.BASE_DOMAIN;
  }

  // 2. Derive from current hostname
  if (typeof window !== "undefined") {
    const hostname = window.location.hostname;
    const parts = hostname.split(".");

    // "auth.opseron.com"   → ["auth","opseron","com"]   → strip first → "opseron.com"
    // "app.opseron.local"  → ["app","opseron","local"]  → strip first → "opseron.local"
    // "auth.localhost"     → ["auth","localhost"]        → strip first → "localhost"
    // "opseron.com"        → ["opseron","com"]           → bare domain, return as-is
    // "localhost"          → ["localhost"]               → return as-is
    //
    // Key rule: only strip the first part if it looks like a subdomain,
    // i.e. the remaining parts still form a valid multi-part domain.
    // A two-part hostname like "opseron.com" is already the base domain.
    if (parts.length >= 3) {
      // Has a real subdomain prefix — strip it
      return parts.slice(1).join(".");
    }
    // Two parts (e.g. "opseron.com") or one part (e.g. "localhost") — already the base
    return hostname;
  }

  return "localhost";
}

/** Paths served only on the auth subdomain (sign-in shell). Used to avoid returnTo redirect loops. */
const AUTH_PUBLIC_PATHS = new Set([
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/create-tenant",
  "/accept-invite",
]);

export function normalizePathname(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

export function isAuthPublicPath(pathname: string): boolean {
  return AUTH_PUBLIC_PATHS.has(normalizePathname(pathname));
}

/** True when hostname is the dedicated auth host for this deployment. */
export function isAuthHostname(hostname: string): boolean {
  const base = getBaseDomain();
  return hostname === `auth.${base}` || hostname === "auth.localhost";
}

/**
 * Fully decode a returnTo value that may have been multiply URL-encoded
 * (e.g. nested /login?returnTo=... chains).
 */
export function decodeReturnToFully(value: string): string {
  let cur = value;
  for (let i = 0; i < 8; i++) {
    try {
      const next = decodeURIComponent(cur);
      if (next === cur) break;
      cur = next;
    } catch {
      break;
    }
  }
  return cur;
}

/**
 * True when following this URL would reload the public auth shell (login/register/etc.),
 * which must never be used as returnTo — it causes infinite redirect loops.
 */
export function isAuthShellReturnToRedirectLoop(url: string): boolean {
  try {
    const decoded = decodeReturnToFully(url.trim());
    const u = new URL(decoded);
    if (!["http:", "https:"].includes(u.protocol)) return true;
    if (!isAuthHostname(u.hostname)) return false;
    return isAuthPublicPath(u.pathname);
  } catch {
    return true;
  }
}

/** Full auth subdomain URL, e.g. "http://auth.opseron.local" */
export function authUrl(path = ""): string {
  if (typeof window === "undefined") return path;
  return `${window.location.protocol}//auth.${getBaseDomain()}${path}`;
}

/** Redirect to the auth login page, preserving the current URL as returnTo. */
export function redirectToLogin(): void {
  if (typeof window === "undefined") return;
  const returnTo = encodeURIComponent(window.location.href);
  window.location.href = authUrl(`/login?returnTo=${returnTo}`);
}

/** Absolute URL for a subdomain on the current deployment (port preserved for local dev). */
export function subdomainAbsoluteUrl(subdomain: string, path = "/"): string {
  if (typeof window === "undefined") return path;
  const { protocol, port } = window.location;
  const base = getBaseDomain();
  const portSuffix = port ? `:${port}` : "";
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${protocol}//${subdomain}.${base}${portSuffix}${p}`;
}

/** Navigate to a subdomain, preserving the current port (for Vite dev). */
export function redirectToSubdomain(subdomain: string, path = "/"): void {
  if (typeof window === "undefined") return;
  const parts = window.location.hostname.split(".");
  const currentSub = parts.length >= 2 ? parts[0] : null;
  const subdomainUrl = subdomainAbsoluteUrl(subdomain, path);

  if (currentSub === subdomain) {
    window.location.pathname = path.startsWith("/") ? path : `/${path}`;
  } else {
    window.location.href = subdomainUrl;
  }
}
