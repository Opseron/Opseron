import { Router, type Request, type Response } from 'express';
import { eq, and, desc } from 'drizzle-orm';
import { db } from '../../db.js';
import { kafkaDlqTable } from '../../schema/collab/index.js';

const router = Router();
const routeParam = (req: Request, key: string): string => {
  const v = req.params[key];
  return Array.isArray(v) ? String(v[0] ?? "") : String(v ?? "");
};

router.get('/', async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers['x-tenant-id'] as string;
    if (!tenantId) { res.status(400).json({ error: 'Missing x-tenant-id header' }); return; }
    const limit = Math.min(parseInt(String(req.query['limit'] ?? '50'), 10), 200);
    const offset = parseInt(String(req.query['offset'] ?? '0'), 10);
    const entries = await db.select().from(kafkaDlqTable)
      .where(eq(kafkaDlqTable.tenantId, tenantId))
      .orderBy(desc(kafkaDlqTable.failedAt))
      .limit(limit).offset(offset);
    res.json({ data: entries, limit, offset });
  } catch (err) {
    console.error('[people-svc DLQ] GET error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/:id/replay', async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers['x-tenant-id'] as string;
    if (!tenantId) { res.status(400).json({ error: 'Missing x-tenant-id header' }); return; }
    const id = routeParam(req, "id");
    const [entry] = await db.select().from(kafkaDlqTable)
      .where(and(eq(kafkaDlqTable.id, id), eq(kafkaDlqTable.tenantId, tenantId))).limit(1);
    if (!entry) { res.status(404).json({ error: 'DLQ entry not found' }); return; }
    await db.update(kafkaDlqTable).set({ replayedAt: new Date() }).where(eq(kafkaDlqTable.id, id));
    res.json({ success: true, id, replayedAt: new Date().toISOString() });
  } catch (err) {
    console.error('[people-svc DLQ] replay error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const tenantId = req.headers['x-tenant-id'] as string;
    if (!tenantId) { res.status(400).json({ error: 'Missing x-tenant-id header' }); return; }
    const id = routeParam(req, "id");
    const deleted = await db.delete(kafkaDlqTable)
      .where(and(eq(kafkaDlqTable.id, id), eq(kafkaDlqTable.tenantId, tenantId)))
      .returning({ id: kafkaDlqTable.id });
    if (!deleted.length) { res.status(404).json({ error: 'DLQ entry not found' }); return; }
    res.json({ success: true, id });
  } catch (err) {
    console.error('[people-svc DLQ] delete error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export { router as dlqRouter };
