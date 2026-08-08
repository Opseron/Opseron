export function tenantCacheKey(tenantId: string, key: string): string {
  return `tenant:${tenantId}:${key}`;
}

export function branchCacheKey(tenantId: string, branchId: string, key: string): string {
  return `tenant:${tenantId}:branch:${branchId}:${key}`;
}

export function userCacheKey(tenantId: string, userId: string, key: string): string {
  return `tenant:${tenantId}:user:${userId}:${key}`;
}

export function parseTenantCacheKey(cacheKey: string): { tenantId: string; branchId?: string; userId?: string; key: string } | null {
  const parts = cacheKey.split(':');
  if (parts.length < 3 || parts[0] !== 'tenant') return null;

  const tenantId = parts[1];
  if (parts[2] === 'branch' && parts.length >= 5) {
    return { tenantId, branchId: parts[3], key: parts.slice(4).join(':') };
  }
  if (parts[2] === 'user' && parts.length >= 5) {
    return { tenantId, userId: parts[3], key: parts.slice(4).join(':') };
  }
  return { tenantId, key: parts.slice(2).join(':') };
}

export interface CacheAuditEvent {
  action: 'invalidate' | 'delete' | 'flush' | 'miss';
  cacheKey: string;
  tenantId?: string;
  reason?: string;
  timestamp: string;
}

export function buildCacheAuditEvent(
  action: CacheAuditEvent['action'],
  cacheKey: string,
  reason?: string,
): CacheAuditEvent {
  const parsed = parseTenantCacheKey(cacheKey);
  return {
    action,
    cacheKey,
    tenantId: parsed?.tenantId,
    reason,
    timestamp: new Date().toISOString(),
  };
}

export function auditCacheInvalidation(
  logger: { warn: (msg: string, meta?: Record<string, unknown>) => void },
  cacheKey: string,
  reason?: string,
): void {
  const event = buildCacheAuditEvent('invalidate', cacheKey, reason);
  logger.warn('[CacheInvalidation] Key invalidated', event as unknown as Record<string, unknown>);
}
