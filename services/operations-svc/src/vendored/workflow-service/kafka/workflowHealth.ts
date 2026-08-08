import { Kafka } from "kafkajs";
import { desc, and, eq } from "drizzle-orm";
import { db } from "../db.js";
import { workflowExecutionsTable, workflowsTable } from "../schema/index.js";

const HEALTH_TOPIC = "workflow.health";
const ALERT_COOLDOWN_MS = 60 * 60 * 1000;
const LAST_PUBLISHED = new Map<string, number>();

let producerReady = false;
let producer: ReturnType<Kafka["producer"]> | null = null;

async function getProducer() {
  if (producerReady && producer) return producer;
  const brokers = (process.env["KAFKA_BROKERS"] ?? "").split(",").map((v) => v.trim()).filter(Boolean);
  if (!brokers.length) return null;
  const kafka = new Kafka({ clientId: "workflow-health-producer", brokers });
  producer = kafka.producer();
  await producer.connect();
  producerReady = true;
  return producer;
}

export async function maybePublishWorkflowHealth(tenantId: string, workflowId: string): Promise<void> {
  const key = `${tenantId}:${workflowId}`;
  const now = Date.now();
  if ((LAST_PUBLISHED.get(key) ?? 0) + ALERT_COOLDOWN_MS > now) return;

  const wf = await db.query.workflowsTable.findFirst({
    where: and(eq(workflowsTable.id, workflowId), eq(workflowsTable.tenantId, tenantId), eq(workflowsTable.status, "active")),
  });
  if (!wf) return;

  const latest = await db.query.workflowExecutionsTable.findMany({
    where: and(eq(workflowExecutionsTable.tenantId, tenantId), eq(workflowExecutionsTable.workflowId, workflowId)),
    orderBy: [desc(workflowExecutionsTable.triggeredAt)],
    limit: 100,
  });
  const completed = latest.filter((r) => r.status === "success" || r.status === "failed");
  if (completed.length < 100) return;

  const success = completed.filter((r) => r.status === "success").length;
  const successRate = Number(((success / completed.length) * 100).toFixed(2));
  if (successRate >= 80) return;

  const kafkaProducer = await getProducer();
  if (!kafkaProducer) return;

  await kafkaProducer.send({
    topic: HEALTH_TOPIC,
    messages: [
      {
        key,
        headers: { tenantId, eventType: "workflow.health" },
        value: JSON.stringify({
          tenantId,
          workflowId,
          workflowName: wf.name,
          ownerUserId: wf.createdByUserId,
          successRate,
          evaluatedRuns: completed.length,
          timestamp: new Date().toISOString(),
        }),
      },
    ],
  });
  LAST_PUBLISHED.set(key, now);
}
