import app from "./app.js";
import pino from "pino";

const logger = pino({ base: { service: "service-service" } });
const port = Number(process.env["PORT"] ?? process.env["SERVICE_PORT"] ?? "3028");

app.listen(port, (err?: Error) => {
  if (err) { logger.error({ err }, "Error starting service-service"); process.exit(1); }
  logger.info({ port }, "service-service listening");
});
