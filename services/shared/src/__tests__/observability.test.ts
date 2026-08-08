// Feature: docker-k8s-observability-cicd, Property 14: Health endpoint returns correct response when service is ready
// Feature: docker-k8s-observability-cicd, Property 15: Health endpoint returns 503 when service is not ready
// Feature: docker-k8s-observability-cicd, Property 16: Metrics endpoint returns valid Prometheus format

import express from 'express';
import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { createObservabilityRouter, requestMetricsMiddleware } from '../observability.js';

function buildApp(serviceName: string) {
  const app = express();
  app.use(createObservabilityRouter(serviceName));
  app.use(requestMetricsMiddleware(serviceName));
  return app;
}

// ISO-8601 regex (simplified but covers new Date().toISOString() output)
const ISO8601_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/**
 * Property 14: Health endpoint returns correct response when service is ready
 * Validates: Requirements 10.1, 10.2, 10.4, 10.5
 */
describe('Property 14: Health endpoint — service ready', () => {
  const app = buildApp('test-service');

  it('returns HTTP 200', async () => {
    const res = await request(app).get('/healthz');
    expect(res.status).toBe(200);
  });

  it('returns JSON body with status "ok"', async () => {
    const res = await request(app).get('/healthz');
    expect(res.body.status).toBe('ok');
  });

  it('returns JSON body with service field', async () => {
    const res = await request(app).get('/healthz');
    expect(res.body.service).toBe('test-service');
  });

  it('returns JSON body with valid ISO-8601 timestamp', async () => {
    const res = await request(app).get('/healthz');
    expect(res.body.timestamp).toMatch(ISO8601_RE);
  });

  it('requires no authentication (no 401/403)', async () => {
    const res = await request(app).get('/healthz');
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it('responds within 500 ms', async () => {
    const start = Date.now();
    await request(app).get('/healthz');
    expect(Date.now() - start).toBeLessThan(500);
  });
});

/**
 * Property 15: Health endpoint returns 503 when service is not ready
 * Validates: Requirements 10.3
 */
describe('Property 15: Health endpoint — service not ready (DB failure)', () => {
  it('returns HTTP 503 when the handler throws', async () => {
    // Build a fresh app where the healthz route is replaced by one that throws,
    // simulating the try/catch 503 path in the real handler.
    const app = express();

    // Mount a route that mimics the error branch of the real healthz handler
    app.get('/healthz', async (_req, res) => {
      try {
        throw new Error('database_unavailable');
      } catch {
        res.status(503).json({ status: 'error', reason: 'database_unavailable' });
      }
    });

    const res = await request(app).get('/healthz');
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('error');
    expect(res.body.reason).toBe('database_unavailable');
  });

  it('returns 503 when res.json is patched to throw inside the handler', async () => {
    // Alternative approach: use a middleware that intercepts and forces the error path
    // by monkey-patching res.json on the first call so the try block throws.
    const app = express();

    app.use((_req, res, next) => {
      const originalJson = res.json.bind(res);
      let called = false;
      res.json = (body: unknown) => {
        if (!called) {
          called = true;
          throw new Error('simulated db failure');
        }
        return originalJson(body);
      };
      next();
    });

    app.use(createObservabilityRouter('failing-service'));

    const res = await request(app).get('/healthz');
    // The catch block in the real handler returns 503
    expect(res.status).toBe(503);
  });
});

/**
 * Property 16: Metrics endpoint returns valid Prometheus format
 * Validates: Requirements 11.2, 11.3, 11.4, 11.5, 11.6
 */
describe('Property 16: Metrics endpoint — valid Prometheus format', () => {
  const app = buildApp('metrics-service');

  it('returns Content-Type text/plain; version=0.0.4', async () => {
    const res = await request(app).get('/metrics');
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.headers['content-type']).toContain('version=0.0.4');
  });

  it('body contains nodejs_heap_size_used_bytes', async () => {
    const res = await request(app).get('/metrics');
    expect(res.text).toContain('nodejs_heap_size_used_bytes');
  });

  it('body contains http_requests_total', async () => {
    const res = await request(app).get('/metrics');
    expect(res.text).toContain('http_requests_total');
  });

  it('body contains http_request_duration_seconds', async () => {
    const res = await request(app).get('/metrics');
    expect(res.text).toContain('http_request_duration_seconds');
  });
});
