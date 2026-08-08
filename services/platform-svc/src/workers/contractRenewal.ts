import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const COMMERCE_URL = process.env["COMMERCE_SERVICE_URL"] ?? "http://localhost:3003";
const HR_URL = process.env["HR_SERVICE_URL"] ?? "http://localhost:3010";

export async function contractRenewalWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running contract renewal check");

  const commerceResults = await Promise.allSettled(
    tenantIds.map((tenantId) =>
      serviceCall(`${COMMERCE_URL}/api/commerce/internal/contracts/check-renewals`, "POST", { tenantId }),
    ),
  );

  // Also check HR employee contracts expiring within 30 days
  const hrResults = await Promise.allSettled(
    tenantIds.map((tenantId) =>
      serviceCall(`${HR_URL}/api/hr/internal/check-expiring-contracts`, "POST", { tenantId }),
    ),
  );

  const failed = [
    ...commerceResults.filter((r) => r.status === "rejected"),
    ...hrResults.filter((r) => r.status === "rejected"),
  ];
  if (failed.length > 0) {
    throw new Error(`Contract renewal check failed for ${failed.length} tenant(s)`);
  }
}
