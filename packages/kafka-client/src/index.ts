export { KafkaProducer } from './producer.js';
export { KafkaConsumer } from './consumer.js';
export type { KafkaMessage, MessageHandler, KafkaClientConfig, ISchemaRegistry } from './types.js';
export { DOMAIN_TOPICS, ALL_TOPICS, TOPIC_CONFIGS, dlqTopic, buildTopicConfig } from './topics.js';
export type { DomainTopic, TopicConfig } from './topics.js';
export { createPlatformTopics } from './admin.js';
