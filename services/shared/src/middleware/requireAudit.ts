/**
 * requireAudit middleware — Emits audit events for state-changing requests.
 *
 * Automatically captures request context (tenantId, userId from headers) and
 * emits an AuditEvent before/after request processing. For mutations, it
 * captures the request body fields as changes.
 *
 * Usage:
 *   import { requireAudit } from "@Opseron/shared/middleware/requireAudit.js";
 *   import { AuditCategory, AuditSeverity } from "@Opseron/shared/audit/auditTypes.js";
 *
 *   router.post("/invoices",
 *     requireAudit("invoice.create", AuditCategory.FINANCE, "invoices"),
 *     handler
 *   );
 *
 *   router.delete("/employees/:id",
 *     requireAudit("employee.delete", AuditCategory.HR, "employees"),
 *     handler
 *   );
 */

import type { Request, Response, NextFunction } from 'express';
import {
  createAuditEvent,
  AuditOutcome,
  AuditSeverity,
  AuditCategory,
  type AuditChange,
} from '../audit/auditTypes.js';
import { publishAuditEvent } from '../audit/auditProducer.js';

// ── Helpers ────────────────────────────────────────────────────────────────────

function extractChanges(req: Request): AuditChange[] | undefined {
  if (!req.body || typeof req.body !== 'object' || Object.keys(req.body).length === 0) {
    return undefined;
  }
  return Object.keys(req.body).map((field) => ({
    field,
    oldValue: undefined, // before-state unavailable at middleware level
    newValue: (req.body as Record<string, unknown>)[field],
  }));
}

function determineOutcome(status: number): AuditOutcome {
  if (status >= 200 && status < 300) return AuditOutcome.SUCCESS;
  if (status === 403 || status === 401) return AuditOutcome.DENIED;
  return AuditOutcome.FAILURE;
}

function determineSeverity(status: number): AuditSeverity {
  if (status >= 500) return AuditSeverity.CRITICAL;
  if (status >= 400) return AuditSeverity.WARNING;
  return AuditSeverity.INFO;
}

function captureContext(req: Request) {
  return {
    tenantId: (req.headers['x-tenant-id'] as string) || '',
    userId: (req.headers['x-user-id'] as string) || '',
    sessionId: (req.headers['x-session-id'] as string) || (req.headers['authorization'] as string)?.slice(0, 16) || '',
  };
}

// ── Middleware factory ──────────────────────────────────────────────────────────

/**
 * Middleware factory that emits an audit event for the request.
 *
 * @param action   - The action being performed (e.g. "invoice.create", "employee.delete")
 * @param category - The AuditCategory for this action
 * @param resourceType - The type of resource being acted upon (e.g. "invoices", "employees").
 *                       Defaults to the first path segment of the matched route.
 */
export function requireAudit(
  action: string,
  category: AuditCategory,
  resourceType?: string,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ctx = captureContext(req);
    const changes = extractChanges(req);
    const resolvedResourceType = resourceType ?? req.baseUrl.split('/')[1] ?? 'unknown';

    // Capture the original end method to intercept the response
    const originalEnd = res.end.bind(res) as (...args: unknown[]) => Response;
    const originalJson = res.json.bind(res);

    let body: unknown;

    res.json = function (this: Response, data: unknown): Response {
      body = data;
      return originalJson(data);
    };

    res.end = function (this: Response, ...args: unknown[]): Response {
      const status = res.statusCode;
      const outcome = determineOutcome(status);
      const severity = determineSeverity(status);

      const event = createAuditEvent({
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        sessionId: ctx.sessionId,
        action,
        category,
        resourceType: resolvedResourceType,
        resourceId: ((req.params as Record<string, string> | undefined) ?? {})['id'] ?? '',
        outcome,
        severity,
        changes,
        metadata: {
          method: req.method,
          path: req.originalUrl,
          statusCode: status,
          serviceName: process.env['SERVICE_NAME'] ?? 'unknown-service',
          error: body && typeof body === 'object' && 'error' in (body as Record<string, unknown>)
            ? (body as Record<string, unknown>)['error']
            : undefined,
        },
      });

      void publishAuditEvent(event);

      return originalEnd(...args);
    };

    next();
  };
}

/**
 * Global audit middleware for createService — emits an audit event for every
 * non-GET request (mutations only) with tenant/user identity from headers.
 * Action is derived as "METHOD entity" (e.g. "POST leads"), category is
 * PLATFORM, and the resource type is the first path segment.
 */
export function autoAuditMiddleware() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const method = (req.method ?? 'GET').toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }
    const segments = req.path.split('/').filter(Boolean);
    const entity = (segments.length > 0 && segments[0] === 'api' ? segments[1] : segments[0]) ?? 'unknown';
    const action = `${method} ${entity}`;
    requireAudit(action, AuditCategory.PLATFORM, entity)(req, res, next);
  };
}
