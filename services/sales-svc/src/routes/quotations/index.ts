import { Router } from 'express';
import quotationRouter from './quotations.js';
import { statsRouter } from './stats.js';
import currenciesRouter from './currencies.js';
import quoteTemplatesRouter from './quoteTemplates.js';
import quoteAnalyticsRouter from './quoteAnalytics.js';
import cpqRulesRouter from './cpqRules.js';
import taxRatesRouter from './taxRates.js';
import quoteCommentsRouter from './quoteComments.js';
import quoteViewTrackingRouter from './quoteViewTracking.js';
import quotationSearchRouter from './search.js';

const router = Router();
router.use('/stats', statsRouter);
router.use('/currencies', currenciesRouter);
router.use('/quote-templates', quoteTemplatesRouter);
router.use('/analytics', quoteAnalyticsRouter);
router.use('/cpq-rules', cpqRulesRouter);
router.use('/tax-rates', taxRatesRouter);
router.use('/search', quotationSearchRouter);
router.use('/:id/comments', quoteCommentsRouter);
router.use('/:id', quoteViewTrackingRouter);
router.use('/', quotationRouter);

export default router;
