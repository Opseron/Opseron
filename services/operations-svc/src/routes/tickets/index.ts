import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { requirePermission } from '@Opseron/shared/middleware/requirePermission.js';
const router = Router();

import ticketsRouter from '../../vendored/ticket-service/routes/tickets.js';
import apiRouter from '../../vendored/ticket-service/routes/api.js';
import slaPoliciesRouter from '../../vendored/ticket-service/routes/slaPolicies.js';
import searchRouter from '../../vendored/ticket-service/routes/search.js';
import internalRouter from '../../vendored/ticket-service/routes/internal.js';
import emailThreadsRouter from '../../vendored/ticket-service/routes/emailThreads.js';

// ── RBAC Guard ─────────────────────────────────────────────────────────────
// Restored from the vendored ticket-service app.ts (lost during consolidation).
// Paths here are relative to the /api/tickets mount point.
router.use((req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith("/internal")) return next();
  if (req.path.startsWith("/portal")) return next();
  // Public portal reply (customer posting to their token-scoped portal ticket)
  if (req.method === "POST" && /^\/[^/]+\/portal-reply$/.test(req.path)) return next();
  if (req.method === "OPTIONS" || req.method === "GET" || req.method === "HEAD") return next();
  // RBAC only applies to gateway-authenticated user traffic. Gateway requests
  // always carry x-user-role (JWT-derived); bare service-to-service calls
  // (workflow assign_ticket, copilot records) send x-tenant-id + x-user-id only
  // and must not be blocked.
  if (!req.headers["x-user-role"]) return next();
  if (req.method === "POST" || req.method === "PATCH" || req.method === "PUT") {
    return requirePermission("tickets", "write")(req, res, next);
  }
  if (req.method === "DELETE") {
    return requirePermission("tickets", "delete")(req, res, next);
  }
  next();
});

// `api` (settings, stats, CSAT, recent, metrics, agent-workload) is mounted
// BEFORE the tickets router so named `/settings`, `/stats`, `/recent`, ... routes
// win over the tickets `/:id` catch-all (P3.6.6 audit R02).
router.use('/', apiRouter);
router.use('/', ticketsRouter);
router.use('/sla-policies', slaPoliciesRouter);
router.use('/search', searchRouter);
router.use('/internal', internalRouter);
router.use('/email-threads', emailThreadsRouter);

export default router;
