import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const SALES_URL =
  process.env["QUOTATION_SERVICE_URL"] ??
  process.env["LEAD_SERVICE_URL"] ??
  "http://localhost:3003";

export async function quoteExpiryWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running quote expiry check");

  const expiredResults = await Promise.allSettled(
    tenantIds.map((tenantId) =>
      serviceCall(`${SALES_URL}/api/quotations/internal/check-expiry`, "POST", { tenantId }),
    ),
  );

  const reminderResults = await Promise.allSettled(
    tenantIds.map((tenantId) =>
      serviceCall(`${SALES_URL}/api/quotations/internal/check-expiry-reminders`, "POST", { tenantId }),
    ),
  );

  const failed = [
    ...expiredResults.filter((r) => r.status === "rejected"),
    ...reminderResults.filter((r) => r.status === "rejected"),
  ];
  if (failed.length > 0) {
    throw new Error(`Quote expiry/reminder check failed for ${failed.length} tenant(s)`);
  }
}
