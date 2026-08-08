import { doubleCsrf } from "csrf-csrf";
import { randomBytes } from "node:crypto";
import type { Request, Response, NextFunction } from "express";

const isProduction = process.env["NODE_ENV"] === "production";

/**
 * Resolve the CSRF secret:
 *  - Production: CSRF_SECRET (or SESSION_SECRET) is MANDATORY — the gateway
 *    fails fast at startup rather than falling back to a known default.
 *  - Dev: explicit secret if provided, otherwise a random per-process secret.
 */
function resolveCsrfSecret(): string {
  const explicit = process.env["CSRF_SECRET"] ?? process.env["SESSION_SECRET"];
  if (isProduction) {
    if (!explicit) {
      throw new Error(
        "CSRF_SECRET (or SESSION_SECRET) must be set when NODE_ENV=production — refusing to start with a known default secret",
      );
    }
    return explicit;
  }
  return explicit ?? randomBytes(32).toString("hex");
}

const CSRF_SECRET = resolveCsrfSecret();

const {
  generateCsrfToken,
  doubleCsrfProtection,
} = doubleCsrf({
  getSecret: () => CSRF_SECRET,
  getSessionIdentifier: (req) => (req.cookies?.["rc_rt"] as string)?.slice(0, 16) ?? "opseron",
  cookieName: isProduction ? "__Host-csrf" : "csrf",
  cookieOptions: {
    httpOnly: true,
    sameSite: "strict",
    secure: isProduction,
    path: "/",
  },
  size: 64,
  getCsrfTokenFromRequest: (req) => req.headers["x-csrf-token"] as string | undefined,
  ignoredMethods: ["GET", "HEAD", "OPTIONS"],
});

const EXEMPT_PATHS = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/validate",
  "/auth/forgot-password",
  "/auth/reset-password",
  "/auth/reset-password/validate",
  "/auth/csrf-token",
  "/auth/resolve-host",
  "/healthz",
]);

// NOTE: /auth/oauth/* and /auth/passwordless/* are intentionally NOT exempt —
// they are cookie-based flows and must be protected by CSRF like everything
// else. Only dev seeds, tenant availability probes and public webhooks skip.
const EXEMPT_PREFIXES = ["/auth/dev/", "/auth/tenants/available", "/webhooks/"];

export function isExemptPath(path: string, method: string): boolean {
  if (EXEMPT_PATHS.has(path)) return true;
  for (const prefix of EXEMPT_PREFIXES) {
    if (path.startsWith(prefix)) return true;
  }
  if (path === "/invites/accept" && method === "POST") return true;
  if (path === "/auth/tenants" && method === "POST") return true;
  return false;
}

export function csrfMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (isExemptPath(req.path, req.method)) {
    next();
    return;
  }
  doubleCsrfProtection(req, res, next);
}

export { generateCsrfToken };
