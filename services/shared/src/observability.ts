import { Router, type Request, type Response, type NextFunction } from 'express';
import {
  register,
  collectDefaultMetrics,
  Counter,
  Histogram,
} from 'prom-client';
import pino from 'pino';

// Collect default Node.js metrics once at module load.
// Labels are set per-service when createObservabilityRouter is first called.
// We defer the actual call until the first router is created so we have the service name.
let defaultMetricsCollected = false;

const logger = pino({
  level: process.env["LOG_LEVEL"] ?? "info",
  base: { service: "observability" },
});

// Health check function type
export type HealthCheckFunction = () => Promise<{ status: 'ok' | 'error'; details?: unknown }>;

// Global health check registry
const healthChecks = new Map<string, HealthCheckFunction>();

const httpRequestsTotal = new Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code', 'service'],
});

const httpRequestDurationSeconds = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code', 'service'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
});

/**
 * Register a health check function for a specific component
 */
export function registerHealthCheck(name: string, checkFn: HealthCheckFunction): void {
  healthChecks.set(name, checkFn);
}

/**
 * Create a database health check function
 */
export function createDatabaseHealthCheck(getDb: () => unknown): HealthCheckFunction {
  return async () => {
    try {
      const raw = getDb();
      const db = (await Promise.resolve(raw)) as { execute: (sql: string) => Promise<unknown> };
      // Simple query to test database connectivity
      await db.execute("SELECT 1");
      return { status: 'ok' };
    } catch (error) {
      logger.error({ error }, 'Database health check failed');
      return { 
        status: 'error', 
        details: error instanceof Error ? error.message : 'Database connection failed' 
      };
    }
  };
}

/**
 * Creates an Express Router that mounts /healthz and /metrics endpoints.
 * Also initialises prom-client default metrics (once) labelled with the service name.
 */
export function createObservabilityRouter(serviceName: string): Router {
  if (!defaultMetricsCollected) {
    collectDefaultMetrics({ labels: { service: serviceName } });
    defaultMetricsCollected = true;
  }

  const router = Router();

  // GET /healthz — Kubernetes readiness / liveness probe target
  router.get('/healthz', async (_req: Request, res: Response) => {
    try {
      const results: Record<string, unknown> = {};
      let overallStatus: 'ok' | 'error' = 'ok';

      // Run all registered health checks
      for (const [name, checkFn] of healthChecks.entries()) {
        try {
          const result = await checkFn();
          results[name] = result;
          if (result.status === 'error') {
            overallStatus = 'error';
          }
        } catch (error) {
          results[name] = { 
            status: 'error', 
            details: error instanceof Error ? error.message : 'Health check failed' 
          };
          overallStatus = 'error';
        }
      }

      const response = {
        status: overallStatus,
        service: serviceName,
        timestamp: new Date().toISOString(),
        checks: results,
      };

      const statusCode = overallStatus === 'ok' ? 200 : 503;
      res.status(statusCode).json(response);
    } catch (err: unknown) {
      logger.error({ error: err }, 'Health check endpoint failed');
      res.status(503).json({
        status: 'error',
        service: serviceName,
        timestamp: new Date().toISOString(),
        reason: 'health_check_failed',
      });
    }
  });

  // GET /metrics — Prometheus scrape endpoint
  router.get('/metrics', async (_req: Request, res: Response) => {
    try {
      const metrics = await register.metrics();
      res.set('Content-Type', 'text/plain; version=0.0.4');
      res.end(metrics);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).end(`# Error collecting metrics: ${message}`);
    }
  });

  return router;
}

/**
 * Express middleware that records http_requests_total and
 * http_request_duration_seconds for every response.
 *
 * Mount this after createObservabilityRouter so that /healthz and /metrics
 * requests are also counted (or before, if you prefer to exclude them).
 */
export function requestMetricsMiddleware(serviceName = 'unknown') {
  return (req: Request, res: Response, next: NextFunction): void => {
    const start = process.hrtime.bigint();

    res.on('finish', () => {
      const durationNs = process.hrtime.bigint() - start;
      const durationSec = Number(durationNs) / 1e9;

      const labels = {
        method: req.method,
        route: (req.route?.path as string | undefined) ?? req.path,
        status_code: String(res.statusCode),
        service: serviceName,
      };

      httpRequestsTotal.inc(labels);
      httpRequestDurationSeconds.observe(labels, durationSec);
    });

    next();
  };
}
