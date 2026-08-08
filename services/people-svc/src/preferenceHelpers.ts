import { eq } from "drizzle-orm";
import { db } from "./db.js";
import { notificationPreferencesTable } from "./schema/notifications/index.js";

export async function loadUserPreferences(userId: string): Promise<Map<string, { enabled: boolean; emailFrequency: string }>> {
  const rows = await db.query.notificationPreferencesTable.findMany({
    where: eq(notificationPreferencesTable.userId, userId),
  });
  const map = new Map<string, { enabled: boolean; emailFrequency: string }>();
  for (const row of rows) {
    const key = `${row.eventType ?? "__global__"}:${row.channel}`;
    map.set(key, { enabled: row.enabled, emailFrequency: row.emailFrequency });
  }
  return map;
}

export function isChannelEnabled(
  prefs: Map<string, { enabled: boolean; emailFrequency: string }>,
  eventType: string,
  channel: string,
): boolean {
  const specific = prefs.get(`${eventType}:${channel}`);
  if (specific !== undefined) return specific.enabled;
  const global = prefs.get(`__global__:${channel}`);
  if (global !== undefined) return global.enabled;
  return true;
}
