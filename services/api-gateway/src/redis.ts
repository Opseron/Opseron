import IORedis from "ioredis";
import { logger } from "./logger.js";

const REDIS_URL = process.env["REDIS_URL"] ?? "redis://localhost:6379";

let redisClient: IORedis | null = null;

export function getRedisClient(): IORedis | null {
  return redisClient;
}

export async function connectRedis(): Promise<void> {
  try {
    const client = new IORedis(REDIS_URL, {
      maxRetriesPerRequest: 1,
      enableReadyCheck: false,
      lazyConnect: true,
      retryStrategy(times: number) {
        if (times > 3) return null;
        return Math.min(times * 500, 2000);
      },
    });
    await client.connect();
    redisClient = client;
    logger.info("Redis connected (api-gateway cache)");
  } catch (err) {
    logger.warn({ err }, "Redis unavailable — BFF caching disabled, falling back to no-cache");
    redisClient = null;
  }
}
