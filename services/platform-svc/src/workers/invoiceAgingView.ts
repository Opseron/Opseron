import { Job } from "bullmq";
import { serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const FINANCE_URL = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";

/**
 * Refreshes the `mv_invoice_aging` materialized view.
 * Scheduled hourly.
 */
export async function invoiceAgingViewWorker(_job: Job): Promise<void> {
  logger.info("Refreshing mv_invoice_aging materialized view");
  await serviceCall(`${FINANCE_URL}/api/finance/internal/views/refresh/invoice-aging`, "POST");
  logger.info("mv_invoice_aging refresh complete");
}
