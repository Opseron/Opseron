import { Request, Response, NextFunction } from "express";
import { getRedisClient } from "../redis.js";

/**
 * Build a cache key from tenantId + path + sorted query params.
 */
function buildCacheKey(req: Request): string {
  const tenantId = String(req.headers["x-tenant-id"] ?? "anon");
  const branchId = String(req.headers["x-branch-id"] ?? "all");
  const path = req.path;
  const queryParts = Object.entries(req.query as Record<string, string>)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  return `bff:${tenantId}:${branchId}:${path}${queryParts ? `?${queryParts}` : ""}`;
}

/**
 * Redis caching middleware with configurable TTL (seconds).
 * - On cache hit: returns cached JSON immediately.
 * - On cache miss: calls next(), intercepts the response, caches it, then sends.
 * - If Redis is unavailable: passes through without caching.
 */
export function cacheMiddleware(ttlSeconds: number) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const redis = getRedisClient();
    const cacheKey = buildCacheKey(req);

    // Try cache hit
    if (redis) {
      try {
        const cached = await redis.get(cacheKey);
        if (cached) {
          res.setHeader("X-Cache", "HIT");
          res.setHeader("Content-Type", "application/json");
          res.send(cached);
          return;
        }
      } catch {
        // Redis error — fall through to upstream
      }
    }

    // Cache miss — intercept response to cache it
    const originalJson = res.json.bind(res);
    res.json = (body: unknown): Response => {
      // Only cache successful responses
      if (redis && res.statusCode >= 200 && res.statusCode < 300) {
        const serialized = JSON.stringify(body);
        redis.setex(cacheKey, ttlSeconds, serialized).catch(() => {
          // Ignore Redis write errors
        });
      }
      res.setHeader("X-Cache", "MISS");
      return originalJson(body);
    };

    next();
  };
}

/**
 * Invalidate all cache keys matching a pattern.
 * Uses Redis SCAN to avoid blocking with KEYS.
 */
export async function invalidateCachePattern(pattern: string): Promise<number> {
  const redis = getRedisClient();
  if (!redis) return 0;

  let cursor = "0";
  let deleted = 0;
  do {
    const [nextCursor, keys] = await redis.scan(cursor, "MATCH", pattern, "COUNT", 100);
    cursor = nextCursor;
    if (keys.length > 0) {
      await redis.del(...keys);
      deleted += keys.length;
    }
  } while (cursor !== "0");

  return deleted;
}

/**
 * Map of resource types to BFF cache key patterns.
 * Used by cache invalidation on write operations.
 */
export const RESOURCE_CACHE_PATTERNS: Record<string, string[]> = {
  finance: ["bff:*:/bff/finance-overview*", "bff:*:/bff/dashboard*"],
  crm: ["bff:*:/bff/crm-pipeline*", "bff:*:/bff/dashboard*"],
  ticket: ["bff:*:/bff/dashboard*"],
  project: ["bff:*:/bff/project-board*", "bff:*:/bff/dashboard*"],
  procurement: ["bff:*:/bff/procurement-dashboard*"],
};
