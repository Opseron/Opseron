import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import swaggerUi from "swagger-ui-express";
import YAML from "yamljs";
import { logger } from "./logger.js";
import { authMiddleware } from "./middleware/auth.js";
import { globalRateLimit, getTrustProxySetting } from "./middleware/rateLimit.js";
import { cacheInvalidationMiddleware } from "./middleware/cacheInvalidation.js";
import { sandboxIsolationMiddleware } from "./middleware/sandboxIsolation.js";
import { tenantMiddleware } from "./middleware/tenant.js";
import { branchAccessMiddleware } from "./middleware/branchAccess.js";
import { csrfMiddleware, generateCsrfToken } from "./middleware/csrf.js";
import { validateAuthBody } from "./middleware/validate.js";
import proxyRouter from "./routes/proxy.js";
import bffRouter from "./routes/bff.js";
import { createObservabilityRouter, requestMetricsMiddleware } from "@Opseron/shared/observability.js";
import { internalAuthHeaders } from "@Opseron/shared/middleware/requireInternalToken.js";

const app: Express = express();
app.setMaxListeners(50); // Prevent MaxListenersExceededWarning with many proxy routes

const isProduction = process.env["NODE_ENV"] === "production";

// ── Trust proxy (client-IP keying behind nginx) ─────────────────────────────
// TRUST_PROXY = number of trusted hops (e.g. "1") or "true". When enabled the
// gateway keys rate limits on the real client IP from X-Forwarded-For.
const trustProxySetting = getTrustProxySetting();
if (trustProxySetting !== 0) {
  app.set("trust proxy", trustProxySetting);
}

// ── CORS ────────────────────────────────────────────────────────────────────
// FAIL-CLOSED: in production ALLOWED_ORIGINS is mandatory — the gateway
// refuses to start with a permissive CORS policy. In dev it defaults to the
// standard local dev origins.
const allowedOrigins = (process.env["ALLOWED_ORIGINS"] ??
  (isProduction ? "" : "http://localhost:5173,http://localhost:8080"))
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

if (isProduction && allowedOrigins.length === 0) {
  throw new Error(
    "ALLOWED_ORIGINS must be set when NODE_ENV=production — refusing to start with CORS allowing all origins",
  );
}

const corsOrigin: cors.CorsOptions["origin"] = (origin, callback) => {
  // Non-browser requests (curl, nginx internal calls) carry no Origin header.
  if (!origin) return callback(null, true);
  if (allowedOrigins.includes(origin)) return callback(null, true);
  return callback(new Error("CORS: origin not allowed"));
};

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return { id: req.id, method: req.method, url: req.url?.split("?")[0] };
      },
      res(res) {
        return { statusCode: res.statusCode };
      },
    },
  }),
);

app.use(helmet());
// Permissions-Policy — deny camera/microphone/geolocation access.
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});
app.use(cors({ origin: corsOrigin, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true, limit: "15mb" }));
app.use(globalRateLimit);

app.use(csrfMiddleware);

app.use(createObservabilityRouter('api-gateway'));
app.use(requestMetricsMiddleware('api-gateway'));

app.get("/api/healthz", (_req, res) => {
  res.json({ status: "ok", service: "api-gateway", timestamp: new Date().toISOString() });
});

// ── Server-side token validation for nginx auth_request ──────────────────────
// nginx calls this on every request. We read the rc_rt cookie directly
// (server-side — no browser SameSite rules apply).
//
// Race condition fix: cache the access token in memory keyed by the first 16
// chars of the refresh token. When 20 parallel requests arrive simultaneously,
// only the first one calls /refresh. The rest get the cached token instantly.
// Cache TTL = token expiry - 30s buffer.

interface TokenCacheEntry {
  accessToken: string;
  expiresAt: number; // ms timestamp
  setCookie: string | null;
  tenantId: string | null;
}
const tokenCache = new Map<string, TokenCacheEntry>();
const hostTenantCache = new Map<string, { tenantId: string; expiresAt: number }>();
const HOST_TTL_MS = 60_000;

function getCachedToken(rtPrefix: string): TokenCacheEntry | null {
  const entry = tokenCache.get(rtPrefix);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) { tokenCache.delete(rtPrefix); return null; }
  return entry;
}

function parseJwtExp(token: string): number {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString());
    return (payload.exp ?? 0) * 1000;
  } catch { return 0; }
}

function parseJwtTenantId(token: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString());
    return typeof payload.tenantId === "string" ? payload.tenantId : null;
  } catch { return null; }
}

/**
 * Platform-owned product subdomains (`app`, `auth`, `onboarding`, module
 * shells, …). These are multi-tenant hosts shared by every organization, so
 * they must never be bound to a single tenant via host resolution. The tenant
 * for requests on these hosts always comes from the session JWT.
 */
const PRODUCT_SUBDOMAINS = new Set([
  "app", "auth", "onboarding", "shell", "www", "api",
  "leads", "crm", "marketing", "vendors", "projects", "tickets",
  "service", "finance", "hr", "reports", "config",
]);

