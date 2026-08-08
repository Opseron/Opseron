import Redis from "ioredis";

let redisClient: Redis | null = null;

export function getRedis(): Redis {
  if (!redisClient) {
    const url = process.env["REDIS_URL"] ?? "redis://localhost:6379";
    redisClient = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 3 });
    redisClient.on("error", (err) => {
      console.warn("[people-svc] Redis error:", err.message);
    });
  }
  return redisClient;
}

export const PRESENCE_TTL = 30;

export function presenceKey(tenantId: string, entityType: string, entityId: string): string {
  return `presence:${tenantId}:${entityType}:${entityId}`;
}

export interface PresenceUser {
  userId: string;
  userName: string;
  userColor: string;
  joinedAt: string;
  lastSeen: string;
}

export async function getPresence(tenantId: string, entityType: string, entityId: string): Promise<PresenceUser[]> {
  try {
    const redis = getRedis();
    const key = presenceKey(tenantId, entityType, entityId);
    const raw = await redis.get(key);
    if (!raw) return [];
    return JSON.parse(raw) as PresenceUser[];
  } catch {
    return [];
  }
}

export async function setPresence(tenantId: string, entityType: string, entityId: string, users: PresenceUser[]): Promise<void> {
  try {
    const redis = getRedis();
    const key = presenceKey(tenantId, entityType, entityId);
    if (users.length === 0) {
      await redis.del(key);
    } else {
      await redis.set(key, JSON.stringify(users), "EX", PRESENCE_TTL);
    }
  } catch {
    // Redis unavailable — degrade gracefully
  }
}
