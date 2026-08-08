import express, { type Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import pino from "pino";
import { randomUUID } from "node:crypto";
import { KafkaProducer } from "@Opseron/kafka-client";
import { AUDIT_INGEST_PATH } from "./src/audit/constants.js";
import { autoAuditMiddleware } from "./src/middleware/requireAudit.js";
import { fieldSecurityMiddleware } from "./src/middleware/fieldSecurity.js";
import { requireInternalToken, internalAuthHeaders } from "./src/middleware/requireInternalToken.js";
export type { ApiErrorResponse, ValidationDetail } from "./src/errors/AppError.js";
export { AppError, ErrorCategory, Errors } from "./src/errors/index.js";
export { globalErrorHandler } from "./src/middleware/errorHandler.js";

/**
 * Standard platform event envelope used by all Kafka producers.
 * R30 — Cross-Service Event Integrity
 */
export interface PlatformEvent {
  /** UUID — used for idempotency checks in consumers */
  eventId: string;
  tenantId: string;
  eventType: string;
  entityType: string;
  entityId: string;
  payload: Record<string, unknown>;
  /** ISO 8601 timestamp */
  publishedAt: string;
  /** Originating service name, e.g. "commerce-service" */
  publishedBy: string;
  /** Envelope schema version (ADR-003 versioned schemas) — "1.0" unless bumped */
  eventVersion: string;
  /**
   * Correlation id for tracing across produce/consume hops (P3.6.7 gap 5).
   * Every `publishPlatformEvent` envelope carries one — generated via
   * `crypto.randomUUID()` when the caller does not supply it — and consumers
   * forward it onto their downstream emits.
   */
  correlationId?: string;
}

export function createServiceLogger(serviceName: string) {
  return pino({
    level: process.env["LOG_LEVEL"] ?? "info",
    transport:
      process.env["NODE_ENV"] !== "production"
        ? { target: "pino-pretty", options: { colorize: true } }
        : undefined,
    base: { service: serviceName },
  });
}

export function createServiceApp(serviceName: string): Express {
  const logger = createServiceLogger(serviceName);
  const app: Express = express();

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

  app.use(cors({ origin: true, credentials: true }));
  app.use(cookieParser());
  app.use(express.json({ limit: "15mb" }));
  app.use(express.urlencoded({ extended: true, limit: "15mb" }));

  // P1 security layer — mounted after body parsers (field security needs
  // req.body) and BEFORE service routes. Order matters: autoAudit first so its
  // json-wrapper sits innermost and records the field-security-FILTERED body.
  app.use(autoAuditMiddleware());
  app.use(fieldSecurityMiddleware());

  // P3.6.8 — guard every /internal/* route with the shared internal token.
  // Path-scoped middleware: public routes pass through untouched.
  app.use(requireInternalToken);

  app.get("/healthz", (_req, res) => {
    res.json({ status: "ok", service: serviceName, timestamp: new Date().toISOString() });
  });

  return app;
}

export function startService(app: Express, serviceName: string, defaultPort: number) {
  const logger = createServiceLogger(serviceName);
  const rawPort = process.env["PORT"] ?? String(defaultPort);
  const port = Number(rawPort);

  if (Number.isNaN(port) || port <= 0) {
    throw new Error(`Invalid PORT value: "${rawPort}"`);
  }

  app.listen(port, (err?: Error) => {
    if (err) {
      logger.error({ err }, `Error starting ${serviceName}`);
      process.exit(1);
    }
    logger.info({ port, service: serviceName }, `${serviceName} listening`);
  });
}

export async function emitWorkflowEvent(
  tenantId: string,
  eventType: string,
  payload: Record<string, unknown>
): Promise<void> {
  const url = process.env.WORKFLOW_SERVICE_URL ?? "http://localhost:3007";
  await fetch(`${url}/internal/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...internalAuthHeaders() },
    body: JSON.stringify({ eventType, tenantId, payload }),
  }).catch(err => console.warn(`[workflow-event] Failed to emit ${eventType}:`, err));
}

const PLATFORM_EVENT_TOPIC = "platform.event";

let platformEventProducer: KafkaProducer | null = null;

function getPlatformEventProducer(): KafkaProducer | null {
  const brokers = process.env["KAFKA_BROKERS"];
  if (!brokers) return null;
  if (!platformEventProducer) {
    platformEventProducer = new KafkaProducer({
      clientId: process.env["KAFKA_CLIENT_ID"] ?? "platform-event-producer",
      brokers: brokers.split(","),
    });
  }
  return platformEventProducer;
}

export async function publishPlatformEvent(
  tenantId: string,
  eventType: string,
  aggregateType: string,
  aggregateId: string,
  payload: Record<string, unknown>,
  publishedBy: string,
  correlationId?: string
): Promise<void> {
  const traceId = correlationId ?? randomUUID();
  // 1. HTTP path (auth-service /internal/events/publish → platform_events table) —
  //    kept as the durable fallback; completes even when Kafka is unavailable.
  const url = process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";
  await fetch(`${url}/internal/events/publish`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...internalAuthHeaders() },
    body: JSON.stringify({ tenantId, eventType, aggregateType, aggregateId, payload, publishedBy, correlationId: traceId }),
  }).catch(err => console.warn(`[platform-event] Failed to publish ${eventType}:`, err));

  // 2. Kafka path — fire-and-forget produce to `platform.event` so the 4
  //    platform-event consumers (people-svc, platform-svc field-update) receive
  //    the event. Errors are logged, never thrown — the HTTP path already ran.
  const producer = getPlatformEventProducer();
  if (!producer) return;

  const envelope: PlatformEvent = {
    eventId: randomUUID(),
    tenantId,
    eventType,
    entityType: aggregateType,
    entityId: aggregateId,
    payload,
    publishedAt: new Date().toISOString(),
    publishedBy,
    eventVersion: "1.0",
    correlationId: traceId,
  };

  producer
    .connect()
    .then(() =>
      producer.publish({
        topic: PLATFORM_EVENT_TOPIC,
        key: `${aggregateType}:${aggregateId}`,
        eventId: envelope.eventId,
        tenantId,
        schemaVersion: envelope.eventVersion,
        correlationId: traceId,
        payload: envelope,
      })
    )
    .catch(err => console.warn(`[platform-event] Kafka publish failed for ${eventType}:`, err));
}

/**
 * computeAuditChanges — diffs two records and returns only changed keys.
 *
 * Keys present in `before` but absent from `after` are marked with null.
 * Nested objects are compared by shallow equality of their JSON
 * representation; keys where `before[key] === after[key]` are ignored.
 *
 * @param before - previous state (null/undefined → every key of `after` is a change)
 * @param after  - current state
 */
export function computeAuditChanges(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown>
): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  if (!before) {
    for (const key of Object.keys(after)) changes[key] = after[key];
    return changes;
  }
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of keys) {
    const prev = before[key];
    const next = after[key];
    if (prev === next) continue;
    if (
      typeof prev === "object" && prev !== null &&
      typeof next === "object" && next !== null &&
      JSON.stringify(prev) === JSON.stringify(next)
    ) {
      continue;
    }
    changes[key] = key in after ? next : null;
  }
  return changes;
}

/**
 * emitAuditEvent — fire-and-forget cross-service audit write.
 *
 * Calls POST /internal/audit on the Auth_Service to record a tamper-evident
 * audit entry for CREATE, UPDATE, or DELETE operations in any service.
 *
 * @param tenantId   - tenant UUID
 * @param userId     - acting user UUID (null for system/job actions)
 * @param action     - e.g. "CREATE", "UPDATE", "DELETE"
 * @param resource   - resource type, e.g. "invoice", "employee"
 * @param resourceId - resource UUID
 * @param serviceName - originating service name, e.g. "finance-service"
 * @param outcome    - "success" | "failure"
 * @param metadata   - optional extra context
 * @param changes    - optional diff of changed fields (see computeAuditChanges)
 */
export async function emitAuditEvent(
  tenantId: string,
  userId: string | null,
  action: string,
  resource: string,
  resourceId: string | null,
  serviceName: string,
  outcome: "success" | "failure" = "success",
  metadata?: Record<string, unknown>,
  changes?: Record<string, unknown> | null
): Promise<void> {
  const url = process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";
  await fetch(`${url}${AUDIT_INGEST_PATH}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...internalAuthHeaders() },
    body: JSON.stringify({
      tenantId,
      userId,
      action,
      resource,
      resourceId,
      serviceName,
      outcome,
      ipAddress: "internal",
      metadata: metadata ?? null,
      changes: changes ?? null,
    }),
  }).catch(err => console.warn(`[audit] Failed to emit audit event ${action} ${resource}:`, err));
}
