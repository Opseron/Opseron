import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const CRM_URL = process.env["CRM_SERVICE_URL"] ?? "http://localhost:3003";

export async function activityDueWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running activity due check");

  const results = await Promise.allSettled(
    tenantIds.map((tenantId) =>
      serviceCall(`${CRM_URL}/api/crm/internal/activities/check-due`, "POST", { tenantId }),
    ),
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`Activity due check failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}
