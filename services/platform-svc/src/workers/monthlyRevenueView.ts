import { Job } from "bullmq";
import { serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const FINANCE_URL = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";

/**
 * Refreshes the `mv_monthly_revenue` materialized view.
 * Scheduled daily at 02:00 UTC.
 */
export async function monthlyRevenueViewWorker(_job: Job): Promise<void> {
  logger.info("Refreshing mv_monthly_revenue materialized view");
  await serviceCall(`${FINANCE_URL}/api/finance/internal/views/refresh/monthly-revenue`, "POST");
  logger.info("mv_monthly_revenue refresh complete");
}
