export interface KafkaMessage<T = unknown> {
  topic: string;
  key: string;
  payload: T;
  schemaVersion?: string;
  eventId?: string;
  tenantId?: string;
  /** Optional correlation id for tracing across produce/consume hops. Generated when absent. */
  correlationId?: string;
}

export type MessageHandler = (msg: KafkaMessage<unknown>) => Promise<void>;

export interface KafkaClientConfig {
  brokers: string[];
  clientId: string;
}

export interface ISchemaRegistry {
  validate(topic: string, payload: unknown): { valid: boolean; errors?: string[] };
}
