/**
 * GET /reports/kpi-stream — Server-Sent Events endpoint for real-time KPI streaming
 *
 * Validates: Requirement 6.1–6.8
 *
 * Sub-tasks implemented:
 *   6.2.1 Parse and validate `metrics` query parameter
 *   6.2.2 Filter metrics by role-based visibility rules
 *   6.2.3 Send initial KPI values within 2 seconds of connection
 *   6.2.4 Subscribe to Kafka domain events and push updates within 5 seconds
 *   6.2.5 Send heartbeat every 30 seconds
 *   6.2.6 Clean up subscriptions and intervals on client disconnect
 *   6.4   Staleness indicator when Kafka is unavailable
 */

import { Router, Request, Response } from "express";
import { KafkaConsumer } from "@Opseron/kafka-client";
import {
  computeKpiValue,
  getCachedKpiValues,
  upsertKpiCache,
  getAffectedMetrics,
  type KpiValue,
} from "../../kpi/kpiComputation.js";
import { getVisibleMetrics, ALL_KPI_METRICS } from "../../kpi/kpiVisibility.js";

const router = Router();

// ── SSE helper ────────────────────────────────────────────────────────────

function sendEvent(res: Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// ── Kafka consumer (shared across connections) ────────────────────────────

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");
const KAFKA_CLIENT_ID = "reports-service-kpi-stream";

// Track active SSE connections per tenant
// Map<tenantId, Set<(kpi: KpiValue) => void>>
const activeConnections = new Map<string, Set<(kpi: KpiValue) => void>>();

let kafkaAvailable = true;
let kafkaConsumerStarted = false;

function notifyConnections(tenantId: string, kpi: KpiValue): void {
  const handlers = activeConnections.get(tenantId);
  if (handlers) {
    for (const handler of handlers) {
      handler(kpi);
    }
  }
}

async function startKafkaConsumer(): Promise<void> {
  if (kafkaConsumerStarted) return;
  kafkaConsumerStarted = true;

  const consumer = new KafkaConsumer({
    clientId: KAFKA_CLIENT_ID,
    brokers: KAFKA_BROKERS,
  });

  // Topics that affect KPIs
  const kpiTopics = ["invoices", "payments", "quotes", "orders", "inventory", "leads", "tickets"];

  try {
    await consumer.subscribe(kpiTopics, "reports-service-kpi-group", async (msg) => {
      kafkaAvailable = true;
      const payload = msg.payload as Record<string, unknown>;
      const eventType = (payload["type"] ?? payload["event"] ?? msg.topic) as string;
      const tenantId = msg.tenantId ?? (payload["tenantId"] as string);

      if (!tenantId) return;

      const affectedMetrics = getAffectedMetrics(eventType);
      if (affectedMetrics.length === 0) return;

      // Recompute and push each affected metric
      for (const metric of affectedMetrics) {
        const kpi = await computeKpiValue(metric, tenantId);
        if (kpi) {
          // Update cache
          await upsertKpiCache(tenantId, metric, kpi.value, kpi.currency).catch(() => {});
          // Notify all connected clients for this tenant
          notifyConnections(tenantId, kpi);
        }
      }
    });
  } catch (err) {
    kafkaAvailable = false;
    console.error("[kpi-stream] Kafka consumer failed to start:", err);
    // Don't crash — serve cached values with staleness indicator
  }
}

// Start Kafka consumer on module load (non-blocking)
startKafkaConsumer().catch((err) => {
  kafkaAvailable = false;
  console.error("[kpi-stream] Kafka unavailable:", err);
});

// ── GET /reports/kpi-stream ───────────────────────────────────────────────

router.get("/reports/kpi-stream", async (req: Request, res: Response) => {
  // 6.2.1 Parse and validate `metrics` query parameter
  const tenantId = req.headers["x-tenant-id"] as string | undefined;
  const role = (req.headers["x-user-role"] as string | undefined) ?? "report_viewer";

  if (!tenantId) {
    res.status(400).json({ error: "x-tenant-id header required" });
    return;
  }

  const rawMetrics = req.query["metrics"];
  let requestedMetrics: string[];

  if (!rawMetrics) {
    // Default to all known metrics
    requestedMetrics = [...ALL_KPI_METRICS];
  } else if (typeof rawMetrics === "string") {
    requestedMetrics = rawMetrics.split(",").map((m) => m.trim()).filter(Boolean);
  } else if (Array.isArray(rawMetrics)) {
    requestedMetrics = (rawMetrics as string[]).flatMap((m) =>
      typeof m === "string" ? m.split(",").map((x) => x.trim()) : [],
    ).filter(Boolean);
  } else {
    res.status(400).json({ error: "Invalid metrics parameter" });
    return;
  }

  if (requestedMetrics.length === 0) {
    res.status(400).json({ error: "At least one metric must be requested" });
    return;
  }

  // 6.2.2 Filter metrics by role-based visibility rules
  const allowedMetrics = getVisibleMetrics(role, requestedMetrics);

  // Set SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // Disable nginx buffering
  res.flushHeaders();

  // 6.2.3 Send initial KPI values within 2 seconds of connection
  const sendInitialValues = async (): Promise<void> => {
    if (!kafkaAvailable) {
      // Kafka unavailable — serve from cache with staleness indicator (6.4)
      const cached = await getCachedKpiValues(tenantId, allowedMetrics).catch(() => []);
      for (const kpi of cached) {
        sendEvent(res, "kpi", kpi);
      }
      // For metrics not in cache, send zeros with stale flag
      const cachedMetrics = new Set(cached.map((k) => k.metric));
      for (const metric of allowedMetrics) {
        if (!cachedMetrics.has(metric)) {
          sendEvent(res, "kpi", {
            metric,
            value: 0,
            ts: new Date().toISOString(),
            stale: true,
            staleAgeMs: -1,
          });
        }
      }
      return;
    }

    // Compute fresh values and cache them
    const computePromises = allowedMetrics.map(async (metric) => {
      const kpi = await computeKpiValue(metric, tenantId).catch(() => null);
      if (kpi) {
        await upsertKpiCache(tenantId, metric, kpi.value, kpi.currency).catch(() => {});
        sendEvent(res, "kpi", kpi);
      }
    });

    // Race against 2-second deadline
    await Promise.race([
      Promise.all(computePromises),
      new Promise<void>((resolve) => setTimeout(resolve, 1800)),
    ]);
  };

  await sendInitialValues().catch((err) => {
    console.error("[kpi-stream] Error sending initial values:", err);
  });

  // 6.2.4 Subscribe to Kafka domain events and push updates within 5 seconds
  const kpiHandler = (kpi: KpiValue): void => {
    if (allowedMetrics.includes(kpi.metric)) {
      sendEvent(res, "kpi", kpi);
    }
  };

  // Register this connection
  if (!activeConnections.has(tenantId)) {
    activeConnections.set(tenantId, new Set());
  }
  activeConnections.get(tenantId)!.add(kpiHandler);

  // 6.2.5 Send heartbeat every 30 seconds
  const heartbeatInterval = setInterval(() => {
    sendEvent(res, "heartbeat", { ts: new Date().toISOString() });
  }, 30_000);

  // 6.2.6 Clean up subscriptions and intervals on client disconnect
  const cleanup = (): void => {
    clearInterval(heartbeatInterval);
    const handlers = activeConnections.get(tenantId);
    if (handlers) {
      handlers.delete(kpiHandler);
      if (handlers.size === 0) {
        activeConnections.delete(tenantId);
      }
    }
  };

  req.on("close", cleanup);
  req.on("error", cleanup);
});

export default router;
