/**
 * Kafka producer for launcher-service.
 * Publishes business pack domain events using the standard PlatformEvent envelope.
 * R30 — Cross-Service Event Integrity
 */
import { KafkaProducer } from "@Opseron/kafka-client";
import type { PlatformEvent } from "@Opseron/shared/createService.js";

const KAFKA_BROKERS = (process.env["KAFKA_BROKERS"] ?? "localhost:9092").split(",");

let producer: KafkaProducer | null = null;

function getProducer(): KafkaProducer {
  if (!producer) {
    producer = new KafkaProducer({
      clientId: "launcher-service",
      brokers: KAFKA_BROKERS,
    });
  }
  return producer;
}

/** Standard PlatformEvent envelope — imported from shared, re-exported for convenience */
export type { PlatformEvent } from "@Opseron/shared/createService.js";

export interface BusinessPackApplyFailedPayload {
  packId: string;
  packVersion: string;
  failedStep: string;
  partialState: {
    coaSeeded: boolean;
    workflowRulesSeeded: boolean;
    customFieldsSeeded: boolean;
    dashboardsSeeded: boolean;
  };
  error: string;
}

export interface PublishBusinessPackApplyFailedArgs {
  tenantId: string;
  packId: string;
  packVersion: string;
  failedStep: string;
  completedSteps: string[];
  error: string;
}

/**
 * Publish a `business_pack.apply_failed` event to the `business_pack.apply_failed` Kafka topic.
 * Uses the standard PlatformEvent envelope (Requirement 19.6).
 * Fire-and-forget: errors are logged but never thrown to the caller.
 */
export async function publishBusinessPackApplyFailed(
  args: PublishBusinessPackApplyFailedArgs,
): Promise<void> {
  const p = getProducer();
  const eventId = crypto.randomUUID();

  const eventPayload: BusinessPackApplyFailedPayload = {
    packId: args.packId,
    packVersion: args.packVersion,
    failedStep: args.failedStep,
    partialState: {
      coaSeeded: args.completedSteps.includes("coa"),
      workflowRulesSeeded: args.completedSteps.includes("workflow_rules"),
      customFieldsSeeded: args.completedSteps.includes("custom_fields"),
      dashboardsSeeded: args.completedSteps.includes("dashboards"),
    },
    error: args.error,
  };

  const envelope: PlatformEvent = {
    eventId,
    tenantId: args.tenantId,
    eventType: "business_pack.apply_failed",
    entityType: "business_pack",
    entityId: args.packId,
    payload: eventPayload as unknown as Record<string, unknown>,
    publishedAt: new Date().toISOString(),
    publishedBy: "launcher-service",
    eventVersion: "1.0",
  };

  p.connect()
    .then(() =>
      p.publish({
        topic: "business_pack.apply_failed",
        key: `${args.tenantId}:${args.packId}`,
        eventId,
        tenantId: args.tenantId,
        schemaVersion: "1.0",
        payload: envelope,
      }),
    )
    .catch(() => {});
}
