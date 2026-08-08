import { Job } from "bullmq";
import { serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const CRM_URL = process.env["CRM_SERVICE_URL"] ?? "http://localhost:3003";

/**
 * Refreshes the `mv_pipeline_value` materialized view.
 * Scheduled every 15 minutes.
 */
export async function pipelineValueViewWorker(_job: Job): Promise<void> {
  logger.info("Refreshing mv_pipeline_value materialized view");
  await serviceCall(`${CRM_URL}/api/crm/internal/views/refresh/pipeline-value`, "POST");
  logger.info("mv_pipeline_value refresh complete");
}
