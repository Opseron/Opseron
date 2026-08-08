import rateLimit from "express-rate-limit";
import type { Request, Response, NextFunction } from "express";

const isDev = process.env["NODE_ENV"] !== "production";

/**
 * Trust-proxy configuration for correct client-IP keying behind nginx.
 *
 * Set TRUST_PROXY to the number of trusted reverse-proxy hops (e.g. `1`) or
 * `true`. When enabled the gateway trusts X-Forwarded-For from that many
 * hops and rate-limiters key on the real client IP. When unset (default,
 * including local dev) X-Forwarded-For validation stays off so spoofed
 * headers cannot affect limiting.
 */
export function getTrustProxySetting(): number | boolean {
  const raw = (process.env["TRUST_PROXY"] ?? "").trim().toLowerCase();
  if (raw === "" || raw === "false" || raw === "0" || raw === "none") return 0;
  if (raw === "true") return true;
  const hops = Number(raw);
  return Number.isFinite(hops) && hops >= 1 ? hops : 0;
}

const trustProxyEnabled = getTrustProxySetting() !== 0;

const rateLimitDefaults = {
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: trustProxyEnabled },
} as const;

// Global rate limit — covers all API routes.
// Raised significantly: a single dashboard page load generates 20+ parallel
// widget requests, each preceded by an nginx auth_request to /api/auth/validate.
// With multiple tabs open, 2000 req/15min is trivially exceeded.
export const globalRateLimit = rateLimit({
  ...rateLimitDefaults,
  windowMs: 15 * 60 * 1000,
  max: isDev ? 50_000 : 10_000,
  message: { error: "Too Many Requests", message: "Rate limit exceeded, try again later" },
  // /api/auth/validate is an internal nginx subrequest fired on every page load.
  // It must NEVER be rate limited — it is not a user action.
  skip: (req) => req.path === "/auth/validate" || req.path.startsWith("/auth/validate"),
});

// Auth rate limit — only for login/register/forgot-password (NOT validate)
export const authRateLimit = rateLimit({
  ...rateLimitDefaults,
  windowMs: 15 * 60 * 1000,
  max: isDev ? 1000 : 500,
  message: { error: "Too Many Requests", message: "Too many auth attempts, try again later" },
  skip: (req) => req.path === "/validate" || req.path.startsWith("/validate"),
});

// Strict rate limit for actual login attempts only (30 req/15min per IP in prod)
export const loginRateLimit = rateLimit({
  ...rateLimitDefaults,
  windowMs: 15 * 60 * 1000,
  max: isDev ? 100 : 30,
  message: { error: "Too Many Requests", message: "Too many login attempts. Please wait 15 minutes." },
});

/**
 * Applies the strict login limiter to the credential-verification auth paths
 * (relative to the `/auth` proxy mount). Keeps the broader authRateLimit for
 * the rest of the auth surface.
 */
const LOGIN_LIMIT_PATHS = new Set([
  "/login",
  "/forgot-password",
  "/resend-verification",
  "/passwordless/request",
]);

export function loginRateLimitForAuth(req: Request, res: Response, next: NextFunction): void {
  if (LOGIN_LIMIT_PATHS.has(req.path)) {
    loginRateLimit(req, res, next);
    return;
  }
  next();
}
