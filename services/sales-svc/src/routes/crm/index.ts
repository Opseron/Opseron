import { Router } from 'express';
import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { db } from '../../db.js';
import { opportunitiesTable } from '../../schema/index.js';
import { accountsRouter } from './accounts.js';
import { activitiesRouter } from './activities.js';
import { activityLogRouter } from './activityLog.js';
import { aiRecommendationsRouter } from './aiRecommendations.js';
import { contactsRouter } from './contacts.js';
import { csvImportRouter } from './csvImport.js';
import { dlqRouter } from './dlq.js';
import { emailMessagesRouter } from './emailMessages.js';
import { emailSignaturesRouter } from './emailSignatures.js';
import { favoritesRouter } from './favorites.js';
import { internalRouter } from './internal.js';
import { lostReasonsRouter } from './lostReasons.js';
import { meetingsRouter } from './meetings.js';
import { notesRouter } from './notes.js';
import { npsSurveysRouter } from './npsSurveys.js';
import { playbooksRouter } from './playbooks.js';
import { savedViewsRouter } from './savedViews.js';
import { segmentsRouter } from './segments.js';
import { tasksRouter } from './tasks.js';
import { territoriesRouter } from './territories.js';
import searchRouter from './search.js';
import { statsRouter } from './stats.js';

const router = Router();
router.use('/accounts', accountsRouter);
router.use('/activities', activitiesRouter);
router.use('/activity-log', activityLogRouter);
router.use('/ai-recommendations', aiRecommendationsRouter);
router.use('/contacts', contactsRouter);
router.use('/csv-import', csvImportRouter);
router.use('/dlq', dlqRouter);
router.use('/email-signatures', emailSignaturesRouter);
router.use('/emails', emailMessagesRouter);
router.use('/favorites', favoritesRouter);
router.use('/internal', internalRouter);
router.use('/lost-reasons', lostReasonsRouter);
router.use('/meetings', meetingsRouter);
router.use('/notes', notesRouter);
router.use('/nps-surveys', npsSurveysRouter);
router.use('/playbooks', playbooksRouter);
router.use('/saved-views', savedViewsRouter);
router.use('/search', searchRouter);
router.use('/segments', segmentsRouter);
router.use('/tasks', tasksRouter);
router.use('/territories', territoriesRouter);
router.use('/stats', statsRouter);

// ── GET /opportunities/top — top N open opportunities by expected value ──────
router.get('/opportunities/top', async (req, res) => {
  const tenantId = req.headers['x-tenant-id'] as string | undefined;
  if (!tenantId) { res.json({ opportunities: [] }); return; }
  const limit = Math.min(parseInt(String(req.query['limit'] ?? '5'), 10), 20);
  const branchId = req.headers['x-branch-id'];
  const branch = !branchId || Array.isArray(branchId) ? null : String(branchId);
  const conditions = [
    eq(opportunitiesTable.tenantId, tenantId),
    sql`${opportunitiesTable.stage} not in ('closed_won', 'closed_lost')`,
  ] as Parameters<typeof and>;
  if (branch) conditions.push(or(eq(opportunitiesTable.branchId, branch), isNull(opportunitiesTable.branchId)));
  try {
    const rows = await db.select().from(opportunitiesTable)
      .where(and(...conditions))
      .orderBy(desc(opportunitiesTable.estimatedValue))
      .limit(limit);
    res.json({ opportunities: rows });
  } catch {
    res.json({ opportunities: [] });
  }
});

export default router;
