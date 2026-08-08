import { Job } from "bullmq";
import { serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const MARKETING_URL = process.env["MARKETING_SERVICE_URL"] ?? "http://localhost:3003";
const BATCH_SIZE = 100;

/**
 * campaignExecution worker — processes the campaign send queue in batches of 100.
 * Runs every 2 minutes to drain pending queue entries across all active campaigns.
 */
export async function campaignExecutionWorker(_job: Job): Promise<void> {
  logger.info("Running campaign execution batch");

  const result = (await serviceCall(
    `${MARKETING_URL}/api/marketing/internal/campaigns/process-send-queue`,
    "POST",
    { batchSize: BATCH_SIZE },
  )) as { processed: number; succeeded: number; failed: number } | null;

  const processed = result?.processed ?? 0;
  const succeeded = result?.succeeded ?? 0;
  const failed = result?.failed ?? 0;

  logger.info({ processed, succeeded, failed }, "Campaign execution batch complete");

  if (failed > 0 && succeeded === 0 && processed > 0) {
    throw new Error(`Campaign execution: all ${failed} sends failed in this batch`);
  }
}
