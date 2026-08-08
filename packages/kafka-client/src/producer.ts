import { Kafka, Producer } from 'kafkajs';
import { randomUUID } from 'node:crypto';
import type { KafkaClientConfig, KafkaMessage, ISchemaRegistry } from './types.js';

export class KafkaProducer {
  private producer: Producer;
  private schemaRegistry?: ISchemaRegistry;

  constructor(config: KafkaClientConfig, schemaRegistry?: ISchemaRegistry) {
    const kafka = new Kafka({
      clientId: config.clientId,
      brokers: config.brokers,
    });
    this.producer = kafka.producer();
    this.schemaRegistry = schemaRegistry;
  }

  async connect(): Promise<void> {
    await this.producer.connect();
  }

  async disconnect(): Promise<void> {
    await this.producer.disconnect();
  }

  async publish<T>(msg: KafkaMessage<T>): Promise<void> {
    if (this.schemaRegistry) {
      const result = this.schemaRegistry.validate(msg.topic, msg.payload);
      if (!result.valid) {
        throw new Error(
          `Schema validation failed for topic "${msg.topic}": ${result.errors?.join(', ') ?? 'unknown error'}`
        );
      }
    }

    const correlationId = msg.correlationId ?? randomUUID();

    await this.producer.send({
      topic: msg.topic,
      messages: [
        {
          key: msg.key,
          value: JSON.stringify(msg.payload),
          headers: {
            ...(msg.schemaVersion ? { schemaVersion: msg.schemaVersion } : {}),
            ...(msg.eventId ? { eventId: msg.eventId } : {}),
            ...(msg.tenantId ? { tenantId: msg.tenantId } : {}),
            correlationId,
          },
        },
      ],
    });
  }
}
