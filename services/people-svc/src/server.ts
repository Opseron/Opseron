import { initTracing } from '@Opseron/shared/tracing.js';
initTracing('people-svc');

import { createServiceApp, startService } from '@Opseron/shared/createService.js';
import { requestMetricsMiddleware } from '@Opseron/shared/observability.js';

import collabRoutes from './routes/collab/index.js';
import notificationRoutes from './routes/notifications/index.js';
import hrRoutes from './routes/hr/index.js';
import userRoutes from './routes/users/index.js';
import { startNotificationKafkaConsumer } from './kafka/notificationKafkaConsumer.js';
import { startPlatformEventConsumer } from './consumers/platformEventConsumer.js';

const app = createServiceApp('people-svc');
app.use(requestMetricsMiddleware('people-svc'));

app.use('/api/collaboration', collabRoutes);
app.use('/api/collab', collabRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/hr', hrRoutes);
app.use('/api/users', userRoutes);

// Kafka consumers — gated on KAFKA_BROKERS so the HTTP surface still boots when
// brokers are not configured (mirrors operations-svc/src/background.ts).
if (process.env['KAFKA_BROKERS']) {
  startNotificationKafkaConsumer().catch(err => {
    console.warn('[people-svc] Notification Kafka consumer failed to start:', err);
  });
  startPlatformEventConsumer();
} else {
  console.warn('[people-svc] KAFKA_BROKERS not set — Kafka consumers not started');
}

startService(app, 'people-svc', 3010);
