import { Request, Response, NextFunction } from "express";
import { invalidateCachePattern, RESOURCE_CACHE_PATTERNS } from "./cache.js";
import { logger } from "../logger.js";

/**
 * Determine which resource type a path belongs to.
 * Returns null if the path doesn't map to a known BFF-cached resource.
 */
function getResourceType(path: string): string | null {
  if (path.startsWith("/finance") || path.startsWith("/bff/finance")) return "finance";
  if (path.startsWith("/crm") || path.startsWith("/accounts") || path.startsWith("/contacts") || path.startsWith("/opportunities")) return "crm";
  if (path.startsWith("/tickets")) return "ticket";
  if (path.startsWith("/projects")) return "project";
  if (path.startsWith("/procurement")) return "procurement";
  return null;
}

/**
 * Cache invalidation middleware.
 * On successful write operations (POST/PATCH/PUT/DELETE), invalidates BFF cache
 * keys for the affected resource type.
 */
export function cacheInvalidationMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const method = req.method?.toUpperCase();
  const isWrite = ["POST", "PATCH", "PUT", "DELETE"].includes(method ?? "");

  if (!isWrite) {
    return next();
  }

  const resourceType = getResourceType(req.path);
  if (!resourceType) {
    return next();
  }

  // Intercept response to invalidate cache only on success
  const originalJson = res.json.bind(res);
  res.json = (body: unknown): Response => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const patterns = RESOURCE_CACHE_PATTERNS[resourceType] ?? [];
      if (patterns.length > 0) {
        Promise.all(patterns.map((pattern) => invalidateCachePattern(pattern)))
          .then((counts) => {
            const total = counts.reduce((a, b) => a + b, 0);
            if (total > 0) {
              logger.info(
                { resourceType, patterns, deletedKeys: total },
                "BFF cache invalidated after write",
              );
            }
          })
          .catch((err) => {
            logger.warn({ err, resourceType }, "Cache invalidation error (non-fatal)");
          });
      }
    }
    return originalJson(body);
  };

  next();
}
