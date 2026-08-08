import { initTracing } from '@Opseron/shared/tracing.js';
initTracing('sales-svc');

import { createServiceApp, startService } from '@Opseron/shared/createService.js';
import { requestMetricsMiddleware } from '@Opseron/shared/observability.js';

import leadRoutes from './routes/leads/index.js';
import presalesRoutes from './routes/presales/index.js';
import vendorRoutes from './routes/vendors/index.js';
import quotationRoutes from './routes/quotations/index.js';
import { internalStatsRouter } from './routes/quotations/internalStats.js';
import { dlqRouter as quotationDlqRouter } from './routes/quotations/dlq.js';
// CRM is served in-process at /api/crm on sales-svc (port 3003)
import crmRoutes from './routes/crm/index.js';
import marketingRoutes from './routes/marketing/index.js';
import { automationRouter } from './routes/marketing/automation.js';
import { attributionRouter } from './routes/marketing/attribution.js';
import commerceRoutes from './routes/commerce/index.js';
import catalogRoutes from './routes/catalog/index.js';
import assignmentRulesRouter from './routes/leads/assignmentRules.js';

import { startConsumers } from './kafka/index.js';

const app = createServiceApp('sales-svc');
app.use(requestMetricsMiddleware('sales-svc'));

app.use('/api/leads', leadRoutes);
app.use('/api/presales', presalesRoutes);
app.use('/api/vendors', vendorRoutes);
app.use('/api/quotations', quotationRoutes);
app.use('/api/quotes', quotationRoutes);
app.use('/internal', internalStatsRouter);
app.use('/internal/events/dlq', quotationDlqRouter);
app.use('/api/crm', crmRoutes);
app.use('/crm', crmRoutes); // root alias so BFF internal summary URLs (e.g. /crm/internal/summary/opportunities) resolve
app.use('/api/marketing', marketingRoutes);
app.use('/api/automation', automationRouter);
app.use('/api/attribution', attributionRouter);
app.use('/api/commerce', commerceRoutes);
app.use('/api/catalog', catalogRoutes);
app.use('/api/leads/assignment-rules', assignmentRulesRouter);

startConsumers();

startService(app, 'sales-svc', 3003);
