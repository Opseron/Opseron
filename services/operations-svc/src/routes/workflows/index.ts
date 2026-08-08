import { Router } from 'express';
const router = Router();

import workflowsRouter from '../../vendored/workflow-service/routes/workflows.js';
import internalRulesSeedRouter from '../../vendored/workflow-service/routes/internalRulesSeed.js';
import internalEventsRouter from '../../vendored/workflow-service/routes/internalEvents.js';
import internalRouter from '../../vendored/workflow-service/routes/internal.js';
import { dlqRouter as workflowDlqRouter } from '../../vendored/workflow-service/routes/dlq.js';

// Internal routes must come before the catch-all
router.use('/internal', internalRulesSeedRouter);
router.use('/internal/events', internalEventsRouter);
router.use('/internal', internalRouter);
router.use('/internal/events/dlq', workflowDlqRouter);
router.use('/', workflowsRouter);

export default router;
