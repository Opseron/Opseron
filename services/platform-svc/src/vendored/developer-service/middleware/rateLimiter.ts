import { Request, Response, NextFunction } from "express";
import { eq, and } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db } from "../db.js";
import {
  developerApiKeysTable,
  developerApiKeyRateLimitsTable,
  developerApiKeyUsageTable,
} from "../schema/index.js";

// In-memory sliding window rate limiter for API keys
// Tracks request timestamps per apiKeyId using a Map<string, number[]>
const requestTimestamps = new Map<string, number[]>();

const WINDOW_MS = 60_000; // 60-second sliding window
const DEFAULT_RPM = 60;

/**
 * Rate limiting middleware for API key-authenticated routes.
 * Uses a 60-second sliding window tracked in memory.
 * On limit exceeded: returns 429 with Retry-After header.
 * On success: records usage in developerApiKeyUsageTable and calls next().
 */
export async function rateLimitApiKey(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const rawKey = req.headers["x-api-key"] as string | undefined;

  // If no API key header, skip rate limiting (let auth middleware handle it)
  if (!rawKey) {
    next();
    return;
  }

  // Two-step lookup: find candidates by keyPrefix, then bcrypt-compare
  const prefix = rawKey.slice(0, 12);
  const candidates = await db
    .select({
      id: developerApiKeysTable.id,
      tenantId: developerApiKeysTable.tenantId,
      keyHash: developerApiKeysTable.keyHash,
      isRevoked: developerApiKeysTable.isRevoked,
      expiresAt: developerApiKeysTable.expiresAt,
    })
    .from(developerApiKeysTable)
    .where(eq(developerApiKeysTable.keyPrefix, prefix));

  let matchedKey: (typeof candidates)[0] | undefined;
  for (const candidate of candidates) {
    const match = await bcrypt.compare(rawKey, candidate.keyHash);
    if (match) {
      matchedKey = candidate;
      break;
    }
  }

  if (!matchedKey || matchedKey.isRevoked) {
    // Let downstream auth handle invalid/revoked keys
    next();
    return;
  }

  if (matchedKey.expiresAt && matchedKey.expiresAt < new Date()) {
    next();
    return;
  }

  const apiKeyId = matchedKey.id;
  const tenantId = matchedKey.tenantId;

  // Fetch rate limit (default 60 rpm)
  const [rateLimitRow] = await db
    .select({ requestsPerMinute: developerApiKeyRateLimitsTable.requestsPerMinute })
    .from(developerApiKeyRateLimitsTable)
    .where(
      and(
        eq(developerApiKeyRateLimitsTable.apiKeyId, apiKeyId),
        eq(developerApiKeyRateLimitsTable.tenantId, tenantId),
      ),
    );

  const limit = rateLimitRow?.requestsPerMinute ?? DEFAULT_RPM;
  const now = Date.now();
  const windowStart = now - WINDOW_MS;

  // Prune timestamps older than the window
  const timestamps = requestTimestamps.get(apiKeyId) ?? [];
  const pruned = timestamps.filter((t) => t > windowStart);

  if (pruned.length >= limit) {
    // Compute Retry-After: seconds until the oldest timestamp exits the window
    const oldest = pruned[0]!;
    const retryAfterMs = oldest + WINDOW_MS - now;
    const retryAfterSecs = Math.ceil(retryAfterMs / 1000);

    res.setHeader("Retry-After", String(retryAfterSecs));
    res.status(429).json({
      error: "RATE_LIMIT_EXCEEDED",
      retryAfter: retryAfterSecs,
    });
    return;
  }

  // Record the new timestamp
  pruned.push(now);
  requestTimestamps.set(apiKeyId, pruned);

  // Insert usage row (fire-and-forget, don't block the request)
  const endpoint = req.path;
  db.insert(developerApiKeyUsageTable)
    .values({
      tenantId,
      apiKeyId,
      endpoint,
      httpStatus: 200, // placeholder; actual status recorded after response
      recordedAt: new Date(now),
    })
    .catch((err: unknown) => {
      console.error("[rateLimitApiKey] Failed to record usage:", err);
    });

  next();
}
