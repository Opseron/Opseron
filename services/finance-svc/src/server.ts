import { initTracing } from '@Opseron/shared/tracing.js';
initTracing('finance-svc');

import { createServiceApp, startService } from '@Opseron/shared/createService.js';
import { requestMetricsMiddleware } from '@Opseron/shared/observability.js';

import financeRoutes from './routes/finance/index.js';
import procurementRoutes from './routes/procurement/index.js';
import { startConsumers } from './kafka/index.js';

const app = createServiceApp('finance-svc');
app.use(requestMetricsMiddleware('finance-svc'));

app.use('/api/finance', financeRoutes);
app.use('/api/procurement', procurementRoutes);

startConsumers();

startService(app, 'finance-svc', 3015);
