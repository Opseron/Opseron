import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const MRP_URL = process.env["MRP_SERVICE_URL"] ?? "http://localhost:3018";

export async function inventoryOptimizationWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running inventory optimization");

  const results = await Promise.allSettled(
    tenantIds.map(async (tenantId) => {
      // 7.4.1: Fetch all active inventory items
      const items = await serviceCall(
        `${MRP_URL}/api/mrp/internal/inventory/active-items?tenantId=${tenantId}`,
        "GET"
      );
      // 7.4.2 + 7.4.3: Recalculate reorder points and update (enforce >= 0)
      await serviceCall(
        `${MRP_URL}/api/mrp/internal/inventory/optimize-reorder-points`,
        "POST",
        { tenantId, items }
      );
    })
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`Inventory optimization failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}
