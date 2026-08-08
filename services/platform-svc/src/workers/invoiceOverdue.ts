import { Job } from "bullmq";
import { getActiveTenantIds, serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const FINANCE_URL = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";

export async function invoiceOverdueWorker(_job: Job): Promise<void> {
  const tenantIds = await getActiveTenantIds();
  logger.info({ tenantCount: tenantIds.length }, "Running invoice overdue check");

  const results = await Promise.allSettled(
    tenantIds.map((tenantId) =>
      serviceCall(`${FINANCE_URL}/api/finance/internal/invoices/check-overdue`, "POST", { tenantId }),
    ),
  );

  const failed = results.filter((r) => r.status === "rejected");
  if (failed.length > 0) {
    throw new Error(`Invoice overdue check failed for ${failed.length}/${tenantIds.length} tenants`);
  }
}
