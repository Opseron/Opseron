import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import rateLimit from "express-rate-limit";
import { createProxyMiddleware } from "http-proxy-middleware";
import jwt from "jsonwebtoken";
import { type Request, type Response, type NextFunction } from "express";
import { logger } from "./lib/logger.js";
import { CREATE_ACTIONS, filterNavRegistryResponse } from "@Opseron/shared/nav/registry.js";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    redact: {
      paths: ["req.headers.authorization", "req.body.password", "req.body.token", "req.body.refreshToken"],
      censor: "[REDACTED]",
    },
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

app.use(
  helmet({
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: false,
  }),
);

const allowedOrigins = process.env["ALLOWED_ORIGINS"]
  ? process.env["ALLOWED_ORIGINS"].split(",").map((o) => o.trim())
  : true;

app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

const globalRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
});

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
});

const writeRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS",
});

app.use(globalRateLimit);

app.get("/api/healthz", (_req, res) => {
  res.json({ status: "ok", service: "api-gateway", timestamp: new Date().toISOString() });
});

const PUBLIC_PATHS = [
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/tenants",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
];

function authMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (PUBLIC_PATHS.some((p) => req.path.startsWith(p.replace("/api", "")))) {
    return next();
  }

  const authHeader = req.headers["authorization"];
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : req.cookies?.["access_token"];

  if (!token) {
    res.status(401).json({ error: "Unauthorized", message: "No token provided" });
    return;
  }

  const secret = process.env["JWT_SECRET"] ?? "change-me-in-production";

  try {
    const decoded = jwt.verify(token, secret) as {
      sub: string; tenantId: string; role: string; email: string;
    };
    req.headers["x-user-id"] = decoded.sub;
    req.headers["x-tenant-id"] = decoded.tenantId;
    req.headers["x-user-role"] = decoded.role;
    req.headers["x-user-email"] = decoded.email;
    next();
  } catch {
    res.status(401).json({ error: "Unauthorized", message: "Invalid or expired token" });
  }
}

const serviceMap: Record<string, string> = {
  auth:          process.env["AUTH_SERVICE_URL"]          ?? "http://localhost:3001",
  users:         process.env["USER_SERVICE_URL"]          ?? "http://localhost:3002",
  leads:         process.env["LEAD_SERVICE_URL"]          ?? "http://localhost:3003",
  presales:      process.env["PRESALES_SERVICE_URL"]      ?? "http://localhost:3004",
  vendors:       process.env["VENDOR_SERVICE_URL"]        ?? "http://localhost:3005",
  quotations:    process.env["QUOTATION_SERVICE_URL"]     ?? "http://localhost:3006",
  projects:      process.env["PROJECT_SERVICE_URL"]       ?? "http://localhost:3007",
  tickets:       process.env["TICKET_SERVICE_URL"]        ?? "http://localhost:3008",
  knowledge:     process.env["KNOWLEDGE_SERVICE_URL"]     ?? "http://localhost:3009",
  collaboration: process.env["COLLAB_SERVICE_URL"]        ?? "http://localhost:3010",
  notifications: process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3011",
  workflows:     process.env["WORKFLOW_SERVICE_URL"]      ?? "http://localhost:3012",
  files:         process.env["FILE_SERVICE_URL"]          ?? "http://localhost:3013",
  reports:       process.env["REPORTS_SERVICE_URL"]       ?? "http://localhost:3014",
  finance:       process.env["FINANCE_SERVICE_URL"]       ?? "http://localhost:3015",
  hr:            process.env["HR_SERVICE_URL"]            ?? "http://localhost:3016",
  procurement:   process.env["PROCUREMENT_SERVICE_URL"]   ?? "http://localhost:3017",
  mrp:           process.env["MRP_SERVICE_URL"]           ?? "http://localhost:3018",
  crm:           process.env["CRM_SERVICE_URL"]           ?? "http://localhost:3019",
  marketing:     process.env["MARKETING_SERVICE_URL"]     ?? "http://localhost:3020",
  commerce:      process.env["COMMERCE_SERVICE_URL"]      ?? "http://localhost:3021",
  catalog:       process.env["CATALOG_SERVICE_URL"]       ?? "http://localhost:3022",
  developer:     process.env["DEVELOPER_SERVICE_URL"]     ?? "http://localhost:3023",
  integration:   process.env["INTEGRATION_SERVICE_URL"]   ?? "http://localhost:3024",
  compliance:    process.env["COMPLIANCE_SERVICE_URL"]    ?? "http://localhost:3025",
  config:        process.env["CONFIG_SERVICE_URL"]        ?? "http://localhost:3026",
  service:       process.env["SERVICE_SERVICE_URL"]       ?? "http://localhost:3028",
};

