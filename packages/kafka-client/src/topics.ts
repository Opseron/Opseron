/**
 * Canonical Kafka topic definitions for the platform event bus.
 * Topic config auto-detects broker count — RF adapts to single-node or cluster.
 */

export interface KafkaBrokerInfo {
  brokerCount: number;
}

export const DOMAIN_TOPICS = [
  'leads',
  'opportunities',
  'quotes',
  'orders',
  'invoices',
  'payments',
  'inventory',
  'work-orders',
  'tickets',
  'contracts',
  'campaigns',
  'hr-events',
  'finance-events',
  'service-events',
  'platform.event',
  'platform.audit',
] as const;

export type DomainTopic = (typeof DOMAIN_TOPICS)[number];

export const DLQ_SUFFIX = '.dlq';

export function dlqTopic(topic: string): string {
  return `${topic}${DLQ_SUFFIX}`;
}

/** All topics including DLQ variants */
export const ALL_TOPICS: string[] = [
  ...DOMAIN_TOPICS,
  ...DOMAIN_TOPICS.map(dlqTopic),
];

export interface TopicConfig {
  topic: string;
  numPartitions: number;
  replicationFactor: number;
  configEntries: Array<{ name: string; value: string }>;
}

function resolvePartitions(brokerCount: number): number {
  if (brokerCount >= 3) return 3;
  if (brokerCount === 2) return 2;
  return 1;
}

function resolveReplicationFactor(brokerCount: number): number {
  return Math.min(brokerCount, 3);
}

function resolveMinISR(replicationFactor: number): number {
  return Math.max(1, Math.min(replicationFactor - 1, 2));
}

/** Topic config adapted to available brokers */
export function buildTopicConfig(topic: string, brokerInfo?: KafkaBrokerInfo): TopicConfig {
  const brokerCount = brokerInfo?.brokerCount ?? 1;
  const rf = resolveReplicationFactor(brokerCount);
  const partitions = resolvePartitions(brokerCount);
  const minISR = resolveMinISR(rf);

  return {
    topic,
    numPartitions: partitions,
    replicationFactor: rf,
    configEntries: [
      { name: 'min.insync.replicas', value: String(minISR) },
      { name: 'retention.ms', value: '604800000' }, // 7 days
      { name: 'cleanup.policy', value: 'delete' },
    ],
  };
}

export function buildTopicConfigs(brokerInfo?: KafkaBrokerInfo): TopicConfig[] {
  return ALL_TOPICS.map((topic) => buildTopicConfig(topic, brokerInfo));
}

/** Legacy — kept for backward compat, assumes 3-broker cluster */
export const TOPIC_CONFIGS: TopicConfig[] = buildTopicConfigs({ brokerCount: 3 });
