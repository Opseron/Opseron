import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const MARKETING_URL = process.env["MARKETING_SERVICE_URL"] ?? "http://localhost:3003";

export async function leadScoreRecomputeWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running lead score recompute");

  const results = await Promise.allSettled(
    tenantIds.map((tenantId) =>
      serviceCall(`${MARKETING_URL}/api/marketing/internal/lead-scores/recompute-recent`, "POST", { tenantId }),
    ),
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`Lead score recompute failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}
