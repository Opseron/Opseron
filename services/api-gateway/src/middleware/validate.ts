import { Request, Response, NextFunction } from "express";
import { z } from "zod";

/**
 * Request body validation for the /api/auth/* proxy surface.
 *
 * Every auth endpoint body is validated against a strict zod schema
 * (email/password/tenantSlug shapes with max lengths — no unknown keys).
 * Generic guards apply to ALL proxied POST/PUT/PATCH bodies on the auth
 * mount: JSON content-type enforced, JSON must parse, size already capped
 * at 15mb by the global body parser, and PATCH bodies must be objects
 * (top-level null rejected).
 *
 * All rejections return a generic 400 — never echo the submitted input.
 */

const email = z.string().trim().toLowerCase().email().max(320);
const password = z.string().max(256);
const strongPassword = z.string().min(8).max(256);
const tenantSlug = z.string().trim().min(1).max(100);
const opaqueToken = z.string().min(1).max(2048);
const mfaCode = z.string().min(1).max(64);

/**
 * Schemas keyed by the path relative to the `/auth` proxy mount
 * (e.g. `/login` for POST /api/auth/login).
 */
export const AUTH_SCHEMAS: Record<string, z.ZodTypeAny> = {
  "/login": z.object({ email, password, tenantSlug }).strict(),
  "/register": z.object({
    email,
    password: strongPassword,
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    tenantSlug,
  }).strict(),
  "/refresh": z.object({ refreshToken: opaqueToken }).strict(),
  "/forgot-password": z.object({ email, tenantSlug }).strict(),
  "/reset-password": z.object({ token: opaqueToken, newPassword: strongPassword }).strict(),
  "/change-password": z.object({
    currentPassword: password.min(1),
    newPassword: strongPassword,
  }).strict(),
  "/change-expired-password": z.object({
    currentPassword: password.min(1).optional(),
    newPassword: strongPassword,
    token: opaqueToken.optional(),
  }).strict(),
  "/resend-verification": z.object({ email, tenantSlug }).strict(),
  "/mfa/challenge": z.object({ email, password, tenantSlug }).strict(),
  "/mfa/authenticate": z.object({
    mfaToken: opaqueToken,
    code: mfaCode,
    trustDevice: z.boolean().optional(),
  }).strict(),
  "/passwordless/request": z.object({ email, tenantSlug }).strict(),
  "/passwordless/verify": z.object({ token: opaqueToken }).strict(),
  "/oauth/callback": z.object({
    state: z.string().min(1).max(512),
    code: z.string().min(1).max(512),
    redirectUri: z
      .string()
      .url()
      .max(2048)
      .refine((v) => /^https?:\/\//i.test(v), "redirectUri must be http(s)")
      .optional(),
  }).strict(),
};

const JSON_MEDIA_TYPE_RE = /^application\/json(?:;|$)/i;
const WRITE_METHODS = new Set(["POST", "PUT", "PATCH"]);

export function rejectInvalidBody(res: Response): void {
  res.status(400).json({
    error: "INVALID_REQUEST",
    message: "Invalid request body",
  });
}

export function validateAuthBody(req: Request, res: Response, next: NextFunction): void {
  const method = (req.method ?? "GET").toUpperCase();
  if (!WRITE_METHODS.has(method)) {
    next();
    return;
  }

  const contentType = String(req.headers["content-type"] ?? "");
  const hasBody =
    Number(req.headers["content-length"] ?? 0) > 0 ||
    req.headers["transfer-encoding"] !== undefined;

  if (hasBody && contentType !== "" && !JSON_MEDIA_TYPE_RE.test(contentType)) {
    rejectInvalidBody(res);
    return;
  }

  // Reject unexpected top-level null bodies on PATCH where a schema applies.
  if (method === "PATCH" && req.body === null) {
    rejectInvalidBody(res);
    return;
  }

  // Content-Type says JSON but the body did not parse (or is empty where a
  // body was expected). express.json already rejects malformed JSON with its
  // own 400 — this is a defensive backstop.
  if (hasBody && (req.body === undefined || req.body === null)) {
    rejectInvalidBody(res);
    return;
  }

  const schema = AUTH_SCHEMAS[req.path];
  if (schema) {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      rejectInvalidBody(res);
      return;
    }
  }

  next();
}
