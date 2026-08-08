import { Kafka } from 'kafkajs';
import { buildTopicConfigs } from './topics.js';

/**
 * Creates all platform Kafka topics with config adapted to broker count.
 * Safe to run multiple times — skips topics that already exist.
 */
export async function createPlatformTopics(brokers: string[]): Promise<void> {
  const kafka = new Kafka({ clientId: 'platform-admin', brokers });
  const admin = kafka.admin();

  await admin.connect();
  try {
    const brokerIds = await admin.describeCluster();
    const brokerCount = brokerIds.brokers?.length ?? 1;
    const configs = buildTopicConfigs({ brokerCount });

    const existing = new Set(await admin.listTopics());
    const toCreate = configs.filter(t => !existing.has(t.topic));

    if (toCreate.length === 0) {
      console.log('[kafka-admin] All topics already exist');
      return;
    }

    await admin.createTopics({ topics: toCreate, waitForLeaders: true });
    console.log(
      `[kafka-admin] Created ${toCreate.length} topics (RF=${toCreate[0]?.replicationFactor ?? '?'}, ${brokerCount} broker(s)):`,
      toCreate.map(t => t.topic),
    );
  } finally {
    await admin.disconnect();
  }
}
