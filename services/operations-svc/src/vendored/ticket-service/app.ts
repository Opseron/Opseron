import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import pino from "pino";
import { createObservabilityRouter, requestMetricsMiddleware } from "@Opseron/shared/observability.js";
import { requirePermission } from "@Opseron/shared/middleware/requirePermission.js";
import apiRouter from "./routes/api.js";
import ticketsRouter from "./routes/tickets.js";
import emailThreadsRouter from "./routes/emailThreads.js";
import slaPoliciesRouter from "./routes/slaPolicies.js";
import internalRouter from "./routes/internal.js";

const logger = pino({
  level: process.env["LOG_LEVEL"] ?? "info",
  transport: process.env["NODE_ENV"] !== "production"
    ? { target: "pino-pretty", options: { colorize: true } }
    : undefined,
  base: { service: "ticket-service" },
});

const app = express();

app.use(pinoHttp({ logger }));
app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(createObservabilityRouter("ticket-service"));
app.use(requestMetricsMiddleware("ticket-service"));

/* ── RBAC Guard ────────────────────────────────────────────────────────────── */
app.use((req, res, next) => {
  if (req.path.startsWith("/internal")) return next();
  if (req.path.startsWith("/portal/")) return next();
  if (req.path.startsWith("/api/tickets/portal/")) return next();
  if (req.method === "OPTIONS" || req.method === "GET" || req.method === "HEAD") return next();
  if (req.method === "POST" || req.method === "PATCH" || req.method === "PUT") {
    return requirePermission("tickets", "write")(req, res, next);
  }
  if (req.method === "DELETE") {
    return requirePermission("tickets", "delete")(req, res, next);
  }
  next();
});

/* ── Internal routes (service-to-service, no RBAC) ─────────────────────────── */
app.use("/internal", internalRouter);

/* ── SLA Policies router (mounted at root for backward compat with search) ── */
app.use("/sla-policies", slaPoliciesRouter);

/* ── Main API router — ALL public routes under /api/tickets ────────────────── */
app.use("/api/tickets", apiRouter);
app.use("/api/tickets", emailThreadsRouter);  // /:ticketId/email-threads
app.use("/api/tickets", ticketsRouter);       // CRUD + sub-resources

/* ── Error handler ─────────────────────────────────────────────────────────── */
const isDev = process.env["NODE_ENV"] !== "production";
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const msg = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;
  logger.error({ err }, `[ticket-service] Unhandled error: ${msg}`);
  if (isDev) console.error("[ticket-service] ERROR:", stack ?? msg);
  res.status(500).json({ error: "Internal server error", ...(isDev && { detail: msg, stack }) });
});

export default app;
