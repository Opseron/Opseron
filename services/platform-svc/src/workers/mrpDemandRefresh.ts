import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const MRP_URL = process.env["MRP_SERVICE_URL"] ?? "http://localhost:3018";

export async function mrpDemandRefreshWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running MRP demand refresh");

  const results = await Promise.allSettled(
    tenantIds.map((tenantId) =>
      serviceCall(`${MRP_URL}/api/mrp/internal/mrp/refresh-demand`, "POST", { tenantId }),
    ),
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`MRP demand refresh failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}
