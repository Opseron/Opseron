import jwt from "jsonwebtoken";
import { createPublicKey, type KeyObject } from "node:crypto";

/**
 * Gateway JWT verification — supports both HMAC (HS256, default) and
 * asymmetric (RS256) verification via a remote JWKS endpoint.
 *
 * RS256 mode is enabled by setting `JWT_SIGNING_METHOD=RS256` together with
 * `JWT_JWKS_URL` (e.g. https://auth.example.com/.well-known/jwks.json).
 * JWKS documents are cached in memory for 1 hour and re-fetched once when a
 * token references an unknown `kid` (key rotation support).
 */

export class GatewayJwtConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GatewayJwtConfigError";
  }
}

export class GatewayJwtUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GatewayJwtUnavailableError";
  }
}

export interface GatewayJwtPayload {
  sub: string;
  tenantId: string;
  role: string;
  email: string;
  selectedModules?: string[];
  moduleRoles?: Record<string, string>;
  [key: string]: unknown;
}

const JWKS_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

interface JwksKeyMaterial {
  kid?: string;
  kty?: string;
  n?: string;
  e?: string;
  use?: string;
}

interface JwksCacheEntry {
  keys: Map<string, KeyObject>;
  fetchedAt: number;
}

const jwksCache = new Map<string, JwksCacheEntry>();

export function isRs256Mode(): boolean {
  return (
    process.env["JWT_SIGNING_METHOD"] === "RS256" &&
    Boolean(process.env["JWT_JWKS_URL"])
  );
}

function getIssuerAudienceClockTolerance(): {
  issuer: string;
  audience: string;
  clockTolerance: number;
} {
  const issuer = process.env["JWT_ISSUER"] ?? "opseron-auth";
  const audience = process.env["JWT_AUDIENCE"] ?? "opseron-api";
  const parsed = parseInt(process.env["JWT_CLOCK_SKEW_SECONDS"] ?? "30", 10);
  const clockTolerance = Number.isFinite(parsed) && parsed >= 0 ? parsed : 30;
  return { issuer, audience, clockTolerance };
}

function getTokenHeader(token: string): { kid?: string; alg?: string } {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new GatewayJwtConfigError("Malformed JWT — expected 3 segments");
  }
  try {
    const header = JSON.parse(
      Buffer.from(parts[0]!, "base64url").toString("utf8"),
    ) as { kid?: string; alg?: string };
    return { kid: header.kid, alg: header.alg };
  } catch {
    throw new GatewayJwtConfigError("Malformed JWT — invalid header segment");
  }
}

async function fetchJwks(
  jwksUrl: string,
  opts: { force?: boolean } = {},
): Promise<JwksCacheEntry> {
  const existing = jwksCache.get(jwksUrl);
  if (
    !opts.force &&
    existing &&
    Date.now() < existing.fetchedAt + JWKS_CACHE_TTL_MS
  ) {
    return existing;
  }

  let resp: Response;
  try {
    resp = await fetch(jwksUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(5_000),
    });
  } catch (err) {
    throw new GatewayJwtUnavailableError(
      `JWKS endpoint unreachable: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (!resp.ok) {
    throw new GatewayJwtUnavailableError(
      `JWKS endpoint returned HTTP ${resp.status}`,
    );
  }

  let data: { keys?: JwksKeyMaterial[] };
  try {
    data = (await resp.json()) as { keys?: JwksKeyMaterial[] };
  } catch {
    throw new GatewayJwtUnavailableError("JWKS endpoint returned invalid JSON");
  }

  if (!Array.isArray(data.keys) || data.keys.length === 0) {
    throw new GatewayJwtUnavailableError("JWKS endpoint returned no keys");
  }

  const keys = new Map<string, KeyObject>();
  for (const jwk of data.keys) {
    if (!jwk.kid || jwk.kty !== "RSA") continue;
    try {
      keys.set(
        jwk.kid,
        createPublicKey({ key: { kty: jwk.kty, n: jwk.n, e: jwk.e }, format: "jwk" }),
      );
    } catch {
      // Skip unimportable keys — the matching kid will trigger a re-fetch.
    }
  }
  if (keys.size === 0) {
    throw new GatewayJwtUnavailableError("JWKS endpoint returned no usable RSA keys");
  }

  const entry: JwksCacheEntry = { keys, fetchedAt: Date.now() };
  jwksCache.set(jwksUrl, entry);
  return entry;
}

async function resolveSigningKey(
  jwksUrl: string,
  token: string,
): Promise<KeyObject> {
  const header = getTokenHeader(token);
  if (!header.kid) {
    throw new GatewayJwtConfigError(
      "RS256 verification requires a `kid` in the JWT header",
    );
  }
  let entry = await fetchJwks(jwksUrl);
  let key = entry.keys.get(header.kid);
  if (!key) {
    // Unknown kid — the signing key may have rotated. Re-fetch once.
    entry = await fetchJwks(jwksUrl, { force: true });
    key = entry.keys.get(header.kid);
    if (!key) {
      throw new GatewayJwtUnavailableError(
        `JWKS does not contain a key for kid "${header.kid}"`,
      );
    }
  }
  return key;
}

/**
 * Verify a gateway JWT.
 *
 * - RS256 mode: resolves the public key from JWKS (kid-based, 1h cache,
 *   re-fetch on unknown kid).
 * - Otherwise: HMAC verification against `JWT_SECRET`.
 *
 * Always enforces `iss`, `aud` and a clock tolerance (default 30s).
 *
 * @throws GatewayJwtConfigError — server misconfiguration (HMAC secret missing)
 * @throws GatewayJwtUnavailableError — JWKS unreachable / key not found
 * @throws jwt.JsonWebTokenError | jwt.TokenExpiredError | jwt.NotBeforeError — invalid token
 */
export async function verifyGatewayJwt(token: string): Promise<GatewayJwtPayload> {
  const { issuer, audience, clockTolerance } = getIssuerAudienceClockTolerance();
  const options: jwt.VerifyOptions = { issuer, audience, clockTolerance };

  if (isRs256Mode()) {
    const jwksUrl = process.env["JWT_JWKS_URL"]!;
    const key = await resolveSigningKey(jwksUrl, token);
    return jwt.verify(token, key, options) as GatewayJwtPayload;
  }

  const secret = process.env["JWT_SECRET"];
  if (!secret) {
    throw new GatewayJwtConfigError("JWT_SECRET not configured");
  }
  return jwt.verify(token, secret, options) as GatewayJwtPayload;
}

// Test helper — allows tests to reset the JWKS cache between scenarios.
export function clearJwksCache(): void {
  jwksCache.clear();
}

/**
 * Synchronous HMAC verification — used only for best-effort fallback paths
 * (e.g. SSE header injection) where an async JWKS lookup is impossible.
 * Throws GatewayJwtConfigError if RS256 mode is enabled or the secret is
 * missing; delegates to jsonwebtoken otherwise.
 */
export function verifyGatewayJwtSync(token: string): GatewayJwtPayload {
  if (isRs256Mode()) {
    throw new GatewayJwtConfigError(
      "Synchronous verification is unavailable in RS256 mode",
    );
  }
  const secret = process.env["JWT_SECRET"];
  if (!secret) {
    throw new GatewayJwtConfigError("JWT_SECRET not configured");
  }
  const { issuer, audience, clockTolerance } = getIssuerAudienceClockTolerance();
  return jwt.verify(token, secret, {
    issuer,
    audience,
    clockTolerance,
  }) as GatewayJwtPayload;
}
