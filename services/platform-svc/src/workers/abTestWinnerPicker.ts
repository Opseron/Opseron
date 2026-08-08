import { Job } from "bullmq";
import { serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const MARKETING_URL = process.env["MARKETING_SERVICE_URL"] ?? "http://localhost:3003";

export async function abTestWinnerPickerWorker(_job: Job): Promise<void> {
  const result = (await serviceCall(
    `${MARKETING_URL}/api/marketing/internal/ab-tests/pick-winners`,
    "POST",
    {},
  )) as { processed?: number } | null;
  logger.info({ processed: result?.processed ?? 0 }, "A/B winner picker run completed");
}
