import app from "./app.js";
import pino from "pino";

const logger = pino({ base: { service: "launcher-service" } });
const port = Number(process.env["PORT"] ?? process.env["LAUNCHER_PORT"] ?? "3027");

app.listen(port, (err?: Error) => {
  if (err) { logger.error({ err }, "Error starting launcher-service"); process.exit(1); }
  logger.info({ port }, "launcher-service listening");
});
