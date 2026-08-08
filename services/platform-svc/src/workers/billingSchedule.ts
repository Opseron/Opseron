import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const COMMERCE_URL = process.env["COMMERCE_SERVICE_URL"] ?? "http://localhost:3003";

/**
 * Billing schedule worker — runs hourly.
 *
 * Calls POST /internal/billing-schedules/process on commerce-service for each
 * active tenant to auto-generate invoices for due billing schedules.
 *
 * Migrated from commerce-service setInterval (task 36.4 / REQ-BE-10).
 */
export async function billingScheduleWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running billing schedule processing");

  const results = await Promise.allSettled(
    tenantIds.map((tenantId) =>
      serviceCall(`${COMMERCE_URL}/api/commerce/internal/billing-schedules/process`, "POST", { tenantId }),
    ),
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(
      `Billing schedule processing failed for ${failed.length}/${tenantIds.length} tenants`,
    );
  }
}
