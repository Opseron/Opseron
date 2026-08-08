import { Job } from "bullmq";
import { serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const PROCUREMENT_URL = process.env["PROCUREMENT_SERVICE_URL"] ?? "http://localhost:3015";

/**
 * Refreshes the `mv_stock_valuation` materialized view.
 * Scheduled daily at 03:00 UTC.
 */
export async function stockValuationViewWorker(_job: Job): Promise<void> {
  logger.info("Refreshing mv_stock_valuation materialized view");
  await serviceCall(`${PROCUREMENT_URL}/api/procurement/internal/views/refresh/stock-valuation`, "POST");
  logger.info("mv_stock_valuation refresh complete");
}
