/**
 * requireInternalToken — service-to-service auth for /internal/* endpoints.
 *
 * Cross-service HTTP calls (schedulers, workers, gateways, audit fallbacks)
 * authenticate with a shared `x-internal-token` header whose value must match
 * the `INTERNAL_SERVICE_TOKEN` env var. This replaces the forgeable
 * `x-internal-call: true` convention (P3.6.8) — a header-only boolean carried
 * no secret, so any process could impersonate a service.
 *
 * FAIL-CLOSED: when `INTERNAL_SERVICE_TOKEN` is not configured the request is
 * denied (503) — an unconfigured internal endpoint never silently opens up.
 * Deployments MUST set `INTERNAL_SERVICE_TOKEN` (see .env.example) and every
 * internal caller attaches `internalAuthHeaders()` to its outbound requests.
 *
 * Path scoping: the middleware only guards routes whose path contains the
 * `/internal` segment; public routes pass straight through. A single app-level
 * `app.use(requireInternalToken)` therefore protects every internal router in a
 * service without touching each mount.
 */

import type { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "node:crypto";

export function internalServiceToken(): string | undefined {
  const token = process.env["INTERNAL_SERVICE_TOKEN"];
  return token && token.length > 0 ? token : undefined;
}

/** Headers an internal caller must attach to every cross-service /internal call. */
export function internalAuthHeaders(): Record<string, string> {
  const token = internalServiceToken();
  if (!token) return {};
  return { "x-internal-token": token };
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function requireInternalToken(req: Request, res: Response, next: NextFunction): void {
  const path = req.path ?? req.originalUrl ?? "";
  if (!path.includes("/internal")) {
    next();
    return;
  }

  const expected = internalServiceToken();
  if (!expected) {
    res.status(503).json({ error: "INTERNAL_SERVICE_TOKEN_NOT_CONFIGURED", message: "Internal service auth is not configured" });
    return;
  }

  const provided = req.headers["x-internal-token"];
  const providedStr = Array.isArray(provided) ? provided[0] : provided;
  if (!providedStr || !safeEqual(providedStr, expected)) {
    res.status(403).json({ error: "FORBIDDEN", message: "Invalid internal service token" });
    return;
  }

  next();
}
