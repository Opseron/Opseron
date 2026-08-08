import { diag, DiagConsoleLogger, DiagLogLevel } from '@opentelemetry/api';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { IORedisInstrumentation } from '@opentelemetry/instrumentation-ioredis';
import { KafkaJsInstrumentation } from '@opentelemetry/instrumentation-kafkajs';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { resourceFromAttributes } from '@opentelemetry/resources';

import { NodeSDK, tracing } from '@opentelemetry/sdk-node';
const BatchSpanProcessor = tracing.BatchSpanProcessor;
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';
const ATTR_DEPLOYMENT_ENVIRONMENT = 'deployment.environment';

let sdk: NodeSDK | null = null;

const OTEL_ENDPOINT =
  process.env['OTEL_EXPORTER_OTLP_ENDPOINT'] ??
  'http://otel-collector:4318/v1/traces';

export function initTracing(serviceName: string): void {
  if (process.env['OTEL_ENABLED'] !== 'true') {
    diag.setLogger(
      new DiagConsoleLogger(),
      DiagLogLevel.WARN,
    );
    diag.warn(
      `OTEL_ENABLED is not set to "true" — tracing is disabled for ${serviceName}`,
    );
    return;
  }

  diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.INFO);
  diag.info(
    `Initializing OpenTelemetry tracing for ${serviceName} — exporting to ${OTEL_ENDPOINT}`,
  );

  const resource = resourceFromAttributes({
    [ATTR_SERVICE_NAME]: serviceName,
    [ATTR_SERVICE_VERSION]:
      process.env['SERVICE_VERSION'] ?? '1.0.0',
    [ATTR_DEPLOYMENT_ENVIRONMENT]:
      process.env['NODE_ENV'] ?? 'development',
  });

  const traceExporter = new OTLPTraceExporter({
    url: OTEL_ENDPOINT,
    concurrencyLimit: 10,
    timeoutMillis: 5000,
  });

  sdk = new NodeSDK({
    resource,
    spanProcessor: new BatchSpanProcessor(traceExporter, {
      maxQueueSize: 2048,
      maxExportBatchSize: 512,
      scheduledDelayMillis: 1000,
      exportTimeoutMillis: 30000,
    }),
    instrumentations: [
      new HttpInstrumentation({
        requestHook: (span, request) => {
          const url = (request as { url?: string }).url;
          if (url) {
            span.setAttribute('http.url', url);
          }
        },
        ignoreIncomingRequestHook: (request) => {
          const url = (request as { url?: string }).url ?? '';
          return url === '/healthz' || url === '/metrics';
        },
      }),
      new ExpressInstrumentation(),
      new PgInstrumentation({
        enhancedDatabaseReporting: false,
      }),
      new IORedisInstrumentation({
        requestHook: (span, data) => {
          span.setAttribute('db.redis.command', data.cmdName);
        },
      }),
      new KafkaJsInstrumentation(),
    ],
  });

  sdk.start();

  process.on('SIGTERM', () => {
    shutdown();
  });

  process.on('SIGINT', () => {
    shutdown();
  });

  process.on('uncaughtException', (err) => {
    diag.error(`Uncaught exception in ${serviceName}: ${err.message}`);
    shutdown();
  });
}

async function shutdown(): Promise<void> {
  if (!sdk) {
    return;
  }

  try {
    diag.info('Shutting down OpenTelemetry SDK — flushing spans...');
    const shutdownPromise = sdk.shutdown();
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error('OTel shutdown timed out after 5s')),
        5000,
      ),
    );
    await Promise.race([shutdownPromise, timeout]);
    diag.info('OpenTelemetry SDK shut down successfully');
  } catch (err) {
    diag.error('Error shutting down OpenTelemetry SDK', err);
  } finally {
    sdk = null;
  }
}
