import IORedis from "ioredis";
import { logger } from "./logger.js";

const REDIS_URL = process.env["REDIS_URL"] ?? "redis://localhost:6379";

export const redis = new IORedis(REDIS_URL, {
  maxRetriesPerRequest: null, // required by BullMQ
  enableReadyCheck: false,
  lazyConnect: true,
  retryStrategy(times) {
    if (times > 5) {
      return null; // stop retrying — warning already logged by scheduler
    }
    return Math.min(times * 500, 3000);
  },
});

redis.on("connect", () => logger.info("Redis connected"));
redis.on("error", () => {
  // Suppress repeated error logs — scheduler logs a single warning on failure
});
