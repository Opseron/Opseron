import app from "./app.js";
import pino from "pino";
import { startWorkflowKafkaConsumer } from "./kafka/workflowKafkaConsumer.js";
import { checkContractExpiry } from "./jobs/contractExpiryCheck.js";

const logger = pino({ base: { service: "workflow-service" } });
const port = Number(process.env["PORT"] ?? process.env["WORKFLOW_PORT"] ?? "3012");
app.listen(port, (err?: Error) => {
  if (err) {
    logger.error({ err }, "Error starting workflow-service");
    process.exit(1);
  }
  logger.info({ port }, "workflow-service listening");

  // Start Kafka consumer for cross-service event triggers (non-blocking)
  if (process.env["KAFKA_BROKERS"]) {
    startWorkflowKafkaConsumer().catch(err => {
      logger.warn({ err }, "Kafka consumer failed to start — falling back to HTTP-only trigger dispatch");
    });
  }

  // Task 2.7.1 — Contract expiry check: run daily, also once on startup after 5s
  const ONE_DAY = 24 * 60 * 60 * 1000;
  setInterval(() => {
    checkContractExpiry().catch(err => logger.warn({ err }, "Contract expiry check error"));
  }, ONE_DAY);
  setTimeout(() => {
    checkContractExpiry().catch(err => logger.warn({ err }, "Contract expiry check startup error"));
  }, 5000);
});
