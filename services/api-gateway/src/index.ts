import app from "./app.js";
import { logger } from "./logger.js";
import { connectRedis } from "./redis.js";

const rawPort = process.env["PORT"] ?? process.env["GATEWAY_PORT"] ?? "3000";
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

// Connect Redis for BFF caching (non-fatal if unavailable)
connectRedis().catch(() => {
  logger.warn("Redis connection failed — BFF caching disabled");
});

const server = app.listen(port, (err?: Error) => {
  if (err) {
    logger.error({ err }, "Error starting API Gateway");
    process.exit(1);
  }
  logger.info({ port }, "Opseron API Gateway listening");
});

server.setMaxListeners(50); // Prevent MaxListenersExceededWarning on the http.Server
