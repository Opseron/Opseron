import { Job } from "bullmq";
import { serviceCall } from "../serviceCall.js";
import { logger } from "../logger.js";

const NOTIFICATION_URL = process.env["NOTIFICATION_SERVICE_URL"] ?? "http://localhost:3010";

export async function dailyDigestWorker(_job: Job): Promise<void> {
  logger.info("Running daily notification digest delivery");

  try {
    await serviceCall(`${NOTIFICATION_URL}/api/notifications/internal/digest/send`, "POST", {
      digestDate: new Date().toISOString().slice(0, 10),
    });
    logger.info("Daily digest delivery triggered");
  } catch (err) {
    logger.error({ err }, "Daily digest delivery failed");
    throw err;
  }
}
