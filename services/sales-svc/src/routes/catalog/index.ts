import { Router } from 'express';
import { productsRouter } from './products.js';
import { skusRouter, internalSkuMetadataHandler } from './skus.js';
import { variantsRouter } from './variants.js';
import { pricingTiersRouter } from './pricingTiers.js';
import { pricingHistoryRouter } from './pricingHistory.js';
import { volumePricingRouter } from './volumePricing.js';
import { bulkImportRouter } from './bulkImport.js';
import { bulkExportRouter } from './bulkExport.js';
import { bundlesRouter } from './bundles.js';
import searchRouter from './search.js';
import { statsRouter } from './stats.js';
import { categoriesRouter } from '../../vendored/catalog-service/categories.js';
import { vendoredCatalogWidgetsRouter } from '../../vendored/catalog-service/widgetStats.js';

const router = Router();
router.use('/', vendoredCatalogWidgetsRouter);
router.use('/categories', categoriesRouter);
router.use('/products', productsRouter);
router.use('/skus', skusRouter);

// Internal cross-service metadata endpoint (used by MRP at /api/catalog/internal/sku-metadata).
// Registered here at module level (not nested under /skus) to follow the /api/<module>/internal/* pattern.
router.post('/internal/sku-metadata', internalSkuMetadataHandler);
router.use('/variants', variantsRouter);
router.use('/pricing-tiers', pricingTiersRouter);
router.use('/pricing-history', pricingHistoryRouter);
router.use('/volume-pricing', volumePricingRouter);
router.use('/bulk-import', bulkImportRouter);
router.use('/bulk-export', bulkExportRouter);
router.use('/bundles', bundlesRouter);
router.use('/search', searchRouter);
router.use('/stats', statsRouter);

export default router;
