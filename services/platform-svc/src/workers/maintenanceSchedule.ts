import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const SERVICE_URL = process.env["SERVICE_SERVICE_URL"] ?? "http://localhost:3028";

export async function maintenanceScheduleWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running maintenance schedule processing");

  const results = await Promise.allSettled(
    tenantIds.map((tenantId) =>
      serviceCall(`${SERVICE_URL}/maintenance-schedules/internal/process`, "POST", { tenantId }),
    ),
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`Maintenance schedule processing failed for ${failed.length} tenant(s)`);
  }
}