function isProductSubdomainHost(host: string): boolean {
  const h = host.toLowerCase().replace(/:\d+$/, "");
  const parts = h.split(".").filter(Boolean);
  if (parts.length !== 3) return false;
  const [, base, tld] = parts;
  if (base !== "opseron" || !["com", "local", "test"].includes(tld)) return false;
  return PRODUCT_SUBDOMAINS.has(parts[0]);
}

// In-flight deduplication: if a refresh is already in progress for this prefix,
// wait for it instead of firing another one.
const inFlight = new Map<string, Promise<TokenCacheEntry | null>>();

async function resolveTenantIdByHost(authServiceUrl: string, host: string): Promise<string | null> {
  if (!host) return null;
  const cached = hostTenantCache.get(host);
  if (cached && Date.now() < cached.expiresAt) return cached.tenantId;
  try {
    const res = await fetch(`${authServiceUrl}/tenants/resolve-by-host?host=${encodeURIComponent(host)}`, {
      method: "GET",
      headers: { Host: host },
    });
    if (!res.ok) return null;
    const data = await res.json() as { tenantId?: string };
    if (!data.tenantId) return null;
    hostTenantCache.set(host, { tenantId: data.tenantId, expiresAt: Date.now() + HOST_TTL_MS });
    return data.tenantId;
  } catch {
    return null;
  }
}

async function writeInsecureDomainAudit(authServiceUrl: string, tenantId: string, host: string, ipAddress: string, userAgent: string): Promise<void> {
  await fetch(`${authServiceUrl}/internal/audit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...internalAuthHeaders() },
    body: JSON.stringify({
      tenantId,
      action: "insecure_domain_access_attempt",
      resource: "domain",
      resourceId: host,
      outcome: "success",
      serviceName: "api-gateway",
      ipAddress: ipAddress || "internal",
      userAgent: userAgent || null,
      metadata: { host, protocol: "http" },
    }),
  }).catch(() => undefined);
}

app.get("/api/auth/resolve-host", async (req, res) => {
  const authServiceUrl = process.env["AUTH_SERVICE_URL"] ?? "http://auth-service:3001";
  const host = String(req.headers.host ?? req.query.host ?? "");
  // Product subdomains (app/module shells, auth, onboarding, …) are shared
  // multi-tenant hosts — no single tenant owns them. Respond 204 without a
  // tenant so nginx forwards no x-tenant-id and the tenant is derived from the
  // session JWT. Host resolution stays authoritative for custom domains and
  // tenant slug subdomains.
  if (isProductSubdomainHost(host)) {
    res.status(204).send();
    return;
  }
  const tenantId = await resolveTenantIdByHost(authServiceUrl, host);
  if (!tenantId) {
    res.status(401).json({ error: "domain.error_domain_not_found" });
    return;
  }
  res.setHeader("X-Tenant-Id", tenantId);
  res.status(204).send();
});

app.use("/api/auth", async (req, res, next) => {
  const authServiceUrl = process.env["AUTH_SERVICE_URL"] ?? "http://auth-service:3001";
  const forwardedProto = String(req.headers["x-forwarded-proto"] ?? "").toLowerCase();
  const host = String(req.headers.host ?? "").toLowerCase();
  if (forwardedProto !== "http" || !host || host.endsWith(".opseron.com") || host.endsWith(".opseron.local") || host.endsWith(".opseron.test")) {
    next();
    return;
  }
  const tenantId = await resolveTenantIdByHost(authServiceUrl, host);
  if (!tenantId) {
    next();
    return;
  }
  void writeInsecureDomainAudit(
    authServiceUrl,
    tenantId,
    host,
    String(req.ip ?? ""),
    String(req.headers["user-agent"] ?? ""),
  );
  res.redirect(301, `https://${host}${req.originalUrl}`);
});

