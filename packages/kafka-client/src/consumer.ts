import { Kafka, EachMessagePayload } from 'kafkajs';
import type { KafkaClientConfig, KafkaMessage, MessageHandler, ISchemaRegistry } from './types.js';
import { KafkaProducer } from './producer.js';

const NOTIFICATION_SERVICE_URL =
  process.env.NOTIFICATION_SERVICE_URL ?? 'http://notification-service:3011';

const RETRY_DELAYS_MS = [1000, 2000, 4000];
const MAX_RETRIES = 3;

export class KafkaConsumer {
  private config: KafkaClientConfig;
  private schemaRegistry?: ISchemaRegistry;

  constructor(config: KafkaClientConfig, schemaRegistry?: ISchemaRegistry) {
    this.config = config;
    this.schemaRegistry = schemaRegistry;
  }

  async subscribe(
    topics: string[],
    groupId: string,
    handler: MessageHandler
  ): Promise<void> {
    const kafka = new Kafka({
      clientId: this.config.clientId,
      brokers: this.config.brokers,
    });
    const consumer = kafka.consumer({ groupId });
    await consumer.connect();

    for (const topic of topics) {
      await consumer.subscribe({ topic, fromBeginning: false });
    }

    await consumer.run({
      eachMessage: async (payload: EachMessagePayload) => {
        const { topic, message } = payload;
        const key = message.key?.toString() ?? '';
        const rawValue = message.value?.toString() ?? '{}';

        let parsedPayload: unknown;
        try {
          parsedPayload = JSON.parse(rawValue);
        } catch {
          parsedPayload = rawValue;
        }

        const kafkaMsg: KafkaMessage<unknown> = {
          topic,
          key,
          payload: parsedPayload,
          schemaVersion: message.headers?.['schemaVersion']?.toString(),
          eventId: message.headers?.['eventId']?.toString(),
          tenantId: message.headers?.['tenantId']?.toString(),
          correlationId: message.headers?.['correlationId']?.toString(),
        };

        await this.handleWithRetry(kafkaMsg, handler);
      },
    });
  }

  private async handleWithRetry(
    msg: KafkaMessage<unknown>,
    handler: MessageHandler
  ): Promise<void> {
    let lastError: Error = new Error('Unknown error');

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        await handler(msg);
        return;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt < MAX_RETRIES - 1) {
          await sleep(RETRY_DELAYS_MS[attempt]);
        }
      }
    }

    // All retries exhausted — route to DLQ
    await this.routeToDlq(msg, lastError);
  }

  private async routeToDlq(msg: KafkaMessage<unknown>, error: Error): Promise<void> {
    const dlqTopic = `${msg.topic}.dlq`;

    try {
      const dlqProducer = new KafkaProducer(this.config, this.schemaRegistry);
      await dlqProducer.connect();
      await dlqProducer.publish({
        topic: dlqTopic,
        key: msg.key,
        payload: {
          originalMessage: msg,
          error: error.message,
          failedAt: new Date().toISOString(),
        },
      });
      await dlqProducer.disconnect();
    } catch (dlqErr) {
      console.error(`Failed to route message to DLQ topic "${dlqTopic}":`, dlqErr);
    }

    await this.notifyAdmins(msg.topic, msg.key, error.message, dlqTopic);
  }

  private async notifyAdmins(
    topic: string,
    key: string,
    error: string,
    dlqTopic: string
  ): Promise<void> {
    try {
      await fetch(`${NOTIFICATION_SERVICE_URL}/api/notifications/internal/notify-admins`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'job_failed',
          payload: { topic, key, error, dlqTopic },
        }),
      });
    } catch (notifyErr) {
      console.error('Failed to notify admins of job failure:', notifyErr);
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
