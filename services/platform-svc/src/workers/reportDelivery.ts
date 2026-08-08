import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const REPORTS_URL = process.env["REPORTS_SERVICE_URL"] ?? "http://localhost:3009";

export async function reportDeliveryWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running scheduled report delivery");

  const results = await Promise.allSettled(
    tenantIds.map((tenantId) =>
      serviceCall(`${REPORTS_URL}/api/reports/internal/reports/deliver-scheduled`, "POST", { tenantId }),
    ),
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`Report delivery failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}
