/**
 * Feature flag helper with 60-second in-process cache.
 * REQ-BE-09 / REQ-ARCH — all services gate experimental features via this helper.
 *
 * Calls GET /config/feature-flags/:key?tenantId=:tenantId on config-service.
 * Falls back to `false` on any network or parse error so services degrade gracefully.
 */

const CONFIG_SERVICE_URL =
  process.env["CONFIG_SERVICE_URL"] ?? "http://localhost:3009";

const CACHE_TTL_MS = 60_000; // 60 seconds

interface CacheEntry {
  value: boolean;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

/**
 * Returns the boolean value of a feature flag for the given tenant.
 * Results are cached in-process for 60 seconds to avoid hammering config-service.
 *
 * @param tenantId - Tenant UUID
 * @param flagKey  - Feature flag key (e.g. "enable_new_scoring")
 * @returns `true` if the flag is enabled for the tenant, `false` otherwise
 */
export async function getFeatureFlag(
  tenantId: string,
  flagKey: string
): Promise<boolean> {
  const cacheKey = `${tenantId}:${flagKey}`;
  const now = Date.now();

  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  try {
    const url = `${CONFIG_SERVICE_URL}/feature-flags/${encodeURIComponent(flagKey)}?tenantId=${encodeURIComponent(tenantId)}`;
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(3000),
    });

    if (!res.ok) {
      cache.set(cacheKey, { value: false, expiresAt: now + CACHE_TTL_MS });
      return false;
    }

    const data = (await res.json()) as { enabled?: boolean; value?: boolean };
    const value = Boolean(data.enabled ?? data.value ?? false);

    cache.set(cacheKey, { value, expiresAt: now + CACHE_TTL_MS });
    return value;
  } catch {
    // Network error or timeout — fail open (return false) and cache the miss
    cache.set(cacheKey, { value: false, expiresAt: now + CACHE_TTL_MS });
    return false;
  }
}

/**
 * Clears the in-process feature flag cache.
 * Useful in tests or after a flag is toggled via the admin UI.
 */
export function clearFeatureFlagCache(): void {
  cache.clear();
}
