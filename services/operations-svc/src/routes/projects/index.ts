import { Router, Request, Response } from 'express';
import { pool } from '../../db.js';
const router = Router();
const tid = (req: Request) => req.headers['x-tenant-id'] as string;

router.get('/milestones/upcoming', async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(String(req.query['limit'] ?? '8'), 10), 50);
    const r = await pool.query(`SELECT id, tenant_id, project_id, name, description, due_date, completed_at, sort_order, created_at FROM project_milestones WHERE tenant_id = $1 ORDER BY due_date ASC LIMIT $2`, [tid(req), limit]);
    res.json(r.rows);
  } catch { res.json([]); }
});

import projectsRouter from '../../vendored/project-service/routes/projects.js';
import timeEntriesRouter from '../../vendored/project-service/routes/timeEntries.js';
import milestonesRouter from '../../vendored/project-service/routes/milestones.js';
import tasksRouter from '../../vendored/project-service/routes/tasks.js';
import ganttRouter from '../../vendored/project-service/routes/gantt.js';
import searchRouter from '../../vendored/project-service/routes/search.js';
import budgetRouter from '../../vendored/project-service/routes/budget.js';
import resourcesRouter from '../../vendored/project-service/routes/resources.js';
import risksRouter from '../../vendored/project-service/routes/risks.js';
import changeRequestsRouter from '../../vendored/project-service/routes/changeRequests.js';
import dependenciesRouter from '../../vendored/project-service/routes/dependencies.js';
import burnSnapshotsRouter from '../../vendored/project-service/routes/burnSnapshots.js';
import taskCommentsRouter from '../../vendored/project-service/routes/taskComments.js';

// Mount the /:id/<suffix> sub-routers BEFORE the catch-all projectsRouter so a
// two-segment path (e.g. /:id/gantt) is never shadowed by its single-segment
// GET/PUT/PATCH/DELETE /:id handlers (P3.6.4 re-audit claim #1).
router.use('/search', searchRouter);
router.use('/:id/time-entries', timeEntriesRouter);
router.use('/:id/gantt', ganttRouter);
router.use('/:id/budget', budgetRouter);
router.use('/:id/resources', resourcesRouter);
router.use('/:id/risks', risksRouter);
router.use('/:id/change-requests', changeRequestsRouter);
router.use('/:id/dependencies', dependenciesRouter);
router.use('/:id/burn-snapshots', burnSnapshotsRouter);
router.use('/:id/task-comments', taskCommentsRouter);
router.use('/milestones', milestonesRouter);
router.use('/tasks', tasksRouter);
router.use('/', projectsRouter);

export default router;
