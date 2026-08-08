import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const FINANCE_URL = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";

export async function depreciationWorker(_job: Job): Promise<void> {
  const now = new Date();
  const periodYear = now.getFullYear();
  // Run for the previous month (job fires on 1st of current month)
  const periodMonth = now.getMonth() === 0 ? 12 : now.getMonth();
  const year = now.getMonth() === 0 ? periodYear - 1 : periodYear;

  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length, periodYear: year, periodMonth }, "Running depreciation");

  const results = await Promise.allSettled(
    tenantIds.map((tenantId) =>
      serviceCall(`${FINANCE_URL}/api/finance/internal/fixed-assets/run-depreciation`, "POST", {
        tenantId,
        periodYear: year,
        periodMonth,
      }),
    ),
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`Depreciation failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}
