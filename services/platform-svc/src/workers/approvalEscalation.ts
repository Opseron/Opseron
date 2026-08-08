import { Job } from "bullmq";
import { serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const CONFIG_URL = process.env["CONFIG_SERVICE_URL"] ?? "http://localhost:3009";
const AUTH_URL = process.env["AUTH_SERVICE_URL"] ?? "http://localhost:3001";
const NOTIFICATION_URL = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";

export async function approvalEscalationWorker(_job: Job): Promise<void> {
  // Fetch all active tenants
  let tenantIds: string[];
  try {
    const data = (await serviceCall(`${AUTH_URL}/internal/tenants/active`, "GET")) as
      | { tenantIds: string[] }
      | null;
    tenantIds = data?.tenantIds ?? [];
  } catch (err) {
    logger.warn({ err }, "[approval-escalation] Failed to fetch tenant IDs — skipping");
    return;
  }

  logger.info({ tenantCount: tenantIds.length }, "[approval-escalation] Checking timed-out approval steps");

  const results = await Promise.allSettled(
    tenantIds.map(async (tenantId) => {
      // Fetch pending instances for this tenant
      const instances = (await serviceCall(
        `${CONFIG_URL}/api/config/approval-workflows/instances`,
        "GET",
        undefined,
        { "x-tenant-id": tenantId },
      )) as Array<{
        id: string;
        tenantId: string;
        workflowId: string;
        entityType: string;
        entityId: string;
        requestedByUserId: string;
        currentStepOrder: number;
        status: string;
        currentStepDeadline: string | null;
      }> | null;

      if (!instances) return;

      const now = Date.now();
      const timedOut = instances.filter(
        (i) =>
          i.tenantId === tenantId &&
          i.status === "pending" &&
          i.currentStepDeadline &&
          new Date(i.currentStepDeadline).getTime() < now,
      );

      if (timedOut.length === 0) return;

      logger.info(
        { tenantId, count: timedOut.length },
        "[approval-escalation] Escalating timed-out instances",
      );

      await Promise.allSettled(
        timedOut.map(async (instance) => {
          try {
            // Escalate the instance via the config-service route
            await serviceCall(
              `${CONFIG_URL}/api/config/approval-workflows/instances/${instance.id}/escalate`,
              "POST",
              { comment: "Auto-escalated: approval step timed out" },
              { "x-tenant-id": tenantId },
            );

            // Notify the requester
            await serviceCall(`${NOTIFICATION_URL}/api/notifications/emit`, "POST", {
              type: "approval_escalated",
              userId: instance.requestedByUserId,
              title: "Approval Escalated",
              entityType: instance.entityType,
              entityId: instance.entityId,
              routingUrl: `/approval-workflows/instances/${instance.id}`,
              payload: {
                instanceId: instance.id,
                entityType: instance.entityType,
                entityId: instance.entityId,
                stepOrder: instance.currentStepOrder,
              },
            }).catch((err: unknown) =>
              logger.warn({ err }, "[approval-escalation] Failed to send escalation notification"),
            );
          } catch (err) {
            logger.warn({ err, instanceId: instance.id }, "[approval-escalation] Failed to escalate instance");
          }
        }),
      );
    }),
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`[approval-escalation] Failed for ${failed.length} tenant(s)`);
  }
}