function makeProxy(target: string) {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    pathRewrite: (path) => path.replace(/^\/api\/[^/]+/, ""),
    on: {
      error: (_err, _req, res) => {
        (res as Response).status(502).json({ error: "Bad Gateway", message: "Microservice unavailable" });
      },
    },
  });
}

async function fetchServiceSearch(
  serviceUrl: string,
  path: string,
  q: string,
  headers: Record<string, string>,
): Promise<{ results: unknown[]; error?: string }> {
  try {
    const url = `${serviceUrl}${path}?q=${encodeURIComponent(q)}&limit=5`;
    const resp = await fetch(url, { headers, signal: AbortSignal.timeout(3000) });
    if (!resp.ok) return { results: [] };
    const data = await resp.json() as { results?: unknown[]; items?: unknown[] } | unknown[];
    if (Array.isArray(data)) return { results: data.slice(0, 5) };
    if (Array.isArray((data as { results?: unknown[] }).results)) return { results: ((data as { results: unknown[] }).results).slice(0, 5) };
    return { results: [] };
  } catch {
    return { results: [] };
  }
}

app.get("/api/search", authMiddleware, async (req: Request, res: Response) => {
  const q = String(req.query["q"] ?? "").trim();
  if (!q || q.length < 2) {
    res.status(400).json({ error: "Query must be at least 2 characters" });
    return;
  }

  const fwdHeaders: Record<string, string> = {
    "x-user-id":    req.headers["x-user-id"] as string,
    "x-tenant-id":  req.headers["x-tenant-id"] as string,
    "x-user-role":  req.headers["x-user-role"] as string,
    "x-user-email": req.headers["x-user-email"] as string,
  };

  const [
    leads, vendors, quotations, tickets, knowledge, projects,
    users, crm, finance, hr, procurement, catalog, marketing, commerce, mrp,
  ] = await Promise.all([
    fetchServiceSearch(serviceMap["leads"]!,       "/search", q, fwdHeaders),
    fetchServiceSearch(serviceMap["vendors"]!,     "/search", q, fwdHeaders),
    fetchServiceSearch(serviceMap["quotations"]!,  "/search", q, fwdHeaders),
    fetchServiceSearch(serviceMap["tickets"]!,     "/search", q, fwdHeaders),
    fetchServiceSearch(serviceMap["knowledge"]!,   "/search", q, fwdHeaders),
    fetchServiceSearch(serviceMap["projects"]!,    "/search", q, fwdHeaders),
    fetchServiceSearch(serviceMap["users"]!,       "/search", q, fwdHeaders),
    fetchServiceSearch(serviceMap["crm"]!,         "/search", q, fwdHeaders),
    fetchServiceSearch(serviceMap["finance"]!,     "/search", q, fwdHeaders),
    fetchServiceSearch(serviceMap["hr"]!,          "/search", q, fwdHeaders),
    fetchServiceSearch(serviceMap["procurement"]!, "/search", q, fwdHeaders),
    fetchServiceSearch(serviceMap["catalog"]!,     "/search", q, fwdHeaders),
    fetchServiceSearch(serviceMap["marketing"]!,   "/search", q, fwdHeaders),
    fetchServiceSearch(serviceMap["commerce"]!,    "/search", q, fwdHeaders),
    fetchServiceSearch(serviceMap["mrp"]!,         "/search", q, fwdHeaders),
  ]);

  const allResults = {
    leads:       leads.results,
    vendors:     vendors.results,
    quotations:  quotations.results,
    tickets:     tickets.results,
    knowledge:   knowledge.results,
    projects:    projects.results,
    users:       users.results,
    crm:         crm.results,
    finance:     finance.results,
    hr:          hr.results,
    procurement: procurement.results,
    catalog:     catalog.results,
    marketing:   marketing.results,
    commerce:    commerce.results,
    mrp:         mrp.results,
  };

  res.json({
    query: q,
    results: allResults,
    total: Object.values(allResults).reduce((sum, arr) => sum + arr.length, 0),
  });
});

// ── /api/nav/* — shell navigation registry (@Opseron/shared/nav/registry.js) ──

// In-memory favorites store (keyed by userId)
const favoritesStore = new Map<string, string[]>();

app.get("/api/nav/registry", authMiddleware, (req: Request, res: Response) => {
  const subdomain = String(req.headers["x-subdomain"] ?? "app");
  res.json(filterNavRegistryResponse(subdomain, null));
});

app.get("/api/nav/create-actions", authMiddleware, (_req: Request, res: Response) => {
  res.json({ actions: CREATE_ACTIONS });
});

