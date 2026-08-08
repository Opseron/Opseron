import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const CRM_URL = process.env["CRM_SERVICE_URL"] ?? "http://localhost:3003";

export async function churnRiskScoringWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running churn risk scoring");

  const results = await Promise.allSettled(
    tenantIds.map(async (tenantId) => {
      // 7.3.1: Fetch all active accounts
      const accounts = await serviceCall(
        `${CRM_URL}/api/crm/internal/accounts/active?tenantId=${tenantId}`,
        "GET"
      );
      // 7.3.2 + 7.3.3: Compute score from NPS + open tickets + payment history and persist
      await serviceCall(
        `${CRM_URL}/api/crm/internal/accounts/recompute-churn-risk`,
        "POST",
        { tenantId, accounts }
      );
    })
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`Churn risk scoring failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}
