import app from "./app.js"; import pino from "pino";
const logger = pino({ base: { service: "project-service" } });
const port = Number(process.env["PORT"] ?? process.env["PROJECT_PORT"] ?? "3007");
app.listen(port, (err?: Error) => { if (err) { logger.error({ err }, "Error"); process.exit(1); } logger.info({ port }, "project-service listening"); });
