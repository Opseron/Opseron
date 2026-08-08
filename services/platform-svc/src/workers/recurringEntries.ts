import { Job } from "bullmq";
import { serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const FINANCE_URL = process.env["FINANCE_SERVICE_URL"] ?? "http://localhost:3015";

export async function recurringEntriesWorker(_job: Job): Promise<void> {
  logger.info("Processing recurring journal entries");

  const result = await serviceCall(
    `${FINANCE_URL}/api/finance/internal/process-recurring-entries`,
    "POST",
    {},
  );

  logger.info(result, "Recurring entries processing complete");
}
