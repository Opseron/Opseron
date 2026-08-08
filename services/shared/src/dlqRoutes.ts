/**
 * Shared DLQ (Dead Letter Queue) route factory.
 * Creates standard GET /internal/events/dlq, POST /internal/events/dlq/:id/replay,
 * and DELETE /internal/events/dlq/:id endpoints for any service.
 *
 * R30 — Cross-Service Event Integrity
 */
import { Router, type Request, type Response } from 'express';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyDb = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyTable = any;

/**
 * Creates DLQ management routes for a service.
 *
 * @param db       - Drizzle database instance (typed as any to avoid shared pkg needing drizzle-orm)
 * @param dlqTable - The kafka_dlq table for this service
 * @param eq       - Drizzle eq operator (passed in from the service)
 * @param and      - Drizzle and operator (passed in from the service)
 * @param desc     - Drizzle desc operator (passed in from the service)
 * @param replayHandler - Optional async function to re-process a DLQ entry's payload
 */
export function createDlqRouter(
  db: AnyDb,
  dlqTable: AnyTable,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  operators: { eq: any; and: any; desc: any },
  replayHandler?: (entry: { topic: string; eventId: string; payload: string; tenantId: string }) => Promise<void>,
): Router {
  const { eq, and, desc } = operators;
  const router = Router();

  /** GET / — list DLQ entries for tenant, newest first */
  router.get('/', async (req: Request, res: Response) => {
    try {
      const tenantId = req.headers['x-tenant-id'] as string;
      if (!tenantId) { res.status(400).json({ error: 'Missing x-tenant-id header' }); return; }

      const limit = Math.min(parseInt(String(req.query['limit'] ?? '50'), 10), 200);
      const offset = parseInt(String(req.query['offset'] ?? '0'), 10);

      const entries = await db
        .select()
        .from(dlqTable)
        .where(eq(dlqTable.tenantId, tenantId))
        .orderBy(desc(dlqTable.failedAt))
        .limit(limit)
        .offset(offset);

      res.json({ data: entries, limit, offset });
    } catch (err) {
      console.error('[DLQ] GET error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /** POST /:id/replay — replay a failed event */
  router.post('/:id/replay', async (req: Request<{ id: string }>, res: Response) => {
    try {
      const tenantId = req.headers['x-tenant-id'] as string;
      if (!tenantId) { res.status(400).json({ error: 'Missing x-tenant-id header' }); return; }

      const id = String(req.params['id']);

      const [entry] = await db
        .select()
        .from(dlqTable)
        .where(and(eq(dlqTable.id, id), eq(dlqTable.tenantId, tenantId)))
        .limit(1);

      if (!entry) { res.status(404).json({ error: 'DLQ entry not found' }); return; }

      if (replayHandler) {
        await replayHandler({
          topic: entry.topic,
          eventId: entry.eventId,
          payload: entry.payload,
          tenantId: entry.tenantId,
        });
      }

      await db.update(dlqTable).set({ replayedAt: new Date() }).where(eq(dlqTable.id, id));
      res.json({ success: true, id, replayedAt: new Date().toISOString() });
    } catch (err) {
      console.error('[DLQ] replay error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /** DELETE /:id — discard a failed event */
  router.delete('/:id', async (req: Request<{ id: string }>, res: Response) => {
    try {
      const tenantId = req.headers['x-tenant-id'] as string;
      if (!tenantId) { res.status(400).json({ error: 'Missing x-tenant-id header' }); return; }

      const id = String(req.params['id']);

      const deleted = await db
        .delete(dlqTable)
        .where(and(eq(dlqTable.id, id), eq(dlqTable.tenantId, tenantId)))
        .returning({ id: dlqTable.id });

      if (!deleted.length) { res.status(404).json({ error: 'DLQ entry not found' }); return; }
      res.json({ success: true, id });
    } catch (err) {
      console.error('[DLQ] delete error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
