import { Router } from 'express';
import { commerceRouter } from './commerce.js';
import { ordersRouter } from './orders.js';
import { searchRouter } from './search.js';
import { returnOrdersRouter } from './returnOrders.js';
import { contractsRouter } from './contracts.js';
import { invoicesRouter } from './invoices.js';
import { internalStatsRouter } from './internalStats.js';
import { internalRouter } from './internal.js';
import { statsRouter } from './stats.js';
import { vendoredCommerceSettingsRouter } from '../../vendored/commerce-service/settings.js';
import { vendoredCommerceWidgetsRouter } from '../../vendored/commerce-service/widgetStats.js';

const router = Router();
router.use('/', vendoredCommerceWidgetsRouter);
router.use('/', vendoredCommerceSettingsRouter);
router.use('/', commerceRouter);
router.use('/orders', ordersRouter);
router.use('/search', searchRouter);
router.use('/return-orders', returnOrdersRouter);
router.use('/contracts', contractsRouter);
router.use('/invoices', invoicesRouter);
router.use('/internal-stats', internalStatsRouter);
router.use('/internal', internalRouter);
router.use('/stats', statsRouter);

export default router;