app.get("/api/nav/favorites", authMiddleware, (req: Request, res: Response) => {
  const userId = req.headers["x-user-id"] as string;
  res.json(favoritesStore.get(userId) ?? []);
});

app.post("/api/nav/favorites", authMiddleware, (req: Request, res: Response) => {
  const userId = req.headers["x-user-id"] as string;
  const { itemId } = req.body as { itemId?: string };
  if (!itemId) { res.status(400).json({ error: "itemId required" }); return; }
  const current = favoritesStore.get(userId) ?? [];
  if (!current.includes(itemId)) favoritesStore.set(userId, [...current, itemId]);
  res.json({ ok: true });
});

app.delete("/api/nav/favorites/:itemId", authMiddleware, (req: Request, res: Response) => {
  const userId = req.headers["x-user-id"] as string;
  const { itemId } = req.params;
  const current = favoritesStore.get(userId) ?? [];
  favoritesStore.set(userId, current.filter(id => id !== itemId));
  res.json({ ok: true });
});

// ── Core service proxies ──────────────────────────────────────────────────────
app.use("/api/auth", authRateLimit, makeProxy(serviceMap["auth"]!));
app.use("/api/users", authMiddleware, writeRateLimit, makeProxy(serviceMap["users"]!));
app.use("/api/leads", authMiddleware, writeRateLimit, makeProxy(serviceMap["leads"]!));
app.use("/api/presales", authMiddleware, writeRateLimit, makeProxy(serviceMap["presales"]!));
app.use("/api/vendors", authMiddleware, writeRateLimit, makeProxy(serviceMap["vendors"]!));
app.use("/api/quotations", authMiddleware, writeRateLimit, makeProxy(serviceMap["quotations"]!));
app.use("/api/projects", authMiddleware, writeRateLimit, makeProxy(serviceMap["projects"]!));
app.use("/api/tickets", authMiddleware, writeRateLimit, makeProxy(serviceMap["tickets"]!));
app.use("/api/knowledge", authMiddleware, writeRateLimit, makeProxy(serviceMap["knowledge"]!));
app.use("/api/collaboration", authMiddleware, writeRateLimit, makeProxy(serviceMap["collaboration"]!));
app.use("/api/notifications", authMiddleware, makeProxy(serviceMap["notifications"]!));
app.use("/api/workflows", authMiddleware, writeRateLimit, makeProxy(serviceMap["workflows"]!));
app.use("/api/files", authMiddleware, writeRateLimit, makeProxy(serviceMap["files"]!));
app.use("/api/reports", authMiddleware, makeProxy(serviceMap["reports"]!));

// ── Enterprise module proxies ─────────────────────────────────────────────────
app.use("/api/finance", authMiddleware, writeRateLimit, makeProxy(serviceMap["finance"]!));
app.use("/api/hr", authMiddleware, writeRateLimit, makeProxy(serviceMap["hr"]!));
app.use("/api/procurement", authMiddleware, writeRateLimit, makeProxy(serviceMap["procurement"]!));
app.use("/api/mrp", authMiddleware, writeRateLimit, makeProxy(serviceMap["mrp"]!));
app.use("/api/crm", authMiddleware, writeRateLimit, makeProxy(serviceMap["crm"]!));
app.use("/api/marketing", authMiddleware, writeRateLimit, makeProxy(serviceMap["marketing"]!));
app.use("/api/commerce", authMiddleware, writeRateLimit, makeProxy(serviceMap["commerce"]!));
app.use("/api/catalog", authMiddleware, writeRateLimit, makeProxy(serviceMap["catalog"]!));
app.use("/api/developer", authMiddleware, writeRateLimit, makeProxy(serviceMap["developer"]!));
app.use("/api/integration", authMiddleware, writeRateLimit, makeProxy(serviceMap["integration"]!));
app.use("/api/compliance", authMiddleware, writeRateLimit, makeProxy(serviceMap["compliance"]!));
app.use("/api/config", authMiddleware, writeRateLimit, makeProxy(serviceMap["config"]!));
app.use("/api/service", authMiddleware, writeRateLimit, makeProxy(serviceMap["service"]!));

// In development, proxy non-API requests to the Vite dev server (frontend shell)
if (process.env["NODE_ENV"] !== "production") {
  const viteProxy = createProxyMiddleware({
    target: "http://localhost:5173",
    changeOrigin: true,
    ws: true,
  });
  app.use("/_vite", viteProxy);
  app.use(viteProxy);
} else {
  app.use((_req, res) => {
    res.status(404).json({ error: "Not Found", message: "Route not found" });
  });
}

export default app;
