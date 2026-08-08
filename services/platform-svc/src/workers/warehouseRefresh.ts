import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const SELF_URL = process.env["PLATFORM_SERVICE_URL"] ?? "http://localhost:3009";

export async function warehouseRefreshWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running scheduled warehouse refresh");

  const results = await Promise.allSettled(
    tenantIds.map((tenantId) =>
      serviceCall(`${SELF_URL}/api/reports/internal/warehouse/refresh-all`, "POST", { tenantId }),
    ),
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`Warehouse refresh failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}