app.get("/api/auth/validate", async (req, res) => {
  const authServiceUrl = process.env["AUTH_SERVICE_URL"] ?? "http://auth-service:3001";
  const rcrt = req.cookies?.["rc_rt"] as string | undefined;
  const host = String(req.headers.host ?? "");

  if (!rcrt) {
    res.status(401).json({ error: "No session" });
    return;
  }

  // Use first 16 chars as cache key (same as the token_prefix in the DB)
  const rtPrefix = rcrt.slice(0, 16);

  // 1. Cache hit — return immediately, no refresh needed
  const cached = getCachedToken(rtPrefix);
  if (cached) {
    if (cached.setCookie) res.setHeader("Set-Cookie", cached.setCookie);
    res.setHeader("X-Access-Token", cached.accessToken);
    if (cached.tenantId) res.setHeader("X-Tenant-Id", cached.tenantId);
    res.status(200).json({ ok: true, accessToken: cached.accessToken });
    return;
  }

  // 2. In-flight deduplication — if another request is already refreshing, wait for it
  const existing = inFlight.get(rtPrefix);
  if (existing) {
    const result = await existing;
    if (!result) { res.status(401).json({ error: "Session expired" }); return; }
    if (result.setCookie) res.setHeader("Set-Cookie", result.setCookie);
    res.setHeader("X-Access-Token", result.accessToken);
    if (result.tenantId) res.setHeader("X-Tenant-Id", result.tenantId);
    res.status(200).json({ ok: true, accessToken: result.accessToken });
    return;
  }

  // 3. First request — do the actual verify (no token rotation) and cache the result
  const refreshPromise = (async (): Promise<TokenCacheEntry | null> => {
    try {
      // Use /verify (no rotation) for auth_request — safe to call in parallel.
      // /refresh (with rotation) is only called by the browser when the access token expires.
      const verifyRes = await fetch(`${authServiceUrl}/verify`, {
        method: "GET",
        headers: { "Cookie": `rc_rt=${rcrt}` },
      });

      if (!verifyRes.ok) return null;

      const data = await verifyRes.json() as { accessToken: string };
      const setCookie = verifyRes.headers.get("set-cookie");
      // Product subdomains are multi-tenant hosts — the tenant must come from
      // the session JWT, never from host resolution (the demo tenant claims all
      // product subdomains as its own domains, which breaks every other org).
      const jwtTenantId = parseJwtTenantId(data.accessToken);
      const tenantId = jwtTenantId && isProductSubdomainHost(host)
        ? jwtTenantId
        : await resolveTenantIdByHost(authServiceUrl, host);

      // Cache until 30s before the JWT expires
      const exp = parseJwtExp(data.accessToken);
      const ttl = exp > 0 ? exp - Date.now() - 30_000 : 60_000;

      const entry: TokenCacheEntry = { accessToken: data.accessToken, expiresAt: Date.now() + Math.max(ttl, 0), setCookie, tenantId };
      if (ttl > 0) tokenCache.set(rtPrefix, entry);
      return entry;
    } catch { return null; }
  })();

  inFlight.set(rtPrefix, refreshPromise);
  const result = await refreshPromise;
  inFlight.delete(rtPrefix);

  if (!result) { res.status(401).json({ error: "Session expired" }); return; }
  // /verify doesn't rotate the cookie, so no Set-Cookie to forward
  res.setHeader("X-Access-Token", result.accessToken);
  if (result.tenantId) res.setHeader("X-Tenant-Id", result.tenantId);
  res.status(200).json({ ok: true, accessToken: result.accessToken });
});

// ── CSRF Token Endpoint ─────────────────────────────────────────────────────
// Public endpoint that returns a fresh CSRF token. The token is also set as an
// HttpOnly cookie (__Host-csrf in production) which the server uses to verify
// subsequent state-changing requests via the double-submit cookie pattern.
// The client must send this token in the X-CSRF-Token header on POST/PUT/PATCH/DELETE.
app.get("/api/auth/csrf-token", (req, res) => {
  const token = generateCsrfToken(req, res);
  res.json({ token });
});

// ── Swagger UI ──────────────────────────────────────────────────────────────
// Production: /docs is not served at all (404) — API specs stay internal.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiSpecPath = path.resolve(__dirname, "../../../lib/api-spec/openapi.yaml");

if (isProduction) {
  app.use("/docs", (_req, res) => {
    res.status(404).json({ error: "Not Found" });
  });
} else {
  const swaggerDocument = YAML.load(apiSpecPath);
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerDocument));
}

app.use("/api/bff", authMiddleware, branchAccessMiddleware, validateAuthBody, bffRouter);
app.use("/api", authMiddleware, sandboxIsolationMiddleware, tenantMiddleware, branchAccessMiddleware, cacheInvalidationMiddleware, proxyRouter);

app.use((_req, res) => {
  res.status(404).json({ error: "Not Found", message: "Route not found" });
});

// ── Global error handler ────────────────────────────────────────────────────
// Never leak stack traces / internal detail to clients — full detail is
// logged server-side via pino. Known error classes (CSRF rejection, body
// parser failures) keep their status but always carry generic bodies.
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  const errObj = err as { status?: unknown; statusCode?: unknown; type?: unknown; code?: unknown; message?: unknown };
  const rawStatus = errObj.status ?? errObj.statusCode;
  const status = typeof rawStatus === "number" && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
  const message = err instanceof Error ? err.message : String(err);
  logger.error({ err, path: req.path, method: req.method }, `Unhandled error: ${message}`);

  if (status === 403 && errObj.code === "EBADCSRFTOKEN") {
    res.status(403).json({ error: "Invalid CSRF token" });
    return;
  }
  if (status === 413) {
    res.status(413).json({ error: "Payload Too Large", message: "Request body exceeds the size limit" });
    return;
  }
  if (status === 400 && errObj.type === "entity.parse.failed") {
    res.status(400).json({ error: "INVALID_REQUEST", message: "Invalid request body" });
    return;
  }
  res.status(status).json({ error: "Internal Server Error", message: "An unexpected error occurred" });
});

export default app;
