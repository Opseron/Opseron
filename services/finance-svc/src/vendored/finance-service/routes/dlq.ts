/**
 * DLQ management endpoints for finance-service.
 * GET    /internal/events/dlq
 * POST   /internal/events/dlq/:id/replay
 * DELETE /internal/events/dlq/:id
 *
 * R30 — Cross-Service Event Integrity
 */
import { Router, type Request, type Response } from 'express';
import { eq, and, desc } from 'drizzle-orm';
import { db } from '../db.js';
import { kafkaDlqTable } from '../schema/index.js';
import { errorResponse } from "@Opseron/shared/errorResponse.js";

const router = Router();

/** GET /internal/events/dlq — list DLQ entries for tenant */
router.get('/', async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers['x-tenant-id'] as string;
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
    const limit = Math.min(parseInt(String(req.query['limit'] ?? '50'), 10), 200);
    const offset = parseInt(String(req.query['offset'] ?? '0'), 10);
    const entries = await db.select().from(kafkaDlqTable)
      .where(eq(kafkaDlqTable.tenantId, tenantId))
      .orderBy(desc(kafkaDlqTable.failedAt))
      .limit(limit).offset(offset);
    res.json({ data: entries, limit, offset });
  } catch (err) {
    console.error('[finance-service DLQ] GET error:', err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/** POST /internal/events/dlq/:id/replay — replay a failed event */
router.post('/:id/replay', async (req: Request<{ id: string }>, res: Response) => {
  try {
    const tenantId = req.headers['x-tenant-id'] as string;
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
    const id = String(req.params['id']);
    const [entry] = await db.select().from(kafkaDlqTable)
      .where(and(eq(kafkaDlqTable.id, id), eq(kafkaDlqTable.tenantId, tenantId)))
      .limit(1);
    if (!entry) { errorResponse(res, 404, "NOT_FOUND", "DLQ entry not found"); return; }
    const { handleDlqReplay } = await import('../consumers/dlqReplayHandler.js');
    await handleDlqReplay(entry);
    await db.update(kafkaDlqTable).set({ replayedAt: new Date() }).where(eq(kafkaDlqTable.id, id));
    res.json({ success: true, id, replayedAt: new Date().toISOString() });
  } catch (err) {
    console.error('[finance-service DLQ] replay error:', err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

/** DELETE /internal/events/dlq/:id — discard a failed event */
router.delete('/:id', async (req: Request<{ id: string }>, res: Response) => {
  try {
    const tenantId = req.headers['x-tenant-id'] as string;
    if (!tenantId) { errorResponse(res, 400, "BAD_REQUEST", "Missing x-tenant-id header"); return; }
    const id = String(req.params['id']);
    const deleted = await db.delete(kafkaDlqTable)
      .where(and(eq(kafkaDlqTable.id, id), eq(kafkaDlqTable.tenantId, tenantId)))
      .returning({ id: kafkaDlqTable.id });
    if (!deleted.length) { errorResponse(res, 404, "NOT_FOUND", "DLQ entry not found"); return; }
    res.json({ success: true, id });
  } catch (err) {
    console.error('[finance-service DLQ] delete error:', err);
    errorResponse(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
});

export { router as dlqRouter };
