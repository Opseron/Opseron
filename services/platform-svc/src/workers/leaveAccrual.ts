import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const HR_URL = process.env["HR_SERVICE_URL"] ?? "http://localhost:3010";

export async function leaveAccrualWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running leave accrual processing");

  const results = await Promise.allSettled(
    tenantIds.map((tenantId) =>
      serviceCall(`${HR_URL}/api/hr/internal/leave-accrual/process`, "POST", { tenantId }),
    ),
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`Leave accrual failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}
