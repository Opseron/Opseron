import { Job } from "bullmq";
import { randomUUID } from "node:crypto";
import { KafkaProducer } from "@Opseron/kafka-client";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const NOTIFICATION_URL = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";
const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");

let producer: KafkaProducer | null = null;

function getProducer(): KafkaProducer {
  if (!producer) {
    producer = new KafkaProducer({
      clientId: "job-service",
      brokers: KAFKA_BROKERS,
    });
  }
  return producer;
}

export async function notificationArchiveWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running notification archive job");

  if (tenantIds.length === 0) {
    return;
  }

  const kafka = getProducer();
  await kafka.connect();

  try {
    const results = await Promise.allSettled(
      tenantIds.map(async (tenantId) => {
        const archiveResult = (await serviceCall(
          `${NOTIFICATION_URL}/api/notifications/internal/archive-old`,
          "POST",
          { tenantId },
          { "x-tenant-id": tenantId },
        )) as { tenantId: string; archivedCount: number; ranAt: string } | null;

        const archivedCount = Number(archiveResult?.archivedCount ?? 0);
        const ranAt = archiveResult?.ranAt ?? new Date().toISOString();
        logger.info({ tenantId, archivedCount, ranAt }, "Archived stale notifications");

        await kafka.publish({
          topic: "notification.archived",
          key: tenantId,
          eventId: randomUUID(),
          tenantId,
          payload: {
            tenantId,
            archivedCount,
            ranAt,
          },
        });
      }),
    );

    const failed = results.filter((result) => result.status === "rejected");
    if (failed.length > 0) {
      throw new Error(`Notification archive failed for ${failed.length}/${tenantIds.length} tenants`);
    }
  } finally {
    await kafka.disconnect().catch(() => undefined);
  }
}
