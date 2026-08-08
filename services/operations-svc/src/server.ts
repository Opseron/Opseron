import { initTracing } from '@Opseron/shared/tracing.js';
initTracing('operations-svc');

import { createServiceApp, startService } from '@Opseron/shared/createService.js';
import { requestMetricsMiddleware } from '@Opseron/shared/observability.js';

import projectRoutes from './routes/projects/index.js';
import ticketRoutes from './routes/tickets/index.js';
import workflowRoutes from './routes/workflows/index.js';
import mrpRoutes from './routes/mrp/index.js';
import { startBackgroundRuntimes } from './background.js';

const app = createServiceApp('operations-svc');
app.use(requestMetricsMiddleware('operations-svc'));

app.use('/api/projects', projectRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/workflows', workflowRoutes);
app.use('/api/mrp', mrpRoutes);

startBackgroundRuntimes();

startService(app, 'operations-svc', 3007);
